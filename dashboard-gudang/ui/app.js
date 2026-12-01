// Warehouse Control Tower & Smart Decision Advisor — Opsi B (Hybrid Surface-Flow) Controller
const invoke = window.__TAURI__
  ? window.__TAURI__.core.invoke
  : async () => { throw new Error("Tauri runtime tidak aktif"); };

let DASH = null;
let CURRENT_VIEW = "tower";
let CURRENT_EXPLORER_TABLE = null;
let CHARTS = {};

// Calendar state (H1 2027: 1 = Januari .. 6 = Juni)
let CAL_MONTH = 1;
let CAL_PINNED_ISO = null;
let CAL_HOVER_HIDE_TIMER = null;
const MONTH_NAMES_ID = [
  "",
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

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

function fmtIsoDateId(iso) {
  if (!iso || iso.length < 10) return iso || "";
  const [y, m, d] = iso.split("-").map((x) => parseInt(x, 10));
  return `${d} ${MONTH_NAMES_ID[m] || m} ${y}`;
}

function toneBadgeClass(tone) {
  if (tone === "ok") return "badge-ok";
  if (tone === "warn") return "badge-warn";
  if (tone === "danger") return "badge-danger";
  return "badge-navy";
}

function fmtLocBadge(locId, withType = false) {
  const id = String(locId || "").trim();
  if (id === "HQ01") {
    return `<span class="badge badge-hq">${withType ? "HQ01 · Pusat" : "HQ01"}</span>`;
  }
  if (/^BR0[1-4]$/.test(id)) {
    return `<span class="badge badge-branch">${withType ? `${id} · Cabang` : id}</span>`;
  }
  return `<span class="badge" data-variant="secondary">${esc(id || "—")}</span>`;
}

// ============================================================================
// HELPER: HYBRID EDITORIAL HERO (OPEN HEADLINE + 3 BOXED KPI BADGE CARDS)
// ============================================================================
function renderEditorialHero(elId, { kicker, bigVal, unit = "", metaHtml = "", actionsHtml = "", metrics = [] }) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.innerHTML = `
    <div class="ed-main">
      <div class="ed-kicker" title="${esc(kicker)}">${esc(kicker)}</div>
      <div class="ed-headline">
        <div class="ed-big" title="${esc(bigVal)}">${esc(bigVal)}</div>
        ${unit ? `<span class="ed-unit">${esc(unit)}</span>` : ""}
      </div>
      ${metaHtml ? `<div class="ed-meta">${metaHtml}</div>` : ""}
      ${actionsHtml ? `<div class="ed-actions">${actionsHtml}</div>` : ""}
    </div>
    <div class="ed-metrics">
      ${metrics
        .map(
          (m) => `
        <div class="ed-col">
          <div class="ed-col-top">
            <div class="ed-lbl" title="${esc(m.label)}">${esc(m.label)}</div>
            <span class="ed-dot ${m.tone || "val-primary"}" aria-hidden="true"></span>
          </div>
          <div class="ed-val ${m.tone || "val-primary"}" title="${esc(m.value)}">${esc(m.value)}</div>
          <div class="ed-sub">${esc(m.sub || "")}</div>
        </div>`
        )
        .join("")}
    </div>`;
}

// Sync Basecoat CSS range slider fill variable
function syncSliderTrack(el) {
  if (!el) return;
  const min = parseFloat(el.min) || 0;
  const max = parseFloat(el.max) || 100;
  const val = parseFloat(el.value) || 0;
  el.style.setProperty("--slider-value", `${((val - min) / (max - min)) * 100}%`);
}

// Sidebar collapse (208px ↔ 60px Icon Rail); chart resize happens cleanly on transitionend
function setRailCollapsed(collapsed) {
  const shell = document.getElementById("appShell");
  shell.classList.toggle("rail-collapsed", collapsed);
  try {
    localStorage.setItem("aabn_rail_collapsed", collapsed ? "1" : "0");
  } catch (_) {}
}

function toggleRail() {
  const shell = document.getElementById("appShell");
  setRailCollapsed(!shell.classList.contains("rail-collapsed"));
}

function switchView(viewName) {
  CURRENT_VIEW = viewName;
  if (viewName !== "calendar") {
    closeCalPopover(true);
  }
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

// Anti-flicker in-place Chart.js updater
function renderChart(canvasId, config) {
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;
  const existing = CHARTS[canvasId];
  if (existing && existing.config.type === config.type) {
    existing.data.labels = config.data.labels;
    existing.data.datasets = config.data.datasets;
    if (config.options) {
      existing.options = config.options;
    }
    existing.update("none");
    return;
  }
  if (existing) existing.destroy();
  CHARTS[canvasId] = new Chart(ctx, config);
}

// ============================================================================
// LOAD & REFRESH STATE FROM RUST (MONOTONIC SEQ GUARD + ZERO TOPBAR JITTER)
// ============================================================================
let stateSeq = 0;
let advisorNeedsRefresh = false;

async function loadState(isReload = false, isSimUpdate = false) {
  const mySeq = ++stateSeq;
  const btn = document.getElementById("btnReloadExcel");
  const lbl = btn ? btn.querySelector("span") : null;
  if (isReload && btn) {
    if (lbl) lbl.textContent = "Memuat...";
    btn.disabled = true;
  }
  try {
    const fresh = await invoke(isReload ? "reload_datasets" : "get_dashboard_state", {
      params: PARAMS,
    });
    if (mySeq !== stateSeq) return; // drop stale out-of-order response
    DASH = fresh;
    const dirBadge = document.getElementById("dataDirBadge");
    if (dirBadge) {
      dirBadge.textContent = `${DASH.datasets_meta.length} File Excel`;
      dirBadge.title = DASH.data_dir;
    }
    updateTopParamChip();
    populateStaticSelectorsOnce();
    if (isSimUpdate) {
      advisorNeedsRefresh = true;
      renderActiveView();
    } else {
      renderAllViews();
    }
  } catch (err) {
    if (!isSimUpdate) console.error("Gagal membaca data Excel:", err);
  } finally {
    if (isReload && btn) {
      if (lbl) lbl.textContent = "Reload";
      btn.disabled = false;
    }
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
  const el = document.getElementById("topParamLabel");
  if (el) el.textContent = `SL ${sl} · ${opts}/3`;
}

function renderAllViews() {
  renderTowerView();
  renderCalendarView();
  renderCatalogView();
  renderFleetView();
  renderMrpView();
  renderLogisticsView();
}

function renderActiveView() {
  if (CURRENT_VIEW === "tower") renderTowerView();
  else if (CURRENT_VIEW === "calendar") renderCalendarView();
  else if (CURRENT_VIEW === "catalog") {
    renderCatalogView();
    if (advisorNeedsRefresh) {
      advisorNeedsRefresh = false;
      loadInlineAdvisor(document.getElementById("quickAdvisorSelect").value || "ITM-0014");
    }
  } else if (CURRENT_VIEW === "fleet") renderFleetView();
  else if (CURRENT_VIEW === "mrp") renderMrpView();
  else if (CURRENT_VIEW === "logistics") renderLogisticsView();
  else if (CURRENT_VIEW === "explorer") renderExplorerRows();
}

// ============================================================================
// VIEW 1: RINGKASAN & OPERASIONAL WMS (OPSI B SURFACE-FLOW)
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

  renderEditorialHero("towerHero", {
    kicker: "Potensi Penghematan Rantai Pasok & WMS 2027",
    bigVal: fmtRp(DASH.kpi_penghematan_f5),
    unit: "/ tahun",
    metaHtml: `<strong class="val-success">↓ ${fmtPct(savPct, 1)}</strong> biaya strategis F5 · <strong>${filteredPol.length}</strong> kebijakan SKU cabang aktif`,
    actionsHtml: `
      <button class="ed-pill navy" onclick="switchView('calendar')">Jadwal Order &amp; BOM ›</button>
      <button class="ed-pill danger" onclick="jumpUrgentCatalog()">${ropCnt} Stok ≤ ROP</button>
      <button class="ed-pill warn" onclick="switchView('mrp')">${DASH.kpi_past_due_count} Past Due MRP</button>
      <button class="ed-pill ok" onclick="switchView('logistics')">VSM &amp; Simulasi ›</button>
    `,
    metrics: [
      { label: "Kebutuhan 2027", value: fmtRp(totKeb), sub: "Landed cost tahunan", tone: "val-primary" },
      { label: "Biaya Persediaan", value: fmtRp(totBiaya), sub: "Pesan + simpan optimal", tone: "val-success" },
      {
        label: "Nilai Safety Stock",
        value: fmtRp(totSs),
        sub: `SL ${(PARAMS.sl_v * 100).toFixed(0)}/${(PARAMS.sl_e * 100).toFixed(0)}/${(PARAMS.sl_d * 100).toFixed(0)}%`,
        tone: "val-warning",
      },
    ],
  });

  // Open Horizontal 4-Pillar WMS Stepper (clean labels, zero truncation)
  const wmsEl = document.getElementById("wmsStepper");
  if (wmsEl && DASH.wms_pillars) {
    wmsEl.innerHTML = DASH.wms_pillars
      .map(
        (w) => `
      <div class="wms-step" title="${esc(w.step)} — ${esc(w.sub_metric)}">
        <div class="wms-track-head">
          <span class="wms-dot ${esc(w.tone)}"></span>
          <span class="wms-step-code">${esc(w.step)}</span>
        </div>
        <div class="wms-body">
          <div class="wms-title">${esc(w.main_metric)}</div>
          <div class="wms-sub">${esc(w.title)}</div>
        </div>
      </div>`
      )
      .join("");
  }

  // 5 Boxed Warehouse Location Cards with Pusat / Cabang Badges
  const shortLocName = (l) => {
    if (l.loc_id === "HQ01") return "Bekasi · Pusat & CRC";
    return l.nama_lokasi.replace("Cabang ", "").replace("Gudang Pusat ", "");
  };
  document.getElementById("locCardsGrid").innerHTML = DASH.locations
    .map((l) => {
      const sel = loc === l.loc_id ? "selected" : "";
      const cleanName = shortLocName(l);
      const unitTxt = l.loc_id === "HQ01" ? "CRC & Hose" : `${l.unit_2026}→${l.unit_2027} unit`;
      const ropBadge =
        l.item_kritis_rop > 0
          ? `<span class="badge badge-danger seg-tag">${l.item_kritis_rop} ≤ ROP</span>`
          : `<span class="badge badge-ok seg-tag">Stok Aman</span>`;
      return `
      <div class="seg-item ${sel}" onclick="toggleGlobalLoc('${l.loc_id}')" title="${esc(l.loc_id)} — ${esc(l.nama_lokasi)}">
        <div class="seg-top">
          ${fmtLocBadge(l.loc_id, true)}
          ${ropBadge}
        </div>
        <div class="seg-name">${esc(cleanName)}</div>
        <div class="seg-sub">${unitTxt} · Stok ${fmtRp(l.nilai_stok_awal)}</div>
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
          label: "Nilai Safety Stock",
          data: branches.map((b) =>
            DASH.policies.filter((p) => p.loc_id === b.loc_id).reduce((s, x) => s + x.nilai_ss_rp, 0)
          ),
          backgroundColor: "#d97706",
          borderRadius: 5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "top", align: "end", labels: { boxWidth: 10, usePointStyle: true } },
        tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtRpFull(c.raw)}` } },
      },
      scales: {
        x: { grid: { display: false } },
        y: { ticks: { callback: (v) => fmtRp(v) } },
      },
    },
  });

  // Open ABC x VED Heat Grid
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
          <div class="m-cnt">${cnt} SKU</div>
          <div class="m-val">${fmtRp(val)}</div>
        </div>`;
    }
  }
  mHtml += `</div>`;
  document.getElementById("abcVedMatrixWrap").innerHTML = mHtml;

  // Flush Ledger Urgent Table (9 columns matching index.html)
  const urgent = filteredPol
    .filter((p) => p.status_stok === "SEGERA PESAN")
    .sort((a, b) =>
      a.kritikalitas_ved !== b.kritikalitas_ved
        ? a.kritikalitas_ved.localeCompare(b.kritikalitas_ved)
        : b.nilai_tahunan - a.nilai_tahunan
    )
    .slice(0, 16);

  document.querySelector("#towerUrgentTable tbody").innerHTML = urgent
    .map(
      (p) => `
    <tr class="clickable-row" onclick="openItem360('${p.item_id}')">
      <td>${fmtLocBadge(p.loc_id)}</td>
      <td><span class="item-link">${esc(p.item_id)}</span></td>
      <td class="td-trunc" title="${esc(p.nama_item)}"><strong>${esc(p.nama_item)}</strong></td>
      <td>${esc(p.alat)}</td>
      <td><span class="badge ${p.kritikalitas_ved === "V" ? "badge-danger" : "badge-warn"}">${esc(p.kelas_abc)}-${esc(p.kritikalitas_ved)}</span></td>
      <td class="tr">${fmtNum(p.stok_awal)} <span class="mono" style="color:var(--muted-foreground)">(${esc(p.lokasi_bin)})</span></td>
      <td class="tr"><strong>${fmtNum(p.rop_qty)}</strong></td>
      <td class="tr">${fmtNum(p.eoq_qty)} · <span style="color:var(--muted-foreground)">${fmtNum(p.siklus_pesan_hari, 0)}h</span></td>
      <td><span class="badge ${p.has_epq ? "badge-warn" : p.has_discount ? "badge-ok" : "badge-navy"}">${esc(p.recommended_badge)}</span></td>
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
// VIEW 2: KALENDER PEMESANAN 1 BULAN & POHON JADWAL KOMPONEN BOM
// ============================================================================
function getFilteredMonthEvents(monthNum) {
  if (!DASH || !DASH.calendar_events) return [];
  const { loc } = getGlobalFilters();
  const tf = document.getElementById("calTypeFilter") ? document.getElementById("calTypeFilter").value : "ALL";
  return DASH.calendar_events.filter((ev) => {
    if (ev.month !== monthNum) return false;
    if (loc !== "ALL" && ev.loc_id !== loc) return false;
    if (tf !== "ALL" && ev.event_type !== tf) return false;
    return true;
  });
}

function renderCalendarView() {
  if (!DASH || !DASH.calendar_events) return;
  const monthSel = document.getElementById("calMonthSelect");
  if (monthSel && parseInt(monthSel.value, 10) !== CAL_MONTH) {
    monthSel.value = String(CAL_MONTH);
  }
  const titleEl = document.getElementById("calMonthTitle");
  if (titleEl) titleEl.textContent = `${MONTH_NAMES_ID[CAL_MONTH]} 2027`;

  const monthEvents = getFilteredMonthEvents(CAL_MONTH);
  const byDate = new Map();
  monthEvents.forEach((ev) => {
    if (!byDate.has(ev.date_iso)) byDate.set(ev.date_iso, []);
    byDate.get(ev.date_iso).push(ev);
  });

  // Legend counts for active month
  const cntType = (t) => monthEvents.filter((e) => e.event_type === t).length;
  const bomParentCnt = monthEvents.filter((e) => e.bom_schedule && e.bom_schedule.length > 0).length;
  const legendEl = document.getElementById("calLegendRow");
  if (legendEl) {
    legendEl.innerHTML = `
      <span class="leg-item"><span class="leg-dot" style="background:var(--destructive)"></span>Past Due / ROP Vital (<strong>${cntType("PAST_DUE") + cntType("ROP_CABANG")}</strong>)</span>
      <span class="leg-item"><span class="leg-dot" style="background:var(--warning)"></span>WO Rakit CRC &amp; Batch EPQ (<strong>${cntType("WO_CRC") + cntType("EPQ_WC05")}</strong>)</span>
      <span class="leg-item"><span class="leg-dot" style="background:var(--primary)"></span>Rilis PO Komponen BOM (<strong>${cntType("PO_BUY")}</strong>)</span>
      <span class="leg-item"><span class="leg-dot" style="background:var(--success)"></span>ETA Inbound DS19 (<strong>${cntType("ETA_DS19")}</strong>)</span>
      <span class="leg-item">· <strong>${bomParentCnt}</strong> jadwal memiliki pohon subkomponen BOM multi-level</span>
    `;
  }

  // Build Monday-first 7-column calendar cells for 2027-{CAL_MONTH}
  const firstDay = new Date(2027, CAL_MONTH - 1, 1);
  const daysInMonth = new Date(2027, CAL_MONTH, 0).getDate();
  const prevMonthDays = new Date(2027, CAL_MONTH - 1, 0).getDate();
  // JS getDay(): 0=Sun..6=Sat -> Monday-first offset: 0=Mon..6=Sun
  const startOffset = (firstDay.getDay() + 6) % 7;
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cellsHtml = [];
  for (let idx = 0; idx < totalCells; idx++) {
    const dayNum = idx - startOffset + 1;
    if (dayNum < 1) {
      const pDay = prevMonthDays + dayNum;
      cellsHtml.push(`<div class="cal-cell out-month"><div class="cal-day-top"><span class="cal-day-num">${pDay}</span></div></div>`);
    } else if (dayNum > daysInMonth) {
      const nDay = dayNum - daysInMonth;
      cellsHtml.push(`<div class="cal-cell out-month"><div class="cal-day-top"><span class="cal-day-num">${nDay}</span></div></div>`);
    } else {
      const iso = `2027-${String(CAL_MONTH).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
      const evs = byDate.get(iso) || [];
      const hasEv = evs.length > 0;
      const pinnedCls = CAL_PINNED_ISO === iso ? "pinned" : "";
      const preview = evs.slice(0, 3);
      const rest = evs.length - preview.length;

      const linesHtml = preview
        .map((ev) => {
          const bomTag = ev.bom_schedule && ev.bom_schedule.length > 0 ? " · BOM" : "";
          const shortLbl = `${ev.item_id} ×${fmtNum(ev.qty)}${bomTag}`;
          return `
            <div class="cal-ev-line">
              <span class="cal-ev-bar ${esc(ev.tone)}"></span>
              <span class="cal-ev-txt ${esc(ev.tone)}">${esc(shortLbl)}</span>
            </div>`;
        })
        .join("");

      cellsHtml.push(`
        <div class="cal-cell ${hasEv ? "has-events" : ""} ${pinnedCls}" data-iso="${iso}">
          <div class="cal-day-top">
            <span class="cal-day-num">${dayNum}</span>
            ${hasEv ? `<span class="cal-day-cnt">${evs.length} order</span>` : ""}
          </div>
          ${linesHtml}
          ${rest > 0 ? `<div class="cal-more">+${rest} jadwal lainnya</div>` : ""}
        </div>`);
    }
  }

  const gridEl = document.getElementById("calendarGrid");
  gridEl.innerHTML = cellsHtml.join("");

  // Bind hover & click-to-pin interactions on active cells
  gridEl.querySelectorAll(".cal-cell.has-events").forEach((cell) => {
    const iso = cell.dataset.iso;
    cell.addEventListener("mouseenter", () => {
      clearTimeout(CAL_HOVER_HIDE_TIMER);
      if (!CAL_PINNED_ISO) {
        openCalPopoverForDate(iso, cell, false);
      }
    });
    cell.addEventListener("mouseleave", () => {
      if (!CAL_PINNED_ISO) {
        CAL_HOVER_HIDE_TIMER = setTimeout(() => closeCalPopover(false), 110);
      }
    });
    cell.addEventListener("click", (e) => {
      e.stopPropagation();
      if (CAL_PINNED_ISO === iso) {
        closeCalPopover(true);
      } else {
        CAL_PINNED_ISO = iso;
        gridEl.querySelectorAll(".cal-cell.pinned").forEach((c) => c.classList.remove("pinned"));
        cell.classList.add("pinned");
        openCalPopoverForDate(iso, cell, true);
      }
    });
  });

  // Render Right Agenda Timeline (prioritizing BOM assemblies, Past Due, and high-value orders)
  const highlights = [...monthEvents]
    .sort((a, b) => {
      const aBom = a.bom_schedule && a.bom_schedule.length ? 1 : 0;
      const bBom = b.bom_schedule && b.bom_schedule.length ? 1 : 0;
      if (aBom !== bBom) return bBom - aBom;
      if (a.date_iso !== b.date_iso) return a.date_iso.localeCompare(b.date_iso);
      return b.nilai_rp - a.nilai_rp;
    })
    .slice(0, 9);

  const agendaEl = document.getElementById("calAgendaList");
  if (!highlights.length) {
    agendaEl.innerHTML = `<div class="muted-hint">Tidak ada jadwal order untuk filter aktif pada bulan ini.</div>`;
  } else {
    agendaEl.innerHTML = highlights
      .map((ev) => {
        const dotBg =
          ev.tone === "danger"
            ? "var(--destructive)"
            : ev.tone === "warn"
            ? "var(--warning)"
            : ev.tone === "ok"
            ? "var(--success)"
            : "var(--primary)";
        const bomNote =
          ev.bom_schedule && ev.bom_schedule.length > 0
            ? ` · <strong>${ev.bom_schedule.length} komp. BOM</strong>`
            : "";
        return `
          <div class="ag-item" onclick="focusCalendarDate('${ev.date_iso}')">
            <span class="ag-dot" style="background:${dotBg}"></span>
            <div class="ag-date" style="color:${dotBg};display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><span>${fmtIsoDateId(ev.date_iso)}</span>${fmtLocBadge(ev.loc_id)}</div>
            <div class="ag-title" title="${esc(ev.item_id)} — ${esc(ev.nama_item)}">${esc(ev.item_id)} — ${esc(ev.nama_item)}</div>
            <div class="ag-sub">${esc(ev.badge_label)} · <strong>${fmtNum(ev.qty)} ${esc(ev.satuan)}</strong>${bomNote}</div>
          </div>`;
      })
      .join("");
  }

  // If currently pinned date is in this month, keep popover synced; else unpin
  if (CAL_PINNED_ISO) {
    const pinnedCell = gridEl.querySelector(`.cal-cell[data-iso="${CAL_PINNED_ISO}"]`);
    if (pinnedCell && byDate.has(CAL_PINNED_ISO)) {
      openCalPopoverForDate(CAL_PINNED_ISO, pinnedCell, true);
    } else {
      closeCalPopover(true);
    }
  }
}

window.focusCalendarDate = (iso) => {
  const gridEl = document.getElementById("calendarGrid");
  const cell = gridEl ? gridEl.querySelector(`.cal-cell[data-iso="${iso}"]`) : null;
  if (!cell) return;
  CAL_PINNED_ISO = iso;
  gridEl.querySelectorAll(".cal-cell.pinned").forEach((c) => c.classList.remove("pinned"));
  cell.classList.add("pinned");
  cell.scrollIntoView({ block: "nearest", behavior: "smooth" });
  openCalPopoverForDate(iso, cell, true);
};

function openCalPopoverForDate(iso, anchorEl, isPinned) {
  const evs = getFilteredMonthEvents(CAL_MONTH).filter((e) => e.date_iso === iso);
  if (!evs.length) return;

  const pop = document.getElementById("calPopover");
  const dateEl = document.getElementById("calPopDate");
  const subEl = document.getElementById("calPopSub");
  const bodyEl = document.getElementById("calPopBody");

  const totNilai = evs.reduce((s, e) => s + e.nilai_rp, 0);
  dateEl.textContent = `${fmtIsoDateId(iso)} · ${evs.length} Jadwal Order`;
  subEl.textContent = isPinned
    ? `Terkunci (Pin Aktif) · Estimasi nilai ${fmtRp(totNilai)} · Klik item untuk Detail`
    : `Estimasi nilai ${fmtRp(totNilai)} · Klik sel tanggal untuk mengunci kartu ini`;

  bodyEl.innerHTML = evs
    .map((ev) => {
      const bCls = toneBadgeClass(ev.tone);
      const parentHtml = ev.parent_context
        ? `<div class="pop-parent-note">${esc(ev.parent_context)}</div>`
        : "";

      let bomHtml = "";
      if (ev.bom_schedule && ev.bom_schedule.length > 0) {
        const nodes = ev.bom_schedule
          .map((n) => {
            const nbCls = toneBadgeClass(n.status_tone);
            const sharedTag = n.is_shared ? " · ★ Shared" : "";
            const prefix = n.level === 2 ? "↳ L2" : "• L1";
            return `
              <div class="bom-node-row ${n.level === 2 ? "lvl-2" : ""}">
                <div class="bom-node-info">
                  <div class="bom-node-name" onclick="openItem360('${n.item_id}')" title="${esc(n.item_id)} — ${esc(n.nama_item)}">
                    ${prefix} <strong>${esc(n.item_id)}</strong> — ${esc(n.nama_item)}
                  </div>
                  <div class="bom-node-sub">
                    Butuh <strong>${fmtNum(n.qty_needed)} ${esc(n.satuan)}</strong> (×${fmtNum(n.qty_per_parent)}/induk) · ${esc(n.make_buy)} (${esc(n.sumber)}, LT ${fmtNum(n.lt_hari, 0)}h)${sharedTag}
                  </div>
                </div>
                <span class="badge ${nbCls}" style="flex-shrink:0;white-space:nowrap;">${esc(n.status_badge)}</span>
              </div>`;
          })
          .join("");

        bomHtml = `
          <div class="bom-tree-wrap">
            <div class="bom-tree-hdr">Jadwal Pemesanan Komponen Penyusun (BOM Offset LT):</div>
            ${nodes}
          </div>`;
      }

      return `
        <div class="pop-order-block">
          <div class="pop-ord-top">
            <span class="badge ${bCls}">${esc(ev.badge_label)}</span>
            ${fmtLocBadge(ev.loc_id, true)}
            <span class="pop-ord-title" onclick="openItem360('${ev.item_id}')">${esc(ev.item_id)} — ${esc(ev.nama_item)}</span>
          </div>
          <div class="pop-ord-meta">
            Kuantitas: <strong>${fmtNum(ev.qty)} ${esc(ev.satuan)}</strong> (${fmtRp(ev.nilai_rp)}) · Sumber: <strong>${esc(ev.sumber)}</strong> · LT ${fmtNum(ev.lt_hari, 0)} hari → <strong>${esc(ev.eta_label)}</strong>
          </div>
          <div class="pop-ord-meta">${esc(ev.catatan)}</div>
          ${parentHtml}
          ${bomHtml}
        </div>`;
    })
    .join("");

  pop.classList.remove("hidden");

  // Smart viewport clamping: guarantee zero clipping/overflow on all edges
  const rect = anchorEl.getBoundingClientRect();
  const popW = pop.offsetWidth || 520;
  const popH = pop.offsetHeight || 360;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let left = rect.right + 10;
  let originX = "left";
  if (left + popW > vw - 14) {
    left = rect.left - popW - 10;
    originX = "right";
  }
  left = Math.max(12, Math.min(left, vw - popW - 12));

  let top = rect.top - 6;
  let originY = "top";
  if (top + popH > vh - 14) {
    top = vh - popH - 14;
    originY = "bottom";
  }
  top = Math.max(12, top);

  pop.style.setProperty("--pop-origin", `${originY} ${originX}`);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function closeCalPopover(clearPin = true) {
  clearTimeout(CAL_HOVER_HIDE_TIMER);
  if (clearPin) {
    CAL_PINNED_ISO = null;
    document.querySelectorAll("#calendarGrid .cal-cell.pinned").forEach((c) => c.classList.remove("pinned"));
  }
  const pop = document.getElementById("calPopover");
  if (pop) pop.classList.add("hidden");
}

// ============================================================================
// VIEW 3: STOK, ANALISA LOT & KURVA TRADE-OFF EOQ/EPQ (SLIDE 17)
// ============================================================================
async function loadInlineAdvisor(itemId) {
  const box = document.getElementById("inlineAdvisorBox");
  box.innerHTML = `<div style="padding:12px;color:var(--muted-foreground);">Menganalisa ${esc(itemId)}...</div>`;
  try {
    const d = await invoke("get_item_360", { itemId, params: PARAMS });
    const win = d.method_comparisons.find((m) => m.direkomendasikan) || d.method_comparisons[0];

    renderEditorialHero("catalogHero", {
      kicker: `Keputusan Ukuran Lot · ${d.item.item_id} ${d.item.nama_item}`,
      bigVal: d.headline_metode_terbaik,
      unit: "",
      metaHtml: esc(d.headline_alasan),
      actionsHtml: `
        <button class="ed-pill navy" onclick="openItem360('${d.item.item_id}')">Detail &amp; Rute ›</button>
        <span class="ed-pill neutral">${esc(d.item.make_buy)} · ${esc(d.llc_label)} · VED ${esc(d.item.kritikalitas_ved)}</span>
      `,
      metrics: [
        {
          label: "Demand 2027",
          value: `${fmtNum(d.total_demand_2027, 0)} ${d.item.satuan}`,
          sub: `Frekuensi ${fmtNum(d.curve_frek_thn, 1)}× / thn`,
          tone: "val-primary",
        },
        {
          label: "Lot Optimal Q*",
          value: win && win.layak ? `${fmtNum(win.ukuran_lot_q)} ${d.item.satuan}` : "MRP Lot",
          sub: `Siklus t₀ ${fmtNum(d.curve_siklus_hari, 0)} hari · I_max ${fmtNum(d.curve_imax_qty, 0)}`,
          tone: "val-success",
        },
        {
          label: "Total Biaya/Thn",
          value: win && win.layak ? fmtRp(win.total_biaya_tahunan_rp) : "—",
          sub: `Harga ${fmtRp(d.item.harga_standar)}/${d.item.satuan}`,
          tone: "val-warning",
        },
      ],
    });

    const rowsHtml = d.method_comparisons
      .map((m) => {
        const badge = m.direkomendasikan
          ? `<span class="badge badge-ok">Terbaik</span>`
          : m.layak
          ? `<span class="badge" data-variant="secondary">Layak</span>`
          : `<span class="badge badge-danger">Tidak</span>`;
        const setupHold = m.layak ? m.biaya_pesan_setup_rp + m.biaya_simpan_rp : 0;
        return `
        <tr class="${m.direkomendasikan ? "row-win" : ""}">
          <td><strong>${esc(m.metode)}</strong></td>
          <td>${badge}</td>
          <td class="tr">${m.layak ? fmtNum(m.ukuran_lot_q) + " " + esc(d.item.satuan) : "—"}</td>
          <td class="tr">${m.layak && setupHold > 0 ? fmtRp(setupHold) : "—"}</td>
          <td class="tr"><strong>${m.layak ? fmtRp(m.total_biaya_tahunan_rp) : "—"}</strong></td>
          <td class="td-note">${esc(m.catatan_analisa)}</td>
        </tr>`;
      })
      .join("");

    box.innerHTML = `
      <div class="table-container">
        <table class="table ledger-table">
          <thead>
            <tr>
              <th>Metode</th><th>Status</th><th class="tr">Lot Q*</th><th class="tr">Pesan+Simpan</th><th class="tr">Total/Thn</th><th>Analisa</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`;

    // Render Slide-17 EOQ/EPQ Trade-Off Curve
    const cTitle = document.getElementById("eoqCurveTitle");
    const cBadge = document.getElementById("eoqCurveBadge");
    if (cTitle) cTitle.textContent = `Kurva Trade-Off Biaya · ${d.curve_mode_label}`;
    if (cBadge) {
      cBadge.textContent =
        d.curve_opt_q > 0
          ? `Q* = ${fmtNum(d.curve_opt_q)} ${d.item.satuan} · ${fmtRp(d.curve_opt_cost_rp)}/thn`
          : "Dependent MRP";
    }

    renderChart("chartEoqCurve", {
      type: "line",
      data: {
        labels: d.curve_q.map((q) => fmtNum(q, 0)),
        datasets: [
          {
            label: "Biaya Pesan / Setup",
            data: d.curve_order_rp,
            borderColor: "#2563eb",
            borderDash: [5, 4],
            borderWidth: 2,
            pointRadius: 2,
            tension: 0.28,
          },
          {
            label: "Biaya Simpan",
            data: d.curve_hold_rp,
            borderColor: "#d97706",
            borderDash: [3, 3],
            borderWidth: 2,
            pointRadius: 2,
            tension: 0.2,
          },
          {
            label: "Total Biaya Persediaan",
            data: d.curve_total_rp,
            borderColor: "#15803d",
            backgroundColor: "rgba(21,128,61,0.08)",
            fill: true,
            borderWidth: 2.6,
            pointRadius: 3,
            tension: 0.28,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "top", align: "end", labels: { boxWidth: 10, usePointStyle: true } },
          tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtRpFull(c.raw)}` } },
        },
        scales: {
          x: { title: { display: true, text: `Ukuran Lot Q (${d.item.satuan})` }, grid: { display: false } },
          y: { ticks: { callback: (v) => fmtRp(v) } },
        },
      },
    });
  } catch (e) {
    box.innerHTML = `<div style="padding:12px;color:var(--destructive);">Gagal memuat: ${esc(e)}</div>`;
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
    if (
      q &&
      !p.item_id.toLowerCase().includes(q) &&
      !p.nama_item.toLowerCase().includes(q) &&
      !p.lokasi_bin.toLowerCase().includes(q)
    )
      return false;
    return true;
  });

  document.getElementById("catCountBadge").textContent = `${list.length} baris`;
  // Exact 13 columns matching #catalogTable thead
  document.querySelector("#catalogTable tbody").innerHTML = list
    .map(
      (p) => `
    <tr class="clickable-row" onclick="selectCatalogItem('${p.item_id}')">
      <td>${fmtLocBadge(p.loc_id)}</td>
      <td><span class="item-link" onclick="event.stopPropagation();openItem360('${p.item_id}')">${esc(p.item_id)}</span></td>
      <td class="td-trunc" title="${esc(p.nama_item)}">${esc(p.nama_item)} ${p.is_shared ? '<span class="badge badge-warn">Shared</span>' : ""}</td>
      <td>${esc(p.alat)}</td>
      <td><span class="badge" data-variant="outline">${esc(p.kelas_abc)}-${esc(p.kritikalitas_ved)}</span></td>
      <td class="tr">${fmtNum(p.d_2027, 1)}</td>
      <td class="tr"><strong>${fmtNum(p.eoq_qty)}</strong></td>
      <td class="tr">${fmtNum(p.frekuensi_pesan_thn, 1)}×</td>
      <td class="tr">${fmtNum(p.siklus_pesan_hari, 0)} hr</td>
      <td class="tr">${fmtNum(p.safety_stock_qty)} / <strong>${fmtNum(p.rop_qty)}</strong></td>
      <td class="tr">${fmtNum(p.stok_awal)} <span class="mono" style="color:var(--muted-foreground)">(${esc(p.lokasi_bin)})</span></td>
      <td><span class="badge ${p.status_stok === "SEGERA PESAN" ? "badge-danger" : "badge-ok"}">${p.status_stok === "SEGERA PESAN" ? "≤ ROP" : "Aman"}</span></td>
      <td><span class="badge ${p.has_epq ? "badge-warn" : p.has_discount ? "badge-ok" : "badge-navy"}">${esc(p.recommended_badge)}</span></td>
    </tr>`
    )
    .join("");

  // Exact 7 columns matching #epqTable thead (Item | Nama | EPQ* | I_max | t_prod | t_siklus | Setup+Simpan)
  document.querySelector("#epqTable tbody").innerHTML = DASH.epq_list
    .map(
      (e) => `
    <tr class="clickable-row" onclick="openItem360('${e.item_id}')">
      <td><span class="item-link">${esc(e.item_id)}</span></td>
      <td class="td-trunc" title="${esc(e.nama_item)}">${esc(e.nama_item)}</td>
      <td class="tr"><strong>${fmtNum(e.epq_qty)}</strong></td>
      <td class="tr">${fmtNum(e.max_inv_epq, 1)}</td>
      <td class="tr">${fmtNum(e.t_produksi_hari, 1)} hr</td>
      <td class="tr">${fmtNum(e.t_siklus_hari, 0)} hr</td>
      <td class="tr">${fmtRpFull(e.tc_epq_rp)}</td>
    </tr>`
    )
    .join("");

  // Exact 6 columns matching #discountTable thead
  document.getElementById("discTotalBadge").textContent = `Hemat ${fmtRp(DASH.kpi_hemat_diskon)}/thn`;
  document.querySelector("#discountTable tbody").innerHTML = DASH.discount_list
    .map(
      (d) => `
    <tr class="clickable-row" onclick="openItem360('${d.item_id}')">
      <td><span class="item-link">${esc(d.item_id)}</span></td>
      <td class="td-trunc" title="${esc(d.nama_item)}">${esc(d.nama_item)}</td>
      <td class="tr">${fmtNum(d.demand_2027, 0)}</td>
      <td class="tr">${fmtNum(d.eoq_t1)}</td>
      <td class="tr"><strong>${fmtNum(d.q_opt)} (T${d.best_tier})</strong></td>
      <td class="tr val-success">${fmtRpFull(d.penghematan_rp)}</td>
    </tr>`
    )
    .join("");
}

window.selectCatalogItem = (itemId) => {
  document.getElementById("quickAdvisorSelect").value = itemId;
  loadInlineAdvisor(itemId);
};

// ============================================================================
// VIEW 4: ARMADA & PERAMALAN PERMINTAAN
// ============================================================================
function renderFleetView() {
  const { loc, alat } = getGlobalFilters();

  renderEditorialHero("fleetHero", {
    kicker: "Evaluasi Akurasi Peramalan Rolling 18 Bulan",
    bigVal: `WMAPE ${fmtPct(DASH.kpi_wmape_ds16_m1, 2)}`,
    unit: "DS16 M+1",
    metaHtml: `Lebih akurat dibanding horizon M+2 (<strong>${fmtPct(DASH.kpi_wmape_ds16_m2, 1)}</strong>) maupun usulan tahunan DS15 (<strong>${fmtPct(DASH.kpi_wmape_ds15, 2)}</strong>)`,
    metrics: [
      { label: "WMAPE MA-3", value: fmtPct(DASH.kpi_wmape_ma3, 2), sub: "Responsif perubahan tren", tone: "val-success" },
      { label: "WMAPE MA-6", value: fmtPct(DASH.kpi_wmape_ma6, 2), sub: "Rata-rata bergerak stabil", tone: "val-primary" },
      { label: "Penempatan Armada", value: `${DASH.fleet_units.length} Baris`, sub: "116 unit DS03 + mutasi 2027", tone: "val-warning" },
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
          backgroundColor: "rgba(217,119,6,0.10)",
          fill: true,
          borderWidth: 2.5,
          tension: 0.3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "top", align: "end", labels: { boxWidth: 10, usePointStyle: true } } },
      scales: { x: { grid: { display: false } }, y: { ticks: { callback: (v) => fmtRp(v) } } },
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
      plugins: { legend: { position: "top", align: "end", labels: { boxWidth: 10, usePointStyle: true } } },
      scales: { x: { grid: { display: false } }, y: { ticks: { callback: (v) => fmtRp(v) } } },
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
      <td>${fmtLocBadge(f.loc_id)}</td>
      <td><span class="item-link">${esc(f.item_id)}</span></td>
      <td class="td-trunc" title="${esc(f.nama_item)}">${esc(f.nama_item)}</td>
      <td class="tr">${fmtNum(f.akt_2026, 0)}</td>
      <td class="tr"><span class="badge ${f.rasio_jam_27_26 > 1.05 ? "badge-warn" : "badge-navy"}">${fmtPct(f.rasio_jam_27_26, 0)}</span></td>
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
    if (
      q &&
      !u.nomor_lambung.toLowerCase().includes(q) &&
      !u.loc_id.toLowerCase().includes(q) &&
      !u.status.toLowerCase().includes(q)
    )
      return false;
    return true;
  });

  document.querySelector("#fleetTable tbody").innerHTML = rows
    .map(
      (u) => `
    <tr>
      <td class="mono"><strong>${esc(u.nomor_lambung)}</strong></td>
      <td>${esc(eqtMap[u.eqt_id] || u.eqt_id)}</td>
      <td>${fmtLocBadge(u.loc_id)}</td>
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
// VIEW 5: MRP 26 MINGGU (6-ROW LECTURE STANDARD) & PERAKITAN CRC
// ============================================================================
function renderMrpView() {
  const totWo = DASH.mrp_items.filter((m) => m.make_buy === "Make").reduce((s, m) => s + m.total_por_26w, 0);
  const totPo = DASH.mrp_items.filter((m) => m.make_buy === "Buy").reduce((s, m) => s + m.total_por_26w, 0);
  const totVal = DASH.mrp_items.reduce((s, m) => s + m.nilai_por_pd_rp, 0);

  renderEditorialHero("mrpHero", {
    kicker: "Perencanaan Kebutuhan Material Multi-Level (LLC 0–2 · HQ01)",
    bigVal: `${DASH.kpi_past_due_count} Item Past Due`,
    unit: "Wajib Expedite W1",
    metaHtml: "Rilis order jatuh pada Minggu ≤ 0 karena akumulasi lead time bertingkat BOM DS07",
    actionsHtml: `
      <button class="ed-pill navy" onclick="switchView('calendar')">Lihat di Kalender Bulanan ›</button>
    `,
    metrics: [
      { label: "Rilis WO Make", value: `${fmtNum(totWo)} unit`, sub: "Perakitan CRC (W1–W26)", tone: "val-warning" },
      { label: "Rilis PO Buy", value: `${fmtNum(totPo)} unit`, sub: "Subkomponen BOM", tone: "val-primary" },
      { label: "Nilai Rilis 26W", value: fmtRp(totVal), sub: "116 SKU terikat BOM", tone: "val-danger" },
    ],
  });

  renderChart("chartMrpWeekly", {
    type: "bar",
    data: {
      labels: Array.from({ length: 26 }, (_, i) => `W${i + 1}`),
      datasets: [
        { label: "WO Make (CRC)", data: DASH.mrp_weekly_wo, backgroundColor: "#d97706" },
        { label: "PO Buy", data: DASH.mrp_weekly_po, backgroundColor: "#1b365d" },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "top", align: "end", labels: { boxWidth: 10, usePointStyle: true } } },
      scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true } },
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
      <td><span class="item-link" onclick="event.stopPropagation();openItem360('${m.item_id}')">${esc(m.item_id)}</span></td>
      <td class="td-trunc" title="${esc(m.nama_item)}"><strong>${esc(m.nama_item)}</strong></td>
      <td><span class="badge" data-variant="secondary">${esc(m.llc_label)}</span></td>
      <td>${esc(m.make_buy)}</td>
      <td class="tr">${m.lt_minggu}W</td>
      <td class="tr val-danger">${fmtNum(m.past_due_qty)}</td>
      <td><span class="badge ${m.make_buy === "Make" ? "badge-warn" : "badge-danger"}">${m.make_buy === "Make" ? "Lembur WO" : "Expedite Udara"}</span></td>
    </tr>`
    )
    .join("");

  renderSingleMrpGrid(document.getElementById("mrpItemSelect").value || "ITM-0068");
  renderOpenOrdersSubTable();

  document.querySelector("#wcTable tbody").innerHTML = DASH.work_centers
    .map(
      (w) => `
    <tr>
      <td class="mono"><strong>${esc(w.wc_id)}</strong></td>
      <td class="td-trunc" title="${esc(w.nama_wc)}">${esc(w.nama_wc)}</td>
      <td>${fmtLocBadge(w.loc_id)}</td>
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

// Standard 6-Row Lecture MRP Table (GR, SR, OH, NR, Planned Order Receipt, Planned Order Release)
function renderSingleMrpGrid(itemId) {
  const m = DASH.mrp_items.find((x) => x.item_id === itemId);
  if (!m) return;
  const wks = Array.from({ length: 26 }, (_, i) => `<th class="tr">W${i + 1}</th>`).join("");
  const rowFmt = (lbl, arr, cls = "") => `
    <tr class="${cls}">
      <td style="white-space:nowrap;"><strong>${lbl}</strong></td>
      ${(arr || []).map((v) => `<td class="tr">${v > 0 ? fmtNum(v) : "·"}</td>`).join("")}
    </tr>`;

  document.getElementById("mrpSingleGridWrap").innerHTML = `
    <div class="mrp-meta-strip">
      <span><strong>${esc(m.item_id)}</strong> — ${esc(m.nama_item)}</span>
      <span class="badge badge-navy">${esc(m.llc_label)}${m.is_shared ? " ★ Shared" : ""}</span>
      <span>Make/Buy: <strong>${esc(m.make_buy)}</strong></span>
      <span>Lead Time: <strong>${fmtNum(m.lt_hari, 0)} hari (${m.lt_minggu} minggu)</strong></span>
      <span>Stok Awal HQ01: <strong>${fmtNum(m.stok_awal_hq)}</strong></span>
      <span class="${m.past_due_qty > 0 ? "val-danger" : "val-success"}">Past Due (≤W0): ${fmtNum(m.past_due_qty)}</span>
    </div>
    <table class="table ledger-table mrp-sticky-table">
      <thead><tr><th>Baris Standar MRP</th>${wks}</tr></thead>
      <tbody>
        ${rowFmt("Gross Requirements (GR)", m.gr)}
        ${rowFmt("Scheduled Receipts (SR)", m.sr)}
        ${rowFmt("Projected On-Hand (OH)", m.poh)}
        ${rowFmt("Net Requirements (NR)", m.nr)}
        ${rowFmt("Planned Order Receipt (PORcpt)", m.por_receipt, "row-info")}
        ${rowFmt("Planned Order Release (PORel)", m.por, "row-win")}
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
      <td><span class="badge ${o.jenis_order === "WO" ? "badge-warn" : "badge-navy"}">${esc(o.jenis_order)}</span></td>
      <td><span class="item-link">${esc(o.item_id)}</span></td>
      <td>${fmtLocBadge(o.loc_tujuan)}</td>
      <td class="tr"><strong>${fmtNum(o.qty)}</strong></td>
      <td>${esc(o.tgl_eta)}</td>
      <td>${esc(o.status)}</td>
    </tr>`
    )
    .join("");
}

// ============================================================================
// VIEW 6: VALUE STREAM MAPPING (VSM), LEAN WASTES & SIMULASI BIAYA
// ============================================================================
function renderLogisticsView() {
  const savPct = DASH.kpi_biaya_eksisting_f5 > 0 ? DASH.kpi_penghematan_f5 / DASH.kpi_biaya_eksisting_f5 : 0;

  renderEditorialHero("costHero", {
    kicker: "Value Stream Mapping & Penghematan Skenario Aktif",
    bigVal: fmtRp(DASH.kpi_penghematan_f5),
    unit: "/ tahun",
    metaHtml: `<strong class="val-success">↓ ${fmtPct(savPct, 1)}</strong> dari biaya eksisting ${fmtRp(DASH.kpi_biaya_eksisting_f5)} · Pangkas NVA transit &amp; cegah downtime`,
    metrics: [
      { label: "Biaya Eksisting F5", value: fmtRp(DASH.kpi_biaya_eksisting_f5), sub: "Current state baseline", tone: "val-danger" },
      { label: "Future State Aktif", value: fmtRp(DASH.kpi_biaya_simulasi_f5), sub: "Sesuai Control Dock", tone: "val-success" },
      { label: "Total Biaya Gudang", value: fmtRp(DASH.kpi_biaya_persediaan_2027), sub: `Safety Stock ${fmtRp(DASH.kpi_nilai_safety_stock)}`, tone: "val-primary" },
    ],
  });

  // 1. VSM Current vs Future State Streams (VA vs NVA & PCE %)
  const vsmWrap = document.getElementById("vsmStreamsWrap");
  if (vsmWrap && DASH.vsm_streams) {
    const maxDays = Math.max(1, ...DASH.vsm_streams.map((v) => Math.max(v.cur_total_hari, v.fut_total_hari)));
    vsmWrap.innerHTML = DASH.vsm_streams
      .map((v) => {
        const curVaW = ((v.cur_va_hari / maxDays) * 100).toFixed(1);
        const curNvaW = ((v.cur_nva_hari / maxDays) * 100).toFixed(1);
        const futVaW = ((v.fut_va_hari / maxDays) * 100).toFixed(1);
        const futNvaW = ((v.fut_nva_hari / maxDays) * 100).toFixed(1);
        return `
          <div class="vsm-item">
            <div class="vsm-item-hdr">
              <span class="vsm-item-title"><span class="item-link" onclick="openItem360('${v.item_id}')">${esc(v.item_id)}</span> · ${esc(v.stream_name)}</span>
              <span class="badge ${v.hemat_hari > 0 ? "badge-ok" : "badge-navy"}">−${fmtNum(v.hemat_hari, 1)} hari NVA · PCE ${fmtNum(v.cur_pce_pct, 1)}% → ${fmtNum(v.fut_pce_pct, 1)}%</span>
            </div>
            <div class="vsm-bar-row">
              <span class="vsm-bar-lbl" title="${esc(v.cur_label)}">${esc(v.cur_label)}</span>
              <div class="vsm-track" title="VA ${fmtNum(v.cur_va_hari, 2)}h | NVA ${fmtNum(v.cur_nva_hari, 2)}h">
                <div class="vsm-seg-va" style="width:${curVaW}%"></div>
                <div class="vsm-seg-nva-cur" style="width:${curNvaW}%"></div>
              </div>
              <span class="vsm-bar-stat">${fmtNum(v.cur_total_hari, 1)}h · PCE ${fmtNum(v.cur_pce_pct, 1)}%</span>
            </div>
            <div class="vsm-bar-row">
              <span class="vsm-bar-lbl" title="${esc(v.fut_label)}">${esc(v.fut_label)}</span>
              <div class="vsm-track" title="VA ${fmtNum(v.fut_va_hari, 2)}h | NVA ${fmtNum(v.fut_nva_hari, 2)}h">
                <div class="vsm-seg-va" style="width:${futVaW}%"></div>
                <div class="vsm-seg-nva-fut" style="width:${futNvaW}%"></div>
              </div>
              <span class="vsm-bar-stat val-success">${fmtNum(v.fut_total_hari, 1)}h · PCE ${fmtNum(v.fut_pce_pct, 1)}%</span>
            </div>
          </div>`;
      })
      .join("");
  }

  // 2. Takt Time vs Cycle Time Work Center Load
  const taktWrap = document.getElementById("wcTaktWrap");
  if (taktWrap && DASH.wc_loads) {
    taktWrap.innerHTML = DASH.wc_loads
      .filter((w) => w.demand_unit_thn > 0)
      .slice(0, 6)
      .map((w) => {
        const pct = Math.min(100, w.utilisasi_pct);
        const color =
          w.utilisasi_pct > 85 ? "var(--destructive)" : w.utilisasi_pct > 60 ? "var(--warning)" : "var(--success)";
        return `
          <div class="takt-row">
            <div class="takt-top">
              <strong title="${esc(w.wc_id)} — ${esc(w.nama_wc)} (${esc(w.loc_id)})">${esc(w.wc_id)} · ${esc(w.nama_wc)} (${esc(w.loc_id)})</strong>
              <span class="takt-meta">Cycle ${fmtNum(w.cycle_jam_per_unit, 1)}j vs Takt ${fmtNum(w.takt_jam_per_unit, 1)}j · <strong>${fmtNum(w.utilisasi_pct, 1)}%</strong> (${esc(w.status)})</span>
            </div>
            <div class="takt-bar-bg">
              <div class="takt-bar-fill" style="width:${pct.toFixed(1)}%;background:${color};"></div>
            </div>
          </div>`;
      })
      .join("");
  }

  // 3. Lean Wastes (Muda) Identification
  const wasteWrap = document.getElementById("leanWastesWrap");
  if (wasteWrap && DASH.lean_wastes) {
    wasteWrap.innerHTML = DASH.lean_wastes
      .map(
        (w) => `
      <div class="waste-item ${esc(w.tone)}">
        <div class="waste-head">
          <span class="waste-title"><span class="waste-dot"></span>${esc(w.waste_type)}</span>
          <span class="waste-metric">${esc(w.metric)}</span>
        </div>
        <div class="waste-desc">${esc(w.detail)}</div>
        <div class="waste-kaizen">Kaizen: ${esc(w.kaizen_action)}</div>
      </div>`
      )
      .join("");
  }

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
        {
          label: "Eksisting",
          data: groups.map((g) => sumGrp(g, "biaya_eksisting_rp")),
          backgroundColor: "#94a3b8",
          borderRadius: 4,
        },
        {
          label: "Simulasi Aktif",
          data: groups.map((g) => sumGrp(g, "biaya_aktif_rp")),
          backgroundColor: "#15803d",
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "top", align: "end", labels: { boxWidth: 10, usePointStyle: true } } },
      scales: { x: { grid: { display: false } }, y: { ticks: { callback: (v) => fmtRp(v) } } },
    },
  });

  // Control Dock Decision Summary
  const s1 = sumGrp(groups[0], "penghematan_aktif_rp");
  const s2 = sumGrp(groups[1], "penghematan_aktif_rp");
  const s3 = sumGrp(groups[2], "penghematan_aktif_rp");
  const items = [
    { title: "Impor Langsung BR03 & BR04", sub: "Potong transit HQ01 (-7 s/d 10 hr)", on: PARAMS.opt_direct_import, val: fmtRp(s1) },
    { title: "SOP Kargo Udara Vital", sub: "Hindari kerugian downtime alat", on: PARAMS.opt_air_expedite, val: fmtRp(s2) },
    { title: "Konsolidasi Diskon DS14", sub: "Kunci harga Tier 3 (12 item)", on: PARAMS.opt_consolidation, val: fmtRp(s3) },
    {
      title: `Eksekusi ${DASH.kpi_past_due_count} Past Due MRP`,
      sub: `SL ${fmtPct(PARAMS.sl_v, 0)}/${fmtPct(PARAMS.sl_e, 0)}/${fmtPct(PARAMS.sl_d, 0)}`,
      on: true,
      val: "Prioritas W1",
    },
  ];
  document.getElementById("memoSummaryBox").innerHTML = items
    .map(
      (it) => `
    <div class="decision-row">
      <div style="min-width:0;">
        <div class="decision-title">${esc(it.title)}</div>
        <div class="decision-sub">${esc(it.sub)}</div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
        <span class="badge ${it.on ? "badge-ok" : ""}" data-variant="${it.on ? "" : "secondary"}">${it.on ? "Aktif" : "Off"}</span>
        <span class="decision-val">${it.on ? esc(it.val) : "Rp 0"}</span>
      </div>
    </div>`
    )
    .join("");

  // Exact 7 columns matching #costCasesTable thead: Kelompok | Lok | Item | Eksisting | Simulasi | Hemat | Analisa
  document.querySelector("#costCasesTable tbody").innerHTML = DASH.cost_cases
    .map(
      (c) => `
    <tr class="${c.item_id.startsWith("ITM-") ? "clickable-row" : ""}" ${c.item_id.startsWith("ITM-") ? `onclick="openItem360('${c.item_id}')"` : ""}>
      <td class="td-trunc" title="${esc(c.kelompok)} — ${esc(c.skenario)}">
        <strong>${esc(c.kelompok)}</strong>
        <div style="font-size:11px;color:var(--muted-foreground);overflow:hidden;text-overflow:ellipsis;">${esc(c.skenario)}</div>
      </td>
      <td>${fmtLocBadge(c.loc_id)}</td>
      <td class="mono">${c.item_id.startsWith("ITM-") ? `<span class="item-link">${esc(c.item_id)}</span>` : esc(c.item_id)}</td>
      <td class="tr">${fmtRp(c.biaya_eksisting_rp)}</td>
      <td class="tr">${fmtRp(c.biaya_aktif_rp)}</td>
      <td class="tr ${c.penghematan_aktif_rp > 0 ? "val-success" : ""}">${fmtRp(c.penghematan_aktif_rp)}</td>
      <td class="td-note">${esc(c.alasan_teknis)}</td>
    </tr>`
    )
    .join("");

  document.querySelector("#lanesTable tbody").innerHTML = DASH.lanes
    .map(
      (l) => `
    <tr>
      <td class="mono"><strong>${esc(l.lane_id)}</strong></td>
      <td>${esc(l.dari_node)} → ${fmtLocBadge(l.ke_loc_id)}</td>
      <td>${esc(l.moda)}</td>
      <td class="tr">${l.transit_hari + l.clearance_hari}h</td>
      <td class="tr">${fmtRp(l.biaya_tetap)}</td>
      <td class="tr">${fmtRpFull(l.biaya_per_kg)}</td>
      <td><span class="badge ${l.jenis_rute.includes("ekspedisi") ? "badge-danger" : "badge-navy"}">${esc(l.jenis_rute)}</span></td>
    </tr>`
    )
    .join("");

  document.querySelector("#suppliersTable tbody").innerHTML = DASH.suppliers
    .map(
      (s) => `
    <tr>
      <td class="mono"><strong>${esc(s.supplier_id)}</strong></td>
      <td class="td-trunc" title="${esc(s.nama_supplier)}">${esc(s.nama_supplier)}</td>
      <td class="td-trunc">${esc(s.kota)}, ${esc(s.negara)}</td>
      <td><span class="badge ${s.lokal_impor === "Impor" ? "badge-warn" : "badge-navy"}">${esc(s.lokal_impor)}</span></td>
      <td class="tr">±${s.variasi_lt_hari}h</td>
      <td>${esc(s.incoterm)}</td>
    </tr>`
    )
    .join("");
}

// ============================================================================
// VIEW 7: DATASET EXPLORER (DS00 - DS19)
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
          .map((c) =>
            /^ITM-\d{4}$/.test(c)
              ? `<td><span class="item-link" onclick="openItem360('${c}')">${esc(c)}</span></td>`
              : `<td class="td-trunc" title="${esc(c)}">${esc(c)}</td>`
          )
          .join("")}</tr>`
    )
    .join("");

  document.getElementById("explorerTableWrap").innerHTML = `
    <table class="table ledger-table">
      <thead><tr>${ths}</tr></thead>
      <tbody>${trs}</tbody>
    </table>`;
}

// ============================================================================
// SLIDE-OVER SHEET: ITEM 360° & DECISION ADVISOR (OPSI B SURFACE-FLOW)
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
  body.innerHTML = `<div style="padding:12px;color:var(--muted-foreground);">Menghitung komparasi metode &amp; pohon BOM...</div>`;

  try {
    const d = await invoke("get_item_360", { itemId, params: PARAMS });
    const it = d.item;
    document.getElementById("drwKicker").textContent = `PN ${it.part_number} · ${it.dipakai_pada}`;
    document.getElementById("drwTitle").textContent = `${it.item_id} — ${it.nama_item}`;
    document.getElementById("drwBadges").innerHTML = `
      <span class="badge ${it.kritikalitas_ved === "V" ? "badge-danger" : "badge-warn"}">VED ${esc(it.kritikalitas_ved)}</span>
      <span class="badge" data-variant="secondary">${esc(it.kategori)} · ${esc(it.make_buy)}</span>
      <span class="badge badge-navy">${esc(d.llc_label)}${d.is_shared ? " ★ Shared" : ""}</span>
      ${it.wc_id ? `<span class="badge badge-ok">${esc(it.wc_id)}</span>` : ""}
    `;

    const methRows = d.method_comparisons
      .map(
        (m) => `
      <tr class="${m.direkomendasikan ? "row-win" : ""}">
        <td><strong>${esc(m.metode)}</strong></td>
        <td>${m.direkomendasikan ? '<span class="badge badge-ok">Terbaik</span>' : m.layak ? '<span class="badge" data-variant="secondary">Layak</span>' : '<span class="badge badge-danger">Tidak</span>'}</td>
        <td class="tr">${m.layak ? fmtNum(m.ukuran_lot_q) : "—"}</td>
        <td class="tr">${m.layak ? fmtRpFull(m.harga_satuan_rp) : "—"}</td>
        <td class="tr"><strong>${m.layak ? fmtRpFull(m.total_biaya_tahunan_rp) : "—"}</strong></td>
        <td class="td-note">${esc(m.catatan_analisa)}</td>
      </tr>`
      )
      .join("");

    const routeRows = d.route_comparisons
      .map(
        (r) => `
      <tr>
        <td>${fmtLocBadge(r.loc_id)}</td>
        <td>${esc(r.pola_pasok)}</td>
        <td>${esc(r.lane_reguler)} (${r.lt_reguler_hari}h · ${fmtRp(r.ongkir_reguler_rp)})</td>
        <td>${r.lt_udara_hari != null ? `${esc(r.lane_udara)} (${r.lt_udara_hari}h · ${fmtRp(r.ongkir_udara_rp)})` : "—"}</td>
        <td class="tr">${r.breakeven_jam_downtime != null ? `<strong>${fmtNum(r.breakeven_jam_downtime, 1)} jam</strong>` : "—"}</td>
        <td class="td-note">${esc(r.rekomendasi_rute)}</td>
      </tr>`
      )
      .join("");

    const brRows = d.branch_policies
      .map(
        (p) => `
      <tr>
        <td>${fmtLocBadge(p.loc_id)}</td>
        <td class="mono">${esc(p.lokasi_bin)}</td>
        <td class="tr">${fmtNum(p.d_2027, 1)}</td>
        <td class="tr">${fmtNum(p.stok_awal)}</td>
        <td class="tr"><strong>${fmtNum(p.rop_qty)}</strong></td>
        <td class="tr">${fmtNum(p.safety_stock_qty)}</td>
        <td class="tr">${fmtNum(p.eoq_qty)} (${fmtNum(p.siklus_pesan_hari, 0)}h)</td>
        <td><span class="badge ${p.status_stok === "SEGERA PESAN" ? "badge-danger" : "badge-ok"}">${p.status_stok === "SEGERA PESAN" ? "≤ ROP" : "Aman"}</span></td>
      </tr>`
      )
      .join("");

    const pHtml = d.bom_parents.length
      ? d.bom_parents
          .map(
            (b) =>
              `<button class="btn" data-variant="outline" data-size="sm" onclick="openItem360('${b.item_id}')">↑ ${esc(b.item_id)} ${esc(b.nama_item)} (×${b.qty_per_induk})</button>`
          )
          .join("")
      : `<span class="muted-hint">Top-Level / Independen</span>`;

    const cHtml = d.bom_children.length
      ? d.bom_children
          .map(
            (b) =>
              `<button class="btn" data-variant="secondary" data-size="sm" onclick="openItem360('${b.item_id}')">↓ ${esc(b.item_id)} ${esc(b.nama_item)} (×${b.qty_per_induk})</button>`
          )
          .join("")
      : `<span class="muted-hint">Tanpa subkomponen anak</span>`;

    body.innerHTML = `
      <div class="sheet-verdict">
        <div class="sheet-kicker">Rekomendasi Keputusan Lot Terbaik</div>
        <div class="sheet-verdict-title">${esc(d.headline_metode_terbaik)}</div>
        <div class="sheet-verdict-sub">${esc(d.headline_alasan)}</div>
      </div>

      <div class="spec-strip">
        <div class="spec-col"><span>Harga Standar</span><strong>${fmtRp(it.harga_standar)} / ${esc(it.satuan)}</strong></div>
        <div class="spec-col"><span>Berat &amp; Umur Simpan</span><strong>${fmtNum(it.berat_kg, 1)} kg · ${it.umur_simpan_bulan > 0 ? it.umur_simpan_bulan + " bln" : "∞"}</strong></div>
        <div class="spec-col"><span>Sumber Pasok</span><strong>${esc(it.asal)} ${it.supplier_utama_id ? `(${esc(it.supplier_utama_id)})` : ""}</strong></div>
        <div class="spec-col"><span>Demand &amp; Siklus</span><strong>${fmtNum(d.total_demand_2027, 1)} ${esc(it.satuan)} · t₀ ${fmtNum(d.curve_siklus_hari, 0)}h</strong></div>
      </div>

      <div class="ledger-block">
        <h3 class="pane-title">Komparasi Metode Ukuran Lot</h3>
        <div class="table-container"><table class="table ledger-table">
          <thead><tr><th>Metode</th><th>Status</th><th class="tr">Lot Q*</th><th class="tr">Harga</th><th class="tr">Total/Thn</th><th>Analisa</th></tr></thead>
          <tbody>${methRows}</tbody>
        </table></div>
      </div>

      <div class="ledger-block">
        <div class="pane-hdr">
          <h3 class="pane-title">Kurva Trade-Off Biaya Lot (${esc(d.curve_mode_label)})</h3>
          <span class="badge badge-ok">Q* ${fmtNum(d.curve_opt_q)} · I_max ${fmtNum(d.curve_imax_qty, 0)}</span>
        </div>
        ${
          d.curve_q.length > 1 && d.total_demand_2027 > 0
            ? `<div class="chart-box" style="height:185px;"><canvas id="chartDrawerEoq"></canvas></div>`
            : `<div class="muted-hint" style="padding:12px 14px;background:var(--surface-tint);border-radius:8px;">Kurva trade-off EOQ/EPQ tidak tersedia karena item ini memakai lot dependen MRP (atau demand independen 2027 = 0).</div>`
        }
      </div>

      <div class="ledger-block">
        <h3 class="pane-title">Rute Pengiriman &amp; Titik Impas Udara vs Downtime</h3>
        <div class="table-container"><table class="table ledger-table">
          <thead><tr><th>Tujuan</th><th>Pola</th><th>Reguler</th><th>Udara</th><th class="tr">Impas</th><th>Rekomendasi</th></tr></thead>
          <tbody>${routeRows || '<tr><td colspan="6">Produksi / perakitan internal HQ01</td></tr>'}</tbody>
        </table></div>
      </div>

      ${
        brRows
          ? `<div class="ledger-block">
              <h3 class="pane-title">Stok Cabang, Lokasi Bin &amp; ROP</h3>
              <div class="table-container"><table class="table ledger-table">
                <thead><tr><th>Cabang</th><th>Bin</th><th class="tr">D 27</th><th class="tr">Stok</th><th class="tr">ROP</th><th class="tr">SS</th><th class="tr">EOQ (t₀)</th><th>Status</th></tr></thead>
                <tbody>${brRows}</tbody>
              </table></div>
            </div>`
          : ""
      }

      <div class="ledger-block">
        <h3 class="pane-title">Relasi Struktur BOM (DS07) &amp; Hierarki</h3>
        <div class="muted-hint">${d.sistem_hierarki.length ? esc(d.sistem_hierarki.join(" · ")) : esc(it.dipakai_pada)}</div>
        <div class="bom-chips">${pHtml}</div>
        <div class="bom-chips">${cHtml}</div>
      </div>

      <div class="ledger-block">
        <h3 class="pane-title">Riwayat Pemakaian Aktual 2025–2026 (DS17)</h3>
        ${
          d.history_actual_qty.some((v) => v > 0)
            ? `<div class="chart-box" style="height:175px;"><canvas id="chartDrawerHist"></canvas></div>`
            : `<div class="muted-hint" style="padding:12px 14px;background:var(--surface-tint);border-radius:8px;">Tidak ada riwayat pemakaian langsung di cabang pada DS17 (2025–2026) karena item ini merupakan subkomponen perakitan CRC / BOM HQ01.</div>`
        }
      </div>
    `;

    if (d.curve_q.length > 1 && d.total_demand_2027 > 0) {
      renderChart("chartDrawerEoq", {
        type: "line",
        data: {
          labels: d.curve_q.map((q) => fmtNum(q, 0)),
          datasets: [
            { label: "Pesan/Setup", data: d.curve_order_rp, borderColor: "#2563eb", borderDash: [4, 3], borderWidth: 1.8, pointRadius: 0, tension: 0.25 },
            { label: "Simpan", data: d.curve_hold_rp, borderColor: "#d97706", borderDash: [3, 3], borderWidth: 1.8, pointRadius: 0, tension: 0.2 },
            { label: "Total", data: d.curve_total_rp, borderColor: "#15803d", borderWidth: 2.3, pointRadius: 2, tension: 0.25 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: "top", align: "end", labels: { boxWidth: 10 } } },
          scales: { x: { grid: { display: false } }, y: { ticks: { callback: (v) => fmtRp(v) } } },
        },
      });
    }

    if (d.history_actual_qty.some((v) => v > 0)) {
      renderChart("chartDrawerHist", {
        type: "bar",
        data: {
          labels: d.history_labels,
          datasets: [{ label: `Aktual (${it.satuan})`, data: d.history_actual_qty, backgroundColor: "#1b365d", borderRadius: 3 }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { x: { grid: { display: false } } },
        },
      });
    }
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
  try {
    if (localStorage.getItem("aabn_rail_collapsed") === "1") {
      document.getElementById("appShell").classList.add("rail-collapsed");
    }
  } catch (_) {}

  document.getElementById("btnBrandToggle").addEventListener("click", () => {
    if (document.getElementById("appShell").classList.contains("rail-collapsed")) {
      setRailCollapsed(false);
    }
  });
  document.getElementById("btnRailCollapse").addEventListener("click", () => setRailCollapsed(true));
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

  // Calendar controls & hover bridge
  document.getElementById("calMonthSelect").addEventListener("change", (e) => {
    CAL_MONTH = parseInt(e.target.value, 10) || 1;
    closeCalPopover(true);
    renderCalendarView();
  });
  document.getElementById("btnCalPrev").addEventListener("click", () => {
    CAL_MONTH = CAL_MONTH > 1 ? CAL_MONTH - 1 : 6;
    closeCalPopover(true);
    renderCalendarView();
  });
  document.getElementById("btnCalNext").addEventListener("click", () => {
    CAL_MONTH = CAL_MONTH < 6 ? CAL_MONTH + 1 : 1;
    closeCalPopover(true);
    renderCalendarView();
  });
  document.getElementById("calTypeFilter").addEventListener("change", () => {
    closeCalPopover(true);
    renderCalendarView();
  });

  const calPop = document.getElementById("calPopover");
  calPop.addEventListener("mouseenter", () => clearTimeout(CAL_HOVER_HIDE_TIMER));
  calPop.addEventListener("mouseleave", () => {
    if (!CAL_PINNED_ISO) {
      CAL_HOVER_HIDE_TIMER = setTimeout(() => closeCalPopover(false), 110);
    }
  });
  document.getElementById("btnCloseCalPop").addEventListener("click", () => closeCalPopover(true));

  ["catSearch", "catKategori", "catAbc", "catVed", "catStatus", "catMethodFilter"].forEach((id) => {
    const el = document.getElementById(id);
    el.addEventListener("input", renderCatalogView);
    el.addEventListener("change", renderCatalogView);
  });

  document.getElementById("quickAdvisorSelect").addEventListener("change", (e) => loadInlineAdvisor(e.target.value));
  document.getElementById("btnOpenFull360").addEventListener("click", () =>
    openItem360(document.getElementById("quickAdvisorSelect").value)
  );

  document.getElementById("fcSearch").addEventListener("input", renderForecastSubTable);
  document.getElementById("unitSearch").addEventListener("input", renderFleetSubTable);
  document.getElementById("mrpItemSelect").addEventListener("change", (e) => renderSingleMrpGrid(e.target.value));
  document.getElementById("btnMrpOpen360").addEventListener("click", () =>
    openItem360(document.getElementById("mrpItemSelect").value)
  );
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
    updateTopParamChip();

    clearTimeout(simTimer);
    simTimer = setTimeout(() => {
      loadState(false, true);
    }, 50);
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

  // Global Omnisearch (Ctrl+K, zero animation per emil-design-eng)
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
    if (
      CAL_PINNED_ISO &&
      !e.target.closest("#calPopover") &&
      !e.target.closest(".cal-cell") &&
      !e.target.closest(".ag-item") &&
      !e.target.closest("#itemDrawer")
    ) {
      closeCalPopover(true);
    }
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
      if (document.getElementById("itemDrawer").classList.contains("open")) {
        closeDrawer();
      } else {
        closeCalPopover(true);
      }
    }
  });

  loadState(false);
});
