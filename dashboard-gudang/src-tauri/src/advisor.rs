use crate::analytics::*;
use crate::excel_loader::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolicyMethodOption {
    pub metode: String,
    pub layak: bool,
    pub direkomendasikan: bool,
    pub ukuran_lot_q: f64,
    pub harga_satuan_rp: f64,
    pub biaya_pesan_setup_rp: f64,
    pub biaya_simpan_rp: f64,
    pub biaya_beli_tahunan_rp: f64,
    pub total_biaya_tahunan_rp: f64,
    pub catatan_analisa: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RouteExpediteOption {
    pub loc_id: String,
    pub pola_pasok: String,
    pub lane_reguler: String,
    pub lt_reguler_hari: f64,
    pub ongkir_reguler_rp: f64,
    pub lane_udara: String,
    pub lt_udara_hari: Option<f64>,
    pub ongkir_udara_rp: Option<f64>,
    pub selisih_ongkir_udara_rp: Option<f64>,
    pub tarif_downtime_jam_rp: f64,
    pub breakeven_jam_downtime: Option<f64>,
    pub rekomendasi_rute: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BomNeighbor {
    pub item_id: String,
    pub nama_item: String,
    pub qty_per_induk: f64,
    pub satuan: String,
    pub make_buy: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Item360Payload {
    pub item: MasterItemRow,
    pub sistem_hierarki: Vec<String>,
    pub llc_label: String,
    pub is_shared: bool,
    // Smart Decision Advisor Verdict
    pub headline_metode_terbaik: String,
    pub headline_alasan: String,
    pub total_demand_2027: f64,
    pub method_comparisons: Vec<PolicyMethodOption>,
    pub route_comparisons: Vec<RouteExpediteOption>,
    // Cross-dataset details
    pub branch_policies: Vec<PolicyRow>,
    pub bom_parents: Vec<BomNeighbor>,
    pub bom_children: Vec<BomNeighbor>,
    pub routing_steps: Vec<RoutingRow>,
    pub history_labels: Vec<String>,
    pub history_actual_qty: Vec<f64>,
    pub forecast_2027_monthly: Vec<f64>,
    pub open_orders: Vec<OpenOrderRow>,
    pub mrp_detail: Option<MrpItemSummary>,
    // EOQ / EPQ Trade-Off Curve (Materi Slide 17)
    pub curve_mode_label: String,
    pub curve_opt_q: f64,
    pub curve_opt_cost_rp: f64,
    pub curve_frek_thn: f64,
    pub curve_siklus_hari: f64,
    pub curve_imax_qty: f64,
    pub curve_q: Vec<f64>,
    pub curve_order_rp: Vec<f64>,
    pub curve_hold_rp: Vec<f64>,
    pub curve_total_rp: Vec<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHit {
    pub category: String,
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub target_view: String,
    pub item_id: Option<String>,
    pub ds_code: Option<String>,
}

pub fn build_item_360(store: &DatasetStore, dash: &DashboardPayload, item_id: &str) -> Result<Item360Payload, String> {
    let it = store
        .ds06
        .get(item_id)
        .ok_or_else(|| format!("Item {} tidak ditemukan di DS06", item_id))?
        .clone();

    let (llc_map, _, parents_map) = compute_bom_llc(&store.ds07);
    let llc_label = llc_map
        .get(item_id)
        .map(|l| format!("LLC {}", l))
        .unwrap_or_else(|| "Non-BOM".to_string());
    let is_shared = parents_map.get(item_id).map(|v| v.len() > 1).unwrap_or(false);

    // Hierarchy info (DS05)
    let mut sistem_set = Vec::new();
    for h in &store.ds05 {
        if h.subsistem_id == item_id || h.komponen_id == item_id || h.subkomponen_id == item_id {
            let s = format!("{} — {}", h.eqt_id, h.sistem);
            if !sistem_set.contains(&s) {
                sistem_set.push(s);
            }
        }
    }

    // Branch policies for this item
    let branch_policies: Vec<PolicyRow> = dash
        .policies
        .iter()
        .filter(|p| p.item_id == item_id)
        .cloned()
        .collect();

    // BOM Parents & Children
    let bom_parents: Vec<BomNeighbor> = store
        .ds07
        .iter()
        .filter(|b| b.child_id == item_id)
        .map(|b| {
            let mk = store.ds06.get(&b.parent_id).map(|x| x.make_buy.clone()).unwrap_or_default();
            BomNeighbor {
                item_id: b.parent_id.clone(),
                nama_item: b.nama_induk.clone(),
                qty_per_induk: b.qty_per_induk,
                satuan: b.satuan_anak.clone(),
                make_buy: mk,
            }
        })
        .collect();

    let bom_children: Vec<BomNeighbor> = store
        .ds07
        .iter()
        .filter(|b| b.parent_id == item_id)
        .map(|b| {
            let mk = store.ds06.get(&b.child_id).map(|x| x.make_buy.clone()).unwrap_or_default();
            BomNeighbor {
                item_id: b.child_id.clone(),
                nama_item: b.nama_anak.clone(),
                qty_per_induk: b.qty_per_induk,
                satuan: b.satuan_anak.clone(),
                make_buy: mk,
            }
        })
        .collect();

    let routing_steps: Vec<RoutingRow> = store
        .ds09
        .iter()
        .filter(|r| r.item_id == item_id)
        .cloned()
        .collect();

    let mrp_detail = dash.mrp_items.iter().find(|m| m.item_id == item_id).cloned();

    // Compute consolidated 2027 annual demand (branch direct + BOM parent demand if subcomponent)
    let direct_d27: f64 = branch_policies.iter().map(|p| p.d_2027).sum();
    let mrp_d27 = mrp_detail.as_ref().map(|m| m.total_gr_26w * 2.0).unwrap_or(0.0);
    let total_demand_2027 = if direct_d27 > 0.0 { direct_d27 } else { mrp_d27.max(1.0) };

    // =========================================================================
    // SMART DECISION ADVISOR: Head-to-Head EOQ vs EPQ vs Discount Tiers vs MRP
    // =========================================================================
    let p_hq = &store.ds13["HQ01"];
    let h_rate = p_hq.holding_rate * dash.params.hold_mult;
    let s_order_hq = (p_hq.biaya_admin + p_hq.biaya_terima) * dash.params.order_mult;
    let c_std = it.harga_standar.max(1.0);

    let mut method_comparisons = Vec::new();

    // 1. EOQ Standar (Konsolidasi / Dasar)
    let s_for_eoq = if !it.wc_id.is_empty() {
        store.ds08.get(&it.wc_id).map(|w| w.biaya_setup_batch).unwrap_or(s_order_hq) * dash.params.order_mult
    } else {
        s_order_hq
    };
    let q_eoq = ((2.0 * total_demand_2027 * s_for_eoq) / (c_std * h_rate)).sqrt().ceil().max(1.0);
    let ord_eoq = (total_demand_2027 / q_eoq) * s_for_eoq;
    let hld_eoq = (q_eoq / 2.0) * c_std * h_rate;
    let buy_eoq = total_demand_2027 * c_std;
    let tc_eoq = buy_eoq + ord_eoq + hld_eoq;

    // 2. EPQ Check
    let has_epq = it.laju_produksi_hari > 0.0;
    let mut epq_tc_opt = f64::INFINITY;
    let mut q_epq_val = 0.0;
    if has_epq {
        let d_day = total_demand_2027 / p_hq.hari_kerja_thn;
        let p_day = it.laju_produksi_hari;
        let factor = (1.0 - d_day / p_day).max(0.05);
        let setup_s = store.ds08.get(&it.wc_id).map(|w| w.biaya_setup_batch).unwrap_or(750_000.0) * dash.params.order_mult;
        let q_epq = ((2.0 * total_demand_2027 * setup_s) / (c_std * h_rate * factor)).sqrt().ceil().max(1.0);
        let ord_epq = (total_demand_2027 / q_epq) * setup_s;
        let hld_epq = (q_epq / 2.0) * factor * c_std * h_rate;
        epq_tc_opt = buy_eoq + ord_epq + hld_epq;
        q_epq_val = q_epq;

        method_comparisons.push(PolicyMethodOption {
            metode: format!("EPQ ({})", it.wc_id),
            layak: true,
            direkomendasikan: true,
            ukuran_lot_q: q_epq,
            harga_satuan_rp: c_std,
            biaya_pesan_setup_rp: ord_epq,
            biaya_simpan_rp: hld_epq,
            biaya_beli_tahunan_rp: buy_eoq,
            total_biaya_tahunan_rp: epq_tc_opt,
            catatan_analisa: format!(
                "Produksi bertahap (P={:.0}/hr vs d={:.1}/hr), stok puncak -{:.1}%",
                p_day,
                d_day,
                (1.0 - factor) * 100.0
            ),
        });
    } else {
        method_comparisons.push(PolicyMethodOption {
            metode: "EPQ".to_string(),
            layak: false,
            direkomendasikan: false,
            ukuran_lot_q: 0.0,
            harga_satuan_rp: c_std,
            biaya_pesan_setup_rp: 0.0,
            biaya_simpan_rp: 0.0,
            biaya_beli_tahunan_rp: 0.0,
            total_biaya_tahunan_rp: 0.0,
            catatan_analisa: if it.make_buy == "Buy" {
                "Bukan produksi internal (beli 1 batch)".to_string()
            } else {
                "Jadwal berbasis Work Order MRP".to_string()
            },
        });
    }

    // 3. Discount Tiers Check (DS14)
    let mut item_tiers: Vec<&DiskonRow> = store.ds14.iter().filter(|d| d.item_id == item_id).collect();
    item_tiers.sort_by_key(|t| t.tingkat);
    let mut best_disc_tc = f64::INFINITY;
    let mut best_disc_tier = 0;
    let mut best_disc_q = 0.0;
    let mut t1_tc_val = 0.0;

    if !item_tiers.is_empty() {
        let mut tier_calcs = Vec::new();
        for t in &item_tiers {
            let pt = t.harga_satuan;
            let qe = ((2.0 * total_demand_2027 * s_order_hq) / (h_rate * pt)).sqrt().ceil().max(1.0);
            let qf = qe.max(t.qty_min.max(1.0));
            let feasible = t.qty_maks.map(|qm| qf <= qm).unwrap_or(true);
            let ord_c = (total_demand_2027 / qf) * s_order_hq;
            let hld_c = (qf / 2.0) * h_rate * pt;
            let buy_c = total_demand_2027 * pt;
            let tc = buy_c + ord_c + hld_c;
            if t.tingkat == 1 {
                t1_tc_val = tc;
            }
            if feasible && tc < best_disc_tc {
                best_disc_tc = tc;
                best_disc_tier = t.tingkat;
                best_disc_q = qf;
            }
            tier_calcs.push((t, feasible, qf, ord_c, hld_c, buy_c, tc));
        }
        for (t, feasible, qf, ord_c, hld_c, buy_c, tc) in tier_calcs {
            let is_win = feasible && t.tingkat == best_disc_tier;
            method_comparisons.push(PolicyMethodOption {
                metode: format!("Diskon Tier {} (Min {:.0})", t.tingkat, t.qty_min),
                layak: feasible,
                direkomendasikan: is_win,
                ukuran_lot_q: qf,
                harga_satuan_rp: t.harga_satuan,
                biaya_pesan_setup_rp: ord_c,
                biaya_simpan_rp: hld_c,
                biaya_beli_tahunan_rp: buy_c,
                total_biaya_tahunan_rp: tc,
                catatan_analisa: if is_win {
                    format!("Terhemat: -Rp {:.1} jt/thn vs Tier 1", (t1_tc_val - tc).max(0.0) / 1e6)
                } else if !feasible {
                    "Di atas batas maks tier".to_string()
                } else {
                    "Lebih mahal dari tier optimal".to_string()
                },
            });
        }
    }

    // Add EOQ Standard option row
    let eoq_recommended = !has_epq && item_tiers.is_empty() && bom_parents.is_empty();
    method_comparisons.push(PolicyMethodOption {
        metode: "EOQ Standar".to_string(),
        layak: true,
        direkomendasikan: eoq_recommended,
        ukuran_lot_q: q_eoq,
        harga_satuan_rp: c_std,
        biaya_pesan_setup_rp: ord_eoq,
        biaya_simpan_rp: hld_eoq,
        biaya_beli_tahunan_rp: buy_eoq,
        total_biaya_tahunan_rp: tc_eoq,
        catatan_analisa: if eoq_recommended {
            "Permintaan independen, beli putus tanpa tier diskon".to_string()
        } else if has_epq {
            format!("Abaikan laju produksi {} (lot {:.0} vs {:.0})", it.wc_id, q_eoq, q_epq_val)
        } else if !item_tiers.is_empty() {
            "Kalah hemat dari Diskon Tier DS14".to_string()
        } else {
            "Acuan batch; jadwal rilis ikut MRP induk".to_string()
        },
    });

    // 4. MRP Dependent Option
    if !bom_parents.is_empty() || it.make_buy == "Make" {
        let mrp_rec = !has_epq && item_tiers.is_empty() && (!bom_parents.is_empty() || it.make_buy == "Make");
        method_comparisons.push(PolicyMethodOption {
            metode: format!("MRP ({}{})", llc_label, if is_shared { " • Shared" } else { "" }),
            layak: true,
            direkomendasikan: mrp_rec,
            ukuran_lot_q: mrp_detail.as_ref().map(|m| m.total_por_26w).unwrap_or(0.0),
            harga_satuan_rp: c_std,
            biaya_pesan_setup_rp: 0.0,
            biaya_simpan_rp: 0.0,
            biaya_beli_tahunan_rp: buy_eoq,
            total_biaya_tahunan_rp: buy_eoq,
            catatan_analisa: if is_shared {
                format!("Shared ({} induk) — gabungkan rilis di {}", bom_parents.len(), llc_label)
            } else if !bom_parents.is_empty() {
                format!("Terikat jadwal induk {} di CRC", bom_parents[0].item_id)
            } else {
                "Work Order CRC ditarik dari kebutuhan cabang".to_string()
            },
        });
    }

    // Headline Verdict
    let (headline_metode_terbaik, headline_alasan) = if has_epq {
        (
            format!("EPQ • Lot {:.0} {} ({})", q_epq_val, it.satuan, it.wc_id),
            format!(
                "Produksi bertahap P={:.0}/hr • Biaya setup+simpan Rp {:.1} jt/thn",
                it.laju_produksi_hari,
                (epq_tc_opt - buy_eoq) / 1e6
            ),
        )
    } else if !item_tiers.is_empty() {
        (
            format!("Diskon Tier {} • Lot {:.0} {}", best_disc_tier, best_disc_q, it.satuan),
            format!(
                "Konsolidasi DS14 • Hemat Rp {:.1} jt/thn vs Tier 1",
                (t1_tc_val - best_disc_tc).max(0.0) / 1e6
            ),
        )
    } else if is_shared {
        (
            format!("MRP {} • Shared Component", llc_label),
            format!("Dipakai {} induk CRC — eksplosi tergabung di {}", bom_parents.len(), llc_label),
        )
    } else if !bom_parents.is_empty() {
        (
            format!("MRP {} • Subkomponen CRC", llc_label),
            format!(
                "Induk: {} • Rilis mundur LT {} minggu",
                bom_parents[0].item_id,
                mrp_detail.as_ref().map(|m| m.lt_minggu).unwrap_or(1)
            ),
        )
    } else if it.make_buy == "Make" {
        (
            "Work Order CRC + Safety Stock Cabang".to_string(),
            "Exchange Unit — cabang jaga SS/ROP, HQ01 rilis WO MRP".to_string(),
        )
    } else {
        (
            format!("EOQ • Lot {:.0} {} + ROP", q_eoq, it.satuan),
            "Permintaan independen, tanpa diskon DS14 — kendali EOQ + SS per gudang".to_string(),
        )
    };

    // =========================================================================
    // ROUTE & AIR EXPEDITE BREAK-EVEN ANALYZER
    // =========================================================================
    let eqt_id = match it.dipakai_pada.as_str() {
        "BD-70" => "EQT02",
        "EX-200" => "EQT03",
        _ => "EQT01",
    };
    let dt_hr = store.ds02.get(eqt_id).map(|e| e.biaya_downtime_jam).unwrap_or(3_500_000.0);

    let mut route_comparisons = Vec::new();
    for sr in store.ds12.iter().filter(|s| s.item_id == item_id) {
        let mut lt_reg = 0.0;
        let mut cost_reg = 0.0;
        let mut reg_names = Vec::new();
        for lk in [&sr.lane_1, &sr.lane_2] {
            if !lk.is_empty() {
                if let Some(ln) = store.ds11.get(lk) {
                    reg_names.push(format!("{} ({})", lk, ln.moda));
                    lt_reg += ln.transit_hari + ln.clearance_hari;
                    cost_reg += ln.biaya_tetap + ln.biaya_per_kg * it.berat_kg;
                }
            }
        }
        let has_exp = !sr.lane_exp_1.is_empty() || !sr.lane_exp_2.is_empty();
        let (lt_air, cost_air, selisih, be_hrs, air_lbl, rek_rute) = if has_exp {
            let mut lta = 0.0;
            let mut ca = 0.0;
            let mut anames = Vec::new();
            for (lk_exp, lk_fallback) in [(&sr.lane_exp_1, &sr.lane_1), (&sr.lane_exp_2, &sr.lane_2)] {
                let chosen = if !lk_exp.is_empty() { lk_exp } else { lk_fallback };
                if !chosen.is_empty() {
                    if let Some(ln) = store.ds11.get(chosen) {
                        anames.push(chosen.clone());
                        lta += ln.transit_hari + ln.clearance_hari;
                        ca += ln.biaya_tetap + ln.biaya_per_kg * it.berat_kg;
                    }
                }
            }
            let diff = ca - cost_reg;
            let be = (diff / dt_hr).max(0.0);
            let rek = if it.berat_kg > 2000.0 {
                format!("Reguler/Laut ({:.0} kg); udara jika stop > {:.1} jam", it.berat_kg, be)
            } else if be <= 6.0 {
                format!("Udara saat darurat (impas {:.1} jam, -{:.0} hr)", be, (lt_reg - lta).max(0.0))
            } else {
                format!("Udara jika potensi downtime > {:.1} jam", be)
            };
            (Some(lta), Some(ca), Some(diff), Some(be), anames.join("+"), rek)
        } else {
            let rek = if sr.lane_1 == "LN20" || sr.lane_1 == "LN21" || sr.lane_1 == "LN16" {
                "Impor langsung regional (tanpa transit HQ01)".to_string()
            } else {
                "Reguler terjadwal — jaga Safety Stock".to_string()
            };
            (None, None, None, None, "-".to_string(), rek)
        };

        route_comparisons.push(RouteExpediteOption {
            loc_id: sr.loc_tujuan.clone(),
            pola_pasok: sr.pola_pasok.clone(),
            lane_reguler: reg_names.join(" + "),
            lt_reguler_hari: lt_reg,
            ongkir_reguler_rp: cost_reg,
            lane_udara: air_lbl,
            lt_udara_hari: lt_air,
            ongkir_udara_rp: cost_air,
            selisih_ongkir_udara_rp: selisih,
            tarif_downtime_jam_rp: dt_hr,
            breakeven_jam_downtime: be_hrs,
            rekomendasi_rute: rek_rute,
        });
    }

    // Monthly actuals 2025-2026 (24 months aggregated across branches) + 2027 forecast (12 months)
    let mut months_24 = Vec::new();
    for y in [2025, 2026] {
        for m in 1..=12 {
            months_24.push(format!("{}-{:02}", y, m));
        }
    }
    let idx_map: HashMap<String, usize> = months_24.iter().enumerate().map(|(i, p)| (p.clone(), i)).collect();
    let mut hist_qty = vec![0.0; 24];
    for r in store.ds17.iter().filter(|x| x.item_id == item_id) {
        if let Some(&idx) = idx_map.get(&r.periode) {
            hist_qty[idx] += r.qty;
        }
    }
    let fc_monthly_avg = direct_d27 / 12.0;
    let forecast_2027_monthly = vec![(fc_monthly_avg * 10.0).round() / 10.0; 12];

    let open_orders: Vec<OpenOrderRow> = store
        .ds19
        .iter()
        .filter(|o| o.item_id == item_id)
        .cloned()
        .collect();

    // Generate Slide-17 Trade-Off Curve points around Q* (21 points from 0.25*Q* to 2.25*Q*)
    let (curve_mode_label, opt_q_ref, factor_ref, s_ref) = if has_epq {
        let d_day = total_demand_2027 / p_hq.hari_kerja_thn.max(1.0);
        let fac = (1.0 - d_day / it.laju_produksi_hari.max(1.0)).max(0.05);
        let ss_wc = store.ds08.get(&it.wc_id).map(|w| w.biaya_setup_batch).unwrap_or(750_000.0) * dash.params.order_mult;
        ("Kurva EPQ (Setup vs Simpan)".to_string(), q_epq_val.max(1.0), fac, ss_wc)
    } else {
        ("Kurva EOQ (Pesan vs Simpan)".to_string(), q_eoq.max(1.0), 1.0, s_for_eoq)
    };
    let mut curve_q = Vec::new();
    let mut curve_order_rp = Vec::new();
    let mut curve_hold_rp = Vec::new();
    let mut curve_total_rp = Vec::new();
    for step in 0..=20 {
        let mult = 0.25 + (step as f64) * 0.10;
        let qv = (opt_q_ref * mult).max(1.0).round();
        if curve_q.last().copied() == Some(qv) {
            continue;
        }
        let oc = (total_demand_2027 / qv) * s_ref;
        let hc = (qv / 2.0) * factor_ref * c_std * h_rate;
        curve_q.push(qv);
        curve_order_rp.push(oc.round());
        curve_hold_rp.push(hc.round());
        curve_total_rp.push((oc + hc).round());
    }
    let curve_opt_cost_rp = ((total_demand_2027 / opt_q_ref) * s_ref + (opt_q_ref / 2.0) * factor_ref * c_std * h_rate).round();
    let d_day_curve = total_demand_2027 / (if has_epq { p_hq.hari_kerja_thn } else { 360.0 }).max(1.0);
    let curve_frek_thn = (total_demand_2027 / opt_q_ref * 10.0).round() / 10.0;
    let curve_siklus_hari = if d_day_curve > 0.0 { (opt_q_ref / d_day_curve * 10.0).round() / 10.0 } else { 0.0 };
    let curve_imax_qty = (opt_q_ref * factor_ref * 10.0).round() / 10.0;

    Ok(Item360Payload {
        item: it,
        sistem_hierarki: sistem_set,
        llc_label,
        is_shared,
        headline_metode_terbaik,
        headline_alasan,
        total_demand_2027,
        method_comparisons,
        route_comparisons,
        branch_policies,
        bom_parents,
        bom_children,
        routing_steps,
        history_labels: months_24,
        history_actual_qty: hist_qty,
        forecast_2027_monthly,
        open_orders,
        mrp_detail,
        curve_mode_label,
        curve_opt_q: opt_q_ref,
        curve_opt_cost_rp,
        curve_frek_thn,
        curve_siklus_hari,
        curve_imax_qty,
        curve_q,
        curve_order_rp,
        curve_hold_rp,
        curve_total_rp,
    })
}

pub fn search_across_datasets(store: &DatasetStore, query: &str) -> Vec<SearchHit> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return Vec::new();
    }
    let mut hits = Vec::new();

    // 1. Items (DS06)
    for it in &store.ds06_list {
        if it.item_id.to_lowercase().contains(&q)
            || it.nama_item.to_lowercase().contains(&q)
            || it.part_number.to_lowercase().contains(&q)
            || it.kategori.to_lowercase().contains(&q)
        {
            hits.push(SearchHit {
                category: "Suku Cadang (DS06)".to_string(),
                id: it.item_id.clone(),
                title: format!("{} — {}", it.item_id, it.nama_item),
                subtitle: format!("PN: {} • {} • {} • VED: {} • Rp {:.0}", it.part_number, it.kategori, it.make_buy, it.kritikalitas_ved, it.harga_standar),
                target_view: "drawer_item".to_string(),
                item_id: Some(it.item_id.clone()),
                ds_code: None,
            });
        }
    }

    // 2. Stock Bins (DS18)
    for s in &store.ds18 {
        if s.lokasi_bin.to_lowercase().contains(&q) || s.stk_id.to_lowercase().contains(&q) {
            let nm = store.ds06.get(&s.item_id).map(|x| x.nama_item.as_str()).unwrap_or("");
            hits.push(SearchHit {
                category: "Lokasi Rak / Bin (DS18)".to_string(),
                id: s.lokasi_bin.clone(),
                title: format!("Bin {} ({}) — {}", s.lokasi_bin, s.loc_id, nm),
                subtitle: format!("{} • Stok Awal: {:.0} unit", s.item_id, s.qty_on_hand),
                target_view: "drawer_item".to_string(),
                item_id: Some(s.item_id.clone()),
                ds_code: None,
            });
        }
    }

    // 3. Locations (DS01)
    for l in &store.ds01_list {
        if l.loc_id.to_lowercase().contains(&q) || l.nama_lokasi.to_lowercase().contains(&q) || l.provinsi.to_lowercase().contains(&q) {
            hits.push(SearchHit {
                category: "Lokasi Gudang (DS01)".to_string(),
                id: l.loc_id.clone(),
                title: format!("{} — {}", l.loc_id, l.nama_lokasi),
                subtitle: format!("{} • Akses: {}", l.provinsi, l.akses_logistik),
                target_view: "tower".to_string(),
                item_id: None,
                ds_code: None,
            });
        }
    }

    // 4. Fleet Units (DS03)
    for u in &store.ds03 {
        if u.nomor_lambung.to_lowercase().contains(&q) || u.unit_id.to_lowercase().contains(&q) {
            hits.push(SearchHit {
                category: "Unit Alat Berat (DS03)".to_string(),
                id: u.nomor_lambung.clone(),
                title: format!("{} ({}) — Cabang {}", u.nomor_lambung, u.eqt_id, u.loc_id),
                subtitle: format!("Tahun {} • HM Awal: {:.0} • Status: {}", u.tahun_buat, u.hm_awal, u.status),
                target_view: "fleet".to_string(),
                item_id: None,
                ds_code: None,
            });
        }
    }

    // 5. Open Orders (DS19)
    for o in &store.ds19 {
        if o.order_id.to_lowercase().contains(&q) || o.status.to_lowercase().contains(&q) {
            hits.push(SearchHit {
                category: "Pesanan Terbuka (DS19)".to_string(),
                id: o.order_id.clone(),
                title: format!("{} ({}) → {} • {}", o.order_id, o.jenis_order, o.loc_tujuan, o.nama_item),
                subtitle: format!("Qty: {:.0} • ETA: {} • {}", o.qty, o.tgl_eta, o.status),
                target_view: "drawer_item".to_string(),
                item_id: Some(o.item_id.clone()),
                ds_code: None,
            });
        }
    }

    // 6. Suppliers (DS10) & Lanes (DS11)
    for sup in &store.ds10_list {
        if sup.supplier_id.to_lowercase().contains(&q) || sup.nama_supplier.to_lowercase().contains(&q) || sup.negara.to_lowercase().contains(&q) {
            hits.push(SearchHit {
                category: "Supplier (DS10)".to_string(),
                id: sup.supplier_id.clone(),
                title: format!("{} — {} ({})", sup.supplier_id, sup.nama_supplier, sup.negara),
                subtitle: format!("{} • {} • Incoterm: {}", sup.lokal_impor, sup.kategori_produk, sup.incoterm),
                target_view: "logistics".to_string(),
                item_id: None,
                ds_code: None,
            });
        }
    }

    // 7. Datasets (DS00-DS19)
    for t in &store.raw_tables {
        if t.code.to_lowercase().contains(&q) || t.title.to_lowercase().contains(&q) {
            hits.push(SearchHit {
                category: "Tabel Dataset".to_string(),
                id: t.code.clone(),
                title: t.title.clone(),
                subtitle: format!("{} baris × {} kolom ({})", t.rows.len(), t.headers.len(), t.file_name),
                target_view: "explorer".to_string(),
                item_id: None,
                ds_code: Some(t.code.clone()),
            });
        }
    }

    hits.truncate(35);
    hits
}
