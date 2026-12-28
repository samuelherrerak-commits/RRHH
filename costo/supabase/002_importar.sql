-- ==========================================================
-- cl.importar: guarda un libro completo (lo que sale del Excel)
-- con la misma forma que devuelve cl.libro. Reemplaza los meses
-- que trae; los que no trae se quedan como estaban.
-- Solo admin y editor (cl.puede_editar).
-- ==========================================================
create function cl.importar(p_anio int, p_tipo text, p_datos jsonb) returns jsonb
  language plpgsql security definer set search_path to ''
as $$
declare
  lid bigint;
  m jsonb;
  n_personas int := 0;
  n_montos int := 0;
  cnt int;
begin
  if not cl.puede_editar() then
    raise exception 'Sin permiso para cargar libros de costo laboral';
  end if;
  if p_tipo not in ('presupuesto', 'real') then
    raise exception 'Tipo de libro no válido: %', p_tipo;
  end if;

  insert into cl.libros (anio, tipo, nombre)
  values (p_anio, p_tipo, coalesce(p_datos->>'nombre', initcap(p_tipo) || ' ' || p_anio))
  on conflict (anio, tipo) do update set nombre = coalesce(p_datos->>'nombre', cl.libros.nombre)
  returning id into lid;
  if (select cerrado from cl.libros where id = lid) then
    raise exception 'El libro % % está cerrado', p_tipo, p_anio;
  end if;

  -- Parámetros y conceptos: se reemplazan si vienen
  if p_datos ? 'parametros' then
    delete from cl.parametros where libro_id = lid;
    insert into cl.parametros (libro_id, clave, valor)
    select lid, k, v from jsonb_each_text(p_datos->'parametros') as x(k, v) where v is not null and v <> '';
  end if;
  if p_datos ? 'conceptos' then
    delete from cl.conceptos where libro_id = lid;
    insert into cl.conceptos (libro_id, clave, salarial, porcentaje, base)
    select lid, c->>'clave', (c->>'salarial')::boolean, (c->>'porcentaje')::numeric, nullif(c->>'base', '')
    from jsonb_array_elements(p_datos->'conceptos') c;
  end if;
  if p_datos ? 'globales' then
    delete from cl.montos_globales where libro_id = lid;
    insert into cl.montos_globales (libro_id, clave, empresa, nombre, nota, montos)
    select lid, g->>'clave', coalesce(nullif(g->>'empresa', ''), 'GRUPO'), coalesce(nullif(g->>'nombre', ''), g->>'clave'), g->>'nota',
           array(select coalesce(nullif(v, '')::numeric, 0) from jsonb_array_elements_text(g->'montos') v)
    from jsonb_array_elements(p_datos->'globales') g;
  end if;

  -- Colaboradores: datos fijos, del último mes que traiga a cada persona
  insert into cl.colaboradores as co (cedula, codigo, nombre, sexo, fecha_nacimiento, fecha_ingreso, actualizado, actualizado_por)
  select distinct on (p->>'cedula') p->>'cedula', nullif(p->>'codigo', ''), p->>'nombre',
         case when upper(left(p->>'sexo', 1)) in ('F', 'M') then upper(left(p->>'sexo', 1)) end,
         nullif(p->>'fechaNacimiento', '')::date, nullif(p->>'fechaIngreso', '')::date, now(), auth.uid()
  from jsonb_array_elements(p_datos->'meses') mm, jsonb_array_elements(mm->'entradas') ee, lateral (select ee->'persona' as p) x
  where coalesce(p->>'cedula', '') <> ''
  order by p->>'cedula', (mm->>'numero')::int desc
  on conflict (cedula) do update set codigo = coalesce(excluded.codigo, co.codigo), nombre = excluded.nombre,
    sexo = coalesce(excluded.sexo, co.sexo), fecha_nacimiento = coalesce(excluded.fecha_nacimiento, co.fecha_nacimiento),
    fecha_ingreso = coalesce(excluded.fecha_ingreso, co.fecha_ingreso), actualizado = now(), actualizado_por = auth.uid();

  -- Meses: cada mes que viene se reemplaza completo (plantilla y montos caen en cascada)
  for m in select * from jsonb_array_elements(p_datos->'meses') loop
    delete from cl.meses where libro_id = lid and numero = (m->>'numero')::int;
    insert into cl.meses (libro_id, numero, corte, tasa)
    values (lid, (m->>'numero')::int, (m->>'corte')::date, coalesce(nullif(m->>'tasa', '')::numeric, 0));

    insert into cl.plantilla (libro_id, numero, cedula, empresa, localidad, direccion, gerencia, cargo, nivel)
    select lid, (m->>'numero')::int, x->'persona'->>'cedula', coalesce(nullif(x->'persona'->>'empresa', ''), 'Sin empresa'),
           nullif(x->'persona'->>'localidad', ''), nullif(x->'persona'->>'direccion', ''), nullif(x->'persona'->>'gerencia', ''),
           nullif(x->'persona'->>'cargo', ''), nullif(x->'persona'->>'nivel', '')
    from jsonb_array_elements(m->'entradas') x
    where coalesce(x->'persona'->>'cedula', '') <> '';
    get diagnostics cnt = row_count;
    n_personas := greatest(n_personas, cnt);

    insert into cl.montos (libro_id, numero, cedula, concepto, monto)
    select lid, (m->>'numero')::int, x->'persona'->>'cedula', k, v::numeric
    from jsonb_array_elements(m->'entradas') x, jsonb_each_text(x->'montos') as y(k, v)
    where coalesce(x->'persona'->>'cedula', '') <> '' and v is not null and v <> '' and v::numeric <> 0;
    get diagnostics cnt = row_count;
    n_montos := n_montos + cnt;
  end loop;

  -- Hijos (lista común a todos los libros): se reemplaza si viene
  if p_datos ? 'hijos' then
    delete from cl.hijos where true;   -- «where true»: la extensión safeupdate no deja borrar sin where
    insert into cl.hijos (cedula, nombre, fecha_nacimiento, utiles, juguete, nota)
    select (select c.cedula from cl.colaboradores c where c.cedula = nullif(h->>'cedula', '')),
           coalesce(nullif(h->>'nombre', ''), '(sin nombre)'), nullif(h->>'fechaNacimiento', '')::date,
           coalesce((h->>'utiles')::boolean, false), coalesce((h->>'juguete')::boolean, false), nullif(h->>'nota', '')
    from jsonb_array_elements(p_datos->'hijos') h;
  end if;

  return jsonb_build_object('libro', lid, 'meses', jsonb_array_length(p_datos->'meses'), 'personas', n_personas, 'montos', n_montos);
end $$;
revoke execute on function cl.importar(int, text, jsonb) from anon, public;
grant execute on function cl.importar(int, text, jsonb) to authenticated;
