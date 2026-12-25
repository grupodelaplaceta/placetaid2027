-- App PlacetaID: token de avisos push por dispositivo vinculado. Solo accesible desde el servidor.
create table if not exists public.plid_v27_push_tokens (
  device_id uuid primary key references public.plid_v27_devices(id) on delete cascade,
  token text not null unique,
  updated_at timestamptz not null default now()
);
alter table public.plid_v27_push_tokens enable row level security;
revoke all on public.plid_v27_push_tokens from anon, authenticated;
grant all on public.plid_v27_push_tokens to service_role;
