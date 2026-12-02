// Подключение к Postgres. Строка подключения — DATABASE_URL (или POSTGRES_URL,
// её подставляет интеграция Neon в Vercel). Таблицы создаются сами при первом
// запросе, отдельной миграции запускать не нужно.
import postgres from "postgres";

let sql = null;
let ready = null;

export function db() {
  if (sql) return sql;
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) return null;
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  sql = postgres(url, {
    ssl: local ? false : "require",
    max: 1,              // функция Vercel живёт недолго — одного соединения хватает
    prepare: false,      // нужно для пулера Supabase (порт 6543)
    idle_timeout: 20,
    connect_timeout: 10,
  });
  return sql;
}

// RLS включаем без политик: если база в Supabase, таблицы не будут видны через
// её публичный REST API. Наше прямое подключение владельцем таблиц RLS обходит.
const SCHEMA = `
create table if not exists p100_users (
  id uuid primary key default gen_random_uuid(),
  nick text not null,
  nick_key text not null unique,
  pass_hash text not null,
  failed int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists p100_states (
  user_id uuid primary key references p100_users(id) on delete cascade,
  data jsonb not null,
  version int not null default 1,
  updated_at timestamptz not null default now()
);
alter table p100_users enable row level security;
alter table p100_states enable row level security;
`;

export async function ready_() {
  const s = db();
  if (!s) return null;
  if (!ready) ready = s.unsafe(SCHEMA).then(() => s).catch((e) => { ready = null; throw e; });
  return ready;
}
