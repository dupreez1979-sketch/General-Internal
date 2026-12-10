-- The six tables the connector needs, exactly as the live project has them.
-- Run this once in a new Supabase project's SQL editor before deploying the function.
--
-- Row level security is on with no policies, which is the point: nothing can read
-- these tables except the function itself, which uses the service role key.
-- Nothing here is readable without the Mac's private key in any case: cos_relay
-- holds only sealed text.

create table if not exists cos_boxes (
  s_hash     text primary key,
  t_hash     text not null unique,
  pub        text not null,
  created_at timestamptz not null default now(),
  profiles   jsonb not null default '[]'::jsonb,
  ctx        jsonb not null default '{}'::jsonb
);

create table if not exists cos_relay (
  id         uuid primary key default gen_random_uuid(),
  s_hash     text not null,
  sealed     text not null,
  created_at timestamptz not null default now()
);
create index if not exists cos_relay_box on cos_relay (s_hash, created_at);

create table if not exists cos_outcomes (
  s_hash     text not null,
  ref        text not null,
  state      jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (s_hash, ref)
);
create index if not exists cos_outcomes_recent on cos_outcomes (s_hash, created_at desc);

create table if not exists cos_cmds (
  id         uuid primary key default gen_random_uuid(),
  s_hash     text not null,
  ref        text not null,
  kind       text not null,
  idx        integer not null,
  act        text not null,
  data       jsonb,
  created_at timestamptz not null default now()
);
create index if not exists cos_cmds_box on cos_cmds (s_hash, created_at);

create table if not exists cos_asks (
  id         uuid primary key default gen_random_uuid(),
  s_hash     text not null,
  kind       text not null,
  args       jsonb not null default '{}'::jsonb,
  answer     jsonb,
  taken      boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists cos_asks_box on cos_asks (s_hash, created_at);

create table if not exists cos_push (
  id         uuid primary key default gen_random_uuid(),
  s_hash     text not null,
  token      text not null,
  created_at timestamptz not null default now(),
  used_at    timestamptz,
  unique (s_hash, token)
);
create index if not exists cos_push_s_hash_idx on cos_push (s_hash);

alter table cos_boxes    enable row level security;
alter table cos_relay    enable row level security;
alter table cos_outcomes enable row level security;
alter table cos_cmds     enable row level security;
alter table cos_asks     enable row level security;
alter table cos_push     enable row level security;
