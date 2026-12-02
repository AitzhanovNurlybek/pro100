// Записи живут на телефоне (localStorage) и сами сохраняются в аккаунт на сервере.
// Приложение работает и без сети: изменения уйдут в аккаунт, когда связь вернётся.

const KEY = "prised100-v2";
const OLD_KEY = "prised100-v1";
const AUTH_KEY = "prised100-auth";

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
export function hasRecords(S) {
  return !!(S && S.profile);
}

/* ---------- Аккаунт ---------- */
export const cloud = { available: false, checked: false, auth: null, status: "idle", lastSync: 0 };
try { cloud.auth = JSON.parse(localStorage.getItem(AUTH_KEY) || "null"); } catch (e) { cloud.auth = null; }
function saveAuth() {
  try {
    if (cloud.auth) localStorage.setItem(AUTH_KEY, JSON.stringify(cloud.auth));
    else localStorage.removeItem(AUTH_KEY);
  } catch (e) { /* ничего */ }
}

async function call(path, opts = {}, timeoutMs = 12000) {
  const headers = { "Content-Type": "application/json" };
  if (cloud.auth) headers.Authorization = "Bearer " + cloud.auth.token;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch("/api/" + path, { ...opts, headers, cache: "no-store", signal: ac.signal });
    let body = {};
    try { body = await r.json(); } catch (e) { /* пустой ответ */ }
    return { status: r.status, body };
  } finally {
    clearTimeout(t);
  }
}

export async function checkCloud() {
  try {
    const { status, body } = await call("health", {}, 6000);
    cloud.available = status === 200 && body.cloud === true;
  } catch (e) {
    cloud.available = false;
  }
  cloud.checked = true;
  return cloud.available;
}

export async function authenticate(action, nick, password) {
  try {
    const { status, body } = await call("auth", { method: "POST", body: JSON.stringify({ action, nick, password }) });
    if (status !== 200) return { error: body.error || "Сервер не ответил. Попробуй ещё раз" };
    cloud.auth = { token: body.token, nick: body.nick, version: 0 };
    saveAuth();
    return { ok: true };
  } catch (e) {
    return { error: "Нет связи с сервером" };
  }
}

export function logout() {
  cloud.auth = null;
  cloud.status = "idle";
  cloud.lastSync = 0;
  saveAuth();
}

export async function pull() {
  if (!cloud.auth) return null;
  try {
    const { status, body } = await call("state");
    if (status === 401) { logout(); return { unauthorized: true }; }
    if (status !== 200) return null;
    cloud.auth.version = body.version || 0;
    saveAuth();
    return { data: body.data, version: body.version };
  } catch (e) {
    return null;
  }
}

export async function push(S) {
  if (!cloud.auth) return {};
  cloud.status = "syncing";
  try {
    const { status, body } = await call("state", { method: "PUT", body: JSON.stringify({ data: S, baseVersion: cloud.auth.version || 0 }) });
    if (status === 200) {
      cloud.auth.version = body.version;
      saveAuth();
      cloud.status = "ok";
      cloud.lastSync = Date.now();
      return { ok: true };
    }
    if (status === 409) {
      cloud.auth.version = body.version;
      saveAuth();
      cloud.status = "ok";
      return { conflict: body };
    }
    if (status === 401) { logout(); return { unauthorized: true }; }
    cloud.status = "error";
    return {};
  } catch (e) {
    cloud.status = "error";
    return {};
  }
}
