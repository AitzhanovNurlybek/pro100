import { ready_ } from "./_lib/db.js";
import { send } from "./_lib/http.js";

// Приложение спрашивает здесь, есть ли база. Нет — работает только на устройстве.
export default async function handler(req, res) {
  try {
    const sql = await ready_();
    if (!sql) return send(res, 200, { ok: true, cloud: false, reason: "DATABASE_URL не задан" });
    await sql`select 1`;
    return send(res, 200, { ok: true, cloud: true });
  } catch (e) {
    console.error("health", e.message);
    return send(res, 200, { ok: true, cloud: false, reason: "база недоступна" });
  }
}
