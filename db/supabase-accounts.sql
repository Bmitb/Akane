create table if not exists public.akane_viewers (
  username text primary key check (username ~ '^[a-z0-9][a-z0-9._-]{2,39}$'),
  password_hash text not null check (password_hash ~ '^scrypt1:[0-9a-f]{32}:[0-9a-f]{128}$'),
  enabled boolean not null default true
);

alter table public.akane_viewers enable row level security;
revoke all on public.akane_viewers from public, anon, authenticated, service_role;
grant select, insert, update on public.akane_viewers to service_role;
