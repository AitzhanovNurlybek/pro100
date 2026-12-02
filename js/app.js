import {
  buildPlan, fmt, r25, plural, KIND, LIFT_NAME, plateList, warmupSteps, techNote, calibLadder, suggestGoal, goalTone,
  weeksFor, weeksReason, isoDate, parseISO, addDays, planDates,
} from "./program.js";
import { computeGame, sessionXP, levelOf } from "./game.js";
import * as store from "./store.js";

const $ = (s, r = document) => r.querySelector(s);
const app = $("#app");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const MONTHS = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const MONTHS_FULL = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const WD = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const dayLabel = (d) => `${WD[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
const longDate = (d) => `${d.getDate()} ${MONTHS_FULL[d.getMonth()]}`;
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const daysTo = (d) => Math.round((d - today0()) / 864e5);

let S = store.loadLocal();
let PLAN = null;
const sessions = () => PLAN || (PLAN = buildPlan(S));
const invalidate = () => { PLAN = null; };
const game = () => computeGame(S, sessions());

const view = { tab: "today", sid: null, lift: "squat", open: {}, flash: null, ob: null, cal: {}, animate: true };

function L(sid) {
  const l = S.logs[sid] || (S.logs[sid] = {});
  l.done = l.done || {}; l.rpe = l.rpe || {}; l.w = l.w || {}; l.calib = l.calib || {}; l.ladder = l.ladder || {};
  return l;
}
const peek = (sid) => S.logs[sid];
const isClosed = (sid) => { const l = peek(sid); return !!(l && (l.finished || l.skipped)); };
const nextSession = () => sessions().find((s) => !isClosed(s.id)) || null;
const findSession = (sid) => sessions().find((s) => s.id === sid) || null;

function commit(recalc) {
  S.meta.updatedAt = Date.now();
  store.saveLocal(S);
  if (recalc) invalidate();
  scheduleSync();
}

/* ---------- Иконки ---------- */
const I = {
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12h20"/><rect x="5" y="7" width="3" height="10" rx="1"/><rect x="16" y="7" width="3" height="10" rx="1"/></svg>',
  plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  progress: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V11M10 19V5M16 19v-6M22 19H2"/></svg>',
  profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.5 4.3 4.3 0 0 0 7 18z"/></svg>',
};

/* ---------- Мелкие компоненты ---------- */
// Цвета колец в духе Apple Fitness: у каждого показателя свой градиент и дорожка того же цвета.
const RC = {
  squat: { c1: "#FF2D55", c2: "#FF8A3D", track: "rgba(255,45,85,.2)" },
  bench: { c1: "#0A84FF", c2: "#5EE7FF", track: "rgba(10,132,255,.2)" },
  week: { c1: "#30D158", c2: "#C2F75A", track: "rgba(48,209,88,.2)" },
  level: { c1: "#FFD60A", c2: "#FF9F0A", track: "rgba(255,214,10,.2)" },
};
const BADGE_C = {
  first: ["#FF9F0A", "#FF2D55"], calib: ["#0A84FF", "#5E5CE6"], week: ["#30D158", "#0FB5AE"], pr: ["#FF2D55", "#BF5AF2"],
  streak5: ["#FFB340", "#FF453A"], half: ["#FFD60A", "#FF9F0A"], streak12: ["#64D2FF", "#5E5CE6"], goal: ["#FFD60A", "#FF9500"],
};
let ringSeq = 0;
// Концентрические кольца: vals снаружи внутрь [{p, key}].
function rings(vals, size, strokeK = 0.105) {
  const stroke = size * strokeK, gap = size * 0.02, mid = size / 2;
  let r = (size - stroke) / 2, defs = "", body = "";
  vals.forEach((v) => {
    const col = RC[v.key], id = "rg" + ++ringSeq;
    const c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(1, v.p)));
    defs += `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${col.c1}"/><stop offset="1" stop-color="${col.c2}"/></linearGradient>`;
    body += `<circle cx="${mid}" cy="${mid}" r="${r}" fill="none" stroke="${col.track}" stroke-width="${stroke}"/>
      <circle class="${view.animate ? "ring-anim" : ""}" cx="${mid}" cy="${mid}" r="${r}" fill="none" stroke="url(#${id})" stroke-width="${stroke}"
        stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" style="--c:${c}" transform="rotate(-90 ${mid} ${mid})"/>`;
    r -= stroke + gap;
  });
  return `<svg class="rings-svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><defs>${defs}</defs>${body}</svg>`;
}
function confetti() {
  const cols = ["#FF2D55", "#FF9F0A", "#FFD60A", "#30D158", "#0A84FF", "#BF5AF2"];
  let h = '<div class="confetti" aria-hidden="true">';
  for (let i = 0; i < 40; i++) {
    const x = Math.round((Math.random() * 2 - 1) * 170), y = -Math.round(Math.random() * 90 + 30);
    const r = Math.round(Math.random() * 900 - 450), d = (Math.random() * 0.2).toFixed(2), w = 6 + Math.round(Math.random() * 5);
    h += `<i style="--x:${x}px;--y:${y}px;--r:${r}deg;--d:${d}s;width:${w}px;background:${cols[i % cols.length]}"></i>`;
  }
  return h + "</div>";
}
const LIFT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M2 12h20"/><rect x="5" y="7" width="3" height="10" rx="1"/><rect x="16" y="7" width="3" height="10" rx="1"/></svg>';
function ring(pct, size, stroke, color, inner = "") {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0, Math.min(1, pct)));
  return `<div class="ring" style="width:${size}px;height:${size}px">
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--fill)" stroke-width="${stroke}"/>
      <circle class="${view.animate ? "ring-anim" : ""}" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
        stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${off}" style="--c:${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    </svg>${inner ? `<div class="ring-in">${inner}</div>` : ""}</div>`;
}
function stepper(key, value, label) {
  return `<div class="stepper">
    <button class="step-btn" data-act="step" data-k="${key}" data-d="-2.5" aria-label="Меньше на 2,5 кг">−</button>
    <label class="step-val"><input class="step-input num" type="text" inputmode="decimal" data-k="${key}" value="${fmt(value)}" aria-label="${esc(label)}"><span>кг</span></label>
    <button class="step-btn" data-act="step" data-k="${key}" data-d="2.5" aria-label="Больше на 2,5 кг">+</button>
  </div>`;
}
function seg(act, options, cur, extra = "") {
  return `<div class="seg" role="tablist">${options.map(([v, t]) =>
    `<button class="${String(v) === String(cur) ? "on" : ""}" data-act="${act}" data-v="${v}" ${extra} role="tab" aria-selected="${String(v) === String(cur)}">${t}</button>`).join("")}</div>`;
}
function barbell(total) {
  const pl = plateList(total);
  let h = '<div class="barbell" aria-hidden="true"><i class="shaft"></i><i class="collar"></i>';
  pl.forEach((p) => { h += `<i class="plate" style="background:${p.c};height:${p.h}px;width:${p.w}px"></i>`; });
  h += '<i class="sleeve"></i></div>';
  const txt = pl.length ? pl.map((p) => fmt(p.kg)).join(" + ") + " на сторону" : "Пустой гриф 20 кг";
  return h + `<p class="plates">${txt}</p>`;
}
const mmss = (sec) => Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
const dshort = (t) => { const d = new Date(t); return d.getDate() + " " + MONTHS[d.getMonth()]; };

/* ---------- Онбординг ---------- */
const heroRings3 = (size) => `<div class="ob-rings">${rings([{ p: 0.82, key: "squat" }, { p: 0.64, key: "bench" }, { p: 0.46, key: "week" }], size)}</div>`;
function splashView() {
  return `<div class="ob ob-hero">${heroRings3(188)}<h1 class="display">Присед 100</h1></div>`;
}
// Первый экран, когда есть сервер: аккаунт создаётся до ввода пятёрок.
function authView() {
  const reg = view.authMode !== "login";
  const v = view.authDraft || { nick: "", password: "" };
  return `<div class="ob ob-hero auth-screen">
    ${heroRings3(140)}
    <h1 class="display">Присед 100</h1>
    <p class="ob-lead">7 недель до нового максимума в приседе и жиме. Записи хранятся в твоём аккаунте — на любом телефоне.</p>
    <form class="card auth-form" id="authForm" novalidate>
      ${seg("auth-mode", [["register", "Новый аккаунт"], ["login", "Вход"]], reg ? "register" : "login")}
      <div class="fields">
        <input name="nick" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Ник" maxlength="20" value="${esc(v.nick)}" required>
        <input name="password" type="password" autocomplete="${reg ? "new-password" : "current-password"}" placeholder="Пароль${reg ? ", от 6 символов" : ""}" value="${esc(v.password)}" required>
      </div>
      <p class="err" id="authErr" role="alert"></p>
      <button class="btn primary wide" type="submit">${reg ? "Создать аккаунт" : "Войти"}</button>
      ${reg ? '<p class="muted small">Почта не нужна. Запомни пароль: восстановить его нельзя.</p>' : ""}
    </form>
  </div>`;
}
const needAuth = () => store.cloud.available && !store.cloud.auth;

function onboardingView() {
  const ob = view.ob || (view.ob = { step: store.cloud.auth ? 1 : 0, squat5: 60, bench5: 50, goalSquat: null, goalBench: null });
  if (ob.step === 0) {
    return `<div class="ob ob-hero">
      ${heroRings3(188)}
      <h1 class="display">Присед 100</h1>
      <p class="ob-lead">7 недель до нового максимума в приседе и жиме. Приложение говорит, что вешать, сколько отдыхать и когда не спешить.</p>
      <div class="ob-actions">
        <button class="btn primary wide" data-act="ob-next">Начать</button>
      </div>
    </div>`;
  }
  if (ob.step === 1) {
    return `<div class="ob">
      <button class="nav-back" data-act="ob-back">${I.back}Назад</button>
      <p class="eyebrow">Шаг 1 из 3</p>
      <h1 class="large">Сколько поднимаешь на 5 раз?</h1>
      <p class="muted">Вес, с которым 5 повторов идут чисто. Не знаешь точно — поставь примерно, в первую неделю уточним.</p>
      <div class="card form">
        <div class="form-row"><span>Присед</span>${stepper("ob.squat5", ob.squat5, "Присед на 5 раз")}</div>
        <div class="form-row"><span>Жим лёжа</span>${stepper("ob.bench5", ob.bench5, "Жим лёжа на 5 раз")}</div>
      </div>
      <button class="btn primary wide" data-act="ob-next">Дальше</button>
    </div>`;
  }
  if (ob.goalSquat == null) ob.goalSquat = suggestGoal(ob.squat5);
  if (ob.goalBench == null) ob.goalBench = suggestGoal(ob.bench5);
  const ts = goalTone(ob.squat5, ob.goalSquat), tb = goalTone(ob.bench5, ob.goalBench);
  if (ob.step === 2) {
    return `<div class="ob">
    <button class="nav-back" data-act="ob-back">${I.back}Назад</button>
    <p class="eyebrow">Шаг 2 из 3</p>
    <h1 class="large">Цель на тест</h1>
    <p class="muted">Максимум на один раз. Мы предложили реальную цифру — можно поднять планку.</p>
    <div class="card form">
      <div class="form-row"><span>Присед <em class="tone ${ts.c}">${ts.t}</em></span>${stepper("ob.goalSquat", ob.goalSquat, "Цель в приседе")}</div>
      <div class="form-row"><span>Жим лёжа <em class="tone ${tb.c}">${tb.t}</em></span>${stepper("ob.goalBench", ob.goalBench, "Цель в жиме")}</div>
    </div>
    <button class="btn primary wide" data-act="ob-next">Дальше</button>
  </div>`;
  }
  // Шаг 3: человек выбирает день старта, длину цикла и дату теста считает формула.
  if (!ob.startDate) ob.startDate = isoDate(today0());
  const weeks = weeksFor(ob);
  const dates = planDates({ weeks, startDate: ob.startDate });
  return `<div class="ob">
    <button class="nav-back" data-act="ob-back">${I.back}Назад</button>
    <p class="eyebrow">Шаг 3 из 3</p>
    <h1 class="large">Когда начинаем?</h1>
    <p class="muted">Выбери день первой тренировки. Дальше по 4 тренировки в неделю.</p>
    <div class="card form">
      <div class="form-row"><span>Старт</span><input class="date-input" type="date" data-date="ob" value="${ob.startDate}" min="${isoDate(addDays(today0(), -30))}"></div>
    </div>
    <section class="plan-sum">
      <div class="ps-row"><span class="ps-num num">${weeks}</span><span class="ps-txt"><b>${plural(weeks, "неделя", "недели", "недель")}</b><small>${weeksReason(weeks)}</small></span></div>
      <div class="ps-row"><span class="ps-ico">🏁</span><span class="ps-txt"><b>Тест ${longDate(dates.test)}</b><small>${dayLabel(dates.test)} · через ${daysTo(dates.test)} ${plural(daysTo(dates.test), "день", "дня", "дней")}</small></span></div>
    </section>
    <button class="btn primary wide" data-act="ob-done">Поехали</button>
  </div>`;
}

/* ---------- Сегодня ---------- */
function headerHTML(s, g, isToday) {
  const chips = isToday
    ? `<div class="chips">${g.streak > 0 ? `<span class="chip fire" title="Серия без пропусков">🔥 ${g.streak}</span>` : ""}
        <button class="chip lvl" data-act="tab" data-tab="progress">Ур. ${g.level.n}</button></div>`
    : "";
  const back = isToday ? "" : `<button class="nav-back" data-act="back">${I.back}План</button>`;
  const pd = planDates(S.profile);
  const left = daysTo(pd.test);
  const when = s.date ? dayLabel(s.date) : "";
  const sub = isToday && left > 0 ? `<p class="countdown">До теста <b class="num">${left}</b> ${plural(left, "день", "дня", "дней")} · ${longDate(pd.test)}</p>` : "";
  return `${back}<header class="top">
    <div class="top-row"><p class="eyebrow">Неделя ${s.week} · ${when}</p>${chips}</div>
    <h1 class="large">${esc(s.title)}</h1>${sub}</header>`;
}

function heroRings(g, s) {
  const ws = sessions().filter((x) => x.week === s.week);
  const wd = ws.filter((x) => peek(x.id) && peek(x.id).finished).length;
  const sq = g.lifts.squat, bp = g.lifts.bench;
  const row = (key, label, val, sub, act) => `<${act ? `button data-act="go-progress" data-v="${key}"` : "div"} class="lg">
      <span class="lg-label"><i class="lg-dot ${key}"></i>${label}</span>
      <span class="lg-val num ${key}">${val}<small>${sub}</small></span></${act ? "button" : "div"}>`;
  return `<section class="hero-rings">
    <div class="hr-rings">${rings([{ p: sq.progress, key: "squat" }, { p: bp.progress, key: "bench" }, { p: wd / ws.length, key: "week" }], 136)}</div>
    <div class="legend">
      ${row("squat", "Присед", fmt(Math.round(sq.cur * 2) / 2), ` / ${fmt(sq.goal)} кг`, true)}
      ${row("bench", "Жим лёжа", fmt(Math.round(bp.cur * 2) / 2), ` / ${fmt(bp.goal)} кг`, true)}
      ${row("week", "Неделя " + s.week, wd, ` / ${ws.length}`, false)}
    </div>
  </section>`;
}

function calibCard(s, e) {
  const l = peek(s.id) || {};
  const five = e.lift === "squat" ? S.profile.squat5 : S.profile.bench5;
  const saved = l.calib && l.calib[e.id];
  const key = s.id + ":" + e.id;
  const val = view.cal[key] != null ? view.cal[key] : saved || five;
  const lg = (l.ladder && l.ladder[e.id]) || { done: [], extra: 0 };
  const steps = calibLadder(e.lift, five);
  const tn = techNote(e);
  return `<section class="card ex l-${e.lift}">
    <div class="ex-head"><div class="ex-title"><span class="ex-ico">${LIFT_ICON}</span><h2>${esc(e.name)}</h2></div><span class="tag calib">${KIND.calib}</span></div>
    <p class="ex-lead">Найди вес, с которым 5 повторов идут чисто и ещё 1–2 остаются в запасе.</p>
    <div class="ladder">
      ${steps.map((st, i) => `<button class="lstep ${lg.done[i] ? "on" : ""}" data-act="lstep" data-sid="${s.id}" data-ex="${e.id}" data-i="${i}" data-rest="${st[2]}">
        <span class="lcheck">${lg.done[i] ? I.check : ""}</span><span class="lw num">${typeof st[0] === "number" ? fmt(st[0]) + " кг" : st[0]} × ${st[1]}</span><span class="lr">отдых ${mmss(st[2])}</span></button>`).join("")}
      <button class="lstep work ${lg.extra ? "on" : ""}" data-act="lextra" data-sid="${s.id}" data-ex="${e.id}">
        <span class="lcheck plus">+</span><span class="lw">Подход по 5${lg.extra ? ` <span class="count">${lg.extra}</span>` : ""}</span><span class="lr">+2,5–5 кг каждый раз</span></button>
    </div>
    ${tn ? `<p class="note">${tn}</p>` : ""}
    <div class="calib-save">
      <span class="label">Моя пятёрка</span>
      ${stepper("cal." + key, val, "Вес пятёрки")}
      <button class="btn primary" data-act="calib" data-sid="${s.id}" data-ex="${e.id}" data-lift="${e.lift}">${saved ? "Обновить" : "Сохранить"}</button>
    </div>
    ${saved ? `<p class="ok-line">${I.check}Сохранено — веса плана пересчитаны</p>` : ""}
  </section>`;
}

function liftCard(s, e) {
  if (e.kind === "calib") return calibCard(s, e);
  const l = peek(s.id) || {};
  const done = (l.done && l.done[e.id]) || [];
  let ci = e.sets.findIndex((_, i) => !done[i]);
  if (ci < 0) ci = e.sets.length - 1;
  const cur = e.sets[ci];
  const mixed = !e.sets.every((x) => x.w === e.sets[0].w);
  const scheme = mixed ? e.sets.map((x) => fmt(x.w)).join(" → ") + " · по " + e.sets[0].r : e.sets.length + " × " + e.sets[0].r;
  const rpe = l.rpe && l.rpe[e.id];
  const fl = view.flash;
  const opts = [[6, "легко"], [7, "запас 3"], [8, "запас 2"], [9, "запас 1"], [10, "предел"]];
  const wk = `warm:${s.id}:${e.id}`, tk = `tech:${s.id}:${e.id}`;
  const tn = techNote(e);
  let hint = "";
  if (e.kind === "heavy" && rpe >= 9 && s.week <= 6) hint = `<p class="hint warn">Было тяжело — на следующей неделе вес не вырастет.</p>`;
  if (e.kind === "test") hint = `<p class="hint">Третья попытка — только если вторая шла уверенно. Нужна страховка.</p>`;
  return `<section class="card ex l-${e.lift}">
    <div class="ex-head"><div class="ex-title"><span class="ex-ico">${LIFT_ICON}</span><h2>${esc(e.name)}</h2></div><span class="tag ${e.kind}">${KIND[e.kind]}</span></div>
    <div class="weight"><span class="num">${fmt(cur.w)}</span><span class="unit">кг</span></div>
    <p class="scheme num">${scheme}</p>
    ${barbell(cur.w)}
    <div class="sets">${e.sets.map((st, i) => {
      const pop = fl && fl.sid === s.id && fl.ex === e.id && fl.i === i ? " pop" : "";
      return `<button class="set${done[i] ? " on" : ""}${pop}" data-act="set" data-sid="${s.id}" data-ex="${e.id}" data-i="${i}" data-rest="${S.settings.restMain}" data-label="${esc(e.name)}" aria-pressed="${!!done[i]}" aria-label="Подход ${i + 1}">
        ${mixed ? `<b class="num">${fmt(st.w)}</b><small>×${st.r}</small>` : `<b class="num">${st.r}</b><small>${i + 1}</small>`}</button>`;
    }).join("")}</div>
    <div class="rpe-block">
      <p class="label">${e.kind === "test" ? "Последняя попытка" : "Последний подход"}</p>
      <div class="rpe">${opts.map(([v, t]) => `<button class="r${v}${rpe === v ? " on" : ""}" data-act="rpe" data-sid="${s.id}" data-ex="${e.id}" data-v="${v}" aria-pressed="${rpe === v}"><b class="num">${v}</b><small>${t}</small></button>`).join("")}</div>
      ${hint}
    </div>
    ${e.kind !== "test" || tn ? `<div class="disc-row">
      ${e.kind !== "test" ? `<button class="disc ${view.open[wk] ? "on" : ""}" data-act="toggle" data-k="${wk}">Разминка</button>` : ""}
      ${tn ? `<button class="disc ${view.open[tk] ? "on" : ""}" data-act="toggle" data-k="${tk}">Техника</button>` : ""}
    </div>` : ""}
    ${view.open[wk] ? `<div class="disc-body"><div class="warm">${warmupSteps(cur.w).map(([w, r]) => `<span class="num">${typeof w === "number" ? fmt(w) : w} × ${r}</span>`).join("")}</div><p class="muted small">Между разминочными подходами около минуты.</p></div>` : ""}
    ${view.open[tk] ? `<div class="disc-body"><p>${tn}</p></div>` : ""}
  </section>`;
}

function accCard(s, list) {
  if (!list.length) return "";
  const l = peek(s.id) || {};
  return `<section class="card acc-card"><h3 class="section-title">Подсобка</h3>${list.map((e) => {
    const d = (l.done && l.done[e.id]) || [];
    const w = (l.w && l.w[e.id]) || S.accW[e.name] || "";
    const all = d.filter(Boolean).length === e.n;
    return `<div class="acc ${all ? "done" : ""}">
      <button class="acc-name" data-act="accinfo" data-sid="${s.id}" data-ex="${e.id}"><span>${esc(e.name)}</span><span class="acc-meta num">${e.n} × ${e.reps}</span></button>
      <div class="acc-ctrl">
        <input class="acc-w num" type="text" inputmode="decimal" placeholder="кг" value="${esc(w)}" data-accw="1" data-sid="${s.id}" data-ex="${e.id}" data-name="${esc(e.name)}" aria-label="Вес: ${esc(e.name)}">
        <div class="dots">${Array.from({ length: e.n }, (_, i) =>
          `<button class="dot${d[i] ? " on" : ""}" data-act="set" data-acc="1" data-sid="${s.id}" data-ex="${e.id}" data-i="${i}" data-rest="${e.rest || S.settings.restAcc}" data-label="${esc(e.name)}" aria-pressed="${!!d[i]}" aria-label="Подход ${i + 1}">${d[i] ? I.check : ""}</button>`).join("")}</div>
      </div></div>`;
  }).join("")}</section>`;
}

function sessionHTML(s, isToday) {
  const g = game();
  const l = peek(s.id);
  let h = headerHTML(s, g, isToday);
  if (l && l.finished) h += `<p class="status done">${I.check}Выполнена</p>`;
  else if (l && l.skipped) h += `<p class="status">Пропущена</p>`;
  if (isToday) h += heroRings(g, s);
  s.ex.filter((e) => !e.acc).forEach((e) => { h += liftCard(s, e); });
  h += accCard(s, s.ex.filter((e) => e.acc));
  h += '<div class="actions">';
  if (l && (l.finished || l.skipped)) h += `<button class="btn tinted wide" data-act="reopen" data-sid="${s.id}">Вернуть в план</button>`;
  else h += `<button class="btn primary wide big" data-act="finish" data-sid="${s.id}">Завершить тренировку</button>
    <button class="btn plain" data-act="skip" data-sid="${s.id}">Пропустить</button>`;
  return h + "</div>";
}

function doneView(g) {
  return `<header class="top"><h1 class="large">План пройден</h1></header>
    <section class="card center">
      <div class="trophy">🏆</div>
      <p class="muted">Ты закрыл ${g.finished} ${plural(g.finished, "тренировку", "тренировки", "тренировок")}. Расчётный максимум в приседе — <b>${fmt(Math.round(g.lifts.squat.cur * 2) / 2)} кг</b>.</p>
      <button class="btn primary wide" data-act="new-cycle">Начать новый цикл</button>
      <p class="muted small">Новые пятёрки подставим из твоих результатов. Опыт и значки сохранятся.</p>
    </section>`;
}

/* ---------- План ---------- */
function planView() {
  const all = sessions(), nx = nextSession(), g = game();
  const pd = planDates(S.profile);
  let h = `<header class="top"><h1 class="large">План</h1><p class="sub">${pd.weeks} ${plural(pd.weeks, "неделя", "недели", "недель")} · ${longDate(pd.start)} — ${longDate(pd.test)} · сделано ${g.finished} из ${all.length}</p></header>`;
  for (let w = 1; w <= pd.weeks; w++) {
    const ws = all.filter((s) => s.week === w);
    const dn = ws.filter((s) => peek(s.id) && peek(s.id).finished).length;
    const now = nx && nx.week === w;
    h += `<section class="group${now ? " now" : ""}"><div class="group-head"><span>Неделя ${w}${w === 1 ? " · проверка" : w === pd.weeks ? " · тест" : ""}${now ? ' <em class="now-tag">сейчас</em>' : ""}</span><span class="num">${dn}/${ws.length}</span></div>
      <div class="wk-bar"><i style="width:${(dn / ws.length) * 100}%"></i></div><div class="card rows">`;
    ws.forEach((s) => {
      const l = peek(s.id);
      let st = '<span class="st"></span>', cls = "row";
      if (l && l.finished) st = `<span class="st ok">${I.check}</span>`;
      else if (l && l.skipped) st = '<span class="st skip">–</span>';
      else if (nx && nx.id === s.id) { st = '<span class="st next"></span>'; cls += " is-next"; }
      const sum = s.ex.filter((e) => !e.acc).map((e) => {
        const nm = e.name.replace(" лёжа", "");
        if (e.kind === "calib") return nm + ": проверка";
        if (e.kind === "test") return nm + " " + e.sets.map((x) => fmt(x.w)).join("/");
        return nm + " " + fmt(e.sets[0].w) + "×" + e.sets[0].r + "×" + e.sets.length;
      }).join(" · ");
      h += `<button class="${cls}" data-act="open" data-sid="${s.id}">${st}<span class="row-main"><span class="row-title">${esc(s.title)}</span><span class="row-sub num">${s.date ? dayLabel(s.date) + " · " : ""}${esc(sum)}</span></span>${I.chev}</button>`;
    });
    h += "</div></section>";
  }
  return h;
}

/* ---------- Прогресс ---------- */
function chart(pts, goal) {
  const W = 340, H = 170, pl = 30, pr = 10, pt = 16, pb = 24;
  const vals = pts.map((p) => p.v);
  const lo = Math.floor((Math.min(...vals, goal * 0.8) - 3) / 10) * 10;
  const hi = Math.ceil((Math.max(goal, ...vals) + 3) / 10) * 10;
  const step = hi - lo > 60 ? 20 : 10;
  const n = pts.length;
  const X = (i) => (n === 1 ? (pl + W - pr) / 2 : pl + (i * (W - pl - pr)) / (n - 1));
  const Y = (v) => pt + ((hi - v) / (hi - lo)) * (H - pt - pb);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Расчётный максимум по тренировкам">
    <defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF2D55" stop-opacity=".32"/><stop offset="1" stop-color="#FF2D55" stop-opacity="0"/></linearGradient>
    <linearGradient id="gl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FF8A3D"/><stop offset="1" stop-color="#FF2D55"/></linearGradient></defs>`;
  for (let g = lo; g <= hi; g += step) {
    s += `<line x1="${pl}" x2="${W - pr}" y1="${Y(g)}" y2="${Y(g)}" stroke="var(--sep)"/><text x="${pl - 6}" y="${Y(g) + 4}" text-anchor="end" class="ax">${g}</text>`;
  }
  s += `<line x1="${pl}" x2="${W - pr}" y1="${Y(goal)}" y2="${Y(goal)}" stroke="var(--red)" stroke-width="1.5" stroke-dasharray="5 5"/>
    <text x="${W - pr}" y="${Y(goal) - 6}" text-anchor="end" class="ax goal">цель ${fmt(goal)}</text>`;
  if (n > 1) {
    const line = pts.map((p, i) => `${X(i)},${Y(p.v)}`).join(" ");
    s += `<polygon points="${X(0)},${H - pb} ${line} ${X(n - 1)},${H - pb}" fill="url(#ga)"/>
      <polyline class="glow" points="${line}" fill="none" stroke="url(#gl)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  pts.forEach((p, i) => {
    const last = i === n - 1;
    s += `<circle cx="${X(i)}" cy="${Y(p.v)}" r="${last ? 5 : 3.5}" fill="${last ? "var(--red)" : "var(--card)"}" stroke="var(--red)" stroke-width="2"/>`;
  });
  s += `<text x="${pl}" y="${H - 6}" class="ax">${dshort(pts[0].t)}</text>`;
  if (n > 1) s += `<text x="${W - pr}" y="${H - 6}" text-anchor="end" class="ax">${dshort(pts[n - 1].t)}</text>`;
  return s + "</svg>";
}

function pace(pts) {
  if (pts.length < 3) return null;
  const days = (pts[pts.length - 1].t - pts[0].t) / 864e5;
  if (days < 7) return null;
  return ((pts[pts.length - 1].v - pts[0].v) / days) * 7;
}

function progressView() {
  const g = game(), x = g.lifts[view.lift], lv = g.level;
  let h = `<header class="top"><h1 class="large">Прогресс</h1></header>`;
  h += seg("lift", [["squat", "Присед"], ["bench", "Жим лёжа"]], view.lift);
  if (!x.pts.length) {
    h += `<section class="card center"><p class="muted">Отметь подходы и оцени последний — здесь появится твой расчётный максимум и путь к цели ${fmt(x.goal)} кг.</p></section>`;
  } else {
    const cur = Math.round(x.cur * 2) / 2, gain = Math.round((x.cur - x.start) * 2) / 2, left = Math.round((x.goal - x.cur) * 2) / 2;
    const p = pace(x.pts);
    h += `<section class="card hero">
      <p class="label">Расчётный максимум</p>
      <div class="hero-row"><div class="weight sm"><span class="num">${fmt(cur)}</span><span class="unit">кг</span></div>
        ${gain > 0 ? `<span class="delta num">+${fmt(gain)}</span>` : ""}</div>
      <p class="muted small">${left > 0 ? `До цели ${fmt(left)} кг` : "Цель по расчёту взята — подтверди на тесте"}${p ? ` · темп ${p >= 0 ? "+" : ""}${fmt(Math.round(p * 2) / 2)} кг/нед` : ""}</p>
      ${chart(x.pts, x.goal)}
    </section>`;
  }
  h += `<section class="card level">
    <div class="lvl-top"><div class="ring" style="width:72px;height:72px">${rings([{ p: lv.pct, key: "level" }], 72, 0.13)}<div class="ring-in"><b class="num">${lv.n}</b></div></div>
      <div class="lvl-info"><p class="label">Уровень ${lv.n}</p><p class="lvl-name">${lv.name}</p>
        <p class="muted small num">${lv.next ? `${lv.xp} / ${lv.next} XP` : `${lv.xp} XP · максимум`}</p></div></div>
    <div class="stats">
      <div><b class="num">${g.finished}</b><span>из ${g.total}</span></div>
      <div><b class="num">${g.streak}</b><span>серия</span></div>
      <div><b class="num">${g.records}</b><span>${plural(g.records, "рекорд", "рекорда", "рекордов")}</span></div>
    </div></section>`;
  h += `<section class="group"><div class="group-head"><span>Значки</span><span class="num">${g.badges.filter((b) => b.got).length}/${g.badges.length}</span></div>
    <div class="badges">${g.badges.map((b) => `<button class="badge ${b.got ? "got" : ""}" data-act="badge" data-v="${b.id}" ${b.got ? `style="--b1:${BADGE_C[b.id][0]};--b2:${BADGE_C[b.id][1]}"` : ""}><span class="b-ico">${b.icon}</span><span class="b-name">${b.name}</span></button>`).join("")}</div></section>`;
  return h;
}

/* ---------- Профиль ---------- */
function syncLine() {
  const c = store.cloud;
  if (c.status === "syncing") return "Сохраняю…";
  if (c.status === "error") return "Нет связи — сохраню, когда появится";
  if (c.lastSync) {
    const m = Math.round((Date.now() - c.lastSync) / 60000);
    return "Сохранено" + (m < 1 ? " только что" : ` ${m} мин назад`);
  }
  return "Всё сохраняется автоматически";
}

function profileView() {
  const p = S.profile, st = S.settings, c = store.cloud;
  let h = `<header class="top"><h1 class="large">Профиль</h1></header>`;
  if (c.auth) {
    h += `<section class="card account"><div class="avatar">${esc(c.auth.nick.slice(0, 1).toUpperCase())}</div>
      <div class="acc-info"><b>${esc(c.auth.nick)}</b><span id="syncStatus" class="muted small">${syncLine()}</span></div>
      <button class="btn plain sm" data-act="logout">Выйти</button></section>`;
  } else {
    h += `<p class="muted small pad">Записи хранятся на этом устройстве.</p>`;
  }
  const ts = goalTone(p.squat5, p.goalSquat), tb = goalTone(p.bench5, p.goalBench);
  const pd = planDates(p);
  h += `<section class="group"><div class="group-head"><span>Сроки</span></div><div class="card form">
      <div class="form-row"><span>Старт</span><input class="date-input" type="date" data-date="p" value="${isoDate(pd.start)}"></div>
      <div class="form-row"><span>Тест</span><b class="num">${dayLabel(pd.test)}</b></div>
      <div class="form-row"><span>Длина</span><b class="num">${pd.weeks} ${plural(pd.weeks, "неделя", "недели", "недель")}</b></div></div>
      <p class="foot">${weeksReason(pd.weeks)}. Сдвинешь старт — сдвинутся все даты.</p></section>`;
  h += `<section class="group"><div class="group-head"><span>Пятёрки</span></div><div class="card form">
      <div class="form-row"><span>Присед</span>${stepper("p.squat5", p.squat5, "Присед на 5 раз")}</div>
      <div class="form-row"><span>Жим лёжа</span>${stepper("p.bench5", p.bench5, "Жим на 5 раз")}</div></div>
      <p class="foot">Вес на 5 чистых повторов. От него считаются все веса плана.</p></section>
    <section class="group"><div class="group-head"><span>Цель на тест</span></div><div class="card form">
      <div class="form-row"><span>Присед <em class="tone ${ts.c}">${ts.t}</em></span>${stepper("p.goalSquat", p.goalSquat, "Цель в приседе")}</div>
      <div class="form-row"><span>Жим лёжа <em class="tone ${tb.c}">${tb.t}</em></span>${stepper("p.goalBench", p.goalBench, "Цель в жиме")}</div></div></section>
    <section class="group"><div class="group-head"><span>Отдых</span></div><div class="card form">
      <div class="form-col"><span>Присед и жим</span>${seg("rest", [[120, "2:00"], [150, "2:30"], [180, "3:00"], [240, "4:00"]], st.restMain, 'data-k="restMain"')}</div>
      <div class="form-col"><span>Подсобка</span>${seg("rest", [[60, "1:00"], [90, "1:30"], [120, "2:00"]], st.restAcc, 'data-k="restAcc"')}</div>
      <div class="form-row"><span>Звук в конце отдыха</span><button class="switch ${st.sound ? "on" : ""}" data-act="sound" role="switch" aria-checked="${!!st.sound}" aria-label="Звук"><i></i></button></div>
    </div></section>
    <section class="group"><div class="card rows">
      <button class="row danger" data-act="reset"><span class="row-main"><span class="row-title">Стереть все записи</span></span></button>
    </div></section>`;
  return h;
}

/* ---------- Отрисовка ---------- */
function render() {
  const tabbar = $("#tabbar");
  let h;
  if (view.booting) { h = splashView(); tabbar.hidden = true; }
  else if (needAuth()) { h = authView(); tabbar.hidden = true; }
  else if (!S.profile) { h = onboardingView(); tabbar.hidden = true; }
  else {
    tabbar.hidden = false;
    if (view.sid) { const s = findSession(view.sid); h = s ? sessionHTML(s, false) : todayView(); }
    else if (view.tab === "plan") h = planView();
    else if (view.tab === "progress") h = progressView();
    else if (view.tab === "profile") h = profileView();
    else h = todayView();
  }
  app.innerHTML = h;
  const h1 = app.querySelector("h1");
  $("#navTitle").textContent = h1 && S.profile ? h1.textContent : "";
  onScroll();
  view.animate = false;
  view.flash = null;
  tabbar.querySelectorAll("button").forEach((b) => {
    const on = b.dataset.tab === view.tab && !view.sid;
    b.classList.toggle("on", on);
    b.setAttribute("aria-current", on ? "page" : "false");
  });
}
function todayView() {
  const s = nextSession();
  return s ? sessionHTML(s, true) : doneView(game());
}
function go(tab) {
  view.tab = tab; view.sid = null; view.animate = true;
  render(); window.scrollTo(0, 0);
}

/* ---------- Шторка ---------- */
const sheet = $("#sheet"), scrim = $("#scrim"), sheetBody = $("#sheetBody"), handle = $("#sheetHandle");
function openSheet(html) {
  sheetBody.innerHTML = html;
  sheet.style.transform = "";
  sheet.hidden = false;
  scrim.hidden = false;
  requestAnimationFrame(() => { sheet.classList.add("open"); scrim.classList.add("open"); });
  document.body.classList.add("locked");
}
function closeSheet() {
  sheet.style.transform = "";
  sheet.classList.remove("open");
  scrim.classList.remove("open");
  document.body.classList.remove("locked");
  setTimeout(() => { if (!sheet.classList.contains("open")) { sheet.hidden = true; scrim.hidden = true; } }, 400);
}
// Шторку можно утянуть вниз пальцем: она идёт за пальцем 1:1, вверх — с сопротивлением,
// а закрывается по расстоянию или по скорости броска.
let drag = null;
const rubber = (x, dim, k = 0.55) => (x * dim * k) / (dim + k * Math.abs(x));
handle.addEventListener("pointerdown", (e) => {
  drag = { y0: e.clientY, hist: [{ y: e.clientY, t: e.timeStamp }] };
  handle.setPointerCapture(e.pointerId);
  sheet.classList.add("dragging");
});
handle.addEventListener("pointermove", (e) => {
  if (!drag) return;
  let dy = e.clientY - drag.y0;
  if (dy < 0) dy = -rubber(-dy, sheet.offsetHeight);
  sheet.style.transform = `translateY(${dy}px)`;
  drag.hist.push({ y: e.clientY, t: e.timeStamp });
  if (drag.hist.length > 6) drag.hist.shift();
});
function endDrag(e) {
  if (!drag) return;
  const a = drag.hist[0], b = drag.hist[drag.hist.length - 1];
  const v = (b.y - a.y) / Math.max(1, b.t - a.t);
  const dy = e.clientY - drag.y0;
  drag = null;
  sheet.classList.remove("dragging");
  if (dy > 110 || v > 0.6) closeSheet(); else sheet.style.transform = "";
}
handle.addEventListener("pointerup", endDrag);
handle.addEventListener("pointercancel", endDrag);
scrim.addEventListener("click", closeSheet);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sheet.classList.contains("open")) closeSheet(); });

/* ---------- Тост ---------- */
const toastEl = $("#toast");
let toastT;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastT);
  toastT = setTimeout(() => toastEl.classList.remove("show"), 2400);
}
const haptic = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* нет вибрации */ } };

/* ---------- Таймер отдыха ---------- */
const T = { end: 0, total: 0, iv: null, endShown: 0, lock: null };
const timerEl = $("#timer"), ttime = $("#ttime"), tlabel = $("#tlabel"), tring = $("#tring");
let ac = null;
function unlockAudio() {
  try {
    if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (C) ac = new C(); }
    if (ac && ac.state === "suspended") ac.resume();
  } catch (e) { /* без звука */ }
}
function beep() {
  if (ac && S.settings.sound) {
    try {
      [0, 0.22, 0.44].forEach((t) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
        const s = ac.currentTime + t;
        g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(0.3, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + 0.16);
        o.start(s); o.stop(s + 0.18);
      });
    } catch (e) { /* без звука */ }
  }
  haptic([180, 90, 180]);
}
// Экран не гаснет, пока идёт отдых: иначе на погашенном телефоне таймер засыпает и сигнал не звучит.
async function holdScreen() {
  try { if ("wakeLock" in navigator && !T.lock) { T.lock = await navigator.wakeLock.request("screen"); T.lock.addEventListener("release", () => { T.lock = null; }); } } catch (e) { T.lock = null; }
}
function releaseScreen() { try { if (T.lock) T.lock.release(); } catch (e) { /* ничего */ } T.lock = null; }
function startTimer(sec, label) {
  T.end = Date.now() + sec * 1000; T.total = sec; T.endShown = 0;
  tlabel.textContent = label;
  timerEl.hidden = false; timerEl.classList.remove("end");
  document.body.classList.add("has-timer");
  if (T.iv) clearInterval(T.iv);
  T.iv = setInterval(tick, 250);
  tick();
  holdScreen();
}
function stopTimer() {
  if (T.iv) clearInterval(T.iv);
  T.iv = null;
  timerEl.hidden = true;
  document.body.classList.remove("has-timer");
  releaseScreen();
}
function tick() {
  const left = Math.ceil((T.end - Date.now()) / 1000);
  const c = 2 * Math.PI * 15;
  if (left > 0) {
    ttime.textContent = mmss(left);
    tring.style.strokeDashoffset = c * (1 - Math.max(0, Math.min(1, left / T.total)));
  } else if (!T.endShown) {
    T.endShown = Date.now();
    beep();
    timerEl.classList.add("end");
    ttime.textContent = "Пора";
    tlabel.textContent = "Отдых окончен";
    tring.style.strokeDashoffset = c;
  } else if (Date.now() - T.endShown > 8000) stopTimer();
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && T.iv) { tick(); holdScreen(); }
});

/* ---------- Значки и празднование ---------- */
function awardBadges() {
  const fresh = game().badges.filter((b) => b.fresh);
  if (fresh.length) { fresh.forEach((b) => S.seenBadges.push(b.id)); store.saveLocal(S); scheduleSync(); }
  return fresh;
}
function celebrateHTML(s, after, fresh) {
  const gained = sessionXP(s, peek(s.id));
  const before = { level: levelOf(Math.max(0, after.xp - gained)) };
  const up = after.level.n > before.level.n;
  const from = up ? 0 : before.level.pct;
  return `<div class="celebrate">${confetti()}
    <div class="done-mark">${I.check}</div>
    <h2>Тренировка закрыта</h2>
    <p class="muted">Неделя ${s.week} · ${esc(s.title)}</p>
    <p class="xp-gain num">+${gained} XP</p>
    <div class="lvl-bar"><div class="lvl-row"><span>${up ? "Новый уровень · " : ""}Ур. ${after.level.n} · ${after.level.name}</span><span class="num">${after.level.next ? after.level.xp + " / " + after.level.next : after.level.xp}</span></div>
      <div class="bar"><i style="--from:${from};--to:${after.level.pct}"></i></div></div>
    ${after.streak > 1 ? `<p class="streak-line">🔥 ${after.streak} ${plural(after.streak, "тренировка", "тренировки", "тренировок")} подряд</p>` : ""}
    ${fresh.length ? `<div class="new-badges">${fresh.map((b) => `<div class="badge got big" style="--b1:${BADGE_C[b.id][0]};--b2:${BADGE_C[b.id][1]}"><span class="b-ico">${b.icon}</span><span class="b-name">${b.name}</span></div>`).join("")}</div>` : ""}
    <button class="btn primary wide" data-act="sheet-close">Готово</button>
  </div>`;
}

/* ---------- Синхронизация ---------- */
let syncT = null;
function scheduleSync() {
  if (!store.cloud.auth) return;
  clearTimeout(syncT);
  syncT = setTimeout(syncNow, 1200);
}
function updateSyncUI() { const el = $("#syncStatus"); if (el) el.textContent = syncLine(); }
async function syncNow() {
  clearTimeout(syncT); syncT = null;
  // Пропускаем только совсем новый телефон, где ещё ничего не вводили.
  if (!store.cloud.auth || (!S.profile && !S.meta.updatedAt)) return;
  updateSyncUI();
  const r = await store.push(S);
  if (r.conflict) {
    const srv = r.conflict.data;
    if (srv && ((srv.meta && srv.meta.updatedAt) || 0) > S.meta.updatedAt) {
      S = store.normalize(srv); store.saveLocal(S); invalidate(); render();
      toast("Подтянул записи с другого телефона");
    } else scheduleSync();
  } else if (r.unauthorized) { toast("Войди в аккаунт заново"); render(); }
  updateSyncUI();
}
// При запуске и после входа: в аккаунте свежее — берём оттуда, на телефоне свежее — отправляем.
// afterLogin: человек только что вошёл — записи аккаунта главнее того, что лежало на телефоне.
async function adoptOrPush(afterLogin) {
  const r = await store.pull();
  if (!r) return;
  if (r.unauthorized) { toast("Войди в аккаунт заново"); return; }
  const srv = r.data;
  const srvEmpty = !srv || (!srv.profile && !(srv.meta && srv.meta.updatedAt));
  if (srvEmpty) { if (S.profile) await syncNow(); return; }
  const srvNewer = ((srv.meta && srv.meta.updatedAt) || 0) >= (S.meta.updatedAt || 0);
  if (afterLogin || srvNewer) {
    S = store.normalize(srv); store.saveLocal(S); invalidate(); view.ob = null;
  } else await syncNow();
}

/* ---------- Действия ---------- */
function setStep(k, v) {
  const val = Math.max(20, Math.min(500, r25(v)));
  const [scope, ...rest] = k.split(".");
  const name = rest.join(".");
  if (scope === "ob") {
    view.ob[name] = val;
    if (name === "squat5") view.ob.goalSquat = null;
    if (name === "bench5") view.ob.goalBench = null;
  } else if (scope === "p") { S.profile[name] = val; commit(true); }
  else if (scope === "cal") view.cal[name] = val;
  return val;
}
function getStep(k) {
  const [scope, ...rest] = k.split(".");
  const name = rest.join(".");
  if (scope === "ob") return view.ob[name];
  if (scope === "p") return S.profile[name];
  if (scope === "cal") {
    if (view.cal[name] != null) return view.cal[name];
    const [sid, ex] = name.split(":");
    const l = peek(sid);
    return (l && l.calib && l.calib[ex]) || (ex === "sq" ? S.profile.squat5 : S.profile.bench5);
  }
  return 20;
}

document.addEventListener("click", (ev) => {
  unlockAudio();
  const b = ev.target.closest("[data-act]");
  if (!b) return;
  const act = b.dataset.act, sid = b.dataset.sid, ex = b.dataset.ex;

  if (act === "tab") return go(b.dataset.tab);
  if (act === "go-progress") { view.lift = b.dataset.v; return go("progress"); }
  if (act === "open") { view.sid = sid; render(); return window.scrollTo(0, 0); }
  if (act === "back") { view.sid = null; render(); return window.scrollTo(0, 0); }
  if (act === "sheet-close") return closeSheet();

  if (act === "ob-next") { view.ob.step++; render(); return window.scrollTo(0, 0); }
  if (act === "ob-back") { view.ob.step--; render(); return; }
  if (act === "ob-done") {
    const o = view.ob;
    S.profile = {
      squat5: o.squat5, bench5: o.bench5, goalSquat: o.goalSquat, goalBench: o.goalBench, startedAt: Date.now(),
      startDate: o.startDate || isoDate(today0()), weeks: weeksFor(o),
    };
    view.ob = null; view.tab = "today"; view.animate = true;
    commit(true); render(); window.scrollTo(0, 0);
    return;
  }

  if (act === "step") {
    const k = b.dataset.k;
    setStep(k, getStep(k) + parseFloat(b.dataset.d));
    haptic(8);
    return render();
  }

  if (act === "set") {
    const l = L(sid), i = +b.dataset.i;
    l.done[ex] = l.done[ex] || [];
    l.done[ex][i] = !l.done[ex][i];
    l.t = Date.now();
    commit();
    if (l.done[ex][i]) {
      view.flash = { sid, ex, i };
      haptic(12);
      startTimer(+b.dataset.rest || S.settings.restMain, b.dataset.label || "Отдых");
    }
    render();
    const fresh = awardBadges();
    if (fresh.length) toast(`Новый значок: ${fresh[0].icon} ${fresh[0].name}`);
    return;
  }
  if (act === "lstep") {
    const l = L(sid), i = +b.dataset.i;
    l.ladder[ex] = l.ladder[ex] || { done: [], extra: 0 };
    l.ladder[ex].done[i] = !l.ladder[ex].done[i];
    commit(); render();
    if (l.ladder[ex].done[i]) startTimer(+b.dataset.rest, "Разминка");
    return;
  }
  if (act === "lextra") {
    const l = L(sid);
    l.ladder[ex] = l.ladder[ex] || { done: [], extra: 0 };
    l.ladder[ex].extra = (l.ladder[ex].extra || 0) + 1;
    commit(); render(); startTimer(S.settings.restMain, "Подход по 5");
    return;
  }
  if (act === "rpe") {
    const l = L(sid), v = +b.dataset.v;
    if (l.rpe[ex] === v) delete l.rpe[ex]; else l.rpe[ex] = v;
    l.t = Date.now();
    commit(true); render();
    const fresh = awardBadges();
    if (fresh.length) toast(`Новый значок: ${fresh[0].icon} ${fresh[0].name}`);
    return;
  }
  if (act === "calib") {
    const key = sid + ":" + ex;
    const val = getStep("cal." + key);
    const l = L(sid);
    l.calib[ex] = val; l.t = Date.now();
    S.profile[b.dataset.lift === "squat" ? "squat5" : "bench5"] = val;
    delete view.cal[key];
    commit(true); render();
    const fresh = awardBadges();
    toast(fresh.length ? `Новый значок: ${fresh[0].icon} ${fresh[0].name}` : "Веса плана пересчитаны");
    return;
  }
  if (act === "toggle") { view.open[b.dataset.k] = !view.open[b.dataset.k]; return render(); }
  if (act === "accinfo") {
    const s = findSession(sid), e = s && s.ex.find((x) => x.id === ex);
    if (!e) return;
    return openSheet(`<h2>${esc(e.name)}</h2><p class="sheet-meta num">${e.n} × ${e.reps} · отдых ${mmss(e.rest || S.settings.restAcc)}</p>${e.note ? `<p>${esc(e.note)}</p>` : ""}<button class="btn tinted wide" data-act="sheet-close">Понятно</button>`);
  }
  if (act === "finish") {
    const s = findSession(sid);
    const l = L(sid);
    l.finished = true; l.skipped = false; l.date = new Date().toISOString(); l.t = Date.now();
    commit(true);
    const after = game();
    const fresh = awardBadges();
    stopTimer();
    view.sid = null; view.tab = "today"; view.animate = true;
    render(); window.scrollTo(0, 0);
    haptic([20, 40, 30]);
    return openSheet(celebrateHTML(s, after, fresh));
  }
  if (act === "skip") {
    const l = L(sid);
    l.skipped = true; l.finished = false; l.t = Date.now();
    commit(true); view.sid = null; render(); window.scrollTo(0, 0);
    return toast("Тренировка пропущена");
  }
  if (act === "reopen") {
    const l = L(sid);
    l.skipped = false; l.finished = false; delete l.date;
    commit(true); render();
    return toast("Снова в плане");
  }
  if (act === "new-cycle") {
    const g = game();
    S.history.push({ ended: Date.now(), profile: { ...S.profile }, logs: S.logs });
    S.xpBank = g.xp;
    S.profile.squat5 = r25(g.lifts.squat.cur * 0.86);
    S.profile.bench5 = r25(g.lifts.bench.cur * 0.86);
    S.profile.goalSquat = suggestGoal(S.profile.squat5);
    S.profile.goalBench = suggestGoal(S.profile.bench5);
    S.profile.startDate = isoDate(today0());
    S.profile.weeks = weeksFor(S.profile);
    S.logs = {};
    commit(true); go("today");
    return toast("Новый цикл: веса подставлены из твоих результатов");
  }

  if (act === "lift") { view.lift = b.dataset.v; view.animate = false; return render(); }
  if (act === "badge") {
    const bd = game().badges.find((x) => x.id === b.dataset.v);
    if (!bd) return;
    return openSheet(`<div class="center"><div class="badge-hero ${bd.got ? "got" : ""}">${bd.icon}</div><h2>${bd.name}</h2><p class="muted">${bd.desc}</p><p class="${bd.got ? "ok-line" : "muted small"}">${bd.got ? I.check + "Получен" : "Ещё не получен"}</p></div><button class="btn tinted wide" data-act="sheet-close">Понятно</button>`);
  }

  if (act === "rest") { S.settings[b.dataset.k] = +b.dataset.v; commit(); return render(); }
  if (act === "sound") { S.settings.sound = !S.settings.sound; commit(); return render(); }
  if (act === "auth-mode") {
    const f = $("#authForm");
    if (f) view.authDraft = { nick: f.nick.value, password: f.password.value };
    view.authMode = b.dataset.v;
    return render();
  }
  if (act === "logout") {
    return openSheet(`<h2>Выйти из аккаунта?</h2><p class="muted">Записи останутся в аккаунте и вернутся, когда войдёшь снова. С этого телефона они уберутся.</p>
      <div class="stack"><button class="btn destructive wide" data-act="logout-yes">Выйти</button><button class="btn tinted wide" data-act="sheet-close">Отмена</button></div>`);
  }
  if (act === "logout-yes") {
    (async () => {
      if (syncT) await syncNow();
      store.logout();
      S = store.defaults(); store.saveLocal(S); invalidate();
      stopTimer(); closeSheet();
      view.ob = null; view.tab = "today"; view.sid = null; view.authMode = "login"; view.authDraft = null;
      render(); window.scrollTo(0, 0);
    })();
    return;
  }
  if (act === "reset") {
    return openSheet(`<h2>Стереть все записи?</h2><p class="muted">Удалятся отметки, веса и значки${store.cloud.auth ? " — и на телефоне, и в аккаунте" : ""}. Это нельзя отменить.</p>
      <div class="stack"><button class="btn destructive wide" data-act="reset-yes">Стереть</button><button class="btn tinted wide" data-act="sheet-close">Отмена</button></div>`);
  }
  if (act === "reset-yes") {
    S = store.defaults(); S.meta.updatedAt = Date.now(); store.saveLocal(S); invalidate(); scheduleSync();
    stopTimer(); closeSheet(); view.ob = null; view.tab = "today"; render();
    return toast("Все записи стёрты");
  }

  if (act === "t-add") {
    if (T.endShown) { T.end = Date.now() + 30000; T.total = 30; T.endShown = 0; timerEl.classList.remove("end"); tlabel.textContent = "Отдых"; }
    else { T.end += 30000; T.total += 30; }
    return tick();
  }
  if (act === "t-stop") return stopTimer();
});

document.addEventListener("change", (ev) => {
  const t = ev.target;
  if (t.dataset && t.dataset.accw) {
    const l = L(t.dataset.sid), v = t.value.trim();
    l.w[t.dataset.ex] = v;
    if (v) S.accW[t.dataset.name] = v;
    return commit();
  }
  if (t.dataset && t.dataset.date) {
    const d = parseISO(t.value);
    if (!d) return render();
    if (t.dataset.date === "ob") view.ob.startDate = t.value;
    else { S.profile.startDate = t.value; commit(true); toast("Даты плана сдвинуты"); }
    return render();
  }
  if (t.classList && t.classList.contains("step-input")) {
    const v = parseFloat(String(t.value).replace(",", "."));
    if (!(v >= 20 && v <= 500)) { toast("Вес от 20 до 500 кг"); return render(); }
    setStep(t.dataset.k, v);
    return render();
  }
});

document.addEventListener("submit", async (ev) => {
  if (ev.target.id !== "authForm") return;
  ev.preventDefault();
  const f = ev.target, err = $("#authErr"), btn = f.querySelector('[type="submit"]');
  const nick = f.nick.value.trim(), password = f.password.value;
  if (nick.length < 3) { err.textContent = "Ник — от 3 символов"; return; }
  if (password.length < 6) { err.textContent = "Пароль — от 6 символов"; return; }
  btn.disabled = true; err.textContent = "";
  const mode = view.authMode === "login" ? "login" : "register";
  const r = await store.authenticate(mode, nick, password);
  btn.disabled = false;
  if (r.error) { err.textContent = r.error; return; }
  view.authDraft = null;
  if (mode === "register") {
    if (S.profile) await syncNow();
    view.ob = null;
    toast("Аккаунт создан");
  } else {
    await adoptOrPush(true);
    toast("С возвращением, " + store.cloud.auth.nick);
  }
  view.tab = "today"; view.animate = true;
  render(); window.scrollTo(0, 0);
});

/* ---------- Компактная шапка: появляется, когда большой заголовок уехал вверх ---------- */
function onScroll() {
  const nb = $("#navbar");
  if (nb) nb.classList.toggle("show", !!S.profile && window.scrollY > 64);
}
window.addEventListener("scroll", onScroll, { passive: true });

/* ---------- Запуск ---------- */
// Пока не знаем, есть ли сервер, показываем заставку — чтобы экран входа
// не мелькал после онбординга. Вошедший раньше сразу видит свои записи.
const onDisk = location.protocol === "file:";
view.booting = !onDisk && !store.cloud.auth;
render();
// Открыт с диска (однофайловая версия) — сервера нет, аккаунтов нет.
if (!onDisk) store.checkCloud().then(async (ok) => {
  view.booting = false;
  if (ok && store.cloud.auth) await adoptOrPush(false);
  view.animate = true;
  render();
});
// Связь вернулась или приложение свернули — сохраняем сразу, не дожидаясь таймера.
window.addEventListener("online", () => { if (store.cloud.auth) syncNow(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && syncT) syncNow(); });
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
setInterval(() => { if (view.tab === "profile") updateSyncUI(); }, 30000);
