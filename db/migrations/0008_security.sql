-- 驗證信綁定「那一次註冊」的資料與瀏覽器，避免別人用同一個 email 再註冊一次來覆蓋密碼
alter table auth_tokens add column if not exists signup jsonb;
alter table auth_tokens add column if not exists browser_hash text;

-- 異常事件（只記錄與通知，不封鎖）。來源 IP 只存加密雜湊，每日排程清掉 30 天前的紀錄
create table if not exists security_events (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null,
  source_hash text,
  count       integer not null,
  created_at  timestamptz not null default now()
);
create index if not exists security_events_created_idx on security_events(created_at desc);
alter table security_events enable row level security;
