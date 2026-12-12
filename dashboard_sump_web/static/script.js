/* ========================================================================
   SCRIPT DASHBOARD
   File ini menghubungkan halaman (HTML) ke backend Flask (app.py) lewat
   API. Dibagi jadi beberapa bagian sesuai section/halaman:
     1. Metrik performa model + slide-over drawer detail
     2. Grafik historis (Chart.js)
     3. Hitung otomatis: Debit Limpasan, Akumulasi Hujan 3 Hari, Delta Elevasi + Konstanta
     4. Form prediksi -> tangki dual + status badge + loading spinner
     5. Cover screen
     6. Sidebar (navigasi 6 halaman)
     7. Peta lokasi (zoom & pan)
     8. Riwayat prediksi (localStorage)
   ======================================================================== */

const API_BASE = ""; // kosong = pakai domain yang sama (Flask menyajikan frontend & API bersamaan)

let historicalChart = null;

// ------------------------------------------------------------------------
// BAGIAN 1: Metrik performa model + drawer detail
// ------------------------------------------------------------------------
const METRIC_INFO = {
  rmse: {
    title: "RMSE",
    unit: "",
    desc: "Root Mean Squared Error — rata-rata besar kesalahan prediksi, dihitung dari akar rata-rata kuadrat selisih antara prediksi dan nilai aktual. Dihitung dari 20% data uji terakhir (data yang tidak dipakai saat melatih model), supaya mencerminkan performa model pada data baru yang belum pernah dilihat.",
  },
  mae: {
    title: "MAE",
    unit: "",
    desc: "Mean Absolute Error — rata-rata selisih absolut antara prediksi dan nilai aktual. Lebih mudah dibaca sebagai \u201crata-rata melesetnya\u201d dibanding RMSE. Sama seperti RMSE, dihitung dari 20% data uji terakhir.",
  },
  r2: {
    title: "R² (Koefisien Determinasi)",
    unit: "",
    desc: "Mengukur seberapa besar variasi elevasi besok yang berhasil dijelaskan oleh model, dalam skala 0 sampai 1. Semakin dekat ke 1, semakin baik model menangkap pola pada data. Dihitung dari 20% data uji terakhir, bukan dari data yang dipakai melatih model.",
  },
  n: {
    title: "Jumlah Data Historis",
    unit: "hari",
    desc: "Jumlah hari data historis yang dipakai model. 80% data paling lama dipakai untuk melatih model, dan 20% data paling baru disisihkan khusus untuk menguji RMSE/MAE/R².",
  },
};

let _modelMetrics = {};

async function loadModelInfo() {
  try {
    const res = await fetch(`${API_BASE}/api/model-info`);
    const data = await res.json();
    _modelMetrics = data;

    document.getElementById("metric-rmse").textContent = data.rmse.toFixed(4);
    document.getElementById("metric-mae").textContent = data.mae.toFixed(4);
    document.getElementById("metric-r2").textContent = data.r2.toFixed(4);
    document.getElementById("metric-n").textContent = data.jumlah_data;

    document.getElementById("model-pill-text").textContent =
      `${data.algoritma} · R²=${data.r2.toFixed(3)}`;

    if (METRIC_INFO.n) {
      METRIC_INFO.n.desc = `Data historis yang dipakai model berjumlah ${data.jumlah_data} hari (dari ${data.jumlah_data_mentah} hari data harian mentah, dikurangi hari pertama yang belum punya elevasi kemarin dan hari terakhir yang belum punya elevasi besok). Sebanyak ${data.jumlah_data - data.jumlah_data_uji} hari data paling lama dipakai untuk melatih model, dan ${data.jumlah_data_uji} hari data paling baru disisihkan khusus untuk menguji RMSE/MAE/R² — supaya hasil evaluasinya jujur terhadap data yang belum pernah dilihat model.`;
    }
  } catch (err) {
    document.getElementById("model-pill-text").textContent = "Gagal memuat status model";
    console.error("loadModelInfo error:", err);
  }
}

const METRIC_VALUE_KEY = { rmse: "rmse", mae: "mae", r2: "r2", n: "jumlah_data" };

function openDrawer(metricKey) {
  const info = METRIC_INFO[metricKey];
  if (!info) return;
  const valKey = METRIC_VALUE_KEY[metricKey];
  const raw = _modelMetrics[valKey];
  const displayVal = typeof raw === "number"
    ? (metricKey === "n" ? raw : raw.toFixed(4))
    : "–";

  document.getElementById("drawer-title").textContent = info.title;
  document.getElementById("drawer-value").textContent = info.unit ? `${displayVal} ${info.unit}` : displayVal;
  document.getElementById("drawer-desc").textContent = info.desc;

  document.getElementById("drawer-panel").classList.add("open");
  document.getElementById("drawer-panel").setAttribute("aria-hidden", "false");
  document.getElementById("drawer-backdrop").classList.add("open");
}

function closeDrawer() {
  document.getElementById("drawer-panel").classList.remove("open");
  document.getElementById("drawer-panel").setAttribute("aria-hidden", "true");
  document.getElementById("drawer-backdrop").classList.remove("open");
}

document.querySelectorAll(".metric-card").forEach((card) => {
  card.addEventListener("click", () => openDrawer(card.dataset.metric));
});
document.getElementById("drawer-close").addEventListener("click", closeDrawer);
document.getElementById("drawer-backdrop").addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

// ------------------------------------------------------------------------
// BAGIAN 2: Grafik historis (Chart.js)
// ------------------------------------------------------------------------
async function loadHistoricalChart(days = 0) {
  try {
    const url = days > 0
      ? `${API_BASE}/api/historical?days=${days}`
      : `${API_BASE}/api/historical`;
    const res = await fetch(url);
    const data = await res.json();

    const canvasEl = document.getElementById("historicalChart");
    if (!canvasEl) return;
    const ctx = canvasEl.getContext("2d");

    if (historicalChart) {
      historicalChart.data.labels = data.tanggal;
      historicalChart.data.datasets[0].data = data.elevasi;
      historicalChart.data.datasets[1].data = data.curah_hujan;
      historicalChart.update();
      return;
    }

    historicalChart = new Chart(ctx, {
      data: {
        labels: data.tanggal,
        datasets: [
          {
            type: "line",
            label: "Elevasi Sump (m)",
            data: data.elevasi,
            borderColor: "#0b7f94",
            backgroundColor: "rgba(11,127,148,0.10)",
            fill: true,
            tension: 0.25,
            pointRadius: 0,
            borderWidth: 2,
            yAxisID: "yElevasi",
          },
          {
            type: "bar",
            label: "Curah Hujan (mm)",
            data: data.curah_hujan,
            backgroundColor: "rgba(224,138,30,0.6)",
            yAxisID: "yHujan",
            barThickness: 3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { labels: { color: "#4a5b69", font: { family: "IBM Plex Mono", size: 11 } } },
          tooltip: {
            backgroundColor: "#ffffff", titleColor: "#14202b", bodyColor: "#34444f",
            borderColor: "#d5dee4",
            borderWidth: 1,
            titleFont: { family: "IBM Plex Mono", size: 11 },
            bodyFont: { family: "IBM Plex Mono", size: 11 },
          },
        },
        scales: {
          x: { ticks: { color: "#5d6e7b", maxTicksLimit: 10, font: { size: 10 } }, grid: { color: "#e6edf1" } },
          yElevasi: {
            position: "left",
            title: { display: true, text: "Elevasi (m)", color: "#4a5b69", font: { size: 11 } },
            ticks: { color: "#5d6e7b", font: { size: 10 } },
            grid: { color: "#e6edf1" },
          },
          yHujan: {
            position: "right",
            title: { display: true, text: "Curah Hujan (mm)", color: "#4a5b69", font: { size: 11 } },
            ticks: { color: "#5d6e7b", font: { size: 10 } },
            grid: { display: false },
          },
        },
      },
    });
  } catch (err) {
    console.error("loadHistoricalChart error:", err);
  }
}

document.querySelectorAll(".range-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".range-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    loadHistoricalChart(parseInt(btn.dataset.days, 10));
  });
});

// ------------------------------------------------------------------------
// BAGIAN 3: Hitung otomatis Debit Limpasan, Akumulasi 3 Hari, Delta Elevasi + Konstanta
// (rumus ini CERMIN dari backend app.py -- kalau backend diubah, ubah juga di sini)
// ------------------------------------------------------------------------
async function loadConstants() {
  try {
    const res = await fetch(`${API_BASE}/api/constants`);
    const data = await res.json();

    document.getElementById("const-c").textContent = data.koefisien_limpasan.toFixed(2);
    document.getElementById("const-luas").textContent = `${data.luas_catchment_area} km²`;
    document.getElementById("info-batas-waspada").textContent = `${data.batas_waspada} m`;
    document.getElementById("info-batas-kritis").textContent = `${data.batas_kritis} m`;

    // Set nilai default slider/field sensitivitas mengikuti konstanta lapangan asli
    const cSlider = document.getElementById("c-slider");
    const cLabel = document.getElementById("c-value-label");
    const luasInput = document.getElementById("luas-input");
    if (cSlider) { cSlider.value = data.koefisien_limpasan; cLabel.textContent = data.koefisien_limpasan.toFixed(2); }
    if (luasInput) luasInput.value = data.luas_catchment_area;

    updateComputedPreview();
  } catch (err) {
    console.error("loadConstants error:", err);
  }
}

// ------------------------------------------------------------------------
// BAGIAN 3b: Rentang data historis -- hint di bawah input + cek ekstrapolasi
// ------------------------------------------------------------------------
let _rentangInput = {};

async function loadRentangInput() {
  try {
    const res = await fetch(`${API_BASE}/api/rentang-input`);
    _rentangInput = await res.json();

    Object.entries(_rentangInput).forEach(([field, r]) => {
      const hintEl = document.getElementById(`hint-${field}`);
      if (hintEl) hintEl.textContent = `Rentang data historis: ${r.min} – ${r.max} ${r.satuan}`;
    });
  } catch (err) {
    console.error("loadRentangInput error:", err);
  }
}

function tampilkanPeringatanEkstrapolasi(peringatanList) {
  const el = document.getElementById("ekstrapolasi-warning");
  if (!peringatanList || peringatanList.length === 0) {
    el.hidden = true;
    el.innerHTML = "";
    return;
  }
  el.hidden = false;
  const itemsHtml = peringatanList.map((p) => `<li>${p.pesan}</li>`).join("");
  el.innerHTML = `
    <div class="ew-title">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 1 21h22L12 2z"/><line x1="12" y1="9" x2="12" y2="14"/><line x1="12" y1="17.5" x2="12" y2="17.6"/></svg>
      <span>Input di luar rentang data historis</span>
    </div>
    <ul>${itemsHtml}</ul>
  `;
}

// Intensitas hujan hanya dipakai internal untuk rumus debit (tidak ditampilkan)
function previewDebitLimpasan(curahHujan, durasiHujan, koefC, luasA) {
  const intensitas = durasiHujan > 0 ? curahHujan / durasiHujan : 0; // mm/jam
  return (koefC * intensitas * luasA) / 3.6;
}

// Data terakhir dari histori untuk Akumulasi 3 Hari & Delta Elevasi (cermin backend)
let _konteks = { elevasi_kemarin: null, curah_hujan_2_hari_terakhir: 0 };

async function loadKonteks() {
  try {
    const res = await fetch(`${API_BASE}/api/konteks-otomatis`);
    _konteks = await res.json();
    updateComputedPreview();
  } catch (err) {
    console.error("loadKonteks error:", err);
  }
}

function formatNumber(n, decimals = 2) {
  return n.toLocaleString("id-ID", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function updateComputedPreview() {
  const form = document.getElementById("predict-form");
  const curah = parseFloat(form.curah_hujan.value) || 0;
  const durasi = parseFloat(form.durasi_hujan.value) || 0;
  const koefC = parseFloat(form.koefisien_limpasan.value) || 0;
  const luasA = parseFloat(form.luas_catchment_area.value) || 0;

  const debit = previewDebitLimpasan(curah, durasi, koefC, luasA);
  document.getElementById("preview-debit").textContent = formatNumber(debit, 4);

  const akum = curah + (_konteks.curah_hujan_2_hari_terakhir || 0);
  document.getElementById("preview-akum").textContent = formatNumber(akum, 1);

  const elevHariIni = parseFloat(form.elevasi_hari_ini.value) || 0;
  const deltaEl = document.getElementById("preview-delta");
  if (typeof _konteks.elevasi_kemarin === "number" && elevHariIni !== 0) {
    const delta = elevHariIni - _konteks.elevasi_kemarin;
    deltaEl.textContent = (delta > 0 ? "+" : "") + formatNumber(delta, 3);
  } else {
    deltaEl.textContent = "–";
  }
}

const cSlider = document.getElementById("c-slider");
const cValueLabel = document.getElementById("c-value-label");
cSlider.addEventListener("input", () => {
  cValueLabel.textContent = parseFloat(cSlider.value).toFixed(2);
  updateComputedPreview();
});

["curah_hujan", "durasi_hujan", "luas_catchment_area", "elevasi_hari_ini"].forEach((name) => {
  document.getElementsByName(name)[0].addEventListener("input", updateComputedPreview);
});

// ------------------------------------------------------------------------
// BAGIAN 4: Form prediksi -> tangki dual (hari ini vs prediksi) + status badge
// ------------------------------------------------------------------------
const TANK_MIN_ELEV = -25;   // batas bawah skala (elevasi terendah data historis)
const TANK_MAX_ELEV = -14;   // batas atas skala (elevasi tertinggi data historis)
const TANK_X = 70, TANK_W = 110;          // posisi & lebar wadah di dalam SVG
const TANK_TOP_Y = 24, TANK_BOTTOM_Y = 254;
const TANK_LABEL_X = 210;                 // posisi x label di sisi kanan wadah
const SVG_NS = "http://www.w3.org/2000/svg";

const STATUS_LABEL = { aman: "AMAN", waspada: "WASPADA", kritis: "KRITIS" };

const STATUS_ICON = {
  aman: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  waspada: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 1 21h22L12 2z"/><line x1="12" y1="9" x2="12" y2="14"/><line x1="12" y1="17.5" x2="12" y2="17.6"/></svg>',
  kritis: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="13"/><line x1="12" y1="16.5" x2="12" y2="16.6"/></svg>',
};

function elevToTankY(elev) {
  const clamped = Math.min(Math.max(elev, TANK_MIN_ELEV), TANK_MAX_ELEV);
  const pct = (clamped - TANK_MIN_ELEV) / (TANK_MAX_ELEV - TANK_MIN_ELEV);
  return TANK_BOTTOM_Y - pct * (TANK_BOTTOM_Y - TANK_TOP_Y);
}

// Skala elevasi di sisi kiri wadah: -14 di atas, -25 di bawah, tick tiap 1 m
function buildTankScale() {
  const g = document.getElementById("tank-scale");
  if (!g) return;
  g.innerHTML = "";
  for (let e = TANK_MAX_ELEV; e >= TANK_MIN_ELEV; e -= 1) {
    const y = elevToTankY(e);

    const tick = document.createElementNS(SVG_NS, "line");
    tick.setAttribute("x1", TANK_X - 5);
    tick.setAttribute("x2", TANK_X);
    tick.setAttribute("y1", y);
    tick.setAttribute("y2", y);
    tick.setAttribute("class", "tank-tick");
    g.appendChild(tick);

    const label = document.createElementNS(SVG_NS, "text");
    label.setAttribute("x", TANK_X - 9);
    label.setAttribute("y", y + 4);
    label.setAttribute("class", "tank-tick-label");
    label.textContent = String(e);
    g.appendChild(label);
  }
}

// Label di sisi kanan wadah (judul + nilai) dengan garis penunjuk ke garis air.
// posisi "atas": label di atas garis; "bawah": label di bawah garis.
function tataLabelTangki(kind, yLine, posisi, nilaiText) {
  const titleY = posisi === "atas"
    ? Math.max(yLine - 22, 14)
    : Math.min(yLine + 20, 276);
  const valueY = titleY + 16;
  const anchorY = titleY + 2;
  const tepiKanan = TANK_X + TANK_W;

  const titleEl = document.getElementById(`tank-label-${kind}-title`);
  const valueEl = document.getElementById(`tank-label-${kind}-value`);
  titleEl.setAttribute("y", titleY);
  valueEl.setAttribute("y", valueY);
  valueEl.textContent = nilaiText;

  document.getElementById(`tank-leader-${kind}`).setAttribute(
    "d",
    `M${tepiKanan} ${yLine} L${tepiKanan + 16} ${anchorY} L${TANK_LABEL_X - 6} ${anchorY}`
  );
}

function updateGauge(prediksi, elevasiHariIni, status) {
  document.getElementById("gauge-empty").hidden = true;
  const resultEl = document.getElementById("gauge-result");
  resultEl.hidden = false;

  document.getElementById("gauge-value").textContent = prediksi.toFixed(3);

  const yToday = elevToTankY(elevasiHariIni);
  const yPred = elevToTankY(prediksi);

  const fillToday = document.getElementById("tank-fill-today");
  fillToday.setAttribute("y", yToday);
  fillToday.setAttribute("height", TANK_BOTTOM_Y - yToday);

  document.getElementById("tank-line-today").setAttribute("y1", yToday);
  document.getElementById("tank-line-today").setAttribute("y2", yToday);
  document.getElementById("tank-line-pred").setAttribute("y1", yPred);
  document.getElementById("tank-line-pred").setAttribute("y2", yPred);

  // Pita margin error (± RMSE data uji) di sekitar garis prediksi
  const band = document.getElementById("tank-band");
  const legendBand = document.getElementById("legend-band");
  const rmse = _modelMetrics.rmse;
  if (typeof rmse === "number") {
    const yTop = elevToTankY(prediksi + rmse);
    const yBot = elevToTankY(prediksi - rmse);
    band.setAttribute("y", yTop);
    band.setAttribute("height", Math.max(yBot - yTop, 0));
    band.style.display = "";
    legendBand.hidden = false;
  } else {
    band.style.display = "none";
    legendBand.hidden = true;
  }

  // Label: garis yang elevasinya lebih tinggi (y lebih kecil) dapat label di atas
  const prediksiDiAtas = yPred <= yToday;
  tataLabelTangki("pred", yPred, prediksiDiAtas ? "atas" : "bawah", `${prediksi.toFixed(3)} m`);
  tataLabelTangki("today", yToday, prediksiDiAtas ? "bawah" : "atas", `${elevasiHariIni.toFixed(3)} m`);

  const deltaPrediksi = prediksi - elevasiHariIni;
  const deltaEl = document.getElementById("gauge-delta");
  if (Math.abs(deltaPrediksi) < 0.02) {
    deltaEl.textContent = "Stabil dari hari ini";
    deltaEl.className = "gauge-delta flat";
  } else if (deltaPrediksi > 0) {
    deltaEl.textContent = `▲ Naik ${deltaPrediksi.toFixed(3)} m dari hari ini`;
    deltaEl.className = "gauge-delta up";
  } else {
    deltaEl.textContent = `▼ Turun ${Math.abs(deltaPrediksi).toFixed(3)} m dari hari ini`;
    deltaEl.className = "gauge-delta down";
  }

  const badgeEl = document.getElementById("status-badge");
  badgeEl.innerHTML = `${STATUS_ICON[status] || ""}<span>${STATUS_LABEL[status] || status}</span>`;
  badgeEl.className = `status-badge status-${status}`;
}

function updateConfidence() {
  const el = document.getElementById("gauge-confidence");
  if (typeof _modelMetrics.rmse !== "number") { el.textContent = ""; return; }
  el.textContent = `Estimasi margin error tipikal: ± ${_modelMetrics.rmse.toFixed(3)} (dari evaluasi data uji)`;
}

document.getElementById("predict-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const errorEl = document.getElementById("form-error");
  errorEl.textContent = "";

  const formData = new FormData(form);
  const payload = Object.fromEntries(formData.entries());

  const submitBtn = form.querySelector(".btn-predict");
  const spinnerEl = submitBtn.querySelector(".btn-spinner");
  const labelEl = submitBtn.querySelector(".btn-label");
  submitBtn.disabled = true;
  spinnerEl.hidden = false;
  labelEl.textContent = "Memprediksi…";

  try {
    const res = await fetch(`${API_BASE}/api/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (!data.sukses) {
      errorEl.textContent = data.error || "Terjadi kesalahan saat memprediksi.";
      return;
    }

    updateGauge(data.prediksi_elevasi_besok, data.elevasi_hari_ini, data.status);
    updateConfidence();
    tampilkanPeringatanEkstrapolasi(data.peringatan_ekstrapolasi);

    tambahRiwayat({
      waktu: new Date().toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }),
      elevasiHariIni: data.elevasi_hari_ini,
      prediksi: data.prediksi_elevasi_besok,
      status: data.status,
    });
  } catch (err) {
    errorEl.textContent = "Tidak bisa terhubung ke server prediksi. Coba lagi sebentar.";
    console.error("predict error:", err);
  } finally {
    submitBtn.disabled = false;
    spinnerEl.hidden = true;
    labelEl.textContent = "Prediksi Elevasi Besok";
  }
});

// ------------------------------------------------------------------------
// BAGIAN 5: Cover screen — klik untuk masuk ke dashboard
// ------------------------------------------------------------------------
const coverScreen = document.getElementById("cover-screen");
const appShell = document.getElementById("app-shell");

document.getElementById("btn-masuk").addEventListener("click", () => {
  coverScreen.classList.add("cover-hidden");
  appShell.hidden = false;
  setTimeout(() => { coverScreen.hidden = true; }, 550);
});

// ------------------------------------------------------------------------
// BAGIAN 6: Sidebar — navigasi antar 6 halaman
// ------------------------------------------------------------------------
const PAGE_META = {
  ringkasan: { title: "Ringkasan Performa Model", sub: "Metrik hasil evaluasi model terhadap data historis." },
  tren: { title: "Tren Historis", sub: "Pergerakan elevasi muka air sump dari waktu ke waktu." },
  prediksi: { title: "Prediksi Elevasi Besok", sub: "Masukkan kondisi hari ini untuk memprediksi elevasi besok." },
  peta: { title: "Peta Lokasi Sump", sub: "Denah dan posisi sump di area tambang." },
  riwayat: { title: "Riwayat Prediksi", sub: "Semua prediksi yang pernah dijalankan dari dashboard ini." },
  profil: { title: "Profil", sub: "Identitas pengembang dashboard ini." },
};

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.page;

    document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");

    document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
    document.querySelector(`.page[data-page="${target}"]`).classList.add("active");

    // Peta dihitung ukurannya saat halaman terlihat (saat disembunyikan ukurannya 0)
    if (target === "peta" && (!mapScale || mapMinScale <= 0)) resetTampilanPeta();

    const meta = PAGE_META[target];
    if (meta) {
      document.getElementById("page-title").textContent = meta.title;
      document.getElementById("page-subtitle").textContent = meta.sub;
    }
  });
});

// ------------------------------------------------------------------------
// BAGIAN 7: Peta Lokasi — zoom (scroll) & pan (drag), + ganti gambar opsional
// ------------------------------------------------------------------------
const MAP_IMAGE_KEY = "peta_sump_gambar_custom";
const DEFAULT_MAP_SRC = "peta-sump.jpg";

const mapViewport = document.getElementById("map-viewport");
const mapImage = document.getElementById("map-image");
const mapFrame = document.getElementById("map-frame");

let mapScale = 1, mapX = 0, mapY = 0;
let mapMinScale = 1;
let isDragging = false, dragStartX = 0, dragStartY = 0, mapStartX = 0, mapStartY = 0;

function terapkanTransformPeta() {
  mapImage.style.transform = `translate(${mapX}px, ${mapY}px) scale(${mapScale})`;
}

function batasiPosisiPeta() {
  const frameRect = mapFrame.getBoundingClientRect();
  const imgW = mapImage.naturalWidth * mapScale;
  const imgH = mapImage.naturalHeight * mapScale;
  const minX = Math.min(0, frameRect.width - imgW);
  const minY = Math.min(0, frameRect.height - imgH);
  mapX = Math.max(minX, Math.min(0, mapX));
  mapY = Math.max(minY, Math.min(0, mapY));
}

function resetTampilanPeta() {
  if (!mapImage.naturalWidth) return;
  const frameRect = mapFrame.getBoundingClientRect();
  mapMinScale = Math.max(frameRect.width / mapImage.naturalWidth, frameRect.height / mapImage.naturalHeight);
  mapScale = mapMinScale;
  mapX = (frameRect.width - mapImage.naturalWidth * mapScale) / 2;
  mapY = (frameRect.height - mapImage.naturalHeight * mapScale) / 2;
  terapkanTransformPeta();
}

mapImage.addEventListener("load", resetTampilanPeta);
if (mapImage.complete && mapImage.naturalWidth) resetTampilanPeta();
window.addEventListener("resize", resetTampilanPeta);

function zoomPeta(faktor, clientX, clientY) {
  const frameRect = mapFrame.getBoundingClientRect();
  const cx = clientX !== undefined ? clientX - frameRect.left : frameRect.width / 2;
  const cy = clientY !== undefined ? clientY - frameRect.top : frameRect.height / 2;

  const scaleBaru = Math.min(Math.max(mapScale * faktor, mapMinScale), mapMinScale * 8);
  const rasio = scaleBaru / mapScale;

  mapX = cx - (cx - mapX) * rasio;
  mapY = cy - (cy - mapY) * rasio;
  mapScale = scaleBaru;

  batasiPosisiPeta();
  terapkanTransformPeta();
}

mapViewport.addEventListener("wheel", (e) => {
  e.preventDefault();
  zoomPeta(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY);
}, { passive: false });

document.getElementById("map-zoom-in").addEventListener("click", () => zoomPeta(1.3));
document.getElementById("map-zoom-out").addEventListener("click", () => zoomPeta(1 / 1.3));
document.getElementById("map-zoom-reset").addEventListener("click", resetTampilanPeta);

mapViewport.addEventListener("mousedown", (e) => {
  isDragging = true;
  mapViewport.classList.add("grabbing");
  dragStartX = e.clientX; dragStartY = e.clientY;
  mapStartX = mapX; mapStartY = mapY;
});
window.addEventListener("mousemove", (e) => {
  if (!isDragging) return;
  mapX = mapStartX + (e.clientX - dragStartX);
  mapY = mapStartY + (e.clientY - dragStartY);
  batasiPosisiPeta();
  terapkanTransformPeta();
});
window.addEventListener("mouseup", () => { isDragging = false; mapViewport.classList.remove("grabbing"); });

// Dukungan sentuh (mobile/tablet) — satu jari untuk geser
mapViewport.addEventListener("touchstart", (e) => {
  if (e.touches.length !== 1) return;
  isDragging = true;
  dragStartX = e.touches[0].clientX; dragStartY = e.touches[0].clientY;
  mapStartX = mapX; mapStartY = mapY;
}, { passive: true });
mapViewport.addEventListener("touchmove", (e) => {
  if (!isDragging || e.touches.length !== 1) return;
  mapX = mapStartX + (e.touches[0].clientX - dragStartX);
  mapY = mapStartY + (e.touches[0].clientY - dragStartY);
  batasiPosisiPeta();
  terapkanTransformPeta();
}, { passive: true });
mapViewport.addEventListener("touchend", () => { isDragging = false; });

document.getElementById("map-upload-input")?.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    localStorage.setItem(MAP_IMAGE_KEY, reader.result);
    mapImage.src = reader.result;
  };
  reader.readAsDataURL(file);
});

document.getElementById("map-clear-btn")?.addEventListener("click", () => {
  localStorage.removeItem(MAP_IMAGE_KEY);
  mapImage.src = DEFAULT_MAP_SRC;
});

const customMap = localStorage.getItem(MAP_IMAGE_KEY);
if (customMap) mapImage.src = customMap;

// ------------------------------------------------------------------------
// BAGIAN 8: Riwayat Prediksi — disimpan di localStorage browser
// ------------------------------------------------------------------------
const RIWAYAT_KEY = "riwayat_prediksi_sump";

function ambilRiwayat() {
  try { return JSON.parse(localStorage.getItem(RIWAYAT_KEY)) || []; } catch { return []; }
}
function simpanRiwayat(list) { localStorage.setItem(RIWAYAT_KEY, JSON.stringify(list)); }

function tambahRiwayat(entry) {
  const list = ambilRiwayat();
  list.unshift(entry);
  simpanRiwayat(list.slice(0, 100));
  renderRiwayat();
}

function hapusEntriRiwayat(idx) {
  const list = ambilRiwayat();
  list.splice(idx, 1);
  simpanRiwayat(list);
  renderRiwayat();
}

function renderRiwayat() {
  const list = ambilRiwayat();
  const emptyEl = document.getElementById("riwayat-empty");
  const listEl = document.getElementById("riwayat-list");
  if (!emptyEl || !listEl) return;

  if (list.length === 0) {
    emptyEl.hidden = false;
    listEl.innerHTML = "";
    return;
  }
  emptyEl.hidden = true;

  listEl.innerHTML = list.map((item, idx) => `
    <div class="riwayat-row">
      <span class="r-tanggal">${item.waktu}</span>
      <span>
        <span class="r-label">Elevasi Hari Ini</span>
        <span class="r-value">${item.elevasiHariIni.toFixed(3)} m</span>
      </span>
      <span>
        <span class="r-label">Prediksi Besok</span>
        <span class="r-value">${item.prediksi.toFixed(3)} m</span>
      </span>
      <span class="r-status status-${item.status}">${STATUS_ICON[item.status] || ""}<span>${STATUS_LABEL[item.status] || item.status}</span></span>
      <button class="r-delete" data-idx="${idx}" title="Hapus entri ini" type="button">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
      </button>
    </div>
  `).join("");

  listEl.querySelectorAll(".r-delete").forEach((btn) => {
    btn.addEventListener("click", () => hapusEntriRiwayat(parseInt(btn.dataset.idx, 10)));
  });
}

document.getElementById("riwayat-clear-btn")?.addEventListener("click", () => {
  if (confirm("Hapus semua riwayat prediksi?")) {
    simpanRiwayat([]);
    renderRiwayat();
  }
});

// ------------------------------------------------------------------------
// INISIALISASI — jalankan semua saat halaman pertama kali dibuka
// ------------------------------------------------------------------------
loadModelInfo();
loadHistoricalChart();
buildTankScale();
loadConstants();
loadRentangInput();
loadKonteks();
updateComputedPreview();
renderRiwayat();
