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

-- Fatura de cada compra de cartão, como o banco informa (mês de vencimento, AAAA-MM).
alter table public.transactions add column if not exists bill text;

-- Funções usadas só pelo servidor (chave service_role) durante a sincronização.
create or replace function public.set_bills(p_uid uuid, p jsonb) returns integer
language sql security definer set search_path = public as $$
  with x as (select * from jsonb_to_recordset(p) as r(id text, bill text)),
  u as (update public.transactions t set bill = x.bill from x
        where t.user_id = p_uid and t.id = x.id and t.bill is distinct from x.bill returning 1)
  select count(*)::int from u;
$$;

-- Corrige o valor em reais de compras internacionais já gravadas (nunca mexe em lançamentos editados à mão).
create or replace function public.fix_amounts(p_uid uuid, p jsonb) returns integer
language sql security definer set search_path = public as $$
  with x as (select * from jsonb_to_recordset(p) as r(id text, amount numeric)),
  u as (update public.transactions t set amount = x.amount from x
        where t.user_id = p_uid and t.id = x.id and coalesce(t.manual, false) = false
          and t.amount is distinct from x.amount returning 1)
  select count(*)::int from u;
$$;

revoke execute on function public.set_bills(uuid, jsonb)   from public, anon, authenticated;
revoke execute on function public.fix_amounts(uuid, jsonb) from public, anon, authenticated;
grant  execute on function public.set_bills(uuid, jsonb)   to service_role;
grant  execute on function public.fix_amounts(uuid, jsonb) to service_role;
