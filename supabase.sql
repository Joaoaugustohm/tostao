-- Tostão: cole tudo isto no Supabase > SQL Editor > New query > Run.

create table if not exists public.transactions (
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  id          text not null,
  date        date not null,
  description text not null,
  amount      numeric(14,2) not null,
  account     text not null,
  cat         text,
  inst        jsonb,
  manual      boolean not null default false,
  source      text not null default 'app',
  created_at  timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists transactions_user_date on public.transactions (user_id, date desc);

create table if not exists public.settings (
  user_id    uuid primary key default auth.uid() references auth.users on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Cada pessoa só enxerga e altera as próprias linhas.
alter table public.transactions enable row level security;
alter table public.settings     enable row level security;

drop policy if exists "dono le e escreve transacoes" on public.transactions;
create policy "dono le e escreve transacoes" on public.transactions
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "dono le e escreve ajustes" on public.settings;
create policy "dono le e escreve ajustes" on public.settings
  for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
