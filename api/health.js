import { ready_ } from "./_lib/db.js";
import { secret } from "./_lib/auth.js";
import { send } from "./_lib/http.js";

// Приложение спрашивает здесь, можно ли показывать вход и облако.
export default async function handler(req, res) {
  if (!secret()) return send(res, 200, { ok: true, cloud: false, reason: "AUTH_SECRET не задан" });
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
