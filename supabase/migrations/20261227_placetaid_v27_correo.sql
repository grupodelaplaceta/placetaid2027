-- Cola común de correo y códigos de alta. Solo el servidor (service_role) accede.
create table if not exists public.correo_cola (
  id uuid primary key default gen_random_uuid(),
  prioridad int not null check (prioridad between 0 and 3),
  destinatario text,            -- se borra al enviar o descartar, igual que el contenido
  asunto text not null,
  texto text,
  html text,
  responder_a text,
  codigo_alta boolean not null default false,
  caduca_en timestamptz,
  estado text not null default 'cola' check (estado in ('cola','enviando','enviado','fallido','caducado')),
  intentos int not null default 0,
  error text,
  creado_en timestamptz not null default now(),
  tomado_en timestamptz,
  enviado_en timestamptz
);
create index if not exists correo_cola_pendientes on public.correo_cola (prioridad, creado_en) where estado = 'cola';
create index if not exists correo_cola_enviados on public.correo_cola (enviado_en) where estado = 'enviado';

create table if not exists public.correo_estado (
  id text primary key,
  inicio timestamptz,           -- primer envío: marca la subida gradual del tope
  bloqueado_hasta timestamptz,
  ultimo_resumen date
);
create table if not exists public.correo_bloqueos (
  id uuid primary key default gen_random_uuid(),
  creado_en timestamptz not null default now()
);
create table if not exists public.plid_v27_correo_codigos (
  email_hash text primary key,
  codigo_hash text not null,
  caduca_en timestamptz not null,
  enviado_en timestamptz not null,
  ventana_en timestamptz not null,
  envios int not null default 1,
  intentos int not null default 0
);

alter table public.correo_cola enable row level security;
alter table public.correo_estado enable row level security;
alter table public.correo_bloqueos enable row level security;
alter table public.plid_v27_correo_codigos enable row level security;
grant all on public.correo_cola, public.correo_estado, public.correo_bloqueos, public.plid_v27_correo_codigos to service_role;
