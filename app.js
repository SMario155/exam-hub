const API_URL = "https://script.google.com/macros/s/AKfycbx0hdiVyeOfhWWT2Q9YZWnYgaG9jdcebVosZIuqf5me0x7vf5ufFvrLO-ktUYwvsM6L3Q/exec";
const SECRET_TOKEN = "unitn_mario_2027";
const STORAGE_KEY = "unitn_exam_hub_cache_v4";

let state = {
  exams: [],
  allDates: [],
  syllabus: {},
  currentMonth: "2026-11",
  activeWeek: null // Impostata automaticamente alla settimana corrente al primo caricamento
};

const SUBJECT_ORDER = ["Geometria I", "Fisica Generale I", "Analisi Matematica I"];

const SUBJECT_META = {
  "Geometria I": { cls: "geo", color: "#38bdf8", short: "Geometria" },
  "Fisica Generale I": { cls: "fis", color: "#f59e0b", short: "Fisica I" },
  "Analisi Matematica I": { cls: "ana", color: "#a855f7", short: "Analisi I" }
};

document.addEventListener("DOMContentLoaded", () => {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  loadFromCache();
  setupListeners();
  fetchLiveData();
});

function setupListeners() {
  document.getElementById("refresh-btn").addEventListener("click", fetchLiveData);

  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-btn, .tab-view").forEach(el => el.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.target).classList.add("active");
    });
  });

  document.querySelectorAll(".month-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".month-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state.currentMonth = btn.dataset.month;
      renderCalendar();
    });
  });
}

function setStatus(text, type = "") {
  const el = document.getElementById("sync-status");
  el.textContent = text;
  el.className = "status-text " + type;
}

function loadFromCache() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    state.exams = parsed.exams || [];
    state.allDates = parsed.allDates || [];
    state.syllabus = parsed.syllabus || {};
    renderAll();
    setStatus("Dati da cache locale", "");
  } catch (e) {}
}

async function fetchLiveData() {
  const btn = document.getElementById("refresh-btn");
  btn.classList.add("spin");
  setStatus("Sincronizzazione con Google Sheets...", "syncing");

  try {
    const res = await fetch(`${API_URL}?token=${encodeURIComponent(SECRET_TOKEN)}`);
    const data = await res.json();
    if (data.error) throw new Error(data.error);

    state.exams = data.exams;
    state.allDates = data.allDates;
    state.syllabus = data.syllabus;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));

    renderAll();
    const now = new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
    setStatus(`Sincronizzato alle ${now}`, "ok");
  } catch (err) {
    setStatus("Offline (mostro ultima cache)", "");
  } finally {
    btn.classList.remove("spin");
  }
}

async function toggleTopic(subject, row, col, newState) {
  const item = (state.syllabus[subject] || []).find(t => t.row === row && t.col === col);
  if (!item) return;
  item.done = newState;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  renderProgress();
  renderStudyView();
  setStatus("Salvataggio su Google Sheets...", "syncing");

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      body: JSON.stringify({ token: SECRET_TOKEN, row, col, done: newState })
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    const now = new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
    setStatus(`Salvato sul foglio alle ${now}`, "ok");
  } catch (err) {
    item.done = !newState;
    renderProgress();
    renderStudyView();
    setStatus("Errore salvataggio: controlla connessione", "");
  }
}

function renderAll() {
  renderHeroAndExams();
  renderCalendar();
  renderProgress();
  renderStudyView();
  renderAllDates();
}

function parseAnyDate(dateStr) {
  if (!dateStr) return null;
  const s = String(dateStr).trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  const itMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (itMatch) {
    return new Date(Number(itMatch[3]), Number(itMatch[2]) - 1, Number(itMatch[1]));
  }

  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return null;
}

// Trasforma "07/12 - 13/12" in { start: Date, end: Date } per ordinamento e confronto con oggi
function parseWeekRange(weekStr) {
  const match = String(weekStr || "").match(/^(\d{1,2})\/(\d{1,2})\s*-\s*(\d{1,2})\/(\d{1,2})$/);
  if (!match) return null;
  const [, d1, m1, d2, m2] = match.map(Number);
  const y1 = m1 >= 9 ? 2026 : 2027;
  const y2 = m2 >= 9 ? 2026 : 2027;
  const start = new Date(y1, m1 - 1, d1, 0, 0, 0);
  const end = new Date(y2, m2 - 1, d2, 23, 59, 59);
  return { start, end };
}

function daysUntil(dateStr) {
  const target = parseAnyDate(dateStr);
  if (!target) return 9999;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

function formatItDate(dateStr) {
  const parsed = parseAnyDate(dateStr);
  if (!parsed) return dateStr ? String(dateStr) : "-";
  const giorno = parsed.toLocaleDateString("it-IT", { weekday: "short" });
  const data = parsed.toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  });
  return `${giorno.charAt(0).toUpperCase() + giorno.slice(1)} ${data}`;
}

function getAppelloLabel(exam) {
  const s = String(exam.appello || "").trim();
  if (/^\d+°/i.test(s)) return s;
  const sameSubj = state.allDates.filter(d => d.materia === exam.materia);
  const idx = sameSubj.findIndex(d => d.scritto === exam.scritto);
  if (idx !== -1) return `${idx + 1}° Appello`;
  return "1° Appello";
}

function renderHeroAndExams() {
  if (!state.exams.length) return;

  const sorted = [...state.exams].sort((a, b) => daysUntil(a.scritto) - daysUntil(b.scritto));
  const next = sorted.find(e => daysUntil(e.scritto) >= 0) || sorted[0];
  const dLeft = Math.max(0, daysUntil(next.scritto));
  const meta = SUBJECT_META[next.materia] || { color: "#38bdf8" };
  const weeks = Math.floor(dLeft / 7);
  const remDays = dLeft % 7;
  const breakdown = weeks > 0 ? `${weeks} sett. e ${remDays} gg` : `${dLeft} giorni`;

  const heroEl = document.getElementById("hero-countdown");
  heroEl.style.setProperty("--accent", meta.color);
  heroEl.innerHTML = `
    <div class="hero-top">
      <div>
        <span class="hero-badge">Prossimo Scritto • ${getAppelloLabel(next)}</span>
        <div class="hero-title">${next.materia}</div>
        <div class="hero-sub">Data prova: <strong>${formatItDate(next.scritto)}</strong></div>
      </div>
      <div class="hero-counter">
        <strong>${dLeft}</strong>
        <span>${dLeft === 1 ? "giorno" : "giorni"}</span>
      </div>
    </div>
    <div class="hero-footer">
      <span>Tempo rimanente</span>
      <strong>${breakdown}</strong>
    </div>
  `;

  document.getElementById("exams-list").innerHTML = sorted.map(ex => {
    const m = SUBJECT_META[ex.materia] || { cls: "geo" };
    const left = daysUntil(ex.scritto);
    const oraleHtml = ex.note.toLowerCase().includes("solo scritto")
      ? `<span>Orale: <em>Non previsto</em></span>`
      : `<span>Orale: <strong>${formatItDate(ex.orale)}</strong></span>`;

    return `
      <div class="exam-card ${m.cls}">
        <div class="exam-top">
          <span class="exam-name">${ex.materia}</span>
          <span class="badge">-${left} gg</span>
        </div>
        <div class="exam-dates">
          <span>Scritto: <strong>${formatItDate(ex.scritto)}</strong></span>
          ${oraleHtml}
        </div>
        ${ex.note ? `<div class="exam-note">${ex.note}</div>` : ""}
      </div>
    `;
  }).join("");
}

function renderCalendar() {
  const [yearStr, monthStr] = state.currentMonth.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const firstDay = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startOffset = (firstDay.getDay() + 6) % 7;

  const toIso = (val) => {
    const d = parseAnyDate(val);
    if (!d) return "";
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const eventsMap = {};
  state.exams.forEach(ex => {
    const meta = SUBJECT_META[ex.materia] || { cls: "geo" };
    const scrIso = toIso(ex.scritto);
    const oraIso = toIso(ex.orale);
    if (scrIso) {
      eventsMap[scrIso] = eventsMap[scrIso] || [];
      eventsMap[scrIso].push({ cls: meta.cls, label: `Scritto ${ex.materia}` });
    }
    if (oraIso && !ex.note.toLowerCase().includes("solo scritto")) {
      eventsMap[oraIso] = eventsMap[oraIso] || [];
      eventsMap[oraIso].push({ cls: meta.cls, label: `Orale ${ex.materia}` });
    }
  });

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  let html = "";
  for (let i = 0; i < startOffset; i++) html += `<div class="day-cell empty"></div>`;

  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const evs = eventsMap[iso] || [];
    const dots = evs.map(e => `<i class="dot ${e.cls}"></i>`).join("");
    const classes = ["day-cell"];
    if (iso === todayStr) classes.push("today");
    if (evs.length) classes.push("has-exam");

    html += `
      <div class="${classes.join(" ")}" data-date="${iso}">
        <span>${d}</span>
        <div class="dots-row">${dots}</div>
      </div>
    `;
  }

  const grid = document.getElementById("calendar-grid");
  grid.innerHTML = html;

  grid.querySelectorAll(".day-cell[data-date]").forEach(cell => {
    cell.addEventListener("click", () => {
      grid.querySelectorAll(".day-cell").forEach(c => c.classList.remove("selected"));
      cell.classList.add("selected");
      const iso = cell.dataset.date;
      const evs = eventsMap[iso] || [];
      const inspector = document.getElementById("day-inspector");
      inspector.classList.remove("hidden");
      inspector.innerHTML = evs.length
        ? `<strong>${formatItDate(iso)}:</strong> ${evs.map(e => e.label).join(" • ")}`
        : `<strong>${formatItDate(iso)}:</strong> Nessun appello in questa data.`;
    });
  });
}

function renderProgress() {
  const container = document.getElementById("progress-overview");
  container.innerHTML = SUBJECT_ORDER.map(subj => {
    const items = state.syllabus[subj] || [];
    const done = items.filter(i => i.done).length;
    const pct = items.length ? Math.round((done / items.length) * 100) : 0;
    const meta = SUBJECT_META[subj];

    return `
      <div class="prog-box">
        <span>${meta.short}</span>
        <strong>${pct}%</strong>
        <div class="bar-bg">
          <div class="bar-fill" style="width:${pct}%; background:${meta.color}"></div>
        </div>
      </div>
    `;
  }).join("");
}

function getAllWeeksSorted() {
  const weekSet = new Set();
  Object.values(state.syllabus).forEach(list => {
    (list || []).forEach(item => {
      if (item.week) weekSet.add(item.week);
    });
  });
  return Array.from(weekSet).sort((a, b) => {
    const ra = parseWeekRange(a);
    const rb = parseWeekRange(b);
    if (!ra || !rb) return a.localeCompare(b);
    return ra.start - rb.start;
  });
}

function detectCurrentWeek(weeks) {
  if (!weeks.length) return "ALL";
  const now = new Date();
  // 1. Cerca la settimana che contiene la data odierna
  const active = weeks.find(w => {
    const r = parseWeekRange(w);
    return r && now >= r.start && now <= r.end;
  });
  if (active) return active;

  // 2. Se oggi è prima dell'inizio del piano, seleziona la prima settimana futura
  const upcoming = weeks.find(w => {
    const r = parseWeekRange(w);
    return r && r.start >= now;
  });
  return upcoming || weeks[weeks.length - 1];
}

function renderTopicCard(subj, item, showWeekBadge = false) {
  const isMissing = item.topic.startsWith("[Materiale mancante]");
  const cleanText = item.topic.replace("[Materiale mancante]", "").trim();
  return `
    <div class="topic-item ${item.done ? "done" : ""}" onclick="toggleTopic('${subj}', ${item.row}, '${item.col}', ${!item.done})">
      <div class="checkbox">${item.done ? "✓" : ""}</div>
      <div>
        ${showWeekBadge ? `<span class="backlog-week-tag">Sett. ${item.week}</span>` : ""}
        ${isMissing ? `<span class="tag-missing">Materiale mancante</span>` : ""}
        ${(showWeekBadge || isMissing) ? "<br>" : ""}
        <span class="topic-text">${cleanText}</span>
      </div>
    </div>
  `;
}

function renderStudyView() {
  const weeks = getAllWeeksSorted();
  const currentWeek = detectCurrentWeek(weeks);
  if (!state.activeWeek || (state.activeWeek !== "ALL" && !weeks.includes(state.activeWeek))) {
    state.activeWeek = currentWeek;
  }

  // 1. Render barra settimane
  const filtersEl = document.getElementById("week-filters");
  const pillsHtml = weeks.map(w => {
    const isActive = state.activeWeek === w ? "active" : "";
    const isCurrent = w === currentWeek ? "current-week" : "";
    return `<button class="pill ${isActive} ${isCurrent}" data-week="${w}">${w}</button>`;
  }).join("") + `<button class="pill ${state.activeWeek === "ALL" ? "active" : ""}" data-week="ALL">Tutte</button>`;

  filtersEl.innerHTML = pillsHtml;
  filtersEl.querySelectorAll(".pill").forEach(btn => {
    btn.addEventListener("click", () => {
      state.activeWeek = btn.dataset.week;
      renderStudyView();
    });
  });

  // Centra automaticamente la pill attiva
  const activeBtn = filtersEl.querySelector(".pill.active");
  if (activeBtn) {
    activeBtn.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }

  // 2. Render argomenti della settimana selezionata raggruppati per MATERIA
  const container = document.getElementById("checklist-container");
  let mainHtml = "";
  let totalItemsInWeek = 0;

  SUBJECT_ORDER.forEach(subj => {
    const meta = SUBJECT_META[subj] || { cls: "geo" };
    const allSubjItems = state.syllabus[subj] || [];
    const filtered = state.activeWeek === "ALL"
      ? allSubjItems
      : allSubjItems.filter(it => it.week === state.activeWeek);

    if (!filtered.length) return;
    totalItemsInWeek += filtered.length;
    const doneCount = filtered.filter(it => it.done).length;

    mainHtml += `
      <div class="subject-block">
        <div class="subject-header ${meta.cls}">
          <span>${subj}</span>
          <span class="subject-count">${doneCount}/${filtered.length}</span>
        </div>
        ${filtered.map(it => renderTopicCard(subj, it, state.activeWeek === "ALL")).join("")}
      </div>
    `;
  });

  container.innerHTML = totalItemsInWeek > 0
    ? mainHtml
    : `<div class="empty-week-box">Nessun argomento pianificato per questa settimana.</div>`;

  // 3. Render sezione ARRETRATI (argomenti non completati delle settimane precedenti)
  const backlogEl = document.getElementById("backlog-container");
  if (state.activeWeek === "ALL") {
    backlogEl.classList.add("hidden");
    backlogEl.innerHTML = "";
    return;
  }

  const activeIdx = weeks.indexOf(state.activeWeek);
  const previousWeeks = activeIdx > 0 ? new Set(weeks.slice(0, activeIdx)) : new Set();

  let backlogHtml = "";
  let backlogCount = 0;

  if (previousWeeks.size > 0) {
    SUBJECT_ORDER.forEach(subj => {
      const meta = SUBJECT_META[subj] || { cls: "geo" };
      const overdue = (state.syllabus[subj] || []).filter(
        it => !it.done && previousWeeks.has(it.week)
      );
      if (!overdue.length) return;
      backlogCount += overdue.length;

      backlogHtml += `
        <div class="subject-block">
          <div class="subject-header ${meta.cls}">
            <span>${subj}</span>
            <span class="subject-count">${overdue.length} da recuperare</span>
          </div>
          ${overdue.map(it => renderTopicCard(subj, it, true)).join("")}
        </div>
      `;
    });
  }

  if (backlogCount > 0) {
    backlogEl.classList.remove("hidden");
    backlogEl.innerHTML = `
      <div class="backlog-header">
        <span class="backlog-title">⚠️ Arretrati da recuperare</span>
        <span class="backlog-badge">${backlogCount}</span>
      </div>
      ${backlogHtml}
    `;
  } else {
    backlogEl.classList.add("hidden");
    backlogEl.innerHTML = "";
  }
}

function renderAllDates() {
  const container = document.getElementById("all-dates-container");
  container.innerHTML = state.allDates.map((d, idx) => {
    const meta = SUBJECT_META[d.materia] || { cls: "geo" };
    const isPhysics = d.materia === "Fisica Generale I";
    return `
      <div class="exam-card ${meta.cls}">
        <div class="exam-top">
          <span class="exam-name">${d.materia}</span>
          <span class="badge">${idx % 2 === 0 ? "1° Appello" : "2° Appello"}</span>
        </div>
        <div class="exam-dates">
          <span>Scritto: <strong>${formatItDate(d.scritto)}</strong></span>
          <span>${isPhysics ? "Orale: <em>Solo scritto</em>" : `Orale: <strong>${formatItDate(d.orale)}</strong>`}</span>
        </div>
      </div>
    `;
  }).join("");
}