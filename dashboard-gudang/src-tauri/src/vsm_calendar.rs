use crate::analytics::*;
use crate::excel_loader::*;
use chrono::{Datelike, Duration, NaiveDate};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WmsPillarCard {
    pub step: String,
    pub title: String,
    pub main_metric: String,
    pub sub_metric: String,
    pub tone: String, // "navy" | "green" | "gold" | "red"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VsmStreamRow {
    pub stream_name: String,
    pub item_id: String,
    pub cur_label: String,
    pub cur_va_hari: f64,
    pub cur_nva_hari: f64,
    pub cur_total_hari: f64,
    pub cur_pce_pct: f64,
    pub fut_label: String,
    pub fut_va_hari: f64,
    pub fut_nva_hari: f64,
    pub fut_total_hari: f64,
    pub fut_pce_pct: f64,
    pub hemat_hari: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkCenterLoadRow {
    pub wc_id: String,
    pub nama_wc: String,
    pub loc_id: String,
    pub demand_unit_thn: f64,
    pub jam_tersedia_thn: f64,
    pub jam_dibutuhkan_thn: f64,
    pub cycle_jam_per_unit: f64,
    pub takt_jam_per_unit: f64,
    pub utilisasi_pct: f64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LeanWasteItem {
    pub waste_type: String,
    pub metric: String,
    pub detail: String,
    pub kaizen_action: String,
    pub tone: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BomComponentScheduleNode {
    pub level: usize, // 1 or 2
    pub item_id: String,
    pub nama_item: String,
    pub qty_per_parent: f64,
    pub qty_needed: f64,
    pub satuan: String,
    pub make_buy: String,
    pub sumber: String,
    pub lt_hari: f64,
    pub is_shared: bool,
    pub order_date_iso: String,
    pub order_date_label: String,
    pub ready_date_label: String,
    pub status_badge: String,
    pub status_tone: String, // "ok" | "warn" | "danger" | "primary"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalendarOrderEvent {
    pub date_iso: String, // "2027-01-18"
    pub month: u32,       // 1..=6
    pub day: u32,         // 1..=31
    pub event_type: String, // "WO_CRC" | "PO_BUY" | "EPQ_WC05" | "PAST_DUE" | "ETA_DS19" | "ROP_CABANG"
    pub badge_label: String,
    pub tone: String, // "warn" | "primary" | "ok" | "danger"
    pub loc_id: String,
    pub item_id: String,
    pub nama_item: String,
    pub qty: f64,
    pub satuan: String,
    pub sumber: String,
    pub lt_hari: f64,
    pub eta_label: String,
    pub nilai_rp: f64,
    pub catatan: String,
    pub parent_context: Option<String>,
    pub bom_schedule: Vec<BomComponentScheduleNode>,
}

fn fmt_date_id(d: NaiveDate) -> String {
    let m = match d.month() {
        1 => "Jan",
        2 => "Feb",
        3 => "Mar",
        4 => "Apr",
        5 => "Mei",
        6 => "Jun",
        7 => "Jul",
        8 => "Agu",
        9 => "Sep",
        10 => "Okt",
        11 => "Nov",
        _ => "Des",
    };
    format!("{:02} {} {}", d.day(), m, d.year())
}

pub fn build_wms_pillars(
    store: &DatasetStore,
    policies: &[PolicyRow],
    params: &SimParams,
) -> Vec<WmsPillarCard> {
    let open_cnt = store.ds19.len();
    let po_cnt = store.ds19.iter().filter(|o| o.jenis_order == "PO").count();
    let wo_cnt = store.ds19.iter().filter(|o| o.jenis_order == "WO").count();
    let to_cnt = store.ds19.iter().filter(|o| o.jenis_order == "TO").count();

    let tot_cap_m3: f64 = store.ds13.values().map(|p| p.kapasitas_m3).sum();
    let bin_cnt = store.ds18.len();
    let sku_cnt = store.ds06_list.len();

    let safe_cnt = policies.iter().filter(|p| p.status_stok == "AMAN").count();
    let rop_cnt = policies.len().saturating_sub(safe_cnt);

    let air_cnt = store.ds11_list.iter().filter(|l| l.moda.to_lowercase().contains("udara")).count();

    vec![
        WmsPillarCard {
            step: "01 · Inbound WMS".into(),
            title: format!("{} Open Order ({} PO · {} WO · {} TO)", open_cnt, po_cnt, wo_cnt, to_cnt),
            main_metric: format!("{} Order Aktif", open_cnt),
            sub_metric: "QC & Terima 1–3 hari kerja (DS13 · DS19)".into(),
            tone: "navy".into(),
        },
        WmsPillarCard {
            step: "02 · Slotting & Bin".into(),
            title: format!("{} SKU · {} Lokasi Bin Aktif", sku_cnt, bin_cnt),
            main_metric: format!("{:.0} m³ Kapasitas", tot_cap_m3),
            sub_metric: "Penempatan berbasis matriks ABC × VED (DS18)".into(),
            tone: "green".into(),
        },
        WmsPillarCard {
            step: "03 · Fulfillment".into(),
            title: format!("{} Aman · {} Perlu Reorder (≤ ROP)", safe_cnt, rop_cnt),
            main_metric: format!("SL {:.0}/{:.0}/{:.0}%", params.sl_v * 100.0, params.sl_e * 100.0, params.sl_d * 100.0),
            sub_metric: "Target akurasi stok WMS 99,9% & FIFO".into(),
            tone: "gold".into(),
        },
        WmsPillarCard {
            step: "04 · Outbound".into(),
            title: format!("{} Rute ({} Kargo Udara Darurat)", store.ds11_list.len(), air_cnt),
            main_metric: if params.opt_direct_import { "Direct + Air Aktif".into() } else { "Via Pusat HQ01".into() },
            sub_metric: "Impor langsung LN20/21 & ekspedisi LN22–26".into(),
            tone: "red".into(),
        },
    ]
}

pub fn build_vsm_and_lean(
    store: &DatasetStore,
    policies: &[PolicyRow],
    mrp_items: &[MrpItemSummary],
    cost_cases: &[CostDecisionCase],
) -> (Vec<VsmStreamRow>, Vec<WorkCenterLoadRow>, Vec<LeanWasteItem>) {
    let mut streams = Vec::new();

    // 1 & 2: Direct Import Ban OTR (BR03 & BR04)
    if let Some(it_ban) = store.ds06.get("ITM-0046") {
        let va_ban = it_ban.lt_pemasok_hari * 0.15 + 1.0; // supplier final prep + inspection VA
        for (loc, ln_dir, ln_leg2, city) in [("BR03", "LN20", "LN13", "Sangatta"), ("BR04", "LN21", "LN14", "Bintuni")] {
            let ld = &store.ds11[ln_dir];
            let l1 = &store.ds11["LN19"];
            let l2 = &store.ds11[ln_leg2];
            let wh_loc = store.ds13[loc].waktu_proses_gudang;
            let wh_hq = store.ds13["HQ01"].waktu_proses_gudang;

            let cur_nva = l1.transit_hari + l1.clearance_hari + wh_hq + l2.transit_hari + l2.clearance_hari + wh_loc;
            let fut_nva = ld.transit_hari + ld.clearance_hari + wh_loc;
            let cur_tot = va_ban + cur_nva;
            let fut_tot = va_ban + fut_nva;

            streams.push(VsmStreamRow {
                stream_name: format!("Aliran Pasok Ban OTR DT-90 → {} ({})", city, loc),
                item_id: "ITM-0046".into(),
                cur_label: format!("Via HQ01 (LN19+{})", ln_leg2),
                cur_va_hari: (va_ban * 10.0).round() / 10.0,
                cur_nva_hari: (cur_nva * 10.0).round() / 10.0,
                cur_total_hari: (cur_tot * 10.0).round() / 10.0,
                cur_pce_pct: (va_ban / cur_tot) * 100.0,
                fut_label: format!("Direct Import ({})", ln_dir),
                fut_va_hari: (va_ban * 10.0).round() / 10.0,
                fut_nva_hari: (fut_nva * 10.0).round() / 10.0,
                fut_total_hari: (fut_tot * 10.0).round() / 10.0,
                fut_pce_pct: (va_ban / fut_tot) * 100.0,
                hemat_hari: ((cur_tot - fut_tot) * 10.0).round() / 10.0,
            });
        }
    }

    // 3: Emergency Vital Turbocharger to Bintuni (Sea LN14 vs Air LN26)
    {
        let lr = &store.ds11["LN14"];
        let la = &store.ds11["LN26"];
        let va = 1.0; // QC + Pasang ke Unit DT-90
        let cur_nva = lr.transit_hari + lr.clearance_hari + store.ds13["BR04"].waktu_proses_gudang;
        let fut_nva = la.transit_hari + la.clearance_hari + 0.5;
        let cur_tot = va + cur_nva;
        let fut_tot = va + fut_nva;
        streams.push(VsmStreamRow {
            stream_name: "Darurat Komponen Vital Turbocharger → Bintuni (BR04)".into(),
            item_id: "ITM-0009".into(),
            cur_label: "Reguler Laut (LN14)".into(),
            cur_va_hari: va,
            cur_nva_hari: cur_nva,
            cur_total_hari: cur_tot,
            cur_pce_pct: (va / cur_tot) * 100.0,
            fut_label: "Ekspedisi Udara (LN26)".into(),
            fut_va_hari: va,
            fut_nva_hari: fut_nva,
            fut_total_hari: fut_tot,
            fut_pce_pct: (va / fut_tot) * 100.0,
            hemat_hari: cur_tot - fut_tot,
        });
    }

    // 4: CRC Rebuild Value Streams from DS09 (VA durasi_jam vs NVA antrian_hari + gudang)
    let mut rtg_by_item: HashMap<String, Vec<&RoutingRow>> = HashMap::new();
    for r in &store.ds09 {
        rtg_by_item.entry(r.item_id.clone()).or_default().push(r);
    }
    for iid in ["ITM-0001", "ITM-0068"] {
        if let (Some(it), Some(steps)) = (store.ds06.get(iid), rtg_by_item.get(iid)) {
            let mut va_days = 0.0;
            let mut q_days = 0.0;
            for st in steps {
                let hrs_per_day = store.ds08.get(&st.wc_id).map(|w| w.jam_per_hari).unwrap_or(8.0).max(1.0);
                va_days += st.durasi_jam / hrs_per_day;
                q_days += st.antrian_hari;
            }
            let cur_nva = q_days + store.ds13["HQ01"].waktu_proses_gudang;
            let fut_nva = (q_days * 0.55) + 1.0; // Single-piece / pull scheduling Kaizen
            let cur_tot = va_days + cur_nva;
            let fut_tot = va_days + fut_nva;
            streams.push(VsmStreamRow {
                stream_name: format!("Perakitan Ulang CRC · {} ({})", it.nama_item, iid),
                item_id: iid.to_string(),
                cur_label: "Batch Antrian Saat Ini".into(),
                cur_va_hari: (va_days * 100.0).round() / 100.0,
                cur_nva_hari: (cur_nva * 100.0).round() / 100.0,
                cur_total_hari: (cur_tot * 100.0).round() / 100.0,
                cur_pce_pct: (va_days / cur_tot.max(0.01)) * 100.0,
                fut_label: "Future Pull / SMED".into(),
                fut_va_hari: (va_days * 100.0).round() / 100.0,
                fut_nva_hari: (fut_nva * 100.0).round() / 100.0,
                fut_total_hari: (fut_tot * 100.0).round() / 100.0,
                fut_pce_pct: (va_days / fut_tot.max(0.01)) * 100.0,
                hemat_hari: ((cur_tot - fut_tot) * 10.0).round() / 10.0,
            });
        }
    }

    // Work Center Takt Time vs Cycle Time (DS08 × DS09 × Annual MRP Demand)
    let mrp_ann_demand: HashMap<String, f64> = mrp_items
        .iter()
        .map(|m| (m.item_id.clone(), (m.total_gr_26w * 2.0).max(1.0)))
        .collect();

    let mut wc_loads = Vec::new();
    for wc in &store.ds08_list {
        let hari_kerja = store.ds13.get(&wc.loc_id).map(|p| p.hari_kerja_thn).unwrap_or(300.0);
        let avail_hrs = hari_kerja * wc.jam_per_hari * (wc.jumlah_stasiun as f64);

        let mut req_hrs = 0.0;
        let mut tot_units = 0.0;
        for r in store.ds09.iter().filter(|x| x.wc_id == wc.wc_id) {
            let d_yr = mrp_ann_demand
                .get(&r.item_id)
                .copied()
                .unwrap_or_else(|| {
                    policies
                        .iter()
                        .filter(|p| p.item_id == r.item_id)
                        .map(|p| p.d_2027)
                        .sum::<f64>()
                });
            req_hrs += d_yr * r.durasi_jam;
            tot_units += d_yr;
        }

        // For WC05 Hose Shop (if not in DS09 routing, derive from laju_produksi_hari)
        if req_hrs == 0.0 && wc.wc_id == "WC05" {
            for iid in ["ITM-0014", "ITM-0026", "ITM-0035"] {
                if let Some(it) = store.ds06.get(iid) {
                    let d_yr: f64 = policies.iter().filter(|p| p.item_id == iid).map(|p| p.d_2027).sum();
                    if it.laju_produksi_hari > 0.0 {
                        req_hrs += (d_yr / it.laju_produksi_hari) * wc.jam_per_hari;
                        tot_units += d_yr;
                    }
                }
            }
        }

        // Branch workshop WCs (WC06..WC09): estimate preventive/exchange service hours from fleet count
        if req_hrs == 0.0 && wc.loc_id != "HQ01" {
            let br_demand: f64 = policies
                .iter()
                .filter(|p| p.loc_id == wc.loc_id && p.pola_pasok == "CRC HQ01")
                .map(|p| p.d_2027)
                .sum();
            tot_units = br_demand.max(12.0);
            req_hrs = tot_units * 8.5;
        }

        let units_eff = tot_units.max(1.0);
        let cycle_jam = req_hrs / units_eff;
        let takt_jam = avail_hrs / units_eff;
        let util = (req_hrs / avail_hrs.max(1.0)) * 100.0;
        let status = if util >= 85.0 {
            "Mendekati Takt (Padat)"
        } else if util >= 55.0 {
            "Seimbang"
        } else {
            "Kapasitas Lega"
        };

        wc_loads.push(WorkCenterLoadRow {
            wc_id: wc.wc_id.clone(),
            nama_wc: wc.nama_wc.clone(),
            loc_id: wc.loc_id.clone(),
            demand_unit_thn: units_eff.round(),
            jam_tersedia_thn: avail_hrs.round(),
            jam_dibutuhkan_thn: req_hrs.round(),
            cycle_jam_per_unit: (cycle_jam * 100.0).round() / 100.0,
            takt_jam_per_unit: (takt_jam * 100.0).round() / 100.0,
            utilisasi_pct: (util * 10.0).round() / 10.0,
            status: status.into(),
        });
    }

    // Lean 8 Wastes Summary quantified from live numbers
    let pd_cnt = mrp_items.iter().filter(|m| m.past_due_qty > 0.0).count();
    let sav_import: f64 = cost_cases
        .iter()
        .filter(|c| c.kelompok.starts_with("1."))
        .map(|c| c.biaya_eksisting_rp - c.biaya_rekomendasi_rp)
        .sum();
    let avg_q_days: f64 = if store.ds09.is_empty() {
        0.0
    } else {
        store.ds09.iter().map(|r| r.antrian_hari).sum::<f64>() / (store.ds09.len() as f64)
    };
    let br02_over = policies
        .iter()
        .filter(|p| p.loc_id == "BR02" && p.stok_awal > p.rop_qty * 1.5)
        .count();

    let wastes = vec![
        LeanWasteItem {
            waste_type: "Waiting (Menunggu)".into(),
            metric: format!("{} Past Due · Antre rata-rata {:.1} hr", pd_cnt, avg_q_days),
            detail: "Komponen terlambat rilis & antrian antar-stasiun perakitan CRC (DS09)".into(),
            kaizen_action: "Rilis mundur MRP otomatis + SOP ekspedisi udara komponen Vital".into(),
            tone: "danger".into(),
        },
        LeanWasteItem {
            waste_type: "Transportation (Transportasi Berlebih)".into(),
            metric: format!("Potensi hemat Rp {:.2} M/thn", sav_import / 1e9),
            detail: "Ban OTR impor memutar ke Cikarang HQ01 sebelum dikirim ke Kaltim & Papua".into(),
            kaizen_action: "Impor langsung pelabuhan regional Balikpapan (LN20) & Sorong (LN21)".into(),
            tone: "warn".into(),
        },
        LeanWasteItem {
            waste_type: "Inventory (Persediaan Berlebih / Salah Lokasi)".into(),
            metric: format!("{} SKU berlebih di BR02 Lahat", br02_over),
            detail: "Armada BR02 menyusut (18 → 16 unit) sementara BR03 Sangatta ekspansi (43 → 50)".into(),
            kaizen_action: "Realokasi stok antar-cabang mengikuti koreksi jam operasi DS04".into(),
            tone: "primary".into(),
        },
        LeanWasteItem {
            waste_type: "Overprocessing (Pemesanan Terpecah)".into(),
            metric: "12 Item DS14 tanpa kontrak payung".into(),
            detail: "Pembelian sendiri-sendiri di harga dasar Tier 1 memicu biaya admin & harga tinggi".into(),
            kaizen_action: "Konsolidasi PO tahunan di HQ01 untuk mengunci harga Diskon Tier 3".into(),
            tone: "ok".into(),
        },
    ];

    (streams, wc_loads, wastes)
}

pub fn build_calendar_events(
    store: &DatasetStore,
    policies: &[PolicyRow],
    epq_list: &[EpqComparison],
    mrp_items: &[MrpItemSummary],
    children: &HashMap<String, Vec<(String, f64)>>,
    parents: &HashMap<String, Vec<(String, f64)>>,
    src_map: &HashMap<(String, String), &SourcingRow>,
) -> Vec<CalendarOrderEvent> {
    let start_2027 = NaiveDate::from_ymd_opt(2027, 1, 1).unwrap();
    let end_h1 = NaiveDate::from_ymd_opt(2027, 6, 30).unwrap();

    // Helper: get HQ01 initial stock & item lead time in days
    let mut hq_stock: HashMap<String, f64> = HashMap::new();
    for s in store.ds18.iter().filter(|x| x.loc_id == "HQ01") {
        *hq_stock.entry(s.item_id.clone()).or_insert(0.0) += s.qty_on_hand;
    }

    let item_lt_and_src = |iid: &str| -> (f64, String) {
        let Some(it) = store.ds06.get(iid) else {
            return (7.0, "-".into());
        };
        if it.make_buy == "Make" {
            let wc = if it.wc_id.is_empty() { "CRC HQ01".into() } else { it.wc_id.clone() };
            (it.lt_rakit_hari.max(1.0), wc)
        } else {
            let (lt, _, _, _, _, sup, _) = calc_lt_and_freight(store, src_map, "HQ01", iid);
            let s = if sup == "-" || sup.is_empty() {
                if it.supplier_utama_id.is_empty() { "Supplier".into() } else { it.supplier_utama_id.clone() }
            } else {
                sup
            };
            (lt.max(1.0), s)
        }
    };

    // Build 2-level BOM schedule tree for any parent release on `parent_start_date` with `parent_qty`
    let build_bom_tree = |parent_id: &str, parent_qty: f64, parent_start: NaiveDate| -> Vec<BomComponentScheduleNode> {
        let mut nodes = Vec::new();
        let Some(lvl1) = children.get(parent_id) else {
            return nodes;
        };
        for (c1_id, q1_per) in lvl1 {
            let Some(it1) = store.ds06.get(c1_id) else { continue };
            let need1 = parent_qty * q1_per;
            let (lt1, src1) = item_lt_and_src(c1_id);
            let ord1_date = parent_start - Duration::days(lt1.round() as i64);
            let oh1 = hq_stock.get(c1_id).copied().unwrap_or(0.0);
            let shared1 = parents.get(c1_id).map(|v| v.len() > 1).unwrap_or(false);

            let (st1, tone1) = if oh1 >= need1 && parent_start.month() == 1 {
                (format!("Stok Cukup (OH {:.0})", oh1), "ok".to_string())
            } else if ord1_date < start_2027 {
                (format!("Pesan {} ⚠", fmt_date_id(ord1_date)), "danger".to_string())
            } else if it1.make_buy == "Make" {
                (format!("Mulai WO {}", fmt_date_id(ord1_date)), "warn".to_string())
            } else {
                (format!("Pesan PO {}", fmt_date_id(ord1_date)), "primary".to_string())
            };

            nodes.push(BomComponentScheduleNode {
                level: 1,
                item_id: c1_id.clone(),
                nama_item: it1.nama_item.clone(),
                qty_per_parent: *q1_per,
                qty_needed: need1,
                satuan: it1.satuan.clone(),
                make_buy: it1.make_buy.clone(),
                sumber: src1,
                lt_hari: lt1,
                is_shared: shared1,
                order_date_iso: ord1_date.format("%Y-%m-%d").to_string(),
                order_date_label: fmt_date_id(ord1_date),
                ready_date_label: fmt_date_id(parent_start),
                status_badge: st1,
                status_tone: tone1,
            });

            // Level 2 grandchildren (needed on ord1_date when Level 1 starts!)
            if let Some(lvl2) = children.get(c1_id) {
                for (c2_id, q2_per) in lvl2 {
                    let Some(it2) = store.ds06.get(c2_id) else { continue };
                    let need2 = need1 * q2_per;
                    let (lt2, src2) = item_lt_and_src(c2_id);
                    let ord2_date = ord1_date - Duration::days(lt2.round() as i64);
                    let oh2 = hq_stock.get(c2_id).copied().unwrap_or(0.0);
                    let shared2 = parents.get(c2_id).map(|v| v.len() > 1).unwrap_or(false);

                    let (st2, tone2) = if oh2 >= need2 && ord1_date.month() == 1 {
                        (format!("Stok Cukup (OH {:.0})", oh2), "ok".to_string())
                    } else if ord2_date < start_2027 {
                        (format!("Pesan {} ⚠", fmt_date_id(ord2_date)), "danger".to_string())
                    } else {
                        (format!("Pesan PO {}", fmt_date_id(ord2_date)), "primary".to_string())
                    };

                    nodes.push(BomComponentScheduleNode {
                        level: 2,
                        item_id: c2_id.clone(),
                        nama_item: it2.nama_item.clone(),
                        qty_per_parent: *q2_per,
                        qty_needed: need2,
                        satuan: it2.satuan.clone(),
                        make_buy: it2.make_buy.clone(),
                        sumber: src2,
                        lt_hari: lt2,
                        is_shared: shared2,
                        order_date_iso: ord2_date.format("%Y-%m-%d").to_string(),
                        order_date_label: fmt_date_id(ord2_date),
                        ready_date_label: fmt_date_id(ord1_date),
                        status_badge: st2,
                        status_tone: tone2,
                    });
                }
            }
        }
        nodes
    };

    let mut events = Vec::new();

    // 1. Past Due MRP Expedite Orders on First Working Monday (2027-01-04)
    let first_mon = NaiveDate::from_ymd_opt(2027, 1, 4).unwrap();
    for m in mrp_items.iter().filter(|x| x.past_due_qty > 0.0) {
        let Some(it) = store.ds06.get(&m.item_id) else { continue };
        let eta = first_mon + Duration::days((m.lt_hari * 0.4).ceil().max(2.0) as i64);
        let parent_ctx = parents.get(&m.item_id).and_then(|plist| {
            plist.first().and_then(|(pid, _)| {
                store.ds06.get(pid).map(|pit| format!("Dipakai induk {} ({})", pid, pit.nama_item))
            })
        });
        events.push(CalendarOrderEvent {
            date_iso: "2027-01-04".into(),
            month: 1,
            day: 4,
            event_type: "PAST_DUE".into(),
            badge_label: "Past Due Expedite".into(),
            tone: "danger".into(),
            loc_id: "HQ01".into(),
            item_id: m.item_id.clone(),
            nama_item: m.nama_item.clone(),
            qty: m.past_due_qty,
            satuan: it.satuan.clone(),
            sumber: m.wc_id.clone(),
            lt_hari: m.lt_hari,
            eta_label: fmt_date_id(eta),
            nilai_rp: m.past_due_qty * it.harga_standar,
            catatan: format!("{} · Rilis jatuh W≤0, percepat udara/lembur", m.llc_label),
            parent_context: parent_ctx,
            bom_schedule: build_bom_tree(&m.item_id, m.past_due_qty, first_mon),
        });
    }

    // 2. 26-Week MRP Planned Order Releases (WO Make & PO Buy)
    for m in mrp_items {
        let Some(it) = store.ds06.get(&m.item_id) else { continue };
        // Stagger day-of-week cleanly by LLC so calendar cells are well distributed:
        // LLC 0 Make -> Monday (+3 days from Fri Jan 1 = Jan 4), LLC 1 -> Wednesday (+5), LLC 2 -> Friday (+7)
        let dow_offset: i64 = match m.llc_label.as_str() {
            "LLC 0" => 3,
            "LLC 1" => 5,
            _ => 7,
        };
        for (w, &qty) in m.por.iter().enumerate() {
            if qty <= 0.0 {
                continue;
            }
            let rel_date = start_2027 + Duration::days(dow_offset + (w as i64) * 7);
            if rel_date < start_2027 || rel_date > end_h1 {
                continue;
            }
            let eta_date = rel_date + Duration::days(m.lt_hari.round() as i64);
            let is_make = m.make_buy == "Make";
            let parent_ctx = parents.get(&m.item_id).and_then(|plist| {
                if plist.len() > 1 {
                    Some(format!("Shared Component ★ · Dipakai {} induk rakitan CRC (siap {})", plist.len(), fmt_date_id(eta_date)))
                } else {
                    plist.first().and_then(|(pid, q_per)| {
                        store.ds06.get(pid).map(|pit| {
                            format!("Untuk merakit {} {} (×{} · mulai rakit {})", pid, pit.nama_item, q_per, fmt_date_id(eta_date))
                        })
                    })
                }
            });

            events.push(CalendarOrderEvent {
                date_iso: rel_date.format("%Y-%m-%d").to_string(),
                month: rel_date.month(),
                day: rel_date.day(),
                event_type: if is_make { "WO_CRC".into() } else { "PO_BUY".into() },
                badge_label: if is_make { "WO Rakit CRC".into() } else { "PO Komponen".into() },
                tone: if is_make { "warn".into() } else { "primary".into() },
                loc_id: "HQ01".into(),
                item_id: m.item_id.clone(),
                nama_item: m.nama_item.clone(),
                qty,
                satuan: it.satuan.clone(),
                sumber: m.wc_id.clone(),
                lt_hari: m.lt_hari,
                eta_label: fmt_date_id(eta_date),
                nilai_rp: qty * it.harga_standar,
                catatan: format!("{} · LT {:.0} hr · Selesai {}", m.llc_label, m.lt_hari, fmt_date_id(eta_date)),
                parent_context: parent_ctx,
                bom_schedule: build_bom_tree(&m.item_id, qty, rel_date),
            });
        }
    }

    // 3. EPQ Production Batches at WC05 Hose Shop (spaced by exact t_siklus_hari!)
    for (idx, epq) in epq_list.iter().enumerate() {
        let Some(it) = store.ds06.get(&epq.item_id) else { continue };
        let step_days = epq.t_siklus_hari.round().max(7.0) as i64;
        let mut cur = NaiveDate::from_ymd_opt(2027, 1, 5 + (idx as u32) * 2).unwrap();
        while cur <= end_h1 {
            let fin = cur + Duration::days(epq.t_produksi_hari.ceil().max(1.0) as i64);
            events.push(CalendarOrderEvent {
                date_iso: cur.format("%Y-%m-%d").to_string(),
                month: cur.month(),
                day: cur.day(),
                event_type: "EPQ_WC05".into(),
                badge_label: "Batch EPQ WC05".into(),
                tone: "ok".into(),
                loc_id: "HQ01".into(),
                item_id: epq.item_id.clone(),
                nama_item: epq.nama_item.clone(),
                qty: epq.epq_qty,
                satuan: it.satuan.clone(),
                sumber: "WC05 Hose Shop".into(),
                lt_hari: epq.t_produksi_hari,
                eta_label: fmt_date_id(fin),
                nilai_rp: epq.epq_qty * epq.unit_cost,
                catatan: format!(
                    "Produksi {:.1} hr · I_max {:.0} {} · Siklus {:.1} hr",
                    epq.t_produksi_hari, epq.max_inv_epq, it.satuan, epq.t_siklus_hari
                ),
                parent_context: None,
                bom_schedule: build_bom_tree(&epq.item_id, epq.epq_qty, cur),
            });
            cur += Duration::days(step_days);
        }
    }

    // 4. Open Orders ETA from DS19 (Inbound WMS arrivals!)
    for o in &store.ds19 {
        if let Ok(eta_d) = NaiveDate::parse_from_str(&o.tgl_eta, "%Y-%m-%d") {
            if eta_d >= start_2027 && eta_d <= end_h1 {
                let harga = store.ds06.get(&o.item_id).map(|x| x.harga_standar).unwrap_or(0.0);
                let sat = store.ds06.get(&o.item_id).map(|x| x.satuan.clone()).unwrap_or_else(|| "unit".into());
                events.push(CalendarOrderEvent {
                    date_iso: eta_d.format("%Y-%m-%d").to_string(),
                    month: eta_d.month(),
                    day: eta_d.day(),
                    event_type: "ETA_DS19".into(),
                    badge_label: format!("ETA {}", o.jenis_order),
                    tone: "ok".into(),
                    loc_id: o.loc_tujuan.clone(),
                    item_id: o.item_id.clone(),
                    nama_item: o.nama_item.clone(),
                    qty: o.qty,
                    satuan: sat,
                    sumber: o.order_id.clone(),
                    lt_hari: 0.0,
                    eta_label: fmt_date_id(eta_d),
                    nilai_rp: o.qty * harga,
                    catatan: format!("Inbound WMS {} · Status: {}", o.order_id, o.status),
                    parent_context: None,
                    bom_schedule: Vec::new(),
                });
            }
        }
    }

    // 5. Top Vital Branch Reorders (Stok <= ROP) & Periodic EOQ Cycles across BR01..BR04
    let mut top_branch_rop: Vec<&PolicyRow> = policies
        .iter()
        .filter(|p| p.status_stok == "SEGERA PESAN" && p.kritikalitas_ved == "V" && !p.has_epq)
        .collect();
    top_branch_rop.sort_by(|a, b| b.nilai_tahunan.partial_cmp(&a.nilai_tahunan).unwrap());
    for (i, p) in top_branch_rop.into_iter().take(24).enumerate() {
        let Some(it) = store.ds06.get(&p.item_id) else { continue };
        let step_d = p.siklus_pesan_hari.round().clamp(18.0, 95.0) as i64;
        let mut cur = NaiveDate::from_ymd_opt(2027, 1, 2 + ((i % 12) as u32)).unwrap();
        while cur <= end_h1 {
            let eta = cur + Duration::days(p.total_lt_hari.round() as i64);
            events.push(CalendarOrderEvent {
                date_iso: cur.format("%Y-%m-%d").to_string(),
                month: cur.month(),
                day: cur.day(),
                event_type: "ROP_CABANG".into(),
                badge_label: format!("ROP {}", p.loc_id),
                tone: "primary".into(),
                loc_id: p.loc_id.clone(),
                item_id: p.item_id.clone(),
                nama_item: p.nama_item.clone(),
                qty: p.eoq_qty.max(1.0),
                satuan: it.satuan.clone(),
                sumber: p.sumber_id.clone(),
                lt_hari: p.total_lt_hari,
                eta_label: fmt_date_id(eta),
                nilai_rp: p.eoq_qty.max(1.0) * p.landed_cost,
                catatan: format!(
                    "Stok {:.0} ≤ ROP {:.0} ({}) · Siklus {:.0} hr",
                    p.stok_awal, p.rop_qty, p.lokasi_bin, p.siklus_pesan_hari
                ),
                parent_context: None,
                bom_schedule: build_bom_tree(&p.item_id, p.eoq_qty.max(1.0), cur),
            });
            cur += Duration::days(step_d);
        }
    }

    events.sort_by(|a, b| {
        a.date_iso
            .cmp(&b.date_iso)
            .then_with(|| b.bom_schedule.len().cmp(&a.bom_schedule.len()))
            .then_with(|| b.nilai_rp.partial_cmp(&a.nilai_rp).unwrap_or(std::cmp::Ordering::Equal))
    });
    events
}
