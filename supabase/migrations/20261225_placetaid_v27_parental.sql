-- Control Parental: altas Junior pedidas por un tutor y aprobadas por Administración.
-- Solo accesible desde el servidor (service role). Al rechazar se borran los datos del menor.
-- La contraseña solo se guarda como hash bcrypt y se borra de aquí al resolver la solicitud.
create table if not exists public.plid_v27_parental_requests (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.plid_v27_integrations(id) on delete cascade,
  tutor_user_id bigint not null references public.solicitantes(id) on delete cascade,
  minor_user_id bigint references public.solicitantes(id) on delete set null,
  name text check (char_length(name) <= 80),
  surname text check (char_length(surname) <= 120),
  birth_date date,
  password_hash text,
  terms_version text not null,
  privacy_version text not null,
  status text not null default 'pending' check (status in ('pending', 'approving', 'approved', 'rejected')),
  decided_at timestamptz,
  last_reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists plid_v27_parental_tutor_idx on public.plid_v27_parental_requests (tutor_user_id, status);
create unique index if not exists plid_v27_parental_unica_idx on public.plid_v27_parental_requests (tutor_user_id, lower(name), lower(surname), birth_date) where status <> 'rejected';
alter table public.plid_v27_parental_requests enable row level security;
revoke all on public.plid_v27_parental_requests from anon, authenticated;
grant all on public.plid_v27_parental_requests to service_role;
