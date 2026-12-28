-- ==========================================================
-- Costo laboral (CL) en el Supabase de ProseinHub.
-- Esquema propio «cl», aparte de public (despachos) y mpc (obras).
-- Solo se guardan los datos que se cargan; todo lo calculado
-- (edad, antigüedad, alícuotas, aportes, liquidación, totales)
-- lo calcula el motor (core/costo.js) al leer.
-- ==========================================================

create schema if not exists cl;
grant usage on schema cl to authenticated, service_role;

-- ---------- Acceso: quién ve y quién edita ----------
create type cl.rol as enum ('admin', 'editor', 'lector');

create table cl.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null,
  rol cl.rol not null default 'lector',
  activo boolean not null default true,
  creado timestamptz not null default now()
);
comment on table cl.perfiles is 'Usuarios del hub que pueden abrir el costo laboral. Sin fila aquí, no se ve nada.';

create function cl.mi_rol() returns cl.rol
  language sql stable security definer set search_path to ''
as $$ select rol from cl.perfiles where id = auth.uid() and activo $$;

create function cl.puede_ver() returns boolean
  language sql stable security definer set search_path to ''
as $$ select cl.mi_rol() is not null $$;

create function cl.puede_editar() returns boolean
  language sql stable security definer set search_path to ''
as $$ select coalesce(cl.mi_rol() in ('admin', 'editor'), false) $$;

create function cl.es_admin() returns boolean
  language sql stable security definer set search_path to ''
as $$ select coalesce(cl.mi_rol() = 'admin', false) $$;

-- ---------- Colaboradores (datos fijos de la persona) ----------
create table cl.colaboradores (
  cedula text primary key,                 -- V12345678 / E81234567
  codigo text unique,                      -- GP-0001, del más antiguo al más reciente
  nombre text not null,
  sexo text check (sexo in ('F', 'M')),
  fecha_nacimiento date,
  fecha_ingreso date,
  actualizado timestamptz not null default now(),
  actualizado_por uuid default auth.uid()
);

create table cl.hijos (
  id bigint generated always as identity primary key,
  cedula text references cl.colaboradores (cedula) on update cascade on delete set null,
  nombre text not null,
  fecha_nacimiento date,
  utiles boolean not null default false,
  juguete boolean not null default false,
  nota text
);
create index on cl.hijos (cedula);

-- ---------- Libros: un presupuesto y un real por año ----------
create table cl.libros (
  id bigint generated always as identity primary key,
  anio int not null check (anio between 2020 and 2100),
  tipo text not null check (tipo in ('presupuesto', 'real')),
  nombre text not null,
  cerrado boolean not null default false,  -- cerrado = ya no se edita
  creado timestamptz not null default now(),
  creado_por uuid default auth.uid(),
  unique (anio, tipo)
);

-- PARAMETROS del libro (días, precios, meses de pago…) clave → valor
create table cl.parametros (
  libro_id bigint not null references cl.libros (id) on delete cascade,
  clave text not null,
  valor text not null,
  primary key (libro_id, clave)
);

-- CONCEPTOS: SI/NO salarial, y % y base de cada aporte de ley
create table cl.conceptos (
  libro_id bigint not null references cl.libros (id) on delete cascade,
  clave text not null,
  salarial boolean,
  porcentaje numeric,          -- solo aportes (IVSS, INCES…)
  base text,                   -- SALARIAL, REMUNERACION o un monto fijo en $ (Pensiones: 240)
  primary key (libro_id, clave)
);

-- Un mes del libro: fecha de corte y tasa
create table cl.meses (
  libro_id bigint not null references cl.libros (id) on delete cascade,
  numero int not null check (numero between 1 and 12),
  corte date not null,
  tasa numeric not null default 0,
  primary key (libro_id, numero)
);

-- Cómo está la persona ese mes (puede cambiar de cargo, sede o nivel)
create table cl.plantilla (
  libro_id bigint not null,
  numero int not null,
  cedula text not null references cl.colaboradores (cedula) on update cascade,
  empresa text not null,
  localidad text,
  direccion text,
  gerencia text,
  cargo text,
  nivel text,
  primary key (libro_id, numero, cedula),
  foreign key (libro_id, numero) references cl.meses (libro_id, numero) on delete cascade
);
create index on cl.plantilla (cedula);

-- Montos que se cargan, uno por concepto (solo los distintos de cero). Claves de entrada del motor:
-- salarioBs, cestaticket, bonoEspecial, comisionesBsBs, comisionesUsd, jornadaBs, bonificacionTrimestral, polizaSaludGerentes…
create table cl.montos (
  libro_id bigint not null,
  numero int not null,
  cedula text not null,
  concepto text not null,
  monto numeric not null,
  actualizado timestamptz not null default now(),
  actualizado_por uuid default auth.uid(),
  primary key (libro_id, numero, cedula, concepto),
  foreign key (libro_id, numero, cedula) references cl.plantilla (libro_id, numero, cedula) on delete cascade
);

-- Montos globales del presupuesto: totales por concepto y empresa (GRUPO = todo el grupo), no por persona
create table cl.montos_globales (
  libro_id bigint not null references cl.libros (id) on delete cascade,
  clave text not null,
  empresa text not null default 'GRUPO',
  nombre text not null,
  nota text,
  montos numeric[] not null default array_fill(0::numeric, array[12]) check (cardinality(montos) = 12),
  primary key (libro_id, clave, empresa)
);

-- Bandas salariales por nivel del cargo
create table cl.bandas (
  nivel text not null,
  medida text not null default 'remuneracionEmpleado',
  minimo numeric not null,
  maximo numeric not null check (maximo >= minimo),
  origen text not null default 'sugerida' check (origen in ('sugerida', 'manual')),
  vigente_desde date not null default current_date,
  actualizado timestamptz not null default now(),
  actualizado_por uuid default auth.uid(),
  primary key (nivel, medida, vigente_desde)
);

-- ---------- Seguridad: nadie sin perfil CL ve sueldos ----------
do $$
declare t text;
begin
  foreach t in array array['colaboradores', 'hijos', 'libros', 'parametros', 'conceptos', 'meses', 'plantilla', 'montos', 'montos_globales', 'bandas'] loop
    execute format('alter table cl.%I enable row level security', t);
    execute format('create policy %I on cl.%I for select to authenticated using ((select cl.puede_ver()))', t || '_ver', t);
    execute format('create policy %I on cl.%I for insert to authenticated with check ((select cl.puede_editar()))', t || '_crear', t);
    execute format('create policy %I on cl.%I for update to authenticated using ((select cl.puede_editar())) with check ((select cl.puede_editar()))', t || '_editar', t);
    execute format('create policy %I on cl.%I for delete to authenticated using ((select cl.es_admin()))', t || '_borrar', t);
    execute format('grant select, insert, update, delete on cl.%I to authenticated', t);
  end loop;
end $$;

alter table cl.perfiles enable row level security;
create policy perfiles_ver on cl.perfiles for select to authenticated using (id = (select auth.uid()) or (select cl.es_admin()));
create policy perfiles_admin on cl.perfiles for all to authenticated using ((select cl.es_admin())) with check ((select cl.es_admin()));
grant select, insert, update, delete on cl.perfiles to authenticated;
grant all on all tables in schema cl to service_role;

-- Un libro cerrado no se cambia
create function cl.tg_libro_abierto() returns trigger
  language plpgsql security definer set search_path to ''
as $$
declare lid bigint;
begin
  if tg_op = 'DELETE' then lid := old.libro_id; else lid := new.libro_id; end if;
  if exists (select 1 from cl.libros where id = lid and cerrado) then
    raise exception 'El libro % está cerrado', lid;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['parametros', 'conceptos', 'meses', 'plantilla', 'montos', 'montos_globales'] loop
    execute format('create trigger libro_abierto before insert or update or delete on cl.%I for each row execute function cl.tg_libro_abierto()', t);
  end loop;
end $$;

-- ---------- Lectura en una sola llamada ----------
-- Devuelve el libro con la misma forma que lee el tablero (lo mismo que sale del Excel).
create function cl.libro(p_anio int, p_tipo text) returns jsonb
  language sql stable security invoker set search_path to ''
as $$
  with l as (select * from cl.libros where anio = p_anio and tipo = p_tipo)
  select jsonb_build_object(
    'libro', (select to_jsonb(l) from l),
    'parametros', coalesce((select jsonb_object_agg(p.clave, p.valor) from cl.parametros p join l on l.id = p.libro_id), '{}'),
    'conceptos', coalesce((select jsonb_agg(jsonb_build_object('clave', c.clave, 'salarial', c.salarial, 'porcentaje', c.porcentaje, 'base', c.base))
                           from cl.conceptos c join l on l.id = c.libro_id), '[]'),
    'hijos', coalesce((select jsonb_agg(jsonb_build_object('cedula', h.cedula, 'utiles', h.utiles, 'juguete', h.juguete)) from cl.hijos h where h.cedula is not null), '[]'),
    'globales', coalesce((select jsonb_agg(jsonb_build_object('clave', g.clave, 'nombre', g.nombre, 'empresa', g.empresa, 'nota', g.nota, 'montos', g.montos))
                          from cl.montos_globales g join l on l.id = g.libro_id), '[]'),
    'meses', coalesce((select jsonb_agg(jsonb_build_object('numero', m.numero, 'corte', m.corte, 'tasa', m.tasa,
        'entradas', coalesce((select jsonb_agg(jsonb_build_object(
            'persona', jsonb_build_object('cedula', pl.cedula, 'codigo', co.codigo, 'nombre', co.nombre, 'sexo', co.sexo,
                       'fechaNacimiento', co.fecha_nacimiento, 'fechaIngreso', co.fecha_ingreso, 'empresa', pl.empresa,
                       'localidad', pl.localidad, 'direccion', pl.direccion, 'gerencia', pl.gerencia, 'cargo', pl.cargo, 'nivel', pl.nivel),
            'montos', coalesce((select jsonb_object_agg(mo.concepto, mo.monto) from cl.montos mo
                                where mo.libro_id = pl.libro_id and mo.numero = pl.numero and mo.cedula = pl.cedula), '{}'))
            order by co.codigo)
          from cl.plantilla pl join cl.colaboradores co on co.cedula = pl.cedula
          where pl.libro_id = m.libro_id and pl.numero = m.numero), '[]'))
        order by m.numero)
      from cl.meses m join l on l.id = m.libro_id), '[]'))
  where exists (select 1 from l)
$$;
grant execute on function cl.libro(int, text) to authenticated;
revoke execute on function cl.libro(int, text) from anon, public;
revoke execute on all functions in schema cl from anon, public;
grant execute on function cl.mi_rol(), cl.puede_ver(), cl.puede_editar(), cl.es_admin() to authenticated;
