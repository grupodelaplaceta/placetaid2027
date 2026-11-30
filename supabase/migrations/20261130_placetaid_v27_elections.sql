-- PlacetaID v27 · Elecciones con voto secreto (nominal solo en la Junta).
-- La participación (quién ha votado) y las papeletas (qué se ha votado) viven en
-- tablas separadas, sin marca de tiempo ni referencia que las una.
create table if not exists public.plid_v27_elections (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  category text not null check (category in ('generales', 'pleno', 'joven', 'junior', 'junta')),
  kind text not null check (kind in ('candidaturas', 'consulta')),
  title text not null,
  description text not null default '',
  proposals jsonb not null,
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  closes_at timestamptz not null,
  opened_at timestamptz,
  closed_at timestamptz,
  census integer,
  verification_code text unique,
  created_at timestamptz not null default now()
);

create table if not exists public.plid_v27_election_participation (
  election_id uuid not null references public.plid_v27_elections(id) on delete cascade,
  user_id bigint not null references public.solicitantes(id) on delete cascade,
  receipt text not null unique,
  primary key (election_id, user_id)
);

create table if not exists public.plid_v27_election_ballots (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references public.plid_v27_elections(id) on delete cascade,
  choice text not null,
  voter_name text,
  voter_role text
);
create index if not exists plid_v27_election_ballots_idx on public.plid_v27_election_ballots (election_id);

-- Depósito atómico: o se registran la participación y la papeleta, o ninguna.
create or replace function public.plid_v27_cast_ballot(
  p_election uuid, p_user bigint, p_receipt text, p_choice text, p_voter_name text, p_voter_role text
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  e public.plid_v27_elections%rowtype;
begin
  select * into e from public.plid_v27_elections where id = p_election for share;
  if not found or e.status <> 'open' or e.closes_at <= now() then
    raise exception 'ELECTION_CLOSED' using errcode = 'P0001';
  end if;
  -- La clave primaria impide votar dos veces, también con peticiones simultáneas.
  insert into public.plid_v27_election_participation (election_id, user_id, receipt)
  values (p_election, p_user, p_receipt);
  -- El nombre solo se conserva en la Junta, aunque el servidor enviara otra cosa.
  insert into public.plid_v27_election_ballots (election_id, choice, voter_name, voter_role)
  values (p_election, p_choice,
    case when e.category = 'junta' then p_voter_name end,
    case when e.category = 'junta' then p_voter_role end);
  return jsonb_build_object('receipt', p_receipt);
end;
$$;

alter table public.plid_v27_elections enable row level security;
alter table public.plid_v27_election_participation enable row level security;
alter table public.plid_v27_election_ballots enable row level security;
revoke all on public.plid_v27_elections, public.plid_v27_election_participation, public.plid_v27_election_ballots from anon, authenticated;
grant all on public.plid_v27_elections, public.plid_v27_election_participation, public.plid_v27_election_ballots to service_role;
revoke all on function public.plid_v27_cast_ballot(uuid, bigint, text, text, text, text) from public, anon, authenticated;
grant execute on function public.plid_v27_cast_ballot(uuid, bigint, text, text, text, text) to service_role;
