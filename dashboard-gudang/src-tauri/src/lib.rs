pub mod advisor;
pub mod analytics;
pub mod excel_loader;
pub mod vsm_calendar;

use advisor::{build_item_360, search_across_datasets, Item360Payload, SearchHit};
use analytics::{run_analytics, DashboardPayload, SimParams};
use excel_loader::{load_all_datasets, DatasetStore, RawTable};
use std::sync::Mutex;
use tauri::State;

pub struct AppState {
    pub store: Mutex<DatasetStore>,
}

#[tauri::command]
fn get_dashboard_state(params: SimParams, state: State<'_, AppState>) -> Result<DashboardPayload, String> {
    let guard = state.store.lock().map_err(|e| format!("Lock error: {}", e))?;
    Ok(run_analytics(&guard, &params))
}

#[tauri::command]
fn reload_datasets(params: SimParams, state: State<'_, AppState>) -> Result<DashboardPayload, String> {
    let fresh = load_all_datasets()?;
    let payload = run_analytics(&fresh, &params);
    let mut guard = state.store.lock().map_err(|e| format!("Lock error: {}", e))?;
    *guard = fresh;
    Ok(payload)
}

#[tauri::command]
fn get_item_360(item_id: String, params: SimParams, state: State<'_, AppState>) -> Result<Item360Payload, String> {
    let guard = state.store.lock().map_err(|e| format!("Lock error: {}", e))?;
    let dash = run_analytics(&guard, &params);
    build_item_360(&guard, &dash, &item_id)
}

#[tauri::command]
fn search_global(query: String, state: State<'_, AppState>) -> Result<Vec<SearchHit>, String> {
    let guard = state.store.lock().map_err(|e| format!("Lock error: {}", e))?;
    Ok(search_across_datasets(&guard, &query))
}

#[tauri::command]
fn get_raw_dataset(code: String, state: State<'_, AppState>) -> Result<RawTable, String> {
    let guard = state.store.lock().map_err(|e| format!("Lock error: {}", e))?;
    guard
        .raw_tables
        .iter()
        .find(|t| t.code == code)
        .cloned()
        .ok_or_else(|| format!("Dataset {} tidak ditemukan", code))
}

pub fn run() {
    let store = load_all_datasets().expect("Gagal memuat Dataset/data/*.xlsx");
    tauri::Builder::default()
        .manage(AppState {
            store: Mutex::new(store),
        })
        .invoke_handler(tauri::generate_handler![
            get_dashboard_state,
            reload_datasets,
            get_item_360,
            search_global,
            get_raw_dataset
        ])
        .run(tauri::generate_context!())
        .expect("Gagal menjalankan aplikasi Tauri Warehouse Control Tower");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verify_excel_parity_and_advisor() {
        let store = load_all_datasets().expect("Must load all 20 datasets");
        assert!(store.raw_tables.len() >= 20);
        assert_eq!(store.ds06_list.len(), 141);

        let dash = run_analytics(&store, &SimParams::default());
        println!("Kebutuhan 2027 : {:.0}", dash.kpi_nilai_kebutuhan_2027);
        println!("Biaya Persed   : {:.0}", dash.kpi_biaya_persediaan_2027);
        println!("Hemat F5       : {:.0}", dash.kpi_penghematan_f5);
        println!("Past Due Count : {}", dash.kpi_past_due_count);
        println!("WMAPE M+1      : {:.4}", dash.kpi_wmape_ds16_m1);

        assert!((dash.kpi_nilai_kebutuhan_2027 - 511_118_244_746.0).abs() < 50_000_000.0);
        assert_eq!(dash.kpi_past_due_count, 18);

        let epq_adv = build_item_360(&store, &dash, "ITM-0014").unwrap();
        assert!(epq_adv.headline_metode_terbaik.contains("EPQ"));

        let disc_adv = build_item_360(&store, &dash, "ITM-0046").unwrap();
        assert!(disc_adv.headline_metode_terbaik.contains("Tier 3"));

        let shared_adv = build_item_360(&store, &dash, "ITM-0108").unwrap();
        assert!(shared_adv.is_shared);
        assert!(!epq_adv.curve_q.is_empty());

        assert_eq!(dash.wms_pillars.len(), 4);
        assert!(!dash.vsm_streams.is_empty());
        assert!(!dash.wc_loads.is_empty());
        assert!(!dash.calendar_events.is_empty());
        let has_bom_cal = dash.calendar_events.iter().any(|e| !e.bom_schedule.is_empty());
        assert!(has_bom_cal, "Calendar must include multi-level BOM component schedules");

        let hits = search_across_datasets(&store, "Turbo");
        assert!(!hits.is_empty());
    }
}

