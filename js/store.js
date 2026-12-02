// Данные живут на устройстве (localStorage) и сами сохраняются в базу.
// Входа и пароля нет: устройство получает случайный секретный ключ, по нему
// сервер хранит записи. На другой телефон переносится личной ссылкой с ключом.

const KEY = "prised100-v2";
const OLD_KEY = "prised100-v1";
const PKEY = "prised100-key";
const PVER = "prised100-key-v";

export function defaults() {
  return {
    v: 2,
    profile: null,
    settings: { restMain: 180, restAcc: 90, sound: true },
    logs: {},
    accW: {},
    seenBadges: [],
    xpBank: 0,
    history: [],
    meta: { updatedAt: 0 },
  };
}

// Принимает и новый формат, и данные первой однофайловой версии
// ({settings:{squat5,bench5,...}, logs, accW}) — номера тренировок совпадают.
export function normalize(d) {
  const base = defaults();
  if (!d || typeof d !== "object") return base;
  if (!d.v && d.settings && (d.settings.squat5 || d.settings.bench5)) {
    const s = d.settings;
    return {
      ...base,
      profile: { squat5: +s.squat5 || 75, bench5: +s.bench5 || 62.5, goalSquat: 100, goalBench: 80 },
      settings: { ...base.settings, restMain: +s.restMain || 180, restAcc: +s.restAcc || 90 },
      logs: d.logs || {},
      accW: d.accW || {},
      meta: { updatedAt: Date.now() },
    };
  }
  return {
    ...base,
    ...d,
    v: 2,
    settings: { ...base.settings, ...(d.settings || {}) },
    logs: d.logs && typeof d.logs === "object" ? d.logs : {},
    accW: d.accW && typeof d.accW === "object" ? d.accW : {},
    seenBadges: Array.isArray(d.seenBadges) ? d.seenBadges : [],
    history: Array.isArray(d.history) ? d.history : [],
    xpBank: +d.xpBank || 0,
    meta: { ...base.meta, ...(d.meta || {}) },
  };
}

export function loadLocal() {
  try {
    const raw = localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) { /* битые данные — начинаем с чистого листа */ }
  return defaults();
}
export function saveLocal(S) {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* переполнено или приватный режим */ }
}

/* ---------- База ---------- */
export const cloud = { available: false, key: null, version: 0, status: "idle", lastSync: 0 };

function newKey() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function saveKey() {
  try { localStorage.setItem(PKEY, cloud.key); localStorage.setItem(PVER, String(cloud.version)); } catch (e) { /* ничего */ }
}

// Ключ из ссылки (#k=...) важнее сохранённого: так телефон подключается к своим записям.
// Возвращает true, если ключ пришёл по ссылке.
export function initKey() {
  const m = /[#&]k=([\w-]{20,64})/.exec(location.hash);
  if (m) {
    cloud.key = m[1];
    cloud.version = 0;
    history.replaceState(null, "", location.pathname + location.search);
    saveKey();
    return true;
  }
  try {
    cloud.key = localStorage.getItem(PKEY);
    cloud.version = +localStorage.getItem(PVER) || 0;
  } catch (e) { cloud.key = null; }
  if (!cloud.key) { cloud.key = newKey(); cloud.version = 0; saveKey(); }
  return false;
}
export function shareLink() {
  return location.origin + "/#k=" + cloud.key;
}

async function call(method, body) {
  const r = await fetch("/api/state", {
    method,
    headers: { "Content-Type": "application/json", "X-Profile-Key": cloud.key },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  let data = {};
  try { data = await r.json(); } catch (e) { /* пустой ответ */ }
  return { status: r.status, body: data };
}

export async function checkCloud() {
  try {
    const r = await fetch("/api/health", { cache: "no-store" });
    const b = await r.json();
    cloud.available = r.ok && b.cloud === true;
  } catch (e) {
    cloud.available = false;
  }
  return cloud.available;
}

export async function pull() {
  if (!cloud.available) return null;
  try {
    const { status, body } = await call("GET");
    if (status !== 200) return null;
    cloud.version = body.version || 0;
    saveKey();
    return { data: body.data, version: body.version };
  } catch (e) {
    return null;
  }
}

export async function push(S) {
  if (!cloud.available) return {};
  cloud.status = "syncing";
  try {
    const { status, body } = await call("PUT", { data: S, baseVersion: cloud.version || 0 });
    if (status === 200) {
      cloud.version = body.version;
      saveKey();
      cloud.status = "ok";
      cloud.lastSync = Date.now();
      return { ok: true };
    }
    if (status === 409) {
      cloud.version = body.version;
      saveKey();
      cloud.status = "ok";
      return { conflict: body };
    }
    cloud.status = "error";
    return {};
  } catch (e) {
    cloud.status = "error";
    return {};
  }
}
