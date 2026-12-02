// Программа на 7 недель. Веса считаются в долях от пятёрки (вес на 5 чистых
// повторов), а не прибавкой в килограммах: иначе сильному человеку объёмные
// подходы выходят почти до отказа. Опорные числа — исходная программа
// под пятёрки присед 75 / жим 62,5; делим на них и получаем проценты.

export const fmt = (w) => (Math.round(w * 100) / 100).toString().replace(".", ",");
export const r25 = (x) => Math.max(20, Math.round(x / 2.5) * 2.5);
export function est(w, r, rpe) {
  const tot = Math.min(10, r + (10 - rpe));
  return tot <= 1 ? w : w / (1.0278 - 0.0278 * tot);
}
export function plural(n, a, b, c) {
  const m = n % 10, h = n % 100;
  if (m === 1 && h !== 11) return a;
  if (m >= 2 && m <= 4 && (h < 12 || h > 14)) return b;
  return c;
}

const REF = { squat: 75, bench: 62.5 };
const HEAVY = {
  squat: { 2: 70, 3: 72.5, 4: 77.5, 5: 82.5, 6: 87.5, 7: 90 },
  bench: { 2: 60, 3: 62.5, 4: 65, 5: 67.5, 6: 70, 7: 72.5 },
};
const HEAVY_RS = {
  squat: { 2: [5, 4], 3: [4, 5], 4: [3, 5], 5: [3, 4], 6: [2, 3] },
  bench: { 2: [5, 4], 3: [4, 4], 4: [3, 5], 5: [3, 4], 6: [2, 3] },
};
const VOL = {
  squat: { 1: [55, 8, 3], 2: [57.5, 8, 4], 3: [60, 8, 4], 4: [62.5, 8, 4], 5: [60, 8, 3], 6: [57.5, 6, 3] },
  bench: { 1: [50, 8, 3], 2: [50, 8, 3], 3: [52.5, 8, 3], 4: [52.5, 8, 3], 5: [55, 6, 3], 6: [52.5, 6, 3] },
};
const PAUSE = {
  squat: { 1: [50, 3, 3], 2: [55, 3, 3], 3: [57.5, 3, 3], 4: [60, 3, 3], 5: [62.5, 3, 3], 6: [60, 2, 3] },
  bench: { 1: [50, 4, 4], 2: [50, 4, 4], 3: [52.5, 4, 4], 4: [52.5, 4, 4], 5: [55, 4, 4], 6: [52.5, 3, 3] },
};
export const WEEKS = 7;

export const KIND = { heavy: "Тяжёлый", vol: "Объём", pause: "Пауза", light: "Лёгкий", test: "Тест", calib: "Проверка" };
export const LIFT_NAME = { squat: "Присед", bench: "Жим лёжа" };

export function suggestGoal(five) {
  return r25(five * 1.3);
}
export function goalTone(five, goal) {
  const k = goal / five;
  if (k <= 1.25) return { t: "Реально", c: "green" };
  if (k <= 1.4) return { t: "Амбициозно", c: "orange" };
  return { t: "Очень смело", c: "red" };
}

const sets = (w, r, n) => Array.from({ length: n }, () => ({ w, r }));
const acc = (id, name, n, reps, note, rest) => ({ id, name, acc: true, n, reps, note: note || "", rest: rest || 0 });

export function buildPlan(S) {
  const p = S.profile;
  const logs = S.logs || {};
  const five = { squat: p.squat5, bench: p.bench5 };
  const goal = { squat: p.goalSquat, bench: p.goalBench };
  const k = (lift) => five[lift] / REF[lift];
  // Если тяжёлый день недели w прошёл на 9–10, следующая неделя повторяет вес:
  // сдвигаем все последующие веса вниз на шаг этой недели.
  const hard = (lift, w) => {
    const l = logs["w" + w + "d" + (lift === "squat" ? 1 : 2)];
    const id = lift === "squat" ? "sq" : "bp";
    return !!(l && l.rpe && l.rpe[id] >= 9);
  };
  const adj = (lift, week) => {
    let a = 0;
    for (let w = 2; w < week && w <= 6; w++) if (hard(lift, w)) a += HEAVY[lift][w] - HEAVY[lift][w + 1];
    return a;
  };
  const W = (lift, raw, week) => r25((raw + adj(lift, week)) * k(lift));
  const main = (id, lift, name, kind, list) => ({ id, lift, name, kind, sets: list });

  const out = [];
  for (let w = 1; w <= 6; w++) {
    const sqH = w === 1
      ? { id: "sq", lift: "squat", name: "Присед", kind: "calib" }
      : main("sq", "squat", "Присед", "heavy", sets(W("squat", HEAVY.squat[w], w), HEAVY_RS.squat[w][0], HEAVY_RS.squat[w][1]));
    const bpH = w === 1
      ? { id: "bp", lift: "bench", name: "Жим лёжа", kind: "calib" }
      : main("bp", "bench", "Жим лёжа", "heavy", sets(W("bench", HEAVY.bench[w], w), HEAVY_RS.bench[w][0], HEAVY_RS.bench[w][1]));
    const v = (lift) => VOL[lift][w], pz = (lift) => PAUSE[lift][w];

    out.push({ id: `w${w}d1`, week: w, n: 1, title: "Тяжёлый присед", ex: [
      sqH,
      main("bpv", "bench", "Жим лёжа", "vol", sets(W("bench", v("bench")[0], w), v("bench")[1], v("bench")[2])),
      acc("a1", "Тяга штанги в наклоне", 4, "8–10", "1–2 повтора в запасе: поясница нужна для приседа.", 120),
      acc("a2", "Махи гантелями в стороны", 3, "12–15", "Последний подход можно в отказ. Без раскачки."),
      acc("a3", "Сгибания на бицепс", 3, "10–12", "Последний подход можно в отказ."),
    ] });
    out.push({ id: `w${w}d2`, week: w, n: 2, title: "Тяжёлый жим", ex: [
      bpH,
      acc("b1", "Подтягивания", 4, "5–8", "1–2 в запасе. Если 8 идут легко — добавь вес на пояс.", 120),
      acc("b2", "Жим гантелей сидя", 3, "8–10", "1–2 в запасе: плечи нужны для жима.", 120),
      acc("b3", "Разгибания на трицепс из-за головы", 3, "10–12", "Ноет локоть — замени на разгибания на блоке."),
      acc("b4", "Обратные разведения", 3, "15", "Лёгкий вес, локти в стороны. Можно в отказ."),
    ] });
    out.push({ id: `w${w}d3`, week: w, n: 3, title: "Объёмный присед", ex: [
      main("sqv", "squat", "Присед", "vol", sets(W("squat", v("squat")[0], w), v("squat")[1], v("squat")[2])),
      acc("c1", "Румынская тяга", 3, "8", "Лёгкая, 3 повтора в запасе. Не в отказ.", 120),
      acc("c2", "Сгибания ног в тренажёре", 3, "10–12", "Последний подход можно в отказ."),
      acc("c3", "Подъёмы на икры", 3, "12–15", "Пауза 1–2 с внизу."),
      acc("c4", "Пресс", 3, "10–15", "Можно до отказа."),
    ] });
    out.push({ id: `w${w}d4`, week: w, n: 4, title: "Паузы и техника", ex: [
      main("sqp", "squat", "Присед с паузой", "pause", sets(W("squat", pz("squat")[0], w), pz("squat")[1], pz("squat")[2])),
      main("bpp", "bench", "Жим с паузой", "pause", sets(W("bench", pz("bench")[0], w), pz("bench")[1], pz("bench")[2])),
      acc("d1", "Горизонтальная тяга в тренажёре", 3, "10–12", "Последний подход можно в отказ."),
      acc("d2", "Махи гантелями в стороны", 3, "15", "Последний подход можно в отказ."),
      acc("d3", "Бицепс + трицепс суперсетом", 3, "12", "Сначала бицепс, сразу трицепс, потом отдых."),
    ] });
  }
  out.push({ id: "w7d1", week: 7, n: 1, title: "Разгрузка", ex: [
    main("sql", "squat", "Присед", "light", sets(W("squat", 60, 7), 3, 2)),
    main("bpl", "bench", "Жим лёжа", "light", sets(W("bench", 50, 7), 3, 2)),
  ] });
  // У жима шаги между попытками меньше: 72,5 → 77,5 → 80 при цели 80.
  const tries = (g, f2) => [0.9, f2, 1].map((f) => ({ w: r25(g * f), r: 1 }));
  out.push({ id: "w7d2", week: 7, n: 2, title: "Тест", ex: [
    main("sqt", "squat", "Присед", "test", tries(goal.squat, 0.95)),
    main("bpt", "bench", "Жим лёжа", "test", tries(goal.bench, 0.97)),
  ] });
  return out;
}

export function calibLadder(lift, five) {
  return lift === "squat"
    ? [["Гриф", 10, 60], [r25(five * 0.5), 5, 60], [r25(five * 0.65), 3, 60], [r25(five * 0.8), 3, 120]]
    : [["Гриф", 10, 60], [r25(five * 0.55), 5, 60], [r25(five * 0.75), 3, 120]];
}

export function warmupSteps(w) {
  const out = [["Гриф", 10]];
  let prev = 20;
  [[40, 0.5, 5], [55, 0.7, 3], [80, 0.85, 1]].forEach(([min, f, r]) => {
    const x = r25(w * f);
    if (w >= min && x > prev && x < w) { out.push([x, r]); prev = x; }
  });
  return out;
}

export function techNote(e) {
  if (e.lift === "bench" && e.kind === "pause") return "Пауза 1–2 с на груди: штанга неподвижна, лопатки сведены, ноги в пол.";
  if (e.lift === "bench") return "Без отбива: опускай за 1–2 с, мягко коснись груди и жми.";
  if (e.lift === "squat" && e.kind === "pause") return "Пауза 2 с внизу: сидишь напряжённо, не проваливаешься.";
  if (e.lift === "squat") return "Перед приседом 5–10 минут разогрей колени: велосипед или быстрая ходьба.";
  return "";
}

export const PLATES = [
  { kg: 25, c: "#E5383B", h: 66, w: 13 },
  { kg: 20, c: "#2F6FDE", h: 66, w: 12 },
  { kg: 15, c: "#F2C14E", h: 66, w: 10 },
  { kg: 10, c: "#3FA55B", h: 66, w: 9 },
  { kg: 5, c: "#E9ECEF", h: 46, w: 8 },
  { kg: 2.5, c: "#2B2D31", h: 36, w: 7 },
  { kg: 1.25, c: "#AEB4BC", h: 28, w: 6 },
];
export function plateList(total) {
  let side = (total - 20) / 2;
  const out = [];
  PLATES.forEach((p) => { while (side >= p.kg - 0.001) { out.push(p); side -= p.kg; } });
  return out;
}
