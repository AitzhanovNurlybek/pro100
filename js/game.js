// Геймификация. Всё считается из записей тренировок, а не копится отдельно:
// снял отметку с подхода — опыт сам уменьшился, двойного начисления нет.
import { est } from "./program.js";

export const LEVELS = [
  [0, "Новичок"], [150, "Разогрелся"], [400, "В деле"], [750, "Стабильный"], [1200, "Железный"],
  [1750, "Стальной"], [2400, "Танк"], [3150, "Машина"], [4000, "Зверь"], [5000, "Легенда"],
];

export function levelOf(xp) {
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1][0]) i++;
  const cur = LEVELS[i][0];
  const next = LEVELS[i + 1] ? LEVELS[i + 1][0] : null;
  return { n: i + 1, name: LEVELS[i][1], xp, cur, next, pct: next ? (xp - cur) / (next - cur) : 1 };
}

export function points(S, sessions, lift) {
  const pts = [];
  sessions.forEach((s) => {
    const l = S.logs[s.id];
    if (!l) return;
    let best = 0;
    s.ex.forEach((e) => {
      if (e.acc || e.lift !== lift) return;
      if (e.kind === "calib") {
        if (l.calib && l.calib[e.id]) best = Math.max(best, est(l.calib[e.id], 5, 8.5));
        return;
      }
      const rpe = l.rpe && l.rpe[e.id], d = l.done && l.done[e.id];
      if (!rpe || !d) return;
      e.sets.forEach((st, i) => { if (d[i]) best = Math.max(best, est(st.w, st.r, rpe)); });
    });
    if (best > 0) pts.push({ t: l.date ? Date.parse(l.date) : l.t || Date.now(), v: best, sid: s.id });
  });
  return pts;
}

// Опыт одной тренировки — для экрана «Тренировка закрыта».
export function sessionXP(s, l) {
  if (!l) return 0;
  let xp = 0;
  s.ex.forEach((e) => { xp += ((l.done && l.done[e.id]) || []).filter(Boolean).length * (e.acc ? 5 : 10); });
  xp += Object.keys(l.calib || {}).length * 30;
  return xp + (l.finished ? 50 : 0);
}

export function computeGame(S, sessions) {
  let xp = S.xpBank || 0, finished = 0, streak = 0, best = 0, records = 0;
  const weekDone = {};
  sessions.forEach((s) => {
    const l = S.logs[s.id];
    if (!l) return;
    s.ex.forEach((e) => {
      const d = (l.done && l.done[e.id]) || [];
      xp += d.filter(Boolean).length * (e.acc ? 5 : 10);
    });
    xp += Object.keys(l.calib || {}).length * 30;
    if (l.finished) {
      xp += 50; finished++; streak++; best = Math.max(best, streak);
      weekDone[s.week] = (weekDone[s.week] || 0) + 1;
    } else if (l.skipped) streak = 0;
  });

  const lifts = {};
  ["squat", "bench"].forEach((lift) => {
    const pts = points(S, sessions, lift);
    const five = lift === "squat" ? S.profile.squat5 : S.profile.bench5;
    const goal = lift === "squat" ? S.profile.goalSquat : S.profile.goalBench;
    // Старт — от пятёрки, а не от первой записи: лёгкий объёмный подход
    // занижал бы точку отсчёта, и прогресс выглядел бы больше, чем есть.
    const start = est(five, 5, 8.5);
    let max = start;
    pts.forEach((p) => { if (p.v > max + 0.25) { records++; max = p.v; } });
    const progress = goal > start ? Math.max(0, Math.min(1, (max - start) / (goal - start))) : 1;
    lifts[lift] = { pts, start, cur: max, goal, progress };
  });
  xp += records * 40;

  const cal1 = S.logs.w1d1, cal2 = S.logs.w1d2;
  const test = S.logs[sessions[sessions.length - 1].id]; // последняя тренировка плана — тест
  const seen = S.seenBadges || [];
  const badges = [
    { id: "first", icon: "🏁", name: "Старт", desc: "Закрыть первую тренировку", got: finished >= 1 },
    { id: "calib", icon: "🎯", name: "Точка отсчёта", desc: "Проверить пятёрки в приседе и жиме", got: !!(cal1 && cal1.calib && cal1.calib.sq && cal2 && cal2.calib && cal2.calib.bp) },
    { id: "week", icon: "📅", name: "Полная неделя", desc: "Все 4 тренировки одной недели", got: Object.values(weekDone).some((n) => n >= 4) },
    { id: "pr", icon: "📈", name: "Рекорд", desc: "Побить свой расчётный максимум", got: records > 0 },
    { id: "streak5", icon: "🔥", name: "Серия 5", desc: "5 тренировок подряд без пропусков", got: best >= 5 },
    { id: "half", icon: "⚡", name: "Полпути", desc: "Пройти половину пути к цели в приседе", got: lifts.squat.progress >= 0.5 },
    { id: "streak12", icon: "💎", name: "Железная воля", desc: "12 тренировок подряд", got: best >= 12 },
    { id: "goal", icon: "🏆", name: "Цель взята", desc: "Поднять целевой вес на тесте", got: !!(test && test.done && test.done.sqt && test.done.sqt[2]) },
  ].map((b) => ({ ...b, fresh: b.got && !seen.includes(b.id), got: b.got || seen.includes(b.id) }));

  return { xp, level: levelOf(xp), finished, total: sessions.length, streak, best, records, lifts, badges };
}
