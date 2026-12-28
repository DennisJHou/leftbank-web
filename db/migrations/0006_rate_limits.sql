-- 限流計數（登入、註冊、重設密碼等）：key 是「範圍:對象」的雜湊，固定時間窗
create table if not exists rate_limits (
  key       text primary key,
  count     integer not null default 0,
  reset_at  timestamptz not null
);
create index if not exists rate_limits_reset_idx on rate_limits(reset_at);
alter table rate_limits enable row level security;
