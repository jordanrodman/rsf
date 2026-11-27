-- Robótica Sin Fronteras 2026
-- Pegar completo en Supabase > SQL Editor > Run. Se puede ejecutar más de una vez.

-- ---------- Organizadores ----------
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.admins a where a.user_id = (select auth.uid())) $$;

-- ---------- Participantes de la Feria STEM ----------
create table if not exists public.participants (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  rol           text not null check (rol in ('Estudiante', 'Docente', 'Invitado')),
  nombres       text not null check (char_length(nombres) between 1 and 150),
  edad          int  not null check (edad between 3 and 99),
  tipo_doc      text not null check (tipo_doc in ('TI', 'RC', 'CC', 'CE', 'PPT', 'Pasaporte', 'Otro')),
  num_doc       text not null check (char_length(num_doc) between 1 and 30),
  ciudad        text not null check (char_length(ciudad) between 1 and 100),
  institucion   text not null check (char_length(institucion) between 1 and 200),
  grado         text check (char_length(grado) <= 30),
  area          text check (char_length(area) <= 100),
  cargo         text check (char_length(cargo) <= 100),
  acudiente     text check (char_length(acudiente) <= 150),
  tel_acudiente text check (char_length(tel_acudiente) <= 30),
  telefono      text check (char_length(telefono) <= 30),
  correo        text check (char_length(correo) <= 150),
  autorizacion  boolean not null check (autorizacion),
  constraint participants_documento_unico unique (tipo_doc, num_doc),
  constraint participants_menor_con_acudiente check (edad >= 18 or coalesce(acudiente, '') <> '')
);

-- ---------- Equipos Futbot (datos privados) ----------
create table if not exists public.teams (
  id          text primary key check (char_length(id) <= 40),
  created_at  timestamptz not null default now(),
  nombre      text not null check (char_length(nombre) between 1 and 100),
  robot       text,
  inst        text not null,
  ciudad      text not null,
  docente     text not null,
  integrantes text
);
create unique index if not exists teams_nombre_unico on public.teams (lower(nombre));

-- ---------- Cuadro del campeonato (público: solo nombres e instituciones) ----------
create table if not exists public.championship (
  id         int primary key check (id = 1),
  data       jsonb,
  updated_at timestamptz not null default now()
);
insert into public.championship (id, data) values (1, null) on conflict (id) do nothing;

-- ---------- Seguridad ----------
alter table public.admins       enable row level security;
alter table public.participants enable row level security;
alter table public.teams        enable row level security;
alter table public.championship enable row level security;

revoke all on public.admins, public.participants, public.teams, public.championship from anon, authenticated;

-- El público solo puede inscribirse (no leer) y ver el cuadro.
grant insert (rol, nombres, edad, tipo_doc, num_doc, ciudad, institucion, grado, area, cargo,
              acudiente, tel_acudiente, telefono, correo, autorizacion)
  on public.participants to anon, authenticated;
grant select, delete on public.participants to authenticated;
grant select, insert, delete on public.teams to authenticated;
grant select on public.championship to anon, authenticated;
grant insert, update on public.championship to authenticated;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

drop policy if exists "inscripcion publica" on public.participants;
create policy "inscripcion publica" on public.participants
  for insert to anon, authenticated with check (autorizacion);

drop policy if exists "admin lee participantes" on public.participants;
create policy "admin lee participantes" on public.participants
  for select to authenticated using (public.is_admin());

drop policy if exists "admin borra participantes" on public.participants;
create policy "admin borra participantes" on public.participants
  for delete to authenticated using (public.is_admin());

drop policy if exists "admin gestiona equipos" on public.teams;
create policy "admin gestiona equipos" on public.teams
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "cuadro publico" on public.championship;
create policy "cuadro publico" on public.championship
  for select to anon, authenticated using (true);

drop policy if exists "admin crea cuadro" on public.championship;
create policy "admin crea cuadro" on public.championship
  for insert to authenticated with check (public.is_admin());

drop policy if exists "admin actualiza cuadro" on public.championship;
create policy "admin actualiza cuadro" on public.championship
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- Dar permisos de organizador ----------
-- 1. Crear el usuario en Authentication > Users > Add user (con "Auto Confirm User").
-- 2. Cambiar el correo de abajo, quitar los guiones del inicio y ejecutar esas dos líneas.
-- insert into public.admins (user_id)
-- select id from auth.users where email = 'correo@ejemplo.com' on conflict do nothing;
