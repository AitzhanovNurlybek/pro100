import { ready_ } from "./_lib/db.js";
import { hashPassword, verifyPassword, signToken, secret } from "./_lib/auth.js";
import { send, readJson } from "./_lib/http.js";

const NICK = /^[\p{L}\p{N}_.-]{3,20}$/u;
const MAX_FAILS = 8;
const LOCK_MIN = 15;

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Только POST" });
  if (!secret()) return send(res, 503, { error: "Облако не настроено" });
  const body = await readJson(req, 10_000);
  if (!body) return send(res, 400, { error: "Неверный запрос" });
  const action = body.action, nick = String(body.nick || "").trim(), password = String(body.password || "");
  if (!NICK.test(nick)) return send(res, 400, { error: "Ник — 3–20 букв, цифр или _ . -" });
  if (password.length < 6 || password.length > 200) return send(res, 400, { error: "Пароль — от 6 символов" });
  const key = nick.toLowerCase();

  let sql;
  try { sql = await ready_(); } catch (e) { console.error("auth db", e.message); }
  if (!sql) return send(res, 503, { error: "Облако временно недоступно" });

  try {
    if (action === "register") {
      const hash = await hashPassword(password);
      const rows = await sql`insert into p100_users (nick, nick_key, pass_hash) values (${nick}, ${key}, ${hash})
        on conflict (nick_key) do nothing returning id, nick`;
      if (!rows.length) return send(res, 409, { error: "Этот ник уже занят" });
      return send(res, 200, { token: signToken(rows[0].id, rows[0].nick), nick: rows[0].nick });
    }
    if (action === "login") {
      const [u] = await sql`select id, nick, pass_hash, failed, locked_until from p100_users where nick_key = ${key}`;
      if (!u) {
        await verifyPassword(password, "s1$00$00"); // одинаковое время ответа для существующих и нет
        return send(res, 401, { error: "Неверный ник или пароль" });
      }
      if (u.locked_until && new Date(u.locked_until) > new Date()) {
        return send(res, 429, { error: "Слишком много попыток. Попробуй через 15 минут" });
      }
      const ok = await verifyPassword(password, u.pass_hash);
      if (!ok) {
        const fails = u.failed + 1;
        if (fails >= MAX_FAILS) {
          await sql`update p100_users set failed = 0, locked_until = now() + ${LOCK_MIN + " minutes"}::interval where id = ${u.id}`;
        } else {
          await sql`update p100_users set failed = ${fails} where id = ${u.id}`;
        }
        return send(res, 401, { error: "Неверный ник или пароль" });
      }
      if (u.failed || u.locked_until) await sql`update p100_users set failed = 0, locked_until = null where id = ${u.id}`;
      return send(res, 200, { token: signToken(u.id, u.nick), nick: u.nick });
    }
    return send(res, 400, { error: "Неизвестное действие" });
  } catch (e) {
    console.error("auth", e.message);
    return send(res, 500, { error: "Ошибка сервера. Попробуй ещё раз" });
  }
}
