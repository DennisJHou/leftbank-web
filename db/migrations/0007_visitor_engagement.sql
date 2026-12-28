-- 訪客互動：免登入的文章回饋、Email 訂閱、轉介表單（由團隊後台審核，不公開系友個資）

create table story_feedback (
  id         uuid primary key default gen_random_uuid(),
  alumni_id  uuid not null references users(id) on delete cascade,
  identity   text not null check (identity in ('high_school', 'psych_student', 'other_major', 'alumni')),
  helpful    text check (helpful in ('yes', 'somewhat', 'no')),
  comment    text,
  created_at timestamptz not null default now()
);
create index story_feedback_alumni_idx on story_feedback(alumni_id, created_at desc);

create table subscribers (
  email      text primary key,
  created_at timestamptz not null default now()
);

create table referral_requests (
  id         uuid primary key default gen_random_uuid(),
  alumni_id  uuid not null references users(id) on delete cascade,
  name       text not null,
  identity   text not null,
  email      text not null,
  question   text not null,
  status     text not null default 'new' check (status in ('new', 'referred', 'declined', 'closed')),
  note       text,
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
create index referral_requests_status_idx on referral_requests(status, created_at desc);

alter table story_feedback     enable row level security;
alter table subscribers        enable row level security;
alter table referral_requests  enable row level security;
