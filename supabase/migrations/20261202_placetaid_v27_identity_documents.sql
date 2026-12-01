-- Huella (HMAC) del DNI/NIE de cada alta. Nunca se guarda el número. Solo accesible desde el servidor (service role).
create table if not exists public.plid_v27_identity_documents (
  user_id bigint primary key references public.solicitantes(id) on delete cascade,
  document_hash text not null unique check (document_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.plid_v27_identity_documents enable row level security;
revoke all on public.plid_v27_identity_documents from anon, authenticated;
grant all on public.plid_v27_identity_documents to service_role;
