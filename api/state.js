import crypto from "node:crypto";
import { ready_ } from "./_lib/db.js";
import { send, readJson } from "./_lib/http.js";

// Записи одного устройства/человека. Доступ — по секретному ключу из заголовка
// X-Profile-Key (24 случайных байта, генерирует приложение). В базе лежит не сам
// ключ, а его SHA-256: утечка базы не даёт ключей.
// GET — записи. PUT — сохранить, только если версия на сервере та же, с которой
// работал телефон; иначе 409 и свежая версия, чтобы два телефона не затирали друг друга.
const KEY_RE = /^[\w-]{20,64}$/;

export default async function handler(req, res) {
  const key = String(req.headers["x-profile-key"] || "");
  if (!KEY_RE.test(key)) return send(res, 400, { error: "Нет ключа профиля" });
  const id = crypto.createHash("sha256").update(key).digest("hex");

  let sql;
  try { sql = await ready_(); } catch (e) { console.error("state db", e.message); }
  if (!sql) return send(res, 503, { error: "База недоступна" });

  try {
    if (req.method === "GET") {
      const [row] = await sql`select data, version from p100_profiles where id = ${id}`;
      return send(res, 200, row ? { data: row.data, version: row.version } : { data: null, version: 0 });
    }
    if (req.method === "PUT") {
      const body = await readJson(req, 600_000);
      if (!body || !body.data || typeof body.data !== "object" || Array.isArray(body.data)) {
        return send(res, 400, { error: "Нет данных или они слишком большие" });
      }
      const base = Number.isInteger(body.baseVersion) ? body.baseVersion : 0;
      const rows = await sql`
        insert into p100_profiles (id, data, version) values (${id}, ${sql.json(body.data)}, 1)
        on conflict (id) do update set data = excluded.data, version = p100_profiles.version + 1, updated_at = now()
          where p100_profiles.version = ${base}
        returning version`;
      if (rows.length) return send(res, 200, { version: rows[0].version });
      const [cur] = await sql`select data, version from p100_profiles where id = ${id}`;
      return send(res, 409, { data: cur ? cur.data : null, version: cur ? cur.version : 0 });
    }
    return send(res, 405, { error: "Метод не поддерживается" });
  } catch (e) {
    console.error("state", e.message);
    return send(res, 500, { error: "Ошибка сервера" });
  }
}
