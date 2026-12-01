use crate::excel_loader::*;
use crate::vsm_calendar::*;
use chrono::{Datelike, Duration, NaiveDate};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimParams {
    pub sl_v: f64,
    pub sl_e: f64,
    pub sl_d: f64,
    pub hold_mult: f64,
    pub order_mult: f64,
    pub opt_direct_import: bool,
    pub opt_air_expedite: bool,
    pub opt_consolidation: bool,
}

impl Default for SimParams {
    fn default() -> Self {
        Self {
            sl_v: 0.98,
            sl_e: 0.95,
            sl_d: 0.90,
            hold_mult: 1.0,
            order_mult: 1.0,
            opt_direct_import: true,
            opt_air_expedite: true,
            opt_consolidation: true,
        }
    }
}

// High-precision inverse standard normal CDF (Acklam's algorithm, matches Excel NORMSINV)
pub fn norm_s_inv(p: f64) -> f64 {
    let p = p.clamp(0.5001, 0.9999);
    let a = [
        -3.969683028665376e+01,
        2.209460984245205e+02,
        -2.759285104469687e+02,
        1.383577518672690e+02,
        -3.066479806614716e+01,
        2.506628277459239e+00,
    ];
    let b = [
        -5.447609879822406e+01,
        1.615858368580409e+02,
        -1.556989798598866e+02,
        6.680131188771972e+01,
        -1.328068155288572e+01,
    ];
    let c = [
        -7.784894002430293e-03,
        -3.223964580411365e-01,
        -2.400758277161838e+00,
        -2.549732539343734e+00,
        4.374664141464968e+00,
        2.938163982698783e+00,
    ];
    let d = [
        7.784695709041462e-03,
        3.224671290700398e-01,
        2.445134137142996e+00,
        3.754408661907416e+00,
    ];
    let p_high = 1.0 - 0.02425;
    if p <= p_high {
        let q = p - 0.5;
        let r = q * q;
        (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
            / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1.0)
    } else {
        let q = (-2.0 * (1.0 - p).ln()).sqrt();
        -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
            / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1.0)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocationCard {
    pub loc_id: String,
    pub nama_lokasi: String,
    pub tipe: String,
    pub provinsi: String,
    pub akses: String,
    pub kapasitas_m3: f64,
    pub holding_rate: f64,
    pub unit_2026: usize,
    pub unit_2027: usize,
    pub nilai_stok_awal: f64,
    pub biaya_persediaan_2027: f64,
    pub nilai_kebutuhan_2027: f64,
    pub item_kritis_rop: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolicyRow {
    pub loc_id: String,
    pub item_id: String,
    pub nama_item: String,
    pub kategori: String,
    pub alat: String,
    pub make_buy: String,
    pub kritikalitas_ved: String,
    pub kelas_abc: String,
    pub pola_pasok: String,
    pub sumber_id: String,
    pub rute: String,
    pub d_2027: f64,
    pub harga_standar: f64,
    pub freight_per_unit: f64,
    pub landed_cost: f64,
    pub nilai_tahunan: f64,
    pub s_order: f64,
    pub holding_rate: f64,
    pub total_lt_hari: f64,
    pub sigma_lt_hari: f64,
    pub sigma_d_hari: f64,
    pub z_score: f64,
    pub eoq_qty: f64,
    pub frekuensi_pesan_thn: f64,
    pub siklus_pesan_hari: f64,
    pub avg_cycle_stock: f64,
    pub safety_stock_qty: f64,
    pub rop_qty: f64,
    pub stok_awal: f64,
    pub lokasi_bin: String,
    pub status_stok: String,
    pub nilai_ss_rp: f64,
    pub total_biaya_persediaan_rp: f64,
    pub recommended_badge: String,
    pub has_epq: bool,
    pub has_discount: bool,
    pub in_bom: bool,
    pub llc_label: String,
    pub is_shared: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EpqComparison {
    pub item_id: String,
    pub nama_item: String,
    pub wc_id: String,
    pub demand_2027: f64,
    pub d_per_hari: f64,
    pub p_per_hari: f64,
    pub setup_cost: f64,
    pub unit_cost: f64,
    pub epq_qty: f64,
    pub eoq_qty: f64,
    pub tc_epq_rp: f64,
    pub tc_eoq_if_used_rp: f64,
    pub max_inv_epq: f64,
    pub frekuensi_batch_thn: f64,
    pub t_produksi_hari: f64,
    pub t_siklus_hari: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscountComparison {
    pub item_id: String,
    pub nama_item: String,
    pub supplier_id: String,
    pub demand_2027: f64,
    pub harga_t1: f64,
    pub eoq_t1: f64,
    pub tc_t1_rp: f64,
    pub best_tier: i32,
    pub harga_opt: f64,
    pub q_opt: f64,
    pub tc_opt_rp: f64,
    pub penghematan_rp: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ForecastSummaryRow {
    pub loc_id: String,
    pub item_id: String,
    pub nama_item: String,
    pub eqt_id: String,
    pub alat: String,
    pub kategori: String,
    pub akt_2025: f64,
    pub akt_2026: f64,
    pub ma3_thn: f64,
    pub ma6_thn: f64,
    pub wmape_ma3: f64,
    pub wmape_ma6: f64,
    pub wmape_ds15: f64,
    pub wmape_ds16_m1: f64,
    pub rasio_jam_27_26: f64,
    pub usulan_ds15_2027: f64,
    pub ramalan_2027: f64,
    pub nilai_ramalan_rp: f64,
    pub best_method: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MonthlyTrendPoint {
    pub periode: String,
    pub tahun: i32,
    pub bulan: usize,
    pub status: String,
    pub loc_id: String,
    pub alat: String,
    pub jam_operasi: f64,
    pub nilai_rp: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MrpItemSummary {
    pub item_id: String,
    pub nama_item: String,
    pub llc_label: String,
    pub is_shared: bool,
    pub make_buy: String,
    pub wc_id: String,
    pub lt_hari: f64,
    pub lt_minggu: usize,
    pub stok_awal_hq: f64,
    pub total_gr_26w: f64,
    pub total_sr_26w: f64,
    pub total_por_26w: f64,
    pub past_due_qty: f64,
    pub nilai_por_pd_rp: f64,
    pub gr: Vec<f64>,
    pub sr: Vec<f64>,
    pub poh: Vec<f64>,
    pub nr: Vec<f64>,
    pub por_receipt: Vec<f64>,
    pub por: Vec<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CostDecisionCase {
    pub kelompok: String,
    pub loc_id: String,
    pub item_id: String,
    pub skenario: String,
    pub biaya_eksisting_rp: f64,
    pub biaya_rekomendasi_rp: f64,
    pub biaya_aktif_rp: f64,
    pub penghematan_aktif_rp: f64,
    pub alasan_teknis: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DatasetMeta {
    pub code: String,
    pub title: String,
    pub row_count: usize,
    pub col_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardPayload {
    pub data_dir: String,
    pub params: SimParams,
    // Global KPIs
    pub kpi_nilai_kebutuhan_2027: f64,
    pub kpi_biaya_persediaan_2027: f64,
    pub kpi_nilai_safety_stock: f64,
    pub kpi_penghematan_f5: f64,
    pub kpi_biaya_eksisting_f5: f64,
    pub kpi_biaya_simulasi_f5: f64,
    pub kpi_item_rop_alert: usize,
    pub kpi_past_due_count: usize,
    pub kpi_wmape_ma3: f64,
    pub kpi_wmape_ma6: f64,
    pub kpi_wmape_ds15: f64,
    pub kpi_wmape_ds16_m1: f64,
    pub kpi_wmape_ds16_m2: f64,
    pub kpi_hemat_diskon: f64,
    // Views
    pub locations: Vec<LocationCard>,
    pub abc_ved_matrix: [[usize; 3]; 3], // [A/B/C][V/E/D]
    pub abc_ved_values: [[f64; 3]; 3],
    pub policies: Vec<PolicyRow>,
    pub epq_list: Vec<EpqComparison>,
    pub discount_list: Vec<DiscountComparison>,
    pub forecasts: Vec<ForecastSummaryRow>,
    pub monthly_trends: Vec<MonthlyTrendPoint>,
    pub fleet_units: Vec<UnitPlacementRow>,
    pub work_centers: Vec<WorkCenterRow>,
    pub open_orders: Vec<OpenOrderRow>,
    pub mrp_items: Vec<MrpItemSummary>,
    pub mrp_weekly_wo: Vec<f64>,
    pub mrp_weekly_po: Vec<f64>,
    pub suppliers: Vec<SupplierRow>,
    pub lanes: Vec<LaneRow>,
    pub cost_cases: Vec<CostDecisionCase>,
    pub wms_pillars: Vec<WmsPillarCard>,
    pub vsm_streams: Vec<VsmStreamRow>,
    pub wc_loads: Vec<WorkCenterLoadRow>,
    pub lean_wastes: Vec<LeanWasteItem>,
    pub calendar_events: Vec<CalendarOrderEvent>,
    pub datasets_meta: Vec<DatasetMeta>,
}

pub fn compute_bom_llc(ds07: &[BomRow]) -> (HashMap<String, usize>, HashMap<String, Vec<(String, f64)>>, HashMap<String, Vec<(String, f64)>>) {
    let mut children: HashMap<String, Vec<(String, f64)>> = HashMap::new();
    let mut parents: HashMap<String, Vec<(String, f64)>> = HashMap::new();
    let mut all_bom: HashSet<String> = HashSet::new();
    for r in ds07 {
        children.entry(r.parent_id.clone()).or_default().push((r.child_id.clone(), r.qty_per_induk));
        parents.entry(r.child_id.clone()).or_default().push((r.parent_id.clone(), r.qty_per_induk));
        all_bom.insert(r.parent_id.clone());
        all_bom.insert(r.child_id.clone());
    }
    let mut roots: Vec<String> = all_bom.iter().filter(|i| !parents.contains_key(*i)).cloned().collect();
    roots.sort();
    let mut llc: HashMap<String, usize> = HashMap::new();
    fn dfs(node: &str, depth: usize, children: &HashMap<String, Vec<(String, f64)>>, llc: &mut HashMap<String, usize>) {
        let cur = llc.get(node).copied().unwrap_or(0);
        if !llc.contains_key(node) || depth > cur {
            llc.insert(node.to_string(), depth);
        }
        if let Some(ch_list) = children.get(node) {
            for (ch, _) in ch_list {
                dfs(ch, depth + 1, children, llc);
            }
        }
    }
    for rt in &roots {
        dfs(rt, 0, &children, &mut llc);
    }
    (llc, children, parents)
}

pub fn calc_lt_and_freight(store: &DatasetStore, src_map: &HashMap<(String, String), &SourcingRow>, loc: &str, iid: &str) -> (f64, f64, f64, f64, String, String, String) {
    let Some(it) = store.ds06.get(iid) else {
        return (14.0, 2.0, 0.0, 0.0, "N/A".into(), "-".into(), "-".into());
    };
    let Some(sr) = src_map.get(&(loc.to_string(), iid.to_string())) else {
        return (14.0, 2.0, 0.0, 0.0, "N/A".into(), "-".into(), "-".into());
    };
    let pola = sr.pola_pasok.clone();
    let sup_id = sr.sumber_id.clone();
    let (lt_sup, sig_sup) = if pola == "CRC HQ01" {
        (it.lt_rakit_hari, (it.lt_rakit_hari * 0.1).max(1.0))
    } else if let Some(sup) = store.ds10.get(&sup_id) {
        (it.lt_pemasok_hari, sup.variasi_lt_hari)
    } else {
        (it.lt_pemasok_hari.max(it.lt_rakit_hari), 2.0)
    };

    let mut lt_tr = 0.0;
    let mut var_tr_sq = 0.0;
    let mut fix_cost = 0.0;
    let mut per_kg = 0.0;
    let mut lanes = Vec::new();
    for lk in [&sr.lane_1, &sr.lane_2] {
        if !lk.is_empty() {
            if let Some(ln) = store.ds11.get(lk) {
                lanes.push(lk.clone());
                lt_tr += ln.transit_hari + ln.clearance_hari;
                var_tr_sq += ln.variasi_transit_hari * ln.variasi_transit_hari;
                fix_cost += ln.biaya_tetap;
                per_kg += ln.biaya_per_kg;
            }
        }
    }
    let mut lt_wh = store.ds13.get(loc).map(|p| p.waktu_proses_gudang).unwrap_or(1.0);
    if pola == "Melalui Gudang Pusat HQ01" {
        lt_wh += store.ds13.get("HQ01").map(|p| p.waktu_proses_gudang).unwrap_or(2.0);
    }
    let tot_lt = lt_sup + lt_tr + lt_wh;
    let sig_lt = ((sig_sup * sig_sup + var_tr_sq).sqrt() * 100.0).round() / 100.0;
    let lane_str = if lanes.is_empty() { "-".to_string() } else { lanes.join("+") };
    (tot_lt, sig_lt, fix_cost, per_kg * it.berat_kg, pola, sup_id, lane_str)
}

pub fn run_analytics(store: &DatasetStore, params: &SimParams) -> DashboardPayload {
    let (llc, children, parents) = compute_bom_llc(&store.ds07);
    let src_map: HashMap<(String, String), &SourcingRow> = store
        .ds12
        .iter()
        .map(|r| ((r.loc_tujuan.clone(), r.item_id.clone()), r))
        .collect();

    // Equipment lookup
    let eqt_short = |eqt: &str| match eqt {
        "EQT01" => "DT-90",
        "EQT02" => "BD-70",
        "EQT03" => "EX-200",
        _ => "DT-90",
    };
    let mut item_eqt: HashMap<String, String> = HashMap::new();
    let mut req15_map: HashMap<(String, String, i32), &PermintaanTahunanRow> = HashMap::new();
    for r in &store.ds15 {
        item_eqt.insert(r.item_id.clone(), r.eqt_id.clone());
        req15_map.insert((r.loc_id.clone(), r.item_id.clone(), r.tahun), r);
    }

    // DS04 operating hours
    let mut jam_yr: HashMap<(String, String, i32), f64> = HashMap::new();
    let mut jam_27_mo: HashMap<(String, String), [f64; 12]> = HashMap::new();
    let mut jam_mo_all: HashMap<(String, String, i32, usize), f64> = HashMap::new();
    for r in &store.ds04 {
        let val = if r.status_data == "Aktual" { r.total_jam_aktual } else { r.total_jam_rencana };
        *jam_yr.entry((r.loc_id.clone(), r.eqt_id.clone(), r.tahun)).or_insert(0.0) += val;
        *jam_mo_all.entry((r.loc_id.clone(), r.eqt_id.clone(), r.tahun, r.bulan)).or_insert(0.0) += val;
        if r.tahun == 2027 && (1..=12).contains(&r.bulan) {
            jam_27_mo.entry((r.loc_id.clone(), r.eqt_id.clone())).or_insert([0.0; 12])[r.bulan - 1] += val;
        }
    }

    // DS17 monthly actuals (24 months: 2025-01..2026-12)
    let mut months_24 = Vec::new();
    for y in [2025, 2026] {
        for m in 1..=12 {
            months_24.push(format!("{}-{:02}", y, m));
        }
    }
    let mo_idx_map: HashMap<String, usize> = months_24.iter().enumerate().map(|(i, s)| (s.clone(), i)).collect();
    let mut act_map: HashMap<(String, String), [f64; 24]> = HashMap::new();
    let mut trend_val_actual: HashMap<(i32, usize, String, String), f64> = HashMap::new();
    for r in &store.ds17 {
        if let Some(&mi) = mo_idx_map.get(&r.periode) {
            act_map.entry((r.loc_id.clone(), r.item_id.clone())).or_insert([0.0; 24])[mi] += r.qty;
        }
        let eqt = item_eqt.get(&r.item_id).cloned().unwrap_or_else(|| "EQT01".to_string());
        *trend_val_actual.entry((r.tahun, r.bulan, r.loc_id.clone(), eqt)).or_insert(0.0) += r.nilai_rp;
    }

    // DS16 M+1 and M+2 for 2025-2026 backtest
    let mut req16_m1: HashMap<(String, String, String), f64> = HashMap::new();
    let mut req16_m2: HashMap<(String, String, String), f64> = HashMap::new();
    for r in &store.ds16 {
        if r.periode_kebutuhan.starts_with("2025") || r.periode_kebutuhan.starts_with("2026") {
            let k = (r.loc_id.clone(), r.item_id.clone(), r.periode_kebutuhan.clone());
            if r.horizon == "M+1" {
                *req16_m1.entry(k).or_insert(0.0) += r.qty_diminta;
            } else if r.horizon == "M+2" {
                *req16_m2.entry(k).or_insert(0.0) += r.qty_diminta;
            }
        }
    }

    // DS18 initial stock & bins
    let mut stk_qty: HashMap<(String, String), f64> = HashMap::new();
    let mut stk_bin: HashMap<(String, String), String> = HashMap::new();
    let mut stk_val_loc: HashMap<String, f64> = HashMap::new();
    for r in &store.ds18 {
        *stk_qty.entry((r.loc_id.clone(), r.item_id.clone())).or_insert(0.0) += r.qty_on_hand;
        stk_bin.entry((r.loc_id.clone(), r.item_id.clone())).or_insert_with(|| r.lokasi_bin.clone());
        *stk_val_loc.entry(r.loc_id.clone()).or_insert(0.0) += r.nilai_stok_rp;
    }

    // F2 Forecasting & Backtesting across all 272 (Loc, Item) pairs
    let mut pairs: Vec<(String, String)> = act_map.keys().cloned().collect();
    pairs.sort();

    let mut tot_bt_act = 0.0;
    let (mut tot_e_ma3, mut tot_e_ma6, mut tot_e_ds15, mut tot_e_m1, mut tot_e_m2) = (0.0, 0.0, 0.0, 0.0, 0.0);
    let mut forecasts = Vec::new();
    let mut fc27_map: HashMap<(String, String), f64> = HashMap::new();
    let mut sigma_d_map: HashMap<(String, String), f64> = HashMap::new();
    let mut trend_val_2027: HashMap<(usize, String, String), f64> = HashMap::new();

    for (loc, iid) in &pairs {
        let s = act_map[&(loc.clone(), iid.clone())];
        let it = &store.ds06[iid];
        let y25: f64 = s[0..12].iter().sum();
        let y26: f64 = s[12..24].iter().sum();
        let bt_act: f64 = s[6..24].iter().sum();

        let mut e3 = 0.0;
        let mut e6 = 0.0;
        let mut e15 = 0.0;
        let mut em1 = 0.0;
        let mut em2 = 0.0;

        let r15_25 = req15_map.get(&(loc.clone(), iid.clone(), 2025));
        let r15_26 = req15_map.get(&(loc.clone(), iid.clone(), 2026));
        let r15_27 = req15_map.get(&(loc.clone(), iid.clone(), 2027));

        for t in 6..24 {
            let p3 = (s[t - 1] + s[t - 2] + s[t - 3]) / 3.0;
            let p6 = s[(t - 6)..t].iter().sum::<f64>() / 6.0;
            e3 += (s[t] - p3).abs();
            e6 += (s[t] - p6).abs();
            let d15_v = if t < 12 {
                r15_25.map(|x| x.monthly_qty[t]).unwrap_or(0.0)
            } else {
                r15_26.map(|x| x.monthly_qty[t - 12]).unwrap_or(0.0)
            };
            e15 += (s[t] - d15_v).abs();
            let per = &months_24[t];
            let v_m1 = req16_m1.get(&(loc.clone(), iid.clone(), per.clone())).copied().unwrap_or(0.0);
            let v_m2 = req16_m2.get(&(loc.clone(), iid.clone(), per.clone())).copied().unwrap_or(0.0);
            em1 += (s[t] - v_m1).abs();
            em2 += (s[t] - v_m2).abs();
        }
        tot_bt_act += bt_act;
        tot_e_ma3 += e3;
        tot_e_ma6 += e6;
        tot_e_ds15 += e15;
        tot_e_m1 += em1;
        tot_e_m2 += em2;

        let eqt = item_eqt.get(iid).cloned().unwrap_or_else(|| "EQT01".to_string());
        let j26 = jam_yr.get(&(loc.clone(), eqt.clone(), 2026)).copied().unwrap_or(1.0);
        let j27 = jam_yr.get(&(loc.clone(), eqt.clone(), 2027)).copied().unwrap_or(1.0);
        let ratio = if j26 > 0.0 { j27 / j26 } else { 1.0 };
        let fc_2027 = ((y26 * ratio) * 100.0).round() / 100.0;
        fc27_map.insert((loc.clone(), iid.clone()), fc_2027);

        let mean_m = (y25 + y26) / 24.0;
        let var_m: f64 = s.iter().map(|x| (x - mean_m).powi(2)).sum::<f64>() / 23.0;
        let sig_d = ((var_m.sqrt() * ratio / 30.0_f64.sqrt()) * 10000.0).round() / 10000.0;
        sigma_d_map.insert((loc.clone(), iid.clone()), sig_d);

        // Monthly 2027 distribution
        let mo_hrs = jam_27_mo.get(&(loc.clone(), eqt.clone())).copied().unwrap_or([1.0; 12]);
        let tot_h: f64 = mo_hrs.iter().sum::<f64>().max(1.0);
        for m in 1..=12 {
            let q_m = fc_2027 * (mo_hrs[m - 1] / tot_h);
            *trend_val_2027.entry((m, loc.clone(), eqt.clone())).or_insert(0.0) += q_m * it.harga_standar;
        }

        let denom = bt_act.max(1.0);
        let wm3 = e3 / denom;
        let wm6 = e6 / denom;
        let wm15 = e15 / denom;
        let wmm1 = em1 / denom;
        let best_method = if wm3 <= wm6 && wm3 <= wm15 {
            "MA-3 + Koreksi Jam DS04"
        } else if wm6 <= wm15 {
            "MA-6 + Koreksi Jam DS04"
        } else {
            "Basis Tahunan + Koreksi Jam DS04"
        };

        forecasts.push(ForecastSummaryRow {
            loc_id: loc.clone(),
            item_id: iid.clone(),
            nama_item: it.nama_item.clone(),
            eqt_id: eqt.clone(),
            alat: eqt_short(&eqt).to_string(),
            kategori: it.kategori.clone(),
            akt_2025: y25,
            akt_2026: y26,
            ma3_thn: ((s[21] + s[22] + s[23]) / 3.0 * 12.0 * 100.0).round() / 100.0,
            ma6_thn: (s[18..24].iter().sum::<f64>() / 6.0 * 12.0 * 100.0).round() / 100.0,
            wmape_ma3: wm3,
            wmape_ma6: wm6,
            wmape_ds15: wm15,
            wmape_ds16_m1: wmm1,
            rasio_jam_27_26: ratio,
            usulan_ds15_2027: r15_27.map(|x| x.qty_tahunan).unwrap_or(0.0),
            ramalan_2027: fc_2027,
            nilai_ramalan_rp: fc_2027 * it.harga_standar,
            best_method: best_method.to_string(),
        });
    }

    // Monthly Trend Series (432 points)
    let mut monthly_trends = Vec::new();
    for yr in [2025, 2026, 2027] {
        let st = if yr < 2027 { "Aktual" } else { "Ramalan 2027" };
        for m in 1..=12 {
            let per = format!("{}-{:02}", yr, m);
            for loc in ["BR01", "BR02", "BR03", "BR04"] {
                for eqt in ["EQT01", "EQT02", "EQT03"] {
                    let hrs = jam_mo_all.get(&(loc.to_string(), eqt.to_string(), yr, m)).copied().unwrap_or(0.0);
                    let val = if yr < 2027 {
                        trend_val_actual.get(&(yr, m, loc.to_string(), eqt.to_string())).copied().unwrap_or(0.0)
                    } else {
                        trend_val_2027.get(&(m, loc.to_string(), eqt.to_string())).copied().unwrap_or(0.0)
                    };
                    monthly_trends.push(MonthlyTrendPoint {
                        periode: per.clone(),
                        tahun: yr,
                        bulan: m,
                        status: st.to_string(),
                        loc_id: loc.to_string(),
                        alat: eqt_short(eqt).to_string(),
                        jam_operasi: hrs,
                        nilai_rp: val,
                    });
                }
            }
        }
    }

    // Discount item set
    let disc_set: HashSet<String> = store.ds14.iter().map(|d| d.item_id.clone()).collect();
    let z_v = norm_s_inv(params.sl_v);
    let z_e = norm_s_inv(params.sl_e);
    let z_d = norm_s_inv(params.sl_d);

    // F3 Inventory Policies (272 pairs)
    let mut raw_policies = Vec::new();
    for f in &forecasts {
        let loc = &f.loc_id;
        let iid = &f.item_id;
        let it = &store.ds06[iid];
        let (lt, sig_lt, fix_fr, fr_u, pola, sup_id, lane_str) = calc_lt_and_freight(store, &src_map, loc, iid);
        let landed_u = it.harga_standar + fr_u;
        let d_yr = f.ramalan_2027;
        let val_yr = d_yr * landed_u;
        let p_loc = &store.ds13[loc];
        let s_base = p_loc.biaya_admin + p_loc.biaya_terima + fix_fr;
        let s_eff = s_base * params.order_mult;
        let h_eff = p_loc.holding_rate * params.hold_mult;
        let sig_d = sigma_d_map[&(loc.clone(), iid.clone())];
        let z = match it.kritikalitas_ved.as_str() {
            "V" => z_v,
            "E" => z_e,
            _ => z_d,
        };
        let eoq = if d_yr <= 0.0 {
            0.0
        } else {
            ((2.0 * d_yr * s_eff) / (landed_u * h_eff)).sqrt().ceil()
        };
        let hari_kerja = p_loc.hari_kerja_thn.max(1.0);
        let d_day = d_yr / hari_kerja;
        let frek_n = if eoq > 0.0 { (d_yr / eoq * 100.0).round() / 100.0 } else { 0.0 };
        let siklus_t0 = if d_day > 0.0 && eoq > 0.0 { (eoq / d_day * 10.0).round() / 10.0 } else { 0.0 };
        let avg_cyc = eoq / 2.0;
        let ss = if d_yr <= 0.0 {
            0.0
        } else {
            (z * (lt * sig_d * sig_d + d_day * d_day * sig_lt * sig_lt).sqrt()).ceil()
        };
        let rop = (d_day * lt + ss).ceil();
        let stk0 = stk_qty.get(&(loc.clone(), iid.clone())).copied().unwrap_or(0.0);
        let bin = stk_bin.get(&(loc.clone(), iid.clone())).cloned().unwrap_or_else(|| "-".to_string());
        let status = if stk0 <= rop { "SEGERA PESAN" } else { "AMAN" };
        let val_ss = ss * landed_u;
        let tot_cost = if eoq <= 0.0 {
            0.0
        } else {
            (d_yr / eoq) * s_eff + ((eoq / 2.0) + ss) * landed_u * h_eff
        };

        let has_epq = it.laju_produksi_hari > 0.0;
        let has_disc = disc_set.contains(iid);
        let in_bom = llc.contains_key(iid);
        let llc_lbl = llc.get(iid).map(|l| format!("LLC {}", l)).unwrap_or_else(|| "Non-BOM".to_string());
        let is_shared = parents.get(iid).map(|p| p.len() > 1).unwrap_or(false);

        let rec_badge = if has_epq {
            "EPQ (WC05)".to_string()
        } else if has_disc {
            "Diskon Tier 3".to_string()
        } else if pola == "CRC HQ01" {
            format!("CRC ({})", llc_lbl)
        } else {
            "EOQ + ROP".to_string()
        };

        raw_policies.push(PolicyRow {
            loc_id: loc.clone(),
            item_id: iid.clone(),
            nama_item: it.nama_item.clone(),
            kategori: it.kategori.clone(),
            alat: f.alat.clone(),
            make_buy: it.make_buy.clone(),
            kritikalitas_ved: it.kritikalitas_ved.clone(),
            kelas_abc: String::new(),
            pola_pasok: pola,
            sumber_id: sup_id,
            rute: lane_str,
            d_2027: d_yr,
            harga_standar: it.harga_standar,
            freight_per_unit: fr_u,
            landed_cost: landed_u,
            nilai_tahunan: val_yr,
            s_order: s_base,
            holding_rate: p_loc.holding_rate,
            total_lt_hari: lt,
            sigma_lt_hari: sig_lt,
            sigma_d_hari: sig_d,
            z_score: z,
            eoq_qty: eoq,
            frekuensi_pesan_thn: frek_n,
            siklus_pesan_hari: siklus_t0,
            avg_cycle_stock: avg_cyc,
            safety_stock_qty: ss,
            rop_qty: rop,
            stok_awal: stk0,
            lokasi_bin: bin,
            status_stok: status.to_string(),
            nilai_ss_rp: val_ss,
            total_biaya_persediaan_rp: tot_cost,
            recommended_badge: rec_badge,
            has_epq,
            has_discount: has_disc,
            in_bom,
            llc_label: llc_lbl,
            is_shared,
        });
    }

    // Pareto ABC assignment (matching Excel SUMIF >= Val_i / Total)
    let tot_val_all: f64 = raw_policies.iter().map(|x| x.nilai_tahunan).sum::<f64>().max(1.0);
    for i in 0..raw_policies.len() {
        let vi = raw_policies[i].nilai_tahunan;
        let cum_ge: f64 = raw_policies.iter().filter(|x| x.nilai_tahunan >= vi).map(|x| x.nilai_tahunan).sum();
        let pct = cum_ge / tot_val_all;
        raw_policies[i].kelas_abc = if pct <= 0.80 {
            "A".to_string()
        } else if pct <= 0.95 {
            "B".to_string()
        } else {
            "C".to_string()
        };
    }

    let mut abc_ved_matrix = [[0usize; 3]; 3];
    let mut abc_ved_values = [[0.0f64; 3]; 3];
    for p in &raw_policies {
        let ai = match p.kelas_abc.as_str() { "A" => 0, "B" => 1, _ => 2 };
        let vi = match p.kritikalitas_ved.as_str() { "V" => 0, "E" => 1, _ => 2 };
        abc_ved_matrix[ai][vi] += 1;
        abc_ved_values[ai][vi] += p.nilai_tahunan;
    }

    // EPQ Hose Assy (3 items at WC05)
    let wc05_s = store.ds08.get("WC05").map(|w| w.biaya_setup_batch).unwrap_or(750_000.0);
    let p_hq = &store.ds13["HQ01"];
    let h_hq_eff = p_hq.holding_rate * params.hold_mult;
    let mut epq_list = Vec::new();
    for iid in ["ITM-0014", "ITM-0026", "ITM-0035"] {
        if let Some(it) = store.ds06.get(iid) {
            let d_tot: f64 = ["BR01", "BR02", "BR03", "BR04"]
                .iter()
                .map(|b| fc27_map.get(&(b.to_string(), iid.to_string())).copied().unwrap_or(0.0))
                .sum();
            let d_day = d_tot / p_hq.hari_kerja_thn;
            let p_day = it.laju_produksi_hari;
            let factor = (1.0 - d_day / p_day).max(0.05);
            let epq = ((2.0 * d_tot * wc05_s) / (it.harga_standar * h_hq_eff * factor)).sqrt().ceil();
            let eoq = ((2.0 * d_tot * wc05_s) / (it.harga_standar * h_hq_eff)).sqrt().ceil();
            let tc_epq = (d_tot / epq) * wc05_s + (epq / 2.0) * factor * it.harga_standar * h_hq_eff;
            let tc_eoq_if = (d_tot / eoq) * wc05_s + (eoq / 2.0) * factor * it.harga_standar * h_hq_eff;
            epq_list.push(EpqComparison {
                item_id: iid.to_string(),
                nama_item: it.nama_item.clone(),
                wc_id: "WC05".to_string(),
                demand_2027: d_tot,
                d_per_hari: d_day,
                p_per_hari: p_day,
                setup_cost: wc05_s,
                unit_cost: it.harga_standar,
                epq_qty: epq,
                eoq_qty: eoq,
                tc_epq_rp: tc_epq,
                tc_eoq_if_used_rp: tc_eoq_if,
                max_inv_epq: epq * factor,
                frekuensi_batch_thn: if epq > 0.0 { (d_tot / epq * 100.0).round() / 100.0 } else { 0.0 },
                t_produksi_hari: if p_day > 0.0 { (epq / p_day * 100.0).round() / 100.0 } else { 0.0 },
                t_siklus_hari: if d_day > 0.0 { (epq / d_day * 10.0).round() / 10.0 } else { 0.0 },
            });
        }
    }

    // Quantity Discounts (DS14 - 12 items)
    let mut disc_by_item: HashMap<String, Vec<&DiskonRow>> = HashMap::new();
    for r in &store.ds14 {
        disc_by_item.entry(r.item_id.clone()).or_default().push(r);
    }
    let mut disc_keys: Vec<String> = disc_by_item.keys().cloned().collect();
    disc_keys.sort();
    let s_hq = p_hq.biaya_admin + p_hq.biaya_terima;
    let h_hq_base = p_hq.holding_rate;
    let mut discount_list = Vec::new();
    for iid in &disc_keys {
        let mut tiers = disc_by_item[iid].clone();
        tiers.sort_by_key(|t| t.tingkat);
        let it = &store.ds06[iid];
        let mut d_tot: f64 = ["BR01", "BR02", "BR03", "BR04"]
            .iter()
            .map(|b| fc27_map.get(&(b.to_string(), iid.clone())).copied().unwrap_or(0.0))
            .sum();
        if d_tot == 0.0 {
            for b in &store.ds07 {
                if &b.child_id == iid {
                    let dp: f64 = ["BR01", "BR02", "BR03", "BR04"]
                        .iter()
                        .map(|br| fc27_map.get(&(br.to_string(), b.parent_id.clone())).copied().unwrap_or(0.0))
                        .sum();
                    d_tot += dp * b.qty_per_induk;
                }
            }
        }
        let p1 = tiers[0].harga_satuan;
        let q1 = ((2.0 * d_tot * s_hq) / (h_hq_base * p1)).sqrt().ceil().max(1.0);
        let tc1 = d_tot * p1 + (d_tot / q1) * s_hq + (q1 / 2.0) * h_hq_base * p1;

        let mut best_tc = tc1;
        let mut best_q = q1;
        let mut best_p = p1;
        let mut best_tier = 1;
        for t in &tiers {
            let pt = t.harga_satuan;
            let qe = ((2.0 * d_tot * s_hq) / (h_hq_base * pt)).sqrt().ceil().max(1.0);
            let qf = qe.max(t.qty_min.max(1.0));
            if let Some(qm) = t.qty_maks {
                if qf > qm {
                    continue;
                }
            }
            let tc = d_tot * pt + (d_tot / qf) * s_hq + (qf / 2.0) * h_hq_base * pt;
            if tc < best_tc {
                best_tc = tc;
                best_q = qf;
                best_p = pt;
                best_tier = t.tingkat;
            }
        }
        discount_list.push(DiscountComparison {
            item_id: iid.clone(),
            nama_item: it.nama_item.clone(),
            supplier_id: tiers[0].supplier_id.clone(),
            demand_2027: d_tot,
            harga_t1: p1,
            eoq_t1: q1,
            tc_t1_rp: tc1,
            best_tier,
            harga_opt: best_p,
            q_opt: best_q,
            tc_opt_rp: best_tc,
            penghematan_rp: tc1 - best_tc,
        });
    }

    // F4 Multi-Level 26-Week MRP at HQ01/CRC
    let start_2027 = NaiveDate::from_ymd_opt(2027, 1, 1).unwrap();
    let mut wk_to_mo = [0usize; 26];
    let mut mo_wk_cnt = [0usize; 6];
    for w in 0..26 {
        let d = start_2027 + Duration::days((7 * w) as i64);
        let m = (d.month() as usize).min(6) - 1;
        wk_to_mo[w] = m;
        mo_wk_cnt[m] += 1;
    }

    let mut sr_hq: HashMap<String, [f64; 26]> = HashMap::new();
    for o in &store.ds19 {
        if o.loc_tujuan == "HQ01" {
            let wk = (o.eta_days_from_2027.div_euclid(7)).clamp(0, 25) as usize;
            sr_hq.entry(o.item_id.clone()).or_insert([0.0; 26])[wk] += o.qty;
        }
    }

    let mut gross_req: HashMap<String, [f64; 26]> = HashMap::new();
    for ((loc, iid), &d27) in &fc27_map {
        let Some(sr_rec) = src_map.get(&(loc.clone(), iid.clone())) else { continue };
        if sr_rec.pola_pasok != "CRC HQ01" && sr_rec.pola_pasok != "Melalui Gudang Pusat HQ01" {
            continue;
        }
        let eqt = item_eqt.get(iid).cloned().unwrap_or_else(|| "EQT01".to_string());
        let mo_hrs = jam_27_mo.get(&(loc.clone(), eqt)).copied().unwrap_or([1.0; 12]);
        let tot_h: f64 = mo_hrs.iter().sum::<f64>().max(1.0);
        let ln_k = if sr_rec.pola_pasok == "CRC HQ01" { &sr_rec.lane_1 } else { &sr_rec.lane_2 };
        let tr_days = store.ds11.get(ln_k).map(|l| l.transit_hari).unwrap_or(7.0);
        let tr_wks = (tr_days / 7.0).ceil().max(1.0) as usize;
        for w in 0..26 {
            let mo = wk_to_mo[w];
            let w_qty = d27 * (mo_hrs[mo] / tot_h) / (mo_wk_cnt[mo] as f64);
            let w_hq = w.saturating_sub(tr_wks);
            gross_req.entry(iid.clone()).or_insert([0.0; 26])[w_hq] += w_qty;
        }
    }

    let mut mrp_items = Vec::new();
    let mut mrp_weekly_wo = vec![0.0; 26];
    let mut mrp_weekly_po = vec![0.0; 26];

    for level in 0..=2 {
        let mut lvl_ids: Vec<String> = llc.iter().filter(|(_, &l)| l == level).map(|(k, _)| k.clone()).collect();
        lvl_ids.sort();
        for iid in lvl_ids {
            let it = &store.ds06[&iid];
            let lt_days = if it.make_buy == "Make" {
                it.lt_rakit_hari.max(1.0)
            } else {
                calc_lt_and_freight(store, &src_map, "HQ01", &iid).0
            };
            let lt_wks = (lt_days / 7.0).ceil().max(1.0) as usize;
            let raw_gr = gross_req.get(&iid).copied().unwrap_or([0.0; 26]);
            let gr: Vec<f64> = raw_gr.iter().map(|x| x.round()).collect();
            let sr: Vec<f64> = sr_hq.get(&iid).copied().unwrap_or([0.0; 26]).iter().map(|x| x.round()).collect();
            let stk0 = stk_qty.get(&("HQ01".to_string(), iid.clone())).copied().unwrap_or(0.0).round();

            let mut poh = vec![0.0; 26];
            let mut nr = vec![0.0; 26];
            let mut por = vec![0.0; 26];
            let mut past_due = 0.0;
            let mut prev = stk0;

            for w in 0..26 {
                let avail = prev + sr[w];
                if avail >= gr[w] {
                    poh[w] = avail - gr[w];
                    nr[w] = 0.0;
                } else {
                    nr[w] = gr[w] - avail;
                    poh[w] = 0.0;
                    if w < lt_wks {
                        past_due += nr[w];
                    } else {
                        por[w - lt_wks] += nr[w];
                    }
                }
                prev = poh[w];
            }

            for w in 0..26 {
                if it.make_buy == "Make" {
                    mrp_weekly_wo[w] += por[w];
                } else {
                    mrp_weekly_po[w] += por[w];
                }
            }

            if let Some(ch_list) = children.get(&iid) {
                for (ch, q_per) in ch_list {
                    if past_due > 0.0 {
                        gross_req.entry(ch.clone()).or_insert([0.0; 26])[0] += past_due * q_per;
                    }
                    for w in 0..26 {
                        if por[w] > 0.0 {
                            gross_req.entry(ch.clone()).or_insert([0.0; 26])[w] += por[w] * q_per;
                        }
                    }
                }
            }

            let tot_gr: f64 = gr.iter().sum();
            let tot_sr: f64 = sr.iter().sum();
            let tot_por: f64 = por.iter().sum();
            let is_shared = parents.get(&iid).map(|p| p.len() > 1).unwrap_or(false);

            mrp_items.push(MrpItemSummary {
                item_id: iid.clone(),
                nama_item: it.nama_item.clone(),
                llc_label: format!("LLC {}", level),
                is_shared,
                make_buy: it.make_buy.clone(),
                wc_id: if it.wc_id.is_empty() { "Buy-PO".to_string() } else { it.wc_id.clone() },
                lt_hari: lt_days,
                lt_minggu: lt_wks,
                stok_awal_hq: stk0,
                total_gr_26w: tot_gr,
                total_sr_26w: tot_sr,
                total_por_26w: tot_por,
                past_due_qty: past_due,
                nilai_por_pd_rp: (tot_por + past_due) * it.harga_standar,
                gr,
                sr,
                poh,
                nr: nr.clone(),
                por_receipt: nr,
                por,
            });
        }
    }

    // F5 Cost Decision Cases (reacting live to SimParams toggles!)
    let mut cost_cases = Vec::new();
    // 1. Direct Import Ban OTR ITM-0046 (BR03 LN20 & BR04 LN21 vs LN19+LN13/14)
    for (loc, ln_dir, ln_leg2, desc) in [
        ("BR03", "LN20", "LN13", "Ban OTR — Impor Langsung Balikpapan (LN20)"),
        ("BR04", "LN21", "LN14", "Ban OTR — Impor Langsung Sorong (LN21)"),
    ] {
        let d = fc27_map.get(&(loc.to_string(), "ITM-0046".to_string())).copied().unwrap_or(0.0);
        let it = &store.ds06["ITM-0046"];
        let h = store.ds13[loc].holding_rate * params.hold_mult;
        let ld = &store.ds11[ln_dir];
        let l1 = &store.ds11["LN19"];
        let l2 = &store.ds11[ln_leg2];
        let lt_d = ld.transit_hari + ld.clearance_hari + store.ds13[loc].waktu_proses_gudang;
        let lt_h = l1.transit_hari + l1.clearance_hari + store.ds13["HQ01"].waktu_proses_gudang + l2.transit_hari + store.ds13[loc].waktu_proses_gudang;
        let c_eks = (4.0 * (l1.biaya_tetap + l2.biaya_tetap) + d * it.berat_kg * (l1.biaya_per_kg + l2.biaya_per_kg) + (d * lt_h / 365.0) * it.harga_standar * h).round();
        let c_rek = (4.0 * ld.biaya_tetap + d * it.berat_kg * ld.biaya_per_kg + (d * lt_d / 365.0) * it.harga_standar * h).round();
        let c_act = if params.opt_direct_import { c_rek } else { c_eks };
        cost_cases.push(CostDecisionCase {
            kelompok: "1. Impor Langsung vs HQ01".to_string(),
            loc_id: loc.to_string(),
            item_id: "ITM-0046".to_string(),
            skenario: desc.to_string(),
            biaya_eksisting_rp: c_eks,
            biaya_rekomendasi_rp: c_rek,
            biaya_aktif_rp: c_act,
            penghematan_aktif_rp: c_eks - c_act,
            alasan_teknis: format!("LT turun {:.0}h → {:.0}h; potong double-handling HQ01", lt_h, lt_d),
        });
    }

    // 2. Air Freight vs Downtime (5 critical V cases)
    for (loc, iid, eqt, ln_reg, ln_air, qty, desc) in [
        ("BR04", "ITM-0009", "EQT01", "LN14", "LN26", 1.0, "Turbocharger DT-90 → Bintuni (Udara 4h vs Laut 24h)"),
        ("BR03", "ITM-0009", "EQT01", "LN13", "LN25", 1.0, "Turbocharger DT-90 → Sangatta (Udara 2h vs Laut 10h)"),
        ("BR04", "ITM-0138", "EQT03", "LN14", "LN26", 2.0, "Floating Seal EX-200 → Bintuni (Udara 4h vs Laut 24h)"),
        ("HQ01", "ITM-0067", "EQT01", "LN15", "LN22", 2.0, "CHRA Cartridge DT-90 Impor JP (6h vs 25h)"),
        ("HQ01", "ITM-0127", "EQT03", "LN18", "LN23", 1.0, "Piston & Shoe Kit EX-200 Impor EU (7h vs 39h)"),
    ] {
        let w_kg = qty * store.ds06[iid].berat_kg;
        let lr = &store.ds11[ln_reg];
        let la = &store.ds11[ln_air];
        let days_sav = (lr.transit_hari + lr.clearance_hari) - (la.transit_hari + la.clearance_hari);
        let dt_hr = store.ds02[eqt].biaya_downtime_jam;
        let c_eks = (lr.biaya_tetap + w_kg * lr.biaya_per_kg + days_sav * 12.0 * dt_hr).round();
        let c_rek = (la.biaya_tetap + w_kg * la.biaya_per_kg).round();
        let c_act = if params.opt_air_expedite { c_rek } else { c_eks };
        cost_cases.push(CostDecisionCase {
            kelompok: "2. Ekspedisi Udara vs Downtime".to_string(),
            loc_id: loc.to_string(),
            item_id: iid.to_string(),
            skenario: desc.to_string(),
            biaya_eksisting_rp: c_eks,
            biaya_rekomendasi_rp: c_rek,
            biaya_aktif_rp: c_act,
            penghematan_aktif_rp: c_eks - c_act,
            alasan_teknis: format!("Hindari {:.0} hari ({:.0} jam) downtime @ Rp {:.1} jt/jam", days_sav, days_sav * 12.0, dt_hr / 1e6),
        });
    }

    // 3. Consolidation & Tier 3 Discounts (DS14)
    let ban_d = discount_list.iter().find(|x| x.item_id == "ITM-0046").unwrap();
    let c_ban_act = if params.opt_consolidation { ban_d.tc_opt_rp.round() } else { ban_d.tc_t1_rp.round() };
    cost_cases.push(CostDecisionCase {
        kelompok: "3. Konsolidasi & Diskon DS14".to_string(),
        loc_id: "HQ01".to_string(),
        item_id: "ITM-0046".to_string(),
        skenario: "Kontrak Payung Ban OTR DT-90 (Tier 3 Diskon Kuantitas DS14)".to_string(),
        biaya_eksisting_rp: ban_d.tc_t1_rp.round(),
        biaya_rekomendasi_rp: ban_d.tc_opt_rp.round(),
        biaya_aktif_rp: c_ban_act,
        penghematan_aktif_rp: ban_d.tc_t1_rp.round() - c_ban_act,
        alasan_teknis: "Harga turun Rp 560 jt → Rp 522 jt/unit (Q >= 18 ban)".to_string(),
    });

    let oth_eks: f64 = discount_list.iter().filter(|x| x.item_id != "ITM-0046").map(|x| x.tc_t1_rp).sum::<f64>().round();
    let oth_rek: f64 = discount_list.iter().filter(|x| x.item_id != "ITM-0046").map(|x| x.tc_opt_rp).sum::<f64>().round();
    let oth_act = if params.opt_consolidation { oth_rek } else { oth_eks };
    cost_cases.push(CostDecisionCase {
        kelompok: "3. Konsolidasi & Diskon DS14".to_string(),
        loc_id: "HQ01".to_string(),
        item_id: "11-ITEM".to_string(),
        skenario: "Konsolidasi 11 Item Filter, GET, Bolt & Selang (Tier 3 DS14)".to_string(),
        biaya_eksisting_rp: oth_eks,
        biaya_rekomendasi_rp: oth_rek,
        biaya_aktif_rp: oth_act,
        penghematan_aktif_rp: oth_eks - oth_act,
        alasan_teknis: "Menembus kuota Diskon Tier 3 di SUP02, SUP03 & SUP04".to_string(),
    });

    // Location Cards (5 warehouses)
    let mut locations = Vec::new();
    for l in &store.ds01_list {
        let lid = &l.loc_id;
        let p_loc = &store.ds13[lid];
        let u26 = store.ds03.iter().filter(|u| &u.loc_id == lid && u.tgl_mulai.starts_with("2025") || (&u.loc_id == lid && u.tgl_mulai < "2027-01-01".to_string() && (u.tgl_selesai.is_empty() || u.tgl_selesai >= "2026-12-01".to_string()))).count();
        let u27 = store.ds03.iter().filter(|u| &u.loc_id == lid && (u.tgl_selesai.is_empty() || u.tgl_selesai >= "2027-06-01".to_string())).count();
        let biaya_inv: f64 = raw_policies.iter().filter(|p| &p.loc_id == lid).map(|p| p.total_biaya_persediaan_rp).sum();
        let keb_rp: f64 = raw_policies.iter().filter(|p| &p.loc_id == lid).map(|p| p.nilai_tahunan).sum();
        let rop_cnt = raw_policies.iter().filter(|p| &p.loc_id == lid && p.status_stok == "SEGERA PESAN").count();
        locations.push(LocationCard {
            loc_id: lid.clone(),
            nama_lokasi: l.nama_lokasi.clone(),
            tipe: l.tipe.clone(),
            provinsi: l.provinsi.clone(),
            akses: l.akses_logistik.clone(),
            kapasitas_m3: p_loc.kapasitas_m3,
            holding_rate: p_loc.holding_rate,
            unit_2026: u26,
            unit_2027: u27,
            nilai_stok_awal: stk_val_loc.get(lid).copied().unwrap_or(0.0),
            biaya_persediaan_2027: biaya_inv,
            nilai_kebutuhan_2027: keb_rp,
            item_kritis_rop: rop_cnt,
        });
    }

    let kpi_nilai_kebutuhan_2027 = raw_policies.iter().map(|x| x.nilai_tahunan).sum();
    let kpi_biaya_persediaan_2027 = raw_policies.iter().map(|x| x.total_biaya_persediaan_rp).sum();
    let kpi_nilai_safety_stock = raw_policies.iter().map(|x| x.nilai_ss_rp).sum();
    let kpi_biaya_eksisting_f5: f64 = cost_cases.iter().map(|x| x.biaya_eksisting_rp).sum();
    let kpi_biaya_simulasi_f5: f64 = cost_cases.iter().map(|x| x.biaya_aktif_rp).sum();
    let kpi_penghematan_f5 = kpi_biaya_eksisting_f5 - kpi_biaya_simulasi_f5;
    let kpi_item_rop_alert = raw_policies.iter().filter(|x| x.status_stok == "SEGERA PESAN").count();
    let kpi_past_due_count = mrp_items.iter().filter(|x| x.past_due_qty > 0.0).count();
    let kpi_hemat_diskon = discount_list.iter().map(|x| x.penghematan_rp).sum();

    let denom_bt = tot_bt_act.max(1.0);
    let datasets_meta = store
        .raw_tables
        .iter()
        .map(|t| DatasetMeta {
            code: t.code.clone(),
            title: t.title.clone(),
            row_count: t.rows.len(),
            col_count: t.headers.len(),
        })
        .collect();

    let wms_pillars = build_wms_pillars(store, &raw_policies, params);
    let (vsm_streams, wc_loads, lean_wastes) = build_vsm_and_lean(store, &raw_policies, &mrp_items, &cost_cases);
    let calendar_events = build_calendar_events(
        store,
        &raw_policies,
        &epq_list,
        &mrp_items,
        &children,
        &parents,
        &src_map,
    );

    DashboardPayload {
        data_dir: store.data_dir.clone(),
        params: params.clone(),
        kpi_nilai_kebutuhan_2027,
        kpi_biaya_persediaan_2027,
        kpi_nilai_safety_stock,
        kpi_penghematan_f5,
        kpi_biaya_eksisting_f5,
        kpi_biaya_simulasi_f5,
        kpi_item_rop_alert,
        kpi_past_due_count,
        kpi_wmape_ma3: tot_e_ma3 / denom_bt,
        kpi_wmape_ma6: tot_e_ma6 / denom_bt,
        kpi_wmape_ds15: tot_e_ds15 / denom_bt,
        kpi_wmape_ds16_m1: tot_e_m1 / denom_bt,
        kpi_wmape_ds16_m2: tot_e_m2 / denom_bt,
        kpi_hemat_diskon,
        locations,
        abc_ved_matrix,
        abc_ved_values,
        policies: raw_policies,
        epq_list,
        discount_list,
        forecasts,
        monthly_trends,
        fleet_units: store.ds03.clone(),
        work_centers: store.ds08_list.clone(),
        open_orders: store.ds19.clone(),
        mrp_items,
        mrp_weekly_wo,
        mrp_weekly_po,
        suppliers: store.ds10_list.clone(),
        lanes: store.ds11_list.clone(),
        cost_cases,
        wms_pillars,
        vsm_streams,
        wc_loads,
        lean_wastes,
        calendar_events,
        datasets_meta,
    }
}
