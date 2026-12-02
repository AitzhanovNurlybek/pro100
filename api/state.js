import { ready_ } from "./_lib/db.js";
import { readToken } from "./_lib/auth.js";
import { send, readJson } from "./_lib/http.js";

// GET — записи пользователя. PUT — сохранить, только если версия на сервере
// та же, с которой работал телефон. Иначе 409 и свежая версия: так два
// устройства не затирают друг друга молча.
export default async function handler(req, res) {
  const tok = readToken(req);
  if (!tok) return send(res, 401, { error: "Нужно войти" });
  let sql;
  try { sql = await ready_(); } catch (e) { console.error("state db", e.message); }
  if (!sql) return send(res, 503, { error: "Облако временно недоступно" });

  try {
    if (req.method === "GET") {
      const [row] = await sql`select data, version, updated_at from p100_states where user_id = ${tok.u}`;
      return send(res, 200, row ? { data: row.data, version: row.version } : { data: null, version: 0 });
    }
    if (req.method === "PUT") {
      const body = await readJson(req, 600_000);
      if (!body || !body.data || typeof body.data !== "object" || Array.isArray(body.data)) {
        return send(res, 400, { error: "Нет данных или они слишком большие" });
      }
      const base = Number.isInteger(body.baseVersion) ? body.baseVersion : 0;
      const rows = await sql`
        insert into p100_states (user_id, data, version) values (${tok.u}, ${sql.json(body.data)}, 1)
        on conflict (user_id) do update set data = excluded.data, version = p100_states.version + 1, updated_at = now()
          where p100_states.version = ${base}
        returning version`;
      if (rows.length) return send(res, 200, { version: rows[0].version });
      const [cur] = await sql`select data, version from p100_states where user_id = ${tok.u}`;
      return send(res, 409, { data: cur ? cur.data : null, version: cur ? cur.version : 0 });
    }
    return send(res, 405, { error: "Метод не поддерживается" });
  } catch (e) {
    console.error("state", e.message);
    if (/foreign key/i.test(e.message)) return send(res, 401, { error: "Аккаунт не найден" });
    return send(res, 500, { error: "Ошибка сервера" });
  }
}
