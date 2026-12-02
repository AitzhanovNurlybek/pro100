// Пароли — scrypt с солью. Сессия — подписанный токен (HMAC), без отдельной
// таблицы сессий: сервер проверяет подпись и срок.
import crypto from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(crypto.scrypt);
const TOKEN_DAYS = 180;

export function secret() {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 32) return process.env.AUTH_SECRET;
  if (process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview") return null;
  return "dev-only-secret-do-not-use-in-production-000";
}

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return `s1$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(pw, stored) {
  const [v, saltHex, keyHex] = String(stored).split("$");
  if (v !== "s1" || !saltHex || !keyHex) return false;
  const key = await scrypt(pw, Buffer.from(saltHex, "hex"), 64);
  const want = Buffer.from(keyHex, "hex");
  return want.length === key.length && crypto.timingSafeEqual(want, key);
}

const b64 = (buf) => Buffer.from(buf).toString("base64url");

export function signToken(userId, nick) {
  const payload = b64(JSON.stringify({ u: userId, n: nick, e: Date.now() + TOKEN_DAYS * 864e5 }));
  const sig = b64(crypto.createHmac("sha256", secret()).update(payload).digest());
  return payload + "." + sig;
}

export function readToken(req) {
  const h = req.headers.authorization || "";
  const m = /^Bearer\s+([\w-]+)\.([\w-]+)$/.exec(h);
  if (!m || !secret()) return null;
  const want = crypto.createHmac("sha256", secret()).update(m[1]).digest();
  const got = Buffer.from(m[2], "base64url");
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8"));
    if (!p.u || !(p.e > Date.now())) return null;
    return p;
  } catch (e) {
    return null;
  }
}
