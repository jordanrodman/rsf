-- Calificación de jurados. Ejecutar DESPUÉS de schema.sql, en Supabase > SQL Editor.
-- Solo agrega cosas nuevas. Se puede ejecutar más de una vez.

create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  municipio   text not null check (municipio in ('Istmina', 'Belén de Bajirá')),
  categoria   text not null check (categoria in ('Pensamiento computacional (PSeInt)', 'Desarrollo web (Industrias 4.0)', 'STEM (Robótica o electrónica)')),
  nombre      text not null check (char_length(nombre) between 1 and 150),
  integrantes text check (char_length(integrantes) <= 500),
  unique (municipio, nombre)
);

create table if not exists public.jurors (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  nombre     text not null check (char_length(nombre) between 1 and 150),
  codigo     text not null unique check (codigo ~ '^[A-Z0-9]{6,12}$'),
  municipio  text,   -- vacío = todos
  categoria  text,   -- vacío = todas
  activo     boolean not null default true
);

create table if not exists public.scores (
  juror_id       uuid not null references public.jurors (id) on delete cascade,
  project_id     uuid not null references public.projects (id) on delete cascade,
  problema       int not null check (problema between 1 and 5),
  funcionamiento int not null check (funcionamiento between 1 and 5),
  innovacion     int not null check (innovacion between 1 and 5),
  claridad       int not null check (claridad between 1 and 5),
  observaciones  text check (char_length(observaciones) <= 1000),
  updated_at     timestamptz not null default now(),
  primary key (juror_id, project_id)
);

create table if not exists public.jury_settings (
  id      int primary key check (id = 1),
  abierta boolean not null default true
);
insert into public.jury_settings (id, abierta) values (1, true) on conflict (id) do nothing;

-- ---------- Seguridad: las tablas solo las ven los organizadores ----------
alter table public.projects      enable row level security;
alter table public.jurors        enable row level security;
alter table public.scores        enable row level security;
alter table public.jury_settings enable row level security;

revoke all on public.projects, public.jurors, public.scores, public.jury_settings from anon, authenticated;
grant select, insert, update, delete on public.projects, public.jurors to authenticated;
grant select on public.scores to authenticated;
grant select, update on public.jury_settings to authenticated;

drop policy if exists "admin proyectos" on public.projects;
create policy "admin proyectos" on public.projects for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin jurados" on public.jurors;
create policy "admin jurados" on public.jurors for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin ve notas" on public.scores;
create policy "admin ve notas" on public.scores for select to authenticated using (public.is_admin());
drop policy if exists "admin ajustes jurado" on public.jury_settings;
create policy "admin ajustes jurado" on public.jury_settings for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- Acceso del jurado con su clave (sin acceso directo a las tablas) ----------
create or replace function public.jury_session(p_code text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare j public.jurors;
begin
  select * into j from public.jurors where codigo = upper(btrim(p_code)) and activo;
  if not found then return null; end if;
  return jsonb_build_object(
    'nombre', j.nombre,
    'abierta', coalesce((select abierta from public.jury_settings where id = 1), false),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nombre', p.nombre, 'municipio', p.municipio, 'categoria', p.categoria, 'integrantes', p.integrantes,
        'score', case when s.juror_id is null then null else jsonb_build_object(
          'problema', s.problema, 'funcionamiento', s.funcionamiento, 'innovacion', s.innovacion,
          'claridad', s.claridad, 'observaciones', s.observaciones) end
      ) order by p.municipio, p.categoria, p.nombre)
      from public.projects p
      left join public.scores s on s.project_id = p.id and s.juror_id = j.id
      where (j.municipio is null or p.municipio = j.municipio)
        and (j.categoria is null or p.categoria = j.categoria)
    ), '[]'::jsonb));
end $$;

create or replace function public.jury_save(p_code text, p_project uuid, p_problema int, p_funcionamiento int,
                                            p_innovacion int, p_claridad int, p_obs text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare j public.jurors;
begin
  select * into j from public.jurors where codigo = upper(btrim(p_code)) and activo;
  if not found then raise exception 'codigo_invalido'; end if;
  if not coalesce((select abierta from public.jury_settings where id = 1), false) then
    raise exception 'evaluacion_cerrada';
  end if;
  if not exists (select 1 from public.projects p where p.id = p_project
                 and (j.municipio is null or p.municipio = j.municipio)
                 and (j.categoria is null or p.categoria = j.categoria)) then
    raise exception 'proyecto_no_asignado';
  end if;
  insert into public.scores (juror_id, project_id, problema, funcionamiento, innovacion, claridad, observaciones)
  values (j.id, p_project, p_problema, p_funcionamiento, p_innovacion, p_claridad, left(p_obs, 1000))
  on conflict (juror_id, project_id) do update set
    problema = excluded.problema, funcionamiento = excluded.funcionamiento, innovacion = excluded.innovacion,
    claridad = excluded.claridad, observaciones = excluded.observaciones, updated_at = now();
end $$;

revoke all on function public.jury_session(text) from public;
revoke all on function public.jury_save(text, uuid, int, int, int, int, text) from public;
grant execute on function public.jury_session(text) to anon, authenticated;
grant execute on function public.jury_save(text, uuid, int, int, int, int, text) to anon, authenticated;

-- ---------- Proyectos de la feria (categoría propuesta: revisar en la pestaña Evaluación) ----------
insert into public.projects (municipio, categoria, nombre)
select m, case c when 'S' then 'STEM (Robótica o electrónica)'
                 when 'W' then 'Desarrollo web (Industrias 4.0)'
                 else 'Pensamiento computacional (PSeInt)' end, n
from (values
  ('Istmina', 'S', 'Monitoreo de temperatura y humedad en el colegio'),
  ('Istmina', 'S', 'Monitoreo de niveles del río San Juan (GUARDIAN)'),
  ('Istmina', 'S', 'ECOCENTRO ISTMINA'),
  ('Istmina', 'W', 'TamayoDEV System'),
  ('Istmina', 'S', 'Sistema de desvío automático de primeras aguas'),
  ('Istmina', 'S', 'Pluviómetro digital autónomo de balancín'),
  ('Istmina', 'S', 'Plotter CNC'),
  ('Istmina', 'W', 'Organización de turnos'),
  ('Istmina', 'P', 'Calculadora de tela para confección - PSEINT'),
  ('Istmina', 'S', 'SIRA'),
  ('Belén de Bajirá', 'S', 'Detector de inundaciones'),
  ('Belén de Bajirá', 'S', 'Sistema de monitoreo agrícola'),
  ('Belén de Bajirá', 'S', 'Recycling interactively'),
  ('Belén de Bajirá', 'P', 'ComuniTech'),
  ('Belén de Bajirá', 'S', 'Gasguardian'),
  ('Belén de Bajirá', 'S', 'VISUAL-SOOM'),
  ('Belén de Bajirá', 'S', 'Dispensador de pastillas automático con tiempo'),
  ('Belén de Bajirá', 'W', 'Nuestro espacio tranquilo'),
  ('Belén de Bajirá', 'W', 'Work corporation'),
  ('Belén de Bajirá', 'W', 'EduBelen')
) as v(m, c, n)
on conflict (municipio, nombre) do nothing;
