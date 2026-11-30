-- Foto oficial del DIP digital. Solo accesible desde el servidor (service role).
create table if not exists public.plid_v27_photos (
  user_id bigint primary key references public.solicitantes(id) on delete cascade,
  image text not null check (image like 'data:image/jpeg;base64,%' and length(image) <= 210000),
  updated_at timestamptz not null default now()
);
alter table public.plid_v27_photos enable row level security;
revoke all on public.plid_v27_photos from anon, authenticated;
grant all on public.plid_v27_photos to service_role;
