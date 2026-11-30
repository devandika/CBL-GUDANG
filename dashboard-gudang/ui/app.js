// Warehouse Control Tower & Smart Decision Advisor — Frontend Controller
const invoke = window.__TAURI__
  ? window.__TAURI__.core.invoke
  : async () => { throw new Error("Tauri runtime tidak aktif"); };

let DASH = null;
let CURRENT_VIEW = "tower";
let CURRENT_EXPLORER_TABLE = null;
let CHARTS = {};

const DEFAULT_PARAMS = {
  sl_v: 0.98,
  sl_e: 0.95,
  sl_d: 0.90,
  hold_mult: 1.0,
  order_mult: 1.0,
  opt_direct_import: true,
  opt_air_expedite: true,
  opt_consolidation: true,
};

let PARAMS = { ...DEFAULT_PARAMS };

const fmtRp = (v) => {
  if (v == null || isNaN(v)) return "—";
  const abs = Math.abs(v);
  if (abs >= 1e9) return `Rp ${(v / 1e9).toFixed(2)} M`;
  if (abs >= 1e6) return `Rp ${(v / 1e6).toFixed(1)} Jt`;
  return "Rp " + Math.round(v).toLocaleString("id-ID");
};

const fmtRpFull = (v) =>
  v == null || isNaN(v) ? "—" : "Rp " + Math.round(v).toLocaleString("id-ID");

const fmtNum = (v, d = 0) =>
  v == null || isNaN(v)
    ? "—"
    : Number(v).toLocaleString("id-ID", {
        minimumFractionDigits: d,
        maximumFractionDigits: d,
      });

const fmtPct = (v, d = 1) =>
  v == null || isNaN(v) ? "—" : `${(v * 100).toFixed(d)}%`;

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// Helper: Asymmetric Bento Hero markup
function renderBentoHero(elId, { kicker, display, meta, actionsHtml = "", stats }) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.innerHTML = `
    <div class="hero-primary">
      <div>
        <div class="hero-kicker">${kicker}</div>
        <div class="hero-display">${display}</div>
        ${meta ? `<div class="hero-meta">${meta}</div>` : ""}
      </div>
      ${actionsHtml ? `<div class="hero-actions">${actionsHtml}</div>` : ""}
    </div>
    <div class="hero-stats-grid">
      ${stats
        .map(
          (s) => `
        <div class="stat-tile">
          <div class="stat-lbl">${s.label}</div>
          <div class="stat-val ${s.tone || "val-primary"}">${s.value}</div>
          <div class="stat-sub">${s.sub || ""}</div>
        </div>`
        )
        .join("")}
    </div>`;
}

// Helper: sync Basecoat CSS range slider fill variable
function syncSliderTrack(el) {
  const min = parseFloat(el.min) || 0;
  const max = parseFloat(el.max) || 100;
  const val = parseFloat(el.value) || 0;
  el.style.setProperty("--slider-value", `${((val - min) / (max - min)) * 100}%`);
}

// Sidebar collapse (208px ↔ 60px Icon Rail); chart resize happens cleanly on transitionend
function setRailCollapsed(collapsed) {
  const shell = document.getElementById("appShell");
  shell.classList.toggle("rail-collapsed", collapsed);
  try { localStorage.setItem("aabn_rail_collapsed", collapsed ? "1" : "0"); } catch (_) {}
}

function toggleRail() {
  const shell = document.getElementById("appShell");
  setRailCollapsed(!shell.classList.contains("rail-collapsed"));
}

function switchView(viewName) {
  CURRENT_VIEW = viewName;
  document.querySelectorAll(".rail-item[data-view]").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === viewName);
  });
  document.querySelectorAll(".view-page").forEach((p) => {
    p.classList.toggle("active", p.id === `view-${viewName}`);
  });
  if (DASH) renderActiveView();
}
window.switchView = switchView;

function getGlobalFilters() {
  return {
    loc: document.getElementById("globalLocFilter").value,
    alat: document.getElementById("globalAlatFilter").value,
  };
}

function renderChart(canvasId, config) {
  if (CHARTS[canvasId]) CHARTS[canvasId].destroy();
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;
  CHARTS[canvasId] = new Chart(ctx, config);
}

// ============================================================================
// LOAD & REFRESH STATE FROM RUST
// ============================================================================
async function loadState(isReload = false) {
  const btn = document.getElementById("btnReloadExcel");
  const lbl = btn.querySelector("span");
  if (lbl) lbl.textContent = "Memuat...";
  btn.disabled = true;
  try {
    DASH = await invoke(isReload ? "reload_datasets" : "get_dashboard_state", {
      params: PARAMS,
    });
    const dirBadge = document.getElementById("dataDirBadge");
    if (dirBadge) {
      dirBadge.textContent = `${DASH.datasets_meta.length} File Excel`;
      dirBadge.title = DASH.data_dir;
    }
    updateTopParamChip();
    populateStaticSelectorsOnce();
    renderAllViews();
  } catch (err) {
    alert("Gagal membaca data Excel: " + err);
  } finally {
    if (lbl) lbl.textContent = "Reload";
    btn.disabled = false;
  }
}

let selectorsPopulated = false;
function populateStaticSelectorsOnce() {
  if (selectorsPopulated || !DASH) return;
  selectorsPopulated = true;

  const cats = [...new Set(DASH.policies.map((p) => p.kategori))].sort();
  const catSel = document.getElementById("catKategori");
  cats.forEach((c) => {
    const o = document.createElement("option");
    o.value = c;
    o.textContent = c;
    catSel.appendChild(o);
  });

  const advSel = document.getElementById("quickAdvisorSelect");
  const seen = new Set();
  const itemsSorted = [];
  DASH.policies.forEach((p) => {
    if (!seen.has(p.item_id)) {
      seen.add(p.item_id);
      itemsSorted.push({ id: p.item_id, name: p.nama_item });
    }
  });
  DASH.mrp_items.forEach((m) => {
    if (!seen.has(m.item_id)) {
      seen.add(m.item_id);
      itemsSorted.push({ id: m.item_id, name: m.nama_item });
    }
  });
  itemsSorted.sort((a, b) => a.id.localeCompare(b.id));
  itemsSorted.forEach((it) => {
    const o = document.createElement("option");
    o.value = it.id;
    o.textContent = `${it.id} — ${it.name}`;
    if (it.id === "ITM-0014") o.selected = true;
    advSel.appendChild(o);
  });

  const mrpSel = document.getElementById("mrpItemSelect");
  DASH.mrp_items.forEach((m) => {
    const o = document.createElement("option");
    o.value = m.item_id;
    const pdTag = m.past_due_qty > 0 ? ` [Past Due ${m.past_due_qty}]` : "";
    o.textContent = `${m.item_id} (${m.llc_label} · ${m.make_buy}) — ${m.nama_item}${pdTag}`;
    if (m.item_id === "ITM-0068") o.selected = true;
    mrpSel.appendChild(o);
  });

  const expSel = document.getElementById("explorerSelect");
  DASH.datasets_meta.forEach((d) => {
    const o = document.createElement("option");
    o.value = d.code;
    o.textContent = `${d.title} (${d.row_count} baris)`;
    if (d.code === "DS06") o.selected = true;
    expSel.appendChild(o);
  });

  loadInlineAdvisor("ITM-0014");
  loadExplorerTable("DS06");
}

function updateTopParamChip() {
  const sl = `${(PARAMS.sl_v * 100).toFixed(0)}/${(PARAMS.sl_e * 100).toFixed(0)}/${(PARAMS.sl_d * 100).toFixed(0)}%`;
  const opts = [PARAMS.opt_direct_import, PARAMS.opt_air_expedite, PARAMS.opt_consolidation].filter(Boolean).length;
  document.getElementById("topParamLabel").textContent = `SL ${sl} · ${opts}/3`;
}

function renderAllViews() {
  renderTowerView();
  renderCatalogView();
  renderFleetView();
  renderMrpView();
  renderLogisticsView();
}

function renderActiveView() {
  if (CURRENT_VIEW === "tower") renderTowerView();
  else if (CURRENT_VIEW === "catalog") renderCatalogView();
  else if (CURRENT_VIEW === "fleet") renderFleetView();
  else if (CURRENT_VIEW === "mrp") renderMrpView();
  else if (CURRENT_VIEW === "logistics") renderLogisticsView();
}

// ============================================================================
// VIEW 1: RINGKASAN (CONTROL TOWER)
// ============================================================================
function renderTowerView() {
  const { loc, alat } = getGlobalFilters();
  const filteredPol = DASH.policies.filter(
    (p) => (loc === "ALL" || p.loc_id === loc) && (alat === "ALL" || p.alat === alat)
  );

  const totKeb = filteredPol.reduce((s, p) => s + p.nilai_tahunan, 0);
  const totBiaya = filteredPol.reduce((s, p) => s + p.total_biaya_persediaan_rp, 0);
  const totSs = filteredPol.reduce((s, p) => s + p.nilai_ss_rp, 0);
  const ropCnt = filteredPol.filter((p) => p.status_stok === "SEGERA PESAN").length;
  const savPct = DASH.kpi_biaya_eksisting_f5 > 0 ? DASH.kpi_penghematan_f5 / DASH.kpi_biaya_eksisting_f5 : 0;

  renderBentoHero("towerHero", {
    kicker: "Potensi Penghematan Strategis 2027",
    display: `${fmtRp(DASH.kpi_penghematan_f5)} /thn`,
    meta: `<span class="hero-em">↓ ${fmtPct(savPct, 1)}</span> biaya strategis · ${filteredPol.length} pasangan lokasi × item`,
    actionsHtml: `
      <button class="hero-pill-btn solid" onclick="switchView('logistics')">Buka Simulasi ›</button>
      <button class="hero-pill-btn" onclick="jumpUrgentCatalog()">${ropCnt} Stok ≤ ROP</button>
      <button class="hero-pill-btn" onclick="switchView('mrp')">${DASH.kpi_past_due_count} Past Due MRP</button>
    `,
    stats: [
      { label: "Kebutuhan 2027", value: fmtRp(totKeb), sub: "Landed cost tahunan", tone: "val-primary" },
      { label: "Biaya Persediaan", value: fmtRp(totBiaya), sub: "Pesan + simpan optimal", tone: "val-success" },
      { label: "Safety Stock", value: fmtRp(totSs), sub: `SL ${(PARAMS.sl_v * 100).toFixed(0)}/${(PARAMS.sl_e * 100).toFixed(0)}/${(PARAMS.sl_d * 100).toFixed(0)}%`, tone: "val-warning" },
    ],
  });

  // 5 Location Cards (compact 3-metric layout)
  document.getElementById("locCardsGrid").innerHTML = DASH.locations
    .map((l) => {
      const sel = loc === l.loc_id ? "selected" : "";
      const unitTxt = l.loc_id === "HQ01" ? "CRC & Hose" : `${l.unit_2026} → ${l.unit_2027} unit`;
      const ropColor = l.item_kritis_rop > 0 ? "var(--destructive)" : "var(--success)";
      return `
      <div class="loc-card ${sel}" onclick="toggleGlobalLoc('${l.loc_id}')">
        <div class="loc-head">
          <span class="loc-code">${esc(l.loc_id)}</span>
          <span class="badge" data-variant="${l.tipe === "Pusat" ? "primary" : "secondary"}">${esc(l.tipe)}</span>
        </div>
        <div class="loc-name">${esc(l.nama_lokasi.replace("Cabang ", ""))}</div>
        <div class="loc-kv"><span>Armada</span><strong>${unitTxt}</strong></div>
        <div class="loc-kv"><span>Stok Awal</span><strong>${fmtRp(l.nilai_stok_awal)}</strong></div>
        <div class="loc-kv"><span>Perlu Pesan</span><strong style="color:${ropColor}">${l.item_kritis_rop} item</strong></div>
      </div>`;
    })
    .join("");

  const branches = DASH.locations.filter((l) => l.loc_id !== "HQ01");
  renderChart("chartTowerLoc", {
    type: "bar",
    data: {
      labels: branches.map((b) => `${b.loc_id} · ${b.nama_lokasi.replace("Cabang ", "")}`),
      datasets: [
        {
          label: "Biaya Persediaan",
          data: branches.map((b) => b.biaya_persediaan_2027),
          backgroundColor: "#1b365d",
          borderRadius: 5,
        },
        {
          label: "Safety Stock",
          data: branches.map((b) =>
            DASH.policies.filter((p) => p.loc_id === b.loc_id).reduce((s, x) => s + x.nilai_ss_rp, 0)
          ),
          backgroundColor: "#eab308",
          borderRadius: 5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtRpFull(c.raw)}` } },
      },
      scales: { y: { ticks: { callback: (v) => fmtRp(v) } } },
    },
  });

  // ABC-VED Matrix
  const abcLabels = ["A", "B", "C"];
  const vedLabels = ["V", "E", "D"];
  let mHtml = `<div class="matrix-grid">
    <div class="m-hdr">ABC \\ VED</div>
    <div class="m-hdr">Vital (V)</div>
    <div class="m-hdr">Essential (E)</div>
    <div class="m-hdr">Desirable (D)</div>`;
  for (let ai = 0; ai < 3; ai++) {
    mHtml += `<div class="m-hdr">Kelas ${abcLabels[ai]}</div>`;
    for (let vi = 0; vi < 3; vi++) {
      const cnt = DASH.abc_ved_matrix[ai][vi];
      const val = DASH.abc_ved_values[ai][vi];
      const cls = ai === 0 && vi <= 1 ? "high" : ai + vi <= 2 ? "med" : "low";
      mHtml += `
        <div class="m-cell ${cls}" onclick="jumpMatrixFilter('${abcLabels[ai]}','${vedLabels[vi]}')">
          <div class="m-cnt">${cnt}</div>
          <div class="m-val">${fmtRp(val)}</div>
        </div>`;
    }
  }
  mHtml += `</div>`;
  document.getElementById("abcVedMatrixWrap").innerHTML = mHtml;

  const urgent = filteredPol
    .filter((p) => p.status_stok === "SEGERA PESAN")
    .sort((a, b) =>
      a.kritikalitas_ved !== b.kritikalitas_ved
        ? a.kritikalitas_ved.localeCompare(b.kritikalitas_ved)
        : b.nilai_tahunan - a.nilai_tahunan
    )
    .slice(0, 15);

  document.querySelector("#towerUrgentTable tbody").innerHTML = urgent
    .map(
      (p) => `
    <tr class="clickable-row" onclick="openItem360('${p.item_id}')">
      <td><span class="badge" data-variant="secondary">${p.loc_id}</span></td>
      <td><span class="item-link">${p.item_id}</span></td>
      <td><strong>${esc(p.nama_item)}</strong></td>
      <td>${p.alat}</td>
      <td><span class="badge" data-variant="${p.kritikalitas_ved === "V" ? "destructive" : "outline"}">${p.kelas_abc}-${p.kritikalitas_ved}</span></td>
      <td class="tr">${fmtNum(p.stok_awal)}</td>
      <td class="mono">${esc(p.lokasi_bin)}</td>
      <td class="tr"><strong>${fmtNum(p.rop_qty)}</strong></td>
      <td class="tr">${fmtNum(p.eoq_qty)}</td>
      <td><span class="badge ${p.has_epq ? "badge-warn" : p.has_discount ? "badge-ok" : ""}" data-variant="${p.has_epq || p.has_discount ? "" : "secondary"}">${esc(p.recommended_badge)}</span></td>
    </tr>`
    )
    .join("");
}

window.toggleGlobalLoc = (locId) => {
  const sel = document.getElementById("globalLocFilter");
  sel.value = locId === "HQ01" || sel.value === locId ? "ALL" : locId;
  renderAllViews();
};

window.jumpMatrixFilter = (abc, ved) => {
  document.getElementById("catAbc").value = abc;
  document.getElementById("catVed").value = ved;
  switchView("catalog");
};

window.jumpUrgentCatalog = () => {
  document.getElementById("catStatus").value = "SEGERA PESAN";
  switchView("catalog");
};

// ============================================================================
// VIEW 2: STOK & LOT (EOQ vs EPQ vs DISKON vs MRP)
// ============================================================================
async function loadInlineAdvisor(itemId) {
  const box = document.getElementById("inlineAdvisorBox");
  box.innerHTML = `<div style="padding:14px;color:var(--muted-foreground);">Menganalisa ${esc(itemId)}...</div>`;
  try {
    const d = await invoke("get_item_360", { itemId, params: PARAMS });
    const win = d.method_comparisons.find((m) => m.direkomendasikan) || d.method_comparisons[0];

    renderBentoHero("catalogHero", {
      kicker: `Rekomendasi Lot · ${d.item.item_id} ${esc(d.item.nama_item)}`,
      display: esc(d.headline_metode_terbaik),
      meta: esc(d.headline_alasan),
      actionsHtml: `
        <button class="hero-pill-btn solid" onclick="openItem360('${d.item.item_id}')">Buka Analisa 360° &amp; Rute ›</button>
        <span class="hero-pill-btn">${esc(d.item.make_buy)} · ${esc(d.llc_label)} · VED ${esc(d.item.kritikalitas_ved)}</span>
      `,
      stats: [
        { label: "Kebutuhan 2027", value: `${fmtNum(d.total_demand_2027, 0)} ${esc(d.item.satuan)}`, sub: "Proyeksi tahunan", tone: "val-primary" },
        { label: "Ukuran Lot Q*", value: win && win.layak ? `${fmtNum(win.ukuran_lot_q)} ${esc(d.item.satuan)}` : "MRP", sub: win ? esc(win.metode) : "—", tone: "val-success" },
        { label: "Total Biaya/Thn", value: win && win.layak ? fmtRp(win.total_biaya_tahunan_rp) : "—", sub: `Harga ${fmtRp(d.item.harga_standar)}/u`, tone: "val-warning" },
      ],
    });

    const rowsHtml = d.method_comparisons
      .map((m) => {
        const badge = m.direkomendasikan
          ? `<span class="badge badge-ok">Terbaik</span>`
          : m.layak
          ? `<span class="badge" data-variant="secondary">Alternatif</span>`
          : `<span class="badge" data-variant="destructive">Tidak</span>`;
        return `
        <tr class="${m.direkomendasikan ? "row-win" : ""}">
          <td><strong>${esc(m.metode)}</strong></td>
          <td>${badge}</td>
          <td class="tr">${m.layak ? fmtNum(m.ukuran_lot_q) + " " + esc(d.item.satuan) : "—"}</td>
          <td class="tr">${m.layak ? fmtRpFull(m.harga_satuan_rp) : "—"}</td>
          <td class="tr">${m.layak && m.biaya_pesan_setup_rp > 0 ? fmtRpFull(m.biaya_pesan_setup_rp) : "—"}</td>
          <td class="tr">${m.layak && m.biaya_simpan_rp > 0 ? fmtRpFull(m.biaya_simpan_rp) : "—"}</td>
          <td class="tr"><strong>${m.layak ? fmtRpFull(m.total_biaya_tahunan_rp) : "—"}</strong></td>
          <td>${esc(m.catatan_analisa)}</td>
        </tr>`;
      })
      .join("");

    box.innerHTML = `
      <div class="table-container">
        <table class="table">
          <thead>
            <tr>
              <th>Metode</th><th>Status</th><th class="tr">Lot Q*</th><th class="tr">Harga/Unit</th><th class="tr">Pesan/Setup</th><th class="tr">Simpan</th><th class="tr">Total/Thn</th><th>Analisa</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`;
  } catch (e) {
    box.innerHTML = `<div style="padding:14px;color:var(--destructive);">Gagal memuat: ${esc(e)}</div>`;
  }
}

function renderCatalogView() {
  const { loc, alat } = getGlobalFilters();
  const q = document.getElementById("catSearch").value.trim().toLowerCase();
  const kat = document.getElementById("catKategori").value;
  const abc = document.getElementById("catAbc").value;
  const ved = document.getElementById("catVed").value;
  const st = document.getElementById("catStatus").value;
  const mf = document.getElementById("catMethodFilter").value;

  const list = DASH.policies.filter((p) => {
    if (loc !== "ALL" && p.loc_id !== loc) return false;
    if (alat !== "ALL" && p.alat !== alat) return false;
    if (kat !== "ALL" && p.kategori !== kat) return false;
    if (abc !== "ALL" && p.kelas_abc !== abc) return false;
    if (ved !== "ALL" && p.kritikalitas_ved !== ved) return false;
    if (st !== "ALL" && p.status_stok !== st) return false;
    if (mf === "EPQ" && !p.has_epq) return false;
    if (mf === "DISC" && !p.has_discount) return false;
    if (mf === "SHARED" && !p.is_shared) return false;
    if (q && !p.item_id.toLowerCase().includes(q) && !p.nama_item.toLowerCase().includes(q) && !p.lokasi_bin.toLowerCase().includes(q)) return false;
    return true;
  });

  document.getElementById("catCountBadge").textContent = `${list.length} baris`;
  document.querySelector("#catalogTable tbody").innerHTML = list
    .map(
      (p) => `
    <tr class="clickable-row" onclick="selectCatalogItem('${p.item_id}')">
      <td><strong>${p.loc_id}</strong></td>
      <td><span class="item-link" onclick="event.stopPropagation();openItem360('${p.item_id}')">${p.item_id}</span></td>
      <td>${esc(p.nama_item)} ${p.is_shared ? '<span class="badge badge-warn">Shared</span>' : ""}</td>
      <td>${p.alat}</td>
      <td><span class="badge" data-variant="outline">${p.kelas_abc}-${p.kritikalitas_ved}</span></td>
      <td>${esc(p.pola_pasok)}</td>
      <td class="tr">${fmtNum(p.d_2027, 1)}</td>
      <td class="tr">${fmtRp(p.landed_cost)}</td>
      <td class="tr">${fmtNum(p.total_lt_hari, 0)}h</td>
      <td class="tr"><strong>${fmtNum(p.eoq_qty)}</strong></td>
      <td class="tr">${fmtNum(p.safety_stock_qty)}</td>
      <td class="tr">${fmtNum(p.rop_qty)}</td>
      <td class="tr">${fmtNum(p.stok_awal)} <span class="mono" style="color:var(--muted-foreground)">(${esc(p.lokasi_bin)})</span></td>
      <td><span class="badge ${p.status_stok === "SEGERA PESAN" ? "" : "badge-ok"}" data-variant="${p.status_stok === "SEGERA PESAN" ? "destructive" : ""}">${p.status_stok === "SEGERA PESAN" ? "≤ ROP" : "Aman"}</span></td>
      <td><span class="badge ${p.has_epq ? "badge-warn" : p.has_discount ? "badge-ok" : ""}" data-variant="${p.has_epq || p.has_discount ? "" : "secondary"}">${esc(p.recommended_badge)}</span></td>
    </tr>`
    )
    .join("");

  document.querySelector("#epqTable tbody").innerHTML = DASH.epq_list
    .map(
      (e) => `
    <tr class="clickable-row" onclick="openItem360('${e.item_id}')">
      <td><span class="item-link">${e.item_id}</span></td>
      <td>${esc(e.nama_item)}</td>
      <td class="tr">${fmtNum(e.demand_2027, 0)}</td>
      <td class="tr">${fmtNum(e.d_per_hari, 1)} / ${fmtNum(e.p_per_hari, 0)}</td>
      <td class="tr"><strong>${fmtNum(e.epq_qty)}</strong></td>
      <td class="tr">${fmtNum(e.eoq_qty)}</td>
      <td class="tr">${fmtRpFull(e.tc_epq_rp)}</td>
    </tr>`
    )
    .join("");

  document.getElementById("discTotalBadge").textContent = `Hemat ${fmtRp(DASH.kpi_hemat_diskon)}/thn`;
  document.querySelector("#discountTable tbody").innerHTML = DASH.discount_list
    .map(
      (d) => `
    <tr class="clickable-row" onclick="openItem360('${d.item_id}')">
      <td><span class="item-link">${d.item_id}</span></td>
      <td>${esc(d.nama_item)}</td>
      <td class="tr">${fmtNum(d.demand_2027, 0)}</td>
      <td class="tr">${fmtNum(d.eoq_t1)}</td>
      <td class="tr"><strong>${fmtNum(d.q_opt)} (T${d.best_tier})</strong></td>
      <td class="tr" style="color:var(--success);font-weight:700;">${fmtRpFull(d.penghematan_rp)}</td>
    </tr>`
    )
    .join("");
}

window.selectCatalogItem = (itemId) => {
  document.getElementById("quickAdvisorSelect").value = itemId;
  loadInlineAdvisor(itemId);
};

// ============================================================================
// VIEW 3: ARMADA & PERMINTAAN
// ============================================================================
function renderFleetView() {
  const { loc, alat } = getGlobalFilters();

  renderBentoHero("fleetHero", {
    kicker: "Akurasi Ramalan Terbaik (Rolling 18 Bulan)",
    display: `WMAPE ${fmtPct(DASH.kpi_wmape_ds16_m1, 2)}`,
    meta: `DS16 M+1 Firm · Jauh lebih akurat dari M+2 (${fmtPct(DASH.kpi_wmape_ds16_m2, 1)}) & DS15 (${fmtPct(DASH.kpi_wmape_ds15, 2)})`,
    stats: [
      { label: "WMAPE MA-3", value: fmtPct(DASH.kpi_wmape_ma3, 2), sub: "Responsif tren", tone: "val-success" },
      { label: "WMAPE MA-6", value: fmtPct(DASH.kpi_wmape_ma6, 2), sub: "Rata-rata stabil", tone: "val-primary" },
      { label: "Armada Aktif", value: `${DASH.fleet_units.length} Baris`, sub: "DS03 + mutasi 2027", tone: "val-warning" },
    ],
  });

  const monthsLbl = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const sumByYrMo = (yr) =>
    monthsLbl.map((_, idx) =>
      DASH.monthly_trends
        .filter(
          (t) =>
            t.tahun === yr &&
            t.bulan === idx + 1 &&
            (loc === "ALL" || t.loc_id === loc) &&
            (alat === "ALL" || t.alat === alat)
        )
        .reduce((s, x) => s + x.nilai_rp, 0)
    );

  renderChart("chartMonthlyTrend", {
    type: "line",
    data: {
      labels: monthsLbl,
      datasets: [
        { label: "Aktual 2025", data: sumByYrMo(2025), borderColor: "#94a3b8", tension: 0.3 },
        { label: "Aktual 2026", data: sumByYrMo(2026), borderColor: "#2563eb", tension: 0.3 },
        {
          label: "Ramalan 2027",
          data: sumByYrMo(2027),
          borderColor: "#d97706",
          backgroundColor: "rgba(234,179,8,0.12)",
          fill: true,
          borderWidth: 2.5,
          tension: 0.3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { y: { ticks: { callback: (v) => fmtRp(v) } } },
    },
  });

  const brs = ["BR01", "BR02", "BR03", "BR04"];
  const sumBr = (b, fn) =>
    DASH.forecasts
      .filter((f) => f.loc_id === b && (alat === "ALL" || f.alat === alat))
      .reduce((s, f) => s + fn(f), 0);

  renderChart("chartBranchForecast", {
    type: "bar",
    data: {
      labels: ["BR01 Tj. Enim", "BR02 Lahat", "BR03 Sangatta", "BR04 Bintuni"],
      datasets: [
        {
          label: "Aktual 2026",
          data: brs.map((b) => sumBr(b, (f) => (f.ramalan_2027 > 0 ? f.nilai_ramalan_rp / f.rasio_jam_27_26 : 0))),
          backgroundColor: "#94a3b8",
          borderRadius: 4,
        },
        {
          label: "Ramalan 2027",
          data: brs.map((b) => sumBr(b, (f) => f.nilai_ramalan_rp)),
          backgroundColor: "#1b365d",
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { y: { ticks: { callback: (v) => fmtRp(v) } } },
    },
  });

  renderForecastSubTable();
  renderFleetSubTable();
}

function renderForecastSubTable() {
  const { loc, alat } = getGlobalFilters();
  const q = document.getElementById("fcSearch").value.trim().toLowerCase();
  const rows = DASH.forecasts
    .filter(
      (f) =>
        (loc === "ALL" || f.loc_id === loc) &&
        (alat === "ALL" || f.alat === alat) &&
        (!q || f.item_id.toLowerCase().includes(q) || f.nama_item.toLowerCase().includes(q))
    )
    .slice(0, 100);

  document.querySelector("#forecastTable tbody").innerHTML = rows
    .map(
      (f) => `
    <tr class="clickable-row" onclick="openItem360('${f.item_id}')">
      <td>${f.loc_id}</td>
      <td><span class="item-link">${f.item_id}</span></td>
      <td>${esc(f.nama_item)}</td>
      <td class="tr">${fmtNum(f.akt_2026, 0)}</td>
      <td class="tr"><span class="badge ${f.rasio_jam_27_26 > 1.05 ? "badge-warn" : ""}" data-variant="${f.rasio_jam_27_26 > 1.05 ? "" : "secondary"}">${fmtPct(f.rasio_jam_27_26, 0)}</span></td>
      <td class="tr"><strong>${fmtNum(f.ramalan_2027, 1)}</strong></td>
      <td class="tr">${fmtPct(f.wmape_ma3, 0)} / ${fmtPct(f.wmape_ma6, 0)}</td>
      <td><span class="badge" data-variant="outline">${esc(f.best_method.replace(" + Koreksi Jam DS04", ""))}</span></td>
    </tr>`
    )
    .join("");
}

function renderFleetSubTable() {
  const { loc, alat } = getGlobalFilters();
  const q = document.getElementById("unitSearch").value.trim().toLowerCase();
  const eqtMap = { EQT01: "DT-90", EQT02: "BD-70", EQT03: "EX-200" };
  const rows = DASH.fleet_units.filter((u) => {
    const al = eqtMap[u.eqt_id] || u.eqt_id;
    if (loc !== "ALL" && u.loc_id !== loc) return false;
    if (alat !== "ALL" && al !== alat) return false;
    if (q && !u.nomor_lambung.toLowerCase().includes(q) && !u.loc_id.toLowerCase().includes(q) && !u.status.toLowerCase().includes(q)) return false;
    return true;
  });

  document.querySelector("#fleetTable tbody").innerHTML = rows
    .map(
      (u) => `
    <tr>
      <td class="mono"><strong>${esc(u.nomor_lambung)}</strong></td>
      <td>${eqtMap[u.eqt_id] || u.eqt_id}</td>
      <td><span class="badge" data-variant="secondary">${u.loc_id}</span></td>
      <td>${esc(u.tgl_mulai)}</td>
      <td>${esc(u.tgl_selesai || "Aktif")}</td>
      <td class="tr">${u.tahun_buat}</td>
      <td class="tr">${fmtNum(u.hm_awal)}</td>
      <td><span class="badge ${u.status.includes("Mutasi") || u.tgl_mulai.startsWith("2027") ? "badge-warn" : "badge-ok"}">${esc(u.status)}</span></td>
    </tr>`
    )
    .join("");
}

// ============================================================================
// VIEW 4: MRP & CRC (26 MINGGU)
// ============================================================================
function renderMrpView() {
  const totWo = DASH.mrp_items.filter((m) => m.make_buy === "Make").reduce((s, m) => s + m.total_por_26w, 0);
  const totPo = DASH.mrp_items.filter((m) => m.make_buy === "Buy").reduce((s, m) => s + m.total_por_26w, 0);
  const totVal = DASH.mrp_items.reduce((s, m) => s + m.nilai_por_pd_rp, 0);

  renderBentoHero("mrpHero", {
    kicker: "Alert Jadwal MRP Multi-Level · HQ01 & CRC",
    display: `${DASH.kpi_past_due_count} Item Past Due`,
    meta: "Rilis jatuh pada Minggu ≤ 0 · Wajib expedite udara / lembur CRC di W1",
    stats: [
      { label: "Rilis WO Make", value: `${fmtNum(totWo)} u`, sub: "Jan–Jun 2027 (26W)", tone: "val-warning" },
      { label: "Rilis PO Buy", value: `${fmtNum(totPo)} u`, sub: "Subkomponen BOM", tone: "val-primary" },
      { label: "Nilai Rilis 26W", value: fmtRp(totVal), sub: "116 item LLC 0–2", tone: "val-danger" },
    ],
  });

  renderChart("chartMrpWeekly", {
    type: "bar",
    data: {
      labels: Array.from({ length: 26 }, (_, i) => `W${i + 1}`),
      datasets: [
        { label: "WO Make (CRC)", data: DASH.mrp_weekly_wo, backgroundColor: "#eab308" },
        { label: "PO Buy", data: DASH.mrp_weekly_po, backgroundColor: "#1b365d" },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { x: { stacked: true }, y: { stacked: true } },
    },
  });

  const pds = DASH.mrp_items
    .filter((m) => m.past_due_qty > 0)
    .sort((a, b) => b.nilai_por_pd_rp - a.nilai_por_pd_rp);
  document.getElementById("pastDueBadge").textContent = `${pds.length} Item`;
  document.querySelector("#pastDueTable tbody").innerHTML = pds
    .map(
      (m) => `
    <tr class="clickable-row" onclick="selectMrpItem('${m.item_id}')">
      <td><span class="item-link" onclick="event.stopPropagation();openItem360('${m.item_id}')">${m.item_id}</span></td>
      <td><strong>${esc(m.nama_item)}</strong></td>
      <td><span class="badge" data-variant="secondary">${m.llc_label}</span></td>
      <td>${m.make_buy}</td>
      <td class="tr">${m.lt_minggu}W</td>
      <td class="tr" style="color:var(--destructive);font-weight:800;">${fmtNum(m.past_due_qty)}</td>
      <td><span class="badge ${m.make_buy === "Make" ? "badge-warn" : ""}" data-variant="${m.make_buy === "Make" ? "" : "destructive"}">${m.make_buy === "Make" ? "Lembur WO" : "Expedite Udara"}</span></td>
    </tr>`
    )
    .join("");

  renderSingleMrpGrid(document.getElementById("mrpItemSelect").value || "ITM-0068");
  renderOpenOrdersSubTable();

  document.querySelector("#wcTable tbody").innerHTML = DASH.work_centers
    .map(
      (w) => `
    <tr>
      <td class="mono"><strong>${w.wc_id}</strong></td>
      <td>${esc(w.nama_wc)}</td>
      <td>${w.loc_id}</td>
      <td class="tr">${w.jam_per_hari}j × ${w.jumlah_stasiun}</td>
      <td class="tr">${fmtRp(w.biaya_setup_batch)}</td>
      <td class="tr">${fmtRpFull(w.tarif_tk_jam)}</td>
    </tr>`
    )
    .join("");
}

window.selectMrpItem = (iid) => {
  document.getElementById("mrpItemSelect").value = iid;
  renderSingleMrpGrid(iid);
};

function renderSingleMrpGrid(itemId) {
  const m = DASH.mrp_items.find((x) => x.item_id === itemId);
  if (!m) return;
  const wks = Array.from({ length: 26 }, (_, i) => `<th class="tr">W${i + 1}</th>`).join("");
  const rowFmt = (lbl, arr, highlight = false) => `
    <tr class="${highlight ? "row-win" : ""}">
      <td style="white-space:nowrap;"><strong>${lbl}</strong></td>
      ${arr.map((v) => `<td class="tr">${v > 0 ? fmtNum(v) : "·"}</td>`).join("")}
    </tr>`;
  document.getElementById("mrpSingleGridWrap").innerHTML = `
    <div class="mrp-meta-strip">
      <span><strong>${m.item_id}</strong> — ${esc(m.nama_item)}</span>
      <span class="badge" data-variant="primary">${m.llc_label}${m.is_shared ? " ★ Shared" : ""}</span>
      <span>LT: <strong>${m.lt_hari}h (${m.lt_minggu}W)</strong></span>
      <span>Stok HQ01: <strong>${fmtNum(m.stok_awal_hq)}</strong></span>
      <span style="color:${m.past_due_qty > 0 ? "var(--destructive)" : "var(--success)"};font-weight:700;">Past Due: ${fmtNum(m.past_due_qty)}</span>
    </div>
    <table class="table">
      <thead><tr><th>Metrik MRP</th>${wks}</tr></thead>
      <tbody>
        ${rowFmt("Gross Req", m.gr)}
        ${rowFmt("Sched. Receipts", m.sr)}
        ${rowFmt("Proj. On-Hand", m.poh)}
        ${rowFmt("Net Req", m.nr)}
        ${rowFmt("Planned Release", m.por, true)}
      </tbody>
    </table>`;
}

function renderOpenOrdersSubTable() {
  const jf = document.getElementById("openOrderFilter").value;
  const rows = DASH.open_orders.filter((o) => jf === "ALL" || o.jenis_order === jf);
  document.querySelector("#openOrdersTable tbody").innerHTML = rows
    .map(
      (o) => `
    <tr class="clickable-row" onclick="openItem360('${o.item_id}')">
      <td class="mono"><strong>${esc(o.order_id)}</strong></td>
      <td><span class="badge ${o.jenis_order === "WO" ? "badge-warn" : ""}" data-variant="${o.jenis_order === "WO" ? "" : "secondary"}">${o.jenis_order}</span></td>
      <td><span class="item-link">${o.item_id}</span></td>
      <td>${o.loc_tujuan}</td>
      <td class="tr"><strong>${fmtNum(o.qty)}</strong></td>
      <td>${esc(o.tgl_eta)}</td>
      <td>${esc(o.status)}</td>
    </tr>`
    )
    .join("");
}

// ============================================================================
// VIEW 5: SIMULASI BIAYA & RUTE
// ============================================================================
function renderLogisticsView() {
  const savPct = DASH.kpi_biaya_eksisting_f5 > 0 ? DASH.kpi_penghematan_f5 / DASH.kpi_biaya_eksisting_f5 : 0;

  renderBentoHero("costHero", {
    kicker: "Penghematan Bersih Skenario Aktif",
    display: `${fmtRp(DASH.kpi_penghematan_f5)} /thn`,
    meta: `↓ ${fmtPct(savPct, 1)} dari eksisting ${fmtRp(DASH.kpi_biaya_eksisting_f5)}`,
    stats: [
      { label: "Biaya Eksisting", value: fmtRp(DASH.kpi_biaya_eksisting_f5), sub: "Baseline awal", tone: "val-danger" },
      { label: "Simulasi Aktif", value: fmtRp(DASH.kpi_biaya_simulasi_f5), sub: "Sesuai toggle & slider", tone: "val-success" },
      { label: "Biaya Gudang", value: fmtRp(DASH.kpi_biaya_persediaan_2027), sub: `SS ${fmtRp(DASH.kpi_nilai_safety_stock)}`, tone: "val-primary" },
    ],
  });

  const groups = [
    "1. Impor Langsung vs HQ01",
    "2. Ekspedisi Udara vs Downtime",
    "3. Konsolidasi & Diskon DS14",
  ];
  const sumGrp = (g, field) =>
    DASH.cost_cases.filter((c) => c.kelompok === g).reduce((s, c) => s + c[field], 0);

  renderChart("chartCostSim", {
    type: "bar",
    data: {
      labels: ["1. Impor Ban OTR", "2. Udara vs Downtime", "3. Diskon DS14"],
      datasets: [
        { label: "Eksisting", data: groups.map((g) => sumGrp(g, "biaya_eksisting_rp")), backgroundColor: "#94a3b8", borderRadius: 4 },
        { label: "Simulasi Aktif", data: groups.map((g) => sumGrp(g, "biaya_aktif_rp")), backgroundColor: "#15803d", borderRadius: 4 },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { y: { ticks: { callback: (v) => fmtRp(v) } } },
    },
  });

  // 4 Concise Decision Action Rows (replacing wall-of-text memo)
  const s1 = sumGrp(groups[0], "penghematan_aktif_rp");
  const s2 = sumGrp(groups[1], "penghematan_aktif_rp");
  const s3 = sumGrp(groups[2], "penghematan_aktif_rp");
  const items = [
    { title: "Impor Langsung BR03 & BR04", sub: "Potong transit HQ01 (-7 s/d 10 hr)", on: PARAMS.opt_direct_import, val: fmtRp(s1) },
    { title: "SOP Kargo Udara Komponen Vital", sub: "Hindari downtime alat berat", on: PARAMS.opt_air_expedite, val: fmtRp(s2) },
    { title: "Kontrak Konsolidasi Diskon DS14", sub: "Kunci harga Tier 3 (12 item)", on: PARAMS.opt_consolidation, val: fmtRp(s3) },
    { title: `Tindak Lanjut ${DASH.kpi_past_due_count} Past Due MRP`, sub: `SL ${fmtPct(PARAMS.sl_v, 0)}/${fmtPct(PARAMS.sl_e, 0)}/${fmtPct(PARAMS.sl_d, 0)}`, on: true, val: "Prioritas W1" },
  ];
  document.getElementById("memoSummaryBox").innerHTML = items
    .map(
      (it) => `
    <div class="decision-row">
      <div>
        <div class="decision-title">${it.title}</div>
        <div class="decision-sub">${it.sub}</div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <span class="badge ${it.on ? "badge-ok" : ""}" data-variant="${it.on ? "" : "secondary"}">${it.on ? "Aktif" : "Off"}</span>
        <span class="decision-val">${it.on ? it.val : "Rp 0"}</span>
      </div>
    </div>`
    )
    .join("");

  document.querySelector("#costCasesTable tbody").innerHTML = DASH.cost_cases
    .map(
      (c) => `
    <tr class="${c.item_id.startsWith("ITM-") ? "clickable-row" : ""}" ${c.item_id.startsWith("ITM-") ? `onclick="openItem360('${c.item_id}')"` : ""}>
      <td><strong>${esc(c.kelompok)}</strong></td>
      <td>${c.loc_id}</td>
      <td class="mono">${c.item_id.startsWith("ITM-") ? `<span class="item-link">${c.item_id}</span>` : esc(c.item_id)}</td>
      <td>${esc(c.skenario)}</td>
      <td class="tr">${fmtRp(c.biaya_eksisting_rp)}</td>
      <td class="tr">${fmtRp(c.biaya_aktif_rp)}</td>
      <td class="tr" style="color:${c.penghematan_aktif_rp > 0 ? "var(--success)" : "var(--muted-foreground)"};font-weight:700;">${fmtRp(c.penghematan_aktif_rp)}</td>
      <td>${esc(c.alasan_teknis)}</td>
    </tr>`
    )
    .join("");

  document.querySelector("#lanesTable tbody").innerHTML = DASH.lanes
    .map(
      (l) => `
    <tr>
      <td class="mono"><strong>${l.lane_id}</strong></td>
      <td>${esc(l.dari_node)} → <strong>${l.ke_loc_id}</strong></td>
      <td>${esc(l.moda)}</td>
      <td class="tr">${l.transit_hari + l.clearance_hari}h</td>
      <td class="tr">${fmtRp(l.biaya_tetap)}</td>
      <td class="tr">${fmtRpFull(l.biaya_per_kg)}</td>
      <td><span class="badge" data-variant="${l.jenis_rute.includes("ekspedisi") ? "destructive" : "secondary"}">${esc(l.jenis_rute)}</span></td>
    </tr>`
    )
    .join("");

  document.querySelector("#suppliersTable tbody").innerHTML = DASH.suppliers
    .map(
      (s) => `
    <tr>
      <td class="mono"><strong>${s.supplier_id}</strong></td>
      <td>${esc(s.nama_supplier)}</td>
      <td>${esc(s.kota)}, ${esc(s.negara)}</td>
      <td><span class="badge ${s.lokal_impor === "Impor" ? "badge-warn" : ""}" data-variant="${s.lokal_impor === "Impor" ? "" : "secondary"}">${s.lokal_impor}</span></td>
      <td class="tr">±${s.variasi_lt_hari}h</td>
      <td>${esc(s.incoterm)}</td>
    </tr>`
    )
    .join("");
}

// ============================================================================
// VIEW 6: DATASET EXPLORER (DS00 - DS19)
// ============================================================================
async function loadExplorerTable(code) {
  const wrap = document.getElementById("explorerTableWrap");
  wrap.innerHTML = `<div style="padding:14px;color:var(--muted-foreground);">Memuat ${esc(code)}...</div>`;
  try {
    CURRENT_EXPLORER_TABLE = await invoke("get_raw_dataset", { code });
    renderExplorerRows();
  } catch (e) {
    wrap.innerHTML = `<div style="padding:14px;color:var(--destructive);">Gagal memuat: ${esc(e)}</div>`;
  }
}

function renderExplorerRows() {
  const t = CURRENT_EXPLORER_TABLE;
  if (!t) return;
  const q = document.getElementById("explorerSearch").value.trim().toLowerCase();
  const filtered = q ? t.rows.filter((r) => r.some((cell) => cell.toLowerCase().includes(q))) : t.rows;
  const shown = filtered.slice(0, 500);
  document.getElementById("explorerCountBadge").textContent =
    filtered.length > 500 ? `500 / ${filtered.length} baris` : `${filtered.length} baris`;

  const ths = t.headers
    .map((h, i) => {
      const kb = t.key_badges[i];
      const badge = kb ? ` <span class="badge badge-warn">${esc(kb)}</span>` : "";
      return `<th>${esc(h)}${badge}</th>`;
    })
    .join("");

  const trs = shown
    .map(
      (r) =>
        `<tr>${r
          .map((c) => (/^ITM-\d{4}$/.test(c) ? `<td><span class="item-link" onclick="openItem360('${c}')">${c}</span></td>` : `<td>${esc(c)}</td>`))
          .join("")}</tr>`
    )
    .join("");

  document.getElementById("explorerTableWrap").innerHTML = `
    <table class="table">
      <thead><tr>${ths}</tr></thead>
      <tbody>${trs}</tbody>
    </table>`;
}

// ============================================================================
// SLIDE-OVER SHEET: ITEM 360° & DECISION ADVISOR
// ============================================================================
async function openItem360(itemId) {
  const drawer = document.getElementById("itemDrawer");
  const backdrop = document.getElementById("drawerBackdrop");
  const body = document.getElementById("drawerBody");
  drawer.classList.add("open");
  backdrop.classList.add("open");
  drawer.setAttribute("aria-hidden", "false");
  backdrop.setAttribute("aria-hidden", "false");
  document.getElementById("drwTitle").textContent = `${itemId} — Memuat...`;
  body.innerHTML = `<div style="padding:12px;color:var(--muted-foreground);">Menghitung komparasi metode...</div>`;

  try {
    const d = await invoke("get_item_360", { itemId, params: PARAMS });
    const it = d.item;
    document.getElementById("drwKicker").textContent = `PN ${it.part_number} · ${it.dipakai_pada}`;
    document.getElementById("drwTitle").textContent = `${it.item_id} — ${it.nama_item}`;
    document.getElementById("drwBadges").innerHTML = `
      <span class="badge ${it.kritikalitas_ved === "V" ? "" : "badge-warn"}" data-variant="${it.kritikalitas_ved === "V" ? "destructive" : ""}">VED ${it.kritikalitas_ved}</span>
      <span class="badge" data-variant="secondary">${esc(it.kategori)} · ${it.make_buy}</span>
      <span class="badge" data-variant="outline">${esc(d.llc_label)}${d.is_shared ? " ★ Shared" : ""}</span>
      ${it.wc_id ? `<span class="badge badge-ok">${it.wc_id}</span>` : ""}
    `;

    const methRows = d.method_comparisons
      .map(
        (m) => `
      <tr class="${m.direkomendasikan ? "row-win" : ""}">
        <td><strong>${esc(m.metode)}</strong></td>
        <td>${m.direkomendasikan ? '<span class="badge badge-ok">Terbaik</span>' : m.layak ? '<span class="badge" data-variant="secondary">Layak</span>' : '<span class="badge" data-variant="destructive">Tidak</span>'}</td>
        <td class="tr">${m.layak ? fmtNum(m.ukuran_lot_q) : "—"}</td>
        <td class="tr">${m.layak ? fmtRpFull(m.harga_satuan_rp) : "—"}</td>
        <td class="tr"><strong>${m.layak ? fmtRpFull(m.total_biaya_tahunan_rp) : "—"}</strong></td>
        <td>${esc(m.catatan_analisa)}</td>
      </tr>`
      )
      .join("");

    const routeRows = d.route_comparisons
      .map(
        (r) => `
      <tr>
        <td><strong>${r.loc_id}</strong></td>
        <td>${esc(r.pola_pasok)}</td>
        <td>${esc(r.lane_reguler)} (${r.lt_reguler_hari}h · ${fmtRp(r.ongkir_reguler_rp)})</td>
        <td>${r.lt_udara_hari != null ? `${esc(r.lane_udara)} (${r.lt_udara_hari}h · ${fmtRp(r.ongkir_udara_rp)})` : "—"}</td>
        <td class="tr">${r.breakeven_jam_downtime != null ? `<strong>${fmtNum(r.breakeven_jam_downtime, 1)} jam</strong>` : "—"}</td>
        <td>${esc(r.rekomendasi_rute)}</td>
      </tr>`
      )
      .join("");

    const brRows = d.branch_policies
      .map(
        (p) => `
      <tr>
        <td><strong>${p.loc_id}</strong></td>
        <td class="mono">${esc(p.lokasi_bin)}</td>
        <td class="tr">${fmtNum(p.d_2027, 1)}</td>
        <td class="tr">${fmtNum(p.stok_awal)}</td>
        <td class="tr"><strong>${fmtNum(p.rop_qty)}</strong></td>
        <td class="tr">${fmtNum(p.safety_stock_qty)}</td>
        <td class="tr">${fmtNum(p.eoq_qty)}</td>
        <td><span class="badge ${p.status_stok === "SEGERA PESAN" ? "" : "badge-ok"}" data-variant="${p.status_stok === "SEGERA PESAN" ? "destructive" : ""}">${p.status_stok === "SEGERA PESAN" ? "≤ ROP" : "Aman"}</span></td>
      </tr>`
      )
      .join("");

    const pHtml = d.bom_parents.length
      ? d.bom_parents.map((b) => `<button class="btn" data-variant="outline" data-size="sm" onclick="openItem360('${b.item_id}')">↑ ${b.item_id} ${esc(b.nama_item)} (×${b.qty_per_induk})</button>`).join("")
      : `<span class="muted-hint">Top-Level / Independen</span>`;

    const cHtml = d.bom_children.length
      ? d.bom_children.map((b) => `<button class="btn" data-variant="secondary" data-size="sm" onclick="openItem360('${b.item_id}')">↓ ${b.item_id} ${esc(b.nama_item)} (×${b.qty_per_induk})</button>`).join("")
      : `<span class="muted-hint">Tanpa subkomponen anak</span>`;

    body.innerHTML = `
      <div class="hero-primary" style="padding:18px 20px;gap:6px;">
        <div class="hero-kicker">Keputusan Metode Terbaik</div>
        <div style="font-size:22px;font-weight:800;letter-spacing:-0.02em;">${esc(d.headline_metode_terbaik)}</div>
        <div class="hero-meta" style="margin-top:2px;">${esc(d.headline_alasan)}</div>
      </div>

      <div class="spec-grid">
        <div class="spec-box"><span>Harga Standar</span><strong>${fmtRp(it.harga_standar)} / ${esc(it.satuan)}</strong></div>
        <div class="spec-box"><span>Berat &amp; Umur</span><strong>${fmtNum(it.berat_kg, 1)} kg · ${it.umur_simpan_bulan > 0 ? it.umur_simpan_bulan + " bln" : "∞"}</strong></div>
        <div class="spec-box"><span>Pemasok</span><strong>${esc(it.asal)} ${it.supplier_utama_id ? `(${it.supplier_utama_id})` : ""}</strong></div>
        <div class="spec-box"><span>Demand 2027</span><strong>${fmtNum(d.total_demand_2027, 1)} ${esc(it.satuan)}</strong></div>
      </div>

      <article class="card" data-size="sm">
        <header><h3>1. Komparasi Metode Lot</h3></header>
        <section class="flush-table"><div class="table-container"><table class="table">
          <thead><tr><th>Metode</th><th>Status</th><th class="tr">Lot Q*</th><th class="tr">Harga</th><th class="tr">Total/Thn</th><th>Analisa</th></tr></thead>
          <tbody>${methRows}</tbody>
        </table></div></section>
      </article>

      <article class="card" data-size="sm">
        <header><h3>2. Rute &amp; Titik Impas Udara vs Downtime</h3></header>
        <section class="flush-table"><div class="table-container"><table class="table">
          <thead><tr><th>Tujuan</th><th>Pola</th><th>Reguler</th><th>Udara</th><th class="tr">Impas</th><th>Rekomendasi</th></tr></thead>
          <tbody>${routeRows || '<tr><td colspan="6">Produksi internal HQ01</td></tr>'}</tbody>
        </table></div></section>
      </article>

      ${
        brRows
          ? `<article class="card" data-size="sm">
              <header><h3>3. Stok Cabang, Rak/Bin &amp; ROP</h3></header>
              <section class="flush-table"><div class="table-container"><table class="table">
                <thead><tr><th>Cabang</th><th>Bin</th><th class="tr">D 27</th><th class="tr">Stok</th><th class="tr">ROP</th><th class="tr">SS</th><th class="tr">EOQ</th><th>Status</th></tr></thead>
                <tbody>${brRows}</tbody>
              </table></div></section>
            </article>`
          : ""
      }

      <article class="card" data-size="sm">
        <header><h3>4. Struktur BOM (DS07) &amp; Hierarki</h3></header>
        <section>
          <div class="muted-hint">${d.sistem_hierarki.length ? esc(d.sistem_hierarki.join(" · ")) : esc(it.dipakai_pada)}</div>
          <div class="bom-chips">${pHtml}</div>
          <div class="bom-chips">${cHtml}</div>
        </section>
      </article>

      <article class="card" data-size="sm">
        <header><h3>5. Pemakaian Aktual 2025–2026 (DS17)</h3></header>
        <section><div class="chart-box" style="height:175px;"><canvas id="chartDrawerHist"></canvas></div></section>
      </article>
    `;

    renderChart("chartDrawerHist", {
      type: "bar",
      data: {
        labels: d.history_labels,
        datasets: [{ label: `Aktual (${it.satuan})`, data: d.history_actual_qty, backgroundColor: "#1b365d", borderRadius: 3 }],
      },
      options: { responsive: true, maintainAspectRatio: false },
    });
  } catch (e) {
    body.innerHTML = `<div style="color:var(--destructive);padding:12px;">Gagal memuat: ${esc(e)}</div>`;
  }
}
window.openItem360 = openItem360;

function closeDrawer() {
  const drawer = document.getElementById("itemDrawer");
  const backdrop = document.getElementById("drawerBackdrop");
  drawer.classList.remove("open");
  backdrop.classList.remove("open");
  drawer.setAttribute("aria-hidden", "true");
  backdrop.setAttribute("aria-hidden", "true");
}

// ============================================================================
// INIT & EVENT LISTENERS
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
  // Restore saved sidebar preference
  try {
    if (localStorage.getItem("aabn_rail_collapsed") === "1") {
      document.getElementById("appShell").classList.add("rail-collapsed");
    }
  } catch (_) {}

  document.getElementById("btnToggleSidebar").addEventListener("click", toggleRail);
  document.getElementById("btnRailCollapse").addEventListener("click", toggleRail);
  document.getElementById("navRail").addEventListener("transitionend", (e) => {
    if (e.propertyName === "width") {
      Object.values(CHARTS).forEach((c) => c && c.resize());
    }
  });
  document.getElementById("btnParamChip").addEventListener("click", () => switchView("logistics"));

  document.querySelectorAll(".rail-item[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.getElementById("btnReloadExcel").addEventListener("click", () => loadState(true));
  document.getElementById("globalLocFilter").addEventListener("change", renderAllViews);
  document.getElementById("globalAlatFilter").addEventListener("change", renderAllViews);

  ["catSearch", "catKategori", "catAbc", "catVed", "catStatus", "catMethodFilter"].forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener("input", renderCatalogView);
    el.addEventListener("change", renderCatalogView);
  });

  document.getElementById("quickAdvisorSelect").addEventListener("change", (e) => loadInlineAdvisor(e.target.value));
  document.getElementById("btnOpenFull360").addEventListener("click", () => openItem360(document.getElementById("quickAdvisorSelect").value));

  document.getElementById("fcSearch").addEventListener("input", renderForecastSubTable);
  document.getElementById("unitSearch").addEventListener("input", renderFleetSubTable);
  document.getElementById("mrpItemSelect").addEventListener("change", (e) => renderSingleMrpGrid(e.target.value));
  document.getElementById("btnMrpOpen360").addEventListener("click", () => openItem360(document.getElementById("mrpItemSelect").value));
  document.getElementById("openOrderFilter").addEventListener("change", renderOpenOrdersSubTable);

  document.getElementById("explorerSelect").addEventListener("change", (e) => loadExplorerTable(e.target.value));
  document.getElementById("explorerSearch").addEventListener("input", renderExplorerRows);

  // Simulator sliders & switches
  const sliderIds = ["rngSlV", "rngSlE", "rngSlD", "rngHoldM", "rngOrdM"];
  sliderIds.forEach((id) => syncSliderTrack(document.getElementById(id)));

  let simTimer = null;
  const triggerSim = () => {
    sliderIds.forEach((id) => syncSliderTrack(document.getElementById(id)));
    PARAMS.sl_v = parseFloat(document.getElementById("rngSlV").value);
    PARAMS.sl_e = parseFloat(document.getElementById("rngSlE").value);
    PARAMS.sl_d = parseFloat(document.getElementById("rngSlD").value);
    PARAMS.hold_mult = parseFloat(document.getElementById("rngHoldM").value);
    PARAMS.order_mult = parseFloat(document.getElementById("rngOrdM").value);
    PARAMS.opt_direct_import = document.getElementById("chkDirectImport").checked;
    PARAMS.opt_air_expedite = document.getElementById("chkAirExpedite").checked;
    PARAMS.opt_consolidation = document.getElementById("chkConsolidation").checked;

    document.getElementById("lblSlV").textContent = `${(PARAMS.sl_v * 100).toFixed(1)}%`;
    document.getElementById("lblSlE").textContent = `${(PARAMS.sl_e * 100).toFixed(1)}%`;
    document.getElementById("lblSlD").textContent = `${(PARAMS.sl_d * 100).toFixed(1)}%`;
    document.getElementById("lblHoldM").textContent = `${Math.round(PARAMS.hold_mult * 100)}%`;
    document.getElementById("lblOrdM").textContent = `${Math.round(PARAMS.order_mult * 100)}%`;

    clearTimeout(simTimer);
    simTimer = setTimeout(async () => {
      await loadState(false);
      loadInlineAdvisor(document.getElementById("quickAdvisorSelect").value || "ITM-0014");
    }, 60);
  };

  sliderIds.forEach((id) => document.getElementById(id).addEventListener("input", triggerSim));
  ["chkDirectImport", "chkAirExpedite", "chkConsolidation"].forEach((id) =>
    document.getElementById(id).addEventListener("change", triggerSim)
  );

  document.getElementById("btnResetSim").addEventListener("click", () => {
    PARAMS = { ...DEFAULT_PARAMS };
    document.getElementById("rngSlV").value = PARAMS.sl_v;
    document.getElementById("rngSlE").value = PARAMS.sl_e;
    document.getElementById("rngSlD").value = PARAMS.sl_d;
    document.getElementById("rngHoldM").value = PARAMS.hold_mult;
    document.getElementById("rngOrdM").value = PARAMS.order_mult;
    document.getElementById("chkDirectImport").checked = true;
    document.getElementById("chkAirExpedite").checked = true;
    document.getElementById("chkConsolidation").checked = true;
    triggerSim();
  });

  document.getElementById("btnCloseDrawer").addEventListener("click", closeDrawer);
  document.getElementById("drawerBackdrop").addEventListener("click", closeDrawer);

  // Global Omnisearch (Ctrl+K, zero animation)
  const sInput = document.getElementById("globalSearchInput");
  const sDrop = document.getElementById("globalSearchDropdown");
  let searchTimer = null;

  sInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    const q = sInput.value.trim();
    if (!q) {
      sDrop.classList.add("hidden");
      return;
    }
    searchTimer = setTimeout(async () => {
      const hits = await invoke("search_global", { query: q });
      if (!hits.length) {
        sDrop.innerHTML = `<div style="padding:10px;color:var(--muted-foreground);">Tidak ada hasil untuk "${esc(q)}"</div>`;
      } else {
        sDrop.innerHTML = hits
          .map(
            (h, idx) => `
          <div class="search-hit" data-idx="${idx}">
            <div class="hit-top">
              <span>${esc(h.title)}</span>
              <span class="badge" data-variant="secondary">${esc(h.category)}</span>
            </div>
            <div class="hit-sub">${esc(h.subtitle)}</div>
          </div>`
          )
          .join("");
        sDrop.querySelectorAll(".search-hit").forEach((el, idx) => {
          el.addEventListener("click", () => {
            const h = hits[idx];
            sDrop.classList.add("hidden");
            sInput.value = "";
            if (h.item_id) openItem360(h.item_id);
            else if (h.ds_code) {
              document.getElementById("explorerSelect").value = h.ds_code;
              loadExplorerTable(h.ds_code);
              switchView("explorer");
            } else if (h.target_view) switchView(h.target_view);
          });
        });
      }
      sDrop.classList.remove("hidden");
    }, 70);
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".omnisearch-wrap")) sDrop.classList.add("hidden");
  });

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      sInput.focus();
      sInput.select();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
      e.preventDefault();
      toggleRail();
    } else if (e.key === "Escape") {
      sDrop.classList.add("hidden");
      closeDrawer();
    }
  });

  loadState(false);
});
