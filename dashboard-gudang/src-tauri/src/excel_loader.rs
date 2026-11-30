use calamine::{open_workbook, Data, Reader, Xlsx};
use chrono::{Duration, NaiveDate};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RawTable {
    pub code: String,
    pub file_name: String,
    pub sheet_name: String,
    pub title: String,
    pub headers: Vec<String>,
    pub key_badges: Vec<String>, // e.g., "PK", "FK -> DS06", or ""
    pub rows: Vec<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LokasiRow {
    pub loc_id: String,
    pub nama_lokasi: String,
    pub tipe: String,
    pub kota_kab: String,
    pub provinsi: String,
    pub akses_logistik: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AlatRow {
    pub eqt_id: String,
    pub nama_alat: String,
    pub kelas: String,
    pub fungsi: String,
    pub biaya_downtime_jam: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UnitPlacementRow {
    pub asg_id: String,
    pub unit_id: String,
    pub nomor_lambung: String,
    pub eqt_id: String,
    pub loc_id: String,
    pub tgl_mulai: String,
    pub tgl_selesai: String,
    pub tahun_buat: i32,
    pub hm_awal: f64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JamOperasiRow {
    pub loc_id: String,
    pub eqt_id: String,
    pub periode: String,
    pub tahun: i32,
    pub bulan: usize,
    pub unit_aktif: f64,
    pub total_jam_rencana: f64,
    pub total_jam_aktual: f64,
    pub status_data: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HierarkiRow {
    pub hir_id: String,
    pub eqt_id: String,
    pub sistem: String,
    pub subsistem_id: String,
    pub komponen_id: String,
    pub subkomponen_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MasterItemRow {
    pub item_id: String,
    pub part_number: String,
    pub nama_item: String,
    pub level_bom: i32,
    pub level_nama: String,
    pub kategori: String,
    pub make_buy: String,
    pub wc_id: String,
    pub satuan: String,
    pub harga_beli: f64,
    pub biaya_konversi: f64,
    pub harga_standar: f64,
    pub berat_kg: f64,
    pub asal: String,
    pub supplier_utama_id: String,
    pub lt_pemasok_hari: f64,
    pub lt_rakit_hari: f64,
    pub laju_produksi_hari: f64, // 0 if None
    pub kritikalitas_ved: String,
    pub umur_simpan_bulan: f64,
    pub dipakai_pada: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BomRow {
    pub bom_id: String,
    pub parent_id: String,
    pub nama_induk: String,
    pub child_id: String,
    pub nama_anak: String,
    pub qty_per_induk: f64,
    pub satuan_anak: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkCenterRow {
    pub wc_id: String,
    pub nama_wc: String,
    pub loc_id: String,
    pub jenis_pekerjaan: String,
    pub jam_per_hari: f64,
    pub jumlah_stasiun: i32,
    pub biaya_setup_batch: f64,
    pub tarif_tk_jam: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoutingRow {
    pub rtg_id: String,
    pub item_id: String,
    pub tahap_proses: String,
    pub urutan: i32,
    pub operasi: String,
    pub wc_id: String,
    pub durasi_jam: f64,
    pub antrian_hari: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SupplierRow {
    pub supplier_id: String,
    pub nama_supplier: String,
    pub negara: String,
    pub kota: String,
    pub origin_node: String,
    pub lokal_impor: String,
    pub kategori_produk: String,
    pub variasi_lt_hari: f64,
    pub incoterm: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaneRow {
    pub lane_id: String,
    pub dari_node: String,
    pub ke_loc_id: String,
    pub moda: String,
    pub transit_hari: f64,
    pub variasi_transit_hari: f64,
    pub clearance_hari: f64,
    pub biaya_tetap: f64,
    pub biaya_per_kg: f64,
    pub jenis_rute: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SourcingRow {
    pub src_id: String,
    pub item_id: String,
    pub loc_tujuan: String,
    pub sumber_id: String,
    pub pola_pasok: String,
    pub lane_1: String,
    pub lane_2: String,
    pub lane_exp_1: String,
    pub lane_exp_2: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParamBiayaRow {
    pub loc_id: String,
    pub biaya_admin: f64,
    pub biaya_terima: f64,
    pub holding_rate: f64,
    pub hari_kerja_thn: f64,
    pub waktu_proses_gudang: f64,
    pub kapasitas_m3: f64,
    pub sl_v: f64,
    pub sl_e: f64,
    pub sl_d: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiskonRow {
    pub dsc_id: String,
    pub item_id: String,
    pub supplier_id: String,
    pub tingkat: i32,
    pub qty_min: f64,
    pub qty_maks: Option<f64>,
    pub harga_satuan: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PermintaanTahunanRow {
    pub tahun: i32,
    pub loc_id: String,
    pub item_id: String,
    pub eqt_id: String,
    pub monthly_qty: [f64; 12],
    pub qty_tahunan: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PermintaanBulananRow {
    pub loc_id: String,
    pub item_id: String,
    pub periode_kebutuhan: String,
    pub horizon: String,
    pub qty_diminta: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RealisasiRow {
    pub periode: String,
    pub tahun: i32,
    pub bulan: usize,
    pub loc_id: String,
    pub item_id: String,
    pub qty: f64,
    pub nilai_rp: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StokAwalRow {
    pub stk_id: String,
    pub loc_id: String,
    pub item_id: String,
    pub qty_on_hand: f64,
    pub lokasi_bin: String,
    pub nilai_stok_rp: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenOrderRow {
    pub order_id: String,
    pub jenis_order: String,
    pub tgl_order: String,
    pub sumber_id: String,
    pub item_id: String,
    pub nama_item: String,
    pub loc_tujuan: String,
    pub qty: f64,
    pub tgl_eta: String,
    pub eta_days_from_2027: i64,
    pub status: String,
}

pub struct DatasetStore {
    pub data_dir: String,
    pub raw_tables: Vec<RawTable>,
    pub ds01: HashMap<String, LokasiRow>,
    pub ds01_list: Vec<LokasiRow>,
    pub ds02: HashMap<String, AlatRow>,
    pub ds03: Vec<UnitPlacementRow>,
    pub ds04: Vec<JamOperasiRow>,
    pub ds05: Vec<HierarkiRow>,
    pub ds06: HashMap<String, MasterItemRow>,
    pub ds06_list: Vec<MasterItemRow>,
    pub ds07: Vec<BomRow>,
    pub ds08: HashMap<String, WorkCenterRow>,
    pub ds08_list: Vec<WorkCenterRow>,
    pub ds09: Vec<RoutingRow>,
    pub ds10: HashMap<String, SupplierRow>,
    pub ds10_list: Vec<SupplierRow>,
    pub ds11: HashMap<String, LaneRow>,
    pub ds11_list: Vec<LaneRow>,
    pub ds12: Vec<SourcingRow>,
    pub ds13: HashMap<String, ParamBiayaRow>,
    pub ds14: Vec<DiskonRow>,
    pub ds15: Vec<PermintaanTahunanRow>,
    pub ds16: Vec<PermintaanBulananRow>,
    pub ds17: Vec<RealisasiRow>,
    pub ds18: Vec<StokAwalRow>,
    pub ds19: Vec<OpenOrderRow>,
}

fn cell_str(c: Option<&Data>) -> String {
    match c {
        None | Some(Data::Empty) => String::new(),
        Some(Data::String(s)) => s.trim().to_string(),
        Some(Data::Int(i)) => i.to_string(),
        Some(Data::Float(f)) => {
            if (f - f.round()).abs() < 1e-9 && f.abs() < 1e15 {
                format!("{}", *f as i64)
            } else {
                format!("{:.2}", f)
            }
        }
        Some(Data::Bool(b)) => b.to_string(),
        Some(Data::DateTime(dt)) => serial_to_iso(dt.as_f64()),
        Some(Data::DateTimeIso(s)) => s.chars().take(10).collect(),
        Some(Data::DurationIso(s)) => s.clone(),
        Some(Data::Error(e)) => format!("ERR:{:?}", e),
    }
}

fn serial_to_iso(serial: f64) -> String {
    let epoch = NaiveDate::from_ymd_opt(1899, 12, 30).unwrap_or_else(|| NaiveDate::from_ymd_opt(1970, 1, 1).unwrap());
    let d = epoch + Duration::days(serial.floor() as i64);
    d.format("%Y-%m-%d").to_string()
}

fn cell_f64(c: Option<&Data>) -> f64 {
    match c {
        Some(Data::Float(f)) => *f,
        Some(Data::Int(i)) => *i as f64,
        Some(Data::String(s)) => s.trim().parse::<f64>().unwrap_or(0.0),
        _ => 0.0,
    }
}

fn cell_opt_f64(c: Option<&Data>) -> Option<f64> {
    match c {
        None | Some(Data::Empty) => None,
        Some(Data::Float(f)) => Some(*f),
        Some(Data::Int(i)) => Some(*i as f64),
        Some(Data::String(s)) => s.trim().parse::<f64>().ok(),
        _ => None,
    }
}

fn cell_i32(c: Option<&Data>) -> i32 {
    cell_f64(c).round() as i32
}

pub fn find_dataset_dir() -> Result<PathBuf, String> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        for anc in cwd.ancestors() {
            candidates.push(anc.join("Dataset").join("data"));
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        for anc in exe.ancestors() {
            candidates.push(anc.join("Dataset").join("data"));
        }
    }
    candidates.push(PathBuf::from(r"d:\Semester 5\CBL Manajemen Gudang\Dataset\data"));

    for p in candidates {
        if p.join("DS00_Kamus_Data.xlsx").exists() {
            return Ok(p);
        }
    }
    Err("Folder Dataset/data tidak ditemukan. Pastikan folder Dataset/data berada di direktori proyek.".to_string())
}

fn read_raw_table(dir: &Path, code: &str, file_name: &str, sheet_name: &str, title: &str) -> Result<(RawTable, Vec<Vec<Data>>), String> {
    let path = dir.join(file_name);
    let mut wb: Xlsx<_> = open_workbook(&path)
        .map_err(|e| format!("Gagal membuka {}: {}", file_name, e))?;

    // Extract PK/FK hints from 'Keterangan' sheet if available
    let mut key_map: HashMap<String, String> = HashMap::new();
    if let Ok(ket_range) = wb.worksheet_range("Keterangan") {
        for r in ket_range.rows().skip(3) {
            let col_name = cell_str(r.first());
            let key_info = cell_str(r.get(1));
            if !col_name.is_empty() && !key_info.is_empty() {
                key_map.insert(col_name, key_info);
            }
        }
    }

    let range = wb
        .worksheet_range(sheet_name)
        .map_err(|e| format!("Sheet {} di {} tidak ditemukan: {}", sheet_name, file_name, e))?;

    let mut iter = range.rows();
    let hdr_cells = iter.next().ok_or_else(|| format!("Sheet {} kosong", file_name))?;
    let headers: Vec<String> = hdr_cells.iter().map(|c| cell_str(Some(c))).collect();
    let key_badges: Vec<String> = headers
        .iter()
        .map(|h| key_map.get(h).cloned().unwrap_or_default())
        .collect();

    let mut data_rows: Vec<Vec<Data>> = Vec::new();
    let mut str_rows: Vec<Vec<String>> = Vec::new();

    for r in iter {
        if r.is_empty() || cell_str(r.first()).is_empty() {
            continue;
        }
        let srow: Vec<String> = (0..headers.len()).map(|i| cell_str(r.get(i))).collect();
        let drow: Vec<Data> = (0..headers.len()).map(|i| r.get(i).cloned().unwrap_or(Data::Empty)).collect();
        str_rows.push(srow);
        data_rows.push(drow);
    }

    Ok((
        RawTable {
            code: code.to_string(),
            file_name: file_name.to_string(),
            sheet_name: sheet_name.to_string(),
            title: title.to_string(),
            headers,
            key_badges,
            rows: str_rows,
        },
        data_rows,
    ))
}

pub fn load_all_datasets() -> Result<DatasetStore, String> {
    let dir = find_dataset_dir()?;
    let mut raw_tables = Vec::new();

    // DS00 (2 sheets: Daftar_Data_Set & Relasi_Antar_Data)
    let (rt0a, _) = read_raw_table(&dir, "DS00", "DS00_Kamus_Data.xlsx", "Daftar_Data_Set", "DS00 — Kamus Daftar 20 Dataset")?;
    let (rt0b, _) = read_raw_table(&dir, "DS00-Relasi", "DS00_Kamus_Data.xlsx", "Relasi_Antar_Data", "DS00 — Peta 25 Relasi PK–FK")?;
    raw_tables.push(rt0a);
    raw_tables.push(rt0b);

    // DS01
    let (rt01, r01) = read_raw_table(&dir, "DS01", "DS01_Master_Lokasi.xlsx", "Data", "DS01 — Master Lokasi Gudang")?;
    raw_tables.push(rt01);
    let mut ds01 = HashMap::new();
    let mut ds01_list = Vec::new();
    for r in &r01 {
        let item = LokasiRow {
            loc_id: cell_str(r.first()),
            nama_lokasi: cell_str(r.get(1)),
            tipe: cell_str(r.get(2)),
            kota_kab: cell_str(r.get(3)),
            provinsi: cell_str(r.get(4)),
            akses_logistik: cell_str(r.get(5)),
        };
        ds01.insert(item.loc_id.clone(), item.clone());
        ds01_list.push(item);
    }

    // DS02
    let (rt02, r02) = read_raw_table(&dir, "DS02", "DS02_Master_Jenis_Alat.xlsx", "Data", "DS02 — Master Jenis Alat & Biaya Downtime")?;
    raw_tables.push(rt02);
    let mut ds02 = HashMap::new();
    for r in &r02 {
        let item = AlatRow {
            eqt_id: cell_str(r.first()),
            nama_alat: cell_str(r.get(1)),
            kelas: cell_str(r.get(2)),
            fungsi: cell_str(r.get(3)),
            biaya_downtime_jam: cell_f64(r.get(4)),
        };
        ds02.insert(item.eqt_id.clone(), item);
    }

    // DS03
    let (rt03, r03) = read_raw_table(&dir, "DS03", "DS03_Penempatan_Unit.xlsx", "Data", "DS03 — Penempatan 116 Unit & Mutasi 2027")?;
    raw_tables.push(rt03);
    let ds03: Vec<UnitPlacementRow> = r03
        .iter()
        .map(|r| UnitPlacementRow {
            asg_id: cell_str(r.first()),
            unit_id: cell_str(r.get(1)),
            nomor_lambung: cell_str(r.get(2)),
            eqt_id: cell_str(r.get(3)),
            loc_id: cell_str(r.get(4)),
            tgl_mulai: cell_str(r.get(5)),
            tgl_selesai: cell_str(r.get(6)),
            tahun_buat: cell_i32(r.get(7)),
            hm_awal: cell_f64(r.get(8)),
            status: cell_str(r.get(9)),
        })
        .collect();

    // DS04
    let (rt04, r04) = read_raw_table(&dir, "DS04", "DS04_Jam_Operasi_Bulanan.xlsx", "Data", "DS04 — Jam Operasi Bulanan 2025–2027")?;
    raw_tables.push(rt04);
    let ds04: Vec<JamOperasiRow> = r04
        .iter()
        .map(|r| JamOperasiRow {
            loc_id: cell_str(r.get(1)),
            eqt_id: cell_str(r.get(2)),
            periode: cell_str(r.get(3)),
            tahun: cell_i32(r.get(4)),
            bulan: cell_i32(r.get(5)).max(1) as usize,
            unit_aktif: cell_f64(r.get(6)),
            total_jam_rencana: cell_f64(r.get(9)),
            total_jam_aktual: cell_f64(r.get(10)),
            status_data: cell_str(r.get(11)),
        })
        .collect();

    // DS05
    let (rt05, r05) = read_raw_table(&dir, "DS05", "DS05_Hierarki_Alat.xlsx", "Data", "DS05 — Hierarki Sistem Alat Berat")?;
    raw_tables.push(rt05);
    let ds05: Vec<HierarkiRow> = r05
        .iter()
        .map(|r| HierarkiRow {
            hir_id: cell_str(r.first()),
            eqt_id: cell_str(r.get(1)),
            sistem: cell_str(r.get(2)),
            subsistem_id: cell_str(r.get(3)),
            komponen_id: cell_str(r.get(5)),
            subkomponen_id: cell_str(r.get(7)),
        })
        .collect();

    // DS06
    let (rt06, r06) = read_raw_table(&dir, "DS06", "DS06_Master_Item.xlsx", "Data", "DS06 — Master 141 Barang & Suku Cadang")?;
    raw_tables.push(rt06);
    let mut ds06 = HashMap::new();
    let mut ds06_list = Vec::new();
    for r in &r06 {
        let item = MasterItemRow {
            item_id: cell_str(r.first()),
            part_number: cell_str(r.get(1)),
            nama_item: cell_str(r.get(2)),
            level_bom: cell_i32(r.get(3)),
            level_nama: cell_str(r.get(4)),
            kategori: cell_str(r.get(5)),
            make_buy: cell_str(r.get(6)),
            wc_id: cell_str(r.get(7)),
            satuan: cell_str(r.get(8)),
            harga_beli: cell_f64(r.get(9)),
            biaya_konversi: cell_f64(r.get(10)),
            harga_standar: cell_f64(r.get(11)),
            berat_kg: cell_f64(r.get(12)),
            asal: cell_str(r.get(13)),
            supplier_utama_id: cell_str(r.get(14)),
            lt_pemasok_hari: cell_f64(r.get(15)),
            lt_rakit_hari: cell_f64(r.get(16)),
            laju_produksi_hari: cell_f64(r.get(17)),
            kritikalitas_ved: cell_str(r.get(18)),
            umur_simpan_bulan: cell_f64(r.get(19)),
            dipakai_pada: cell_str(r.get(20)),
        };
        ds06.insert(item.item_id.clone(), item.clone());
        ds06_list.push(item);
    }

    // DS07
    let (rt07, r07) = read_raw_table(&dir, "DS07", "DS07_Bill_of_Materials.xlsx", "Data", "DS07 — Bill of Materials (BOM)")?;
    raw_tables.push(rt07);
    let ds07: Vec<BomRow> = r07
        .iter()
        .map(|r| BomRow {
            bom_id: cell_str(r.first()),
            parent_id: cell_str(r.get(1)),
            nama_induk: cell_str(r.get(2)),
            child_id: cell_str(r.get(4)),
            nama_anak: cell_str(r.get(5)),
            qty_per_induk: cell_f64(r.get(7)),
            satuan_anak: cell_str(r.get(8)),
        })
        .collect();

    // DS08
    let (rt08, r08) = read_raw_table(&dir, "DS08", "DS08_Work_Center.xlsx", "Data", "DS08 — Work Center CRC, Hose Shop & Cabang")?;
    raw_tables.push(rt08);
    let mut ds08 = HashMap::new();
    let mut ds08_list = Vec::new();
    for r in &r08 {
        let wc = WorkCenterRow {
            wc_id: cell_str(r.first()),
            nama_wc: cell_str(r.get(1)),
            loc_id: cell_str(r.get(2)),
            jenis_pekerjaan: cell_str(r.get(3)),
            jam_per_hari: cell_f64(r.get(4)),
            jumlah_stasiun: cell_i32(r.get(5)),
            biaya_setup_batch: cell_f64(r.get(6)),
            tarif_tk_jam: cell_f64(r.get(7)),
        };
        ds08.insert(wc.wc_id.clone(), wc.clone());
        ds08_list.push(wc);
    }

    // DS09
    let (rt09, r09) = read_raw_table(&dir, "DS09", "DS09_Routing_Perakitan.xlsx", "Data", "DS09 — Routing Perakitan & Waktu Pasang")?;
    raw_tables.push(rt09);
    let ds09: Vec<RoutingRow> = r09
        .iter()
        .map(|r| RoutingRow {
            rtg_id: cell_str(r.first()),
            item_id: cell_str(r.get(1)),
            tahap_proses: cell_str(r.get(3)),
            urutan: cell_i32(r.get(4)),
            operasi: cell_str(r.get(5)),
            wc_id: cell_str(r.get(6)),
            durasi_jam: cell_f64(r.get(7)),
            antrian_hari: cell_f64(r.get(8)),
        })
        .collect();

    // DS10
    let (rt10, r10) = read_raw_table(&dir, "DS10", "DS10_Master_Supplier.xlsx", "Data", "DS10 — Master 10 Supplier Lokal & Impor")?;
    raw_tables.push(rt10);
    let mut ds10 = HashMap::new();
    let mut ds10_list = Vec::new();
    for r in &r10 {
        let sup = SupplierRow {
            supplier_id: cell_str(r.first()),
            nama_supplier: cell_str(r.get(1)),
            negara: cell_str(r.get(2)),
            kota: cell_str(r.get(3)),
            origin_node: cell_str(r.get(4)),
            lokal_impor: cell_str(r.get(5)),
            kategori_produk: cell_str(r.get(6)),
            variasi_lt_hari: cell_f64(r.get(7)),
            incoterm: cell_str(r.get(9)),
        };
        ds10.insert(sup.supplier_id.clone(), sup.clone());
        ds10_list.push(sup);
    }

    // DS11
    let (rt11, r11) = read_raw_table(&dir, "DS11", "DS11_Rute_Pengiriman.xlsx", "Data", "DS11 — 26 Rute Pengiriman & Bea Cukai")?;
    raw_tables.push(rt11);
    let mut ds11 = HashMap::new();
    let mut ds11_list = Vec::new();
    for r in &r11 {
        let ln = LaneRow {
            lane_id: cell_str(r.first()),
            dari_node: cell_str(r.get(1)),
            ke_loc_id: cell_str(r.get(2)),
            moda: cell_str(r.get(3)),
            transit_hari: cell_f64(r.get(4)),
            variasi_transit_hari: cell_f64(r.get(5)),
            clearance_hari: cell_f64(r.get(6)),
            biaya_tetap: cell_f64(r.get(7)),
            biaya_per_kg: cell_f64(r.get(8)),
            jenis_rute: cell_str(r.get(9)),
        };
        ds11.insert(ln.lane_id.clone(), ln.clone());
        ds11_list.push(ln);
    }

    // DS12
    let (rt12, r12) = read_raw_table(&dir, "DS12", "DS12_Sourcing_Item_Lokasi.xlsx", "Data", "DS12 — Sourcing Item × Lokasi")?;
    raw_tables.push(rt12);
    let ds12: Vec<SourcingRow> = r12
        .iter()
        .map(|r| SourcingRow {
            src_id: cell_str(r.first()),
            item_id: cell_str(r.get(1)),
            loc_tujuan: cell_str(r.get(3)),
            sumber_id: cell_str(r.get(4)),
            pola_pasok: cell_str(r.get(5)),
            lane_1: cell_str(r.get(6)),
            lane_2: cell_str(r.get(7)),
            lane_exp_1: cell_str(r.get(8)),
            lane_exp_2: cell_str(r.get(9)),
        })
        .collect();

    // DS13
    let (rt13, r13) = read_raw_table(&dir, "DS13", "DS13_Parameter_Biaya_Lokasi.xlsx", "Data", "DS13 — Parameter Biaya & Service Level")?;
    raw_tables.push(rt13);
    let mut ds13 = HashMap::new();
    for r in &r13 {
        let p = ParamBiayaRow {
            loc_id: cell_str(r.first()),
            biaya_admin: cell_f64(r.get(1)),
            biaya_terima: cell_f64(r.get(2)),
            holding_rate: cell_f64(r.get(3)),
            hari_kerja_thn: cell_f64(r.get(4)),
            waktu_proses_gudang: cell_f64(r.get(5)),
            kapasitas_m3: cell_f64(r.get(6)),
            sl_v: cell_f64(r.get(7)),
            sl_e: cell_f64(r.get(8)),
            sl_d: cell_f64(r.get(9)),
        };
        ds13.insert(p.loc_id.clone(), p);
    }

    // DS14
    let (rt14, r14) = read_raw_table(&dir, "DS14", "DS14_Diskon_Kuantitas.xlsx", "Data", "DS14 — Diskon Kuantitas Bertingkat")?;
    raw_tables.push(rt14);
    let ds14: Vec<DiskonRow> = r14
        .iter()
        .map(|r| DiskonRow {
            dsc_id: cell_str(r.first()),
            item_id: cell_str(r.get(1)),
            supplier_id: cell_str(r.get(3)),
            tingkat: cell_i32(r.get(4)),
            qty_min: cell_f64(r.get(5)),
            qty_maks: cell_opt_f64(r.get(6)),
            harga_satuan: cell_f64(r.get(7)),
        })
        .collect();

    // DS15
    let (rt15, r15) = read_raw_table(&dir, "DS15", "DS15_Permintaan_Tahunan.xlsx", "Data", "DS15 — Usulan Permintaan Tahunan Cabang")?;
    raw_tables.push(rt15);
    let ds15: Vec<PermintaanTahunanRow> = r15
        .iter()
        .map(|r| {
            let mut m = [0.0; 12];
            for idx in 0..12 {
                m[idx] = cell_f64(r.get(12 + idx));
            }
            PermintaanTahunanRow {
                tahun: cell_i32(r.get(1)),
                loc_id: cell_str(r.get(3)),
                item_id: cell_str(r.get(4)),
                eqt_id: cell_str(r.get(6)),
                monthly_qty: m,
                qty_tahunan: cell_f64(r.get(24)),
            }
        })
        .collect();

    // DS16
    let (rt16, r16) = read_raw_table(&dir, "DS16", "DS16_Permintaan_Bulanan_Rolling.xlsx", "Data", "DS16 — Permintaan Bulanan Rolling (M+1 & M+2)")?;
    raw_tables.push(rt16);
    let ds16: Vec<PermintaanBulananRow> = r16
        .iter()
        .map(|r| PermintaanBulananRow {
            loc_id: cell_str(r.get(3)),
            item_id: cell_str(r.get(4)),
            periode_kebutuhan: cell_str(r.get(6)),
            horizon: cell_str(r.get(7)),
            qty_diminta: cell_f64(r.get(8)),
        })
        .collect();

    // DS17
    let (rt17, r17) = read_raw_table(&dir, "DS17", "DS17_Realisasi_Pemakaian.xlsx", "Data", "DS17 — Realisasi Pemakaian 2025–2026")?;
    raw_tables.push(rt17);
    let ds17: Vec<RealisasiRow> = r17
        .iter()
        .map(|r| RealisasiRow {
            periode: cell_str(r.get(1)),
            tahun: cell_i32(r.get(2)),
            bulan: cell_i32(r.get(3)).max(1) as usize,
            loc_id: cell_str(r.get(4)),
            item_id: cell_str(r.get(5)),
            qty: cell_f64(r.get(7)),
            nilai_rp: cell_f64(r.get(8)),
        })
        .collect();

    // DS18
    let (rt18, r18) = read_raw_table(&dir, "DS18", "DS18_Stok_Awal.xlsx", "Data", "DS18 — Posisi Stok Awal & Lokasi Bin (31 Des 2026)")?;
    raw_tables.push(rt18);
    let ds18: Vec<StokAwalRow> = r18
        .iter()
        .map(|r| StokAwalRow {
            stk_id: cell_str(r.first()),
            loc_id: cell_str(r.get(2)),
            item_id: cell_str(r.get(3)),
            qty_on_hand: cell_f64(r.get(5)),
            lokasi_bin: cell_str(r.get(6)),
            nilai_stok_rp: cell_f64(r.get(7)),
        })
        .collect();

    // DS19
    let (rt19, r19) = read_raw_table(&dir, "DS19", "DS19_Pesanan_Terbuka.xlsx", "Data", "DS19 — 32 Pesanan Terbuka (PO / WO / TO)")?;
    raw_tables.push(rt19);
    let start_2027 = NaiveDate::from_ymd_opt(2027, 1, 1).unwrap();
    let ds19: Vec<OpenOrderRow> = r19
        .iter()
        .map(|r| {
            let eta_str = cell_str(r.get(8));
            let eta_days = NaiveDate::parse_from_str(&eta_str, "%Y-%m-%d")
                .map(|d| (d - start_2027).num_days())
                .unwrap_or(0);
            OpenOrderRow {
                order_id: cell_str(r.first()),
                jenis_order: cell_str(r.get(1)),
                tgl_order: cell_str(r.get(2)),
                sumber_id: cell_str(r.get(3)),
                item_id: cell_str(r.get(4)),
                nama_item: cell_str(r.get(5)),
                loc_tujuan: cell_str(r.get(6)),
                qty: cell_f64(r.get(7)),
                tgl_eta: eta_str,
                eta_days_from_2027: eta_days,
                status: cell_str(r.get(9)),
            }
        })
        .collect();

    Ok(DatasetStore {
        data_dir: dir.to_string_lossy().to_string(),
        raw_tables,
        ds01,
        ds01_list,
        ds02,
        ds03,
        ds04,
        ds05,
        ds06,
        ds06_list,
        ds07,
        ds08,
        ds08_list,
        ds09,
        ds10,
        ds10_list,
        ds11,
        ds11_list,
        ds12,
        ds13,
        ds14,
        ds15,
        ds16,
        ds17,
        ds18,
        ds19,
    })
}
