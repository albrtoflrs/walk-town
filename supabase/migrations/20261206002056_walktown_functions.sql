-- Funciones del multijugador. Todas comprueban quién llama (auth.uid()).

create function public.my_burgo_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.burgos where owner = (select auth.uid());
$$;

-- Burgos públicos de otros jugadores (sin su partida completa)
create function public.list_neighbors(p_limit int default 12)
returns table (id uuid, name text, biome text, place text, salon_level int, population int, has_market boolean, ruler text, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.id, b.name, b.biome, b.place, b.salon_level, b.population, b.has_market,
         coalesce(p.display_name, 'Burgomaestre'), b.updated_at
  from public.burgos b
  left join public.profiles p on p.id = b.owner
  where b.is_public
    and b.owner <> (select auth.uid())
    and b.updated_at > now() - interval '60 days'
  order by random()
  limit least(greatest(coalesce(p_limit, 12), 1), 30);
$$;

-- Un duende parte de viaje hacia otro burgo llevando mercancía para su mercado
create function public.send_visit(p_to uuid, p_goblin jsonb, p_cargo jsonb, p_note text default null, p_seconds int default 120)
returns table (id uuid, arrives_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_from uuid := public.my_burgo_id();
  v_cargo jsonb := '{}'::jsonb;
  v_total int := 0;
  v_k text;
  v_n int;
  v_goblin jsonb;
begin
  if v_from is null then raise exception 'no_burgo' using errcode = 'P0001'; end if;
  if p_to = v_from or not exists (select 1 from public.burgos b where b.id = p_to and b.is_public) then
    raise exception 'bad_target' using errcode = 'P0001';
  end if;
  if (select count(*) from public.visits v where v.from_burgo = v_from and v.status = 'travelling') >= 4 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  foreach v_k in array array['madera', 'piedra', 'comida', 'cristal'] loop
    v_n := least(greatest(coalesce((p_cargo ->> v_k)::numeric, 0)::int, 0), 50);
    if v_n > 0 then
      v_cargo := v_cargo || jsonb_build_object(v_k, v_n);
      v_total := v_total + v_n;
    end if;
  end loop;
  if v_total > 80 then raise exception 'too_heavy' using errcode = 'P0001'; end if;
  -- Solo la apariencia del duende viaja (nada de su estado interno)
  v_goblin := jsonb_strip_nulls(jsonb_build_object(
    'name', left(p_goblin ->> 'name', 40),
    'styleId', left(p_goblin ->> 'styleId', 30),
    'species', left(p_goblin ->> 'species', 30),
    'skin', p_goblin -> 'skin',
    'outfit', p_goblin -> 'outfit',
    'colors', p_goblin -> 'colors',
    'scale', p_goblin -> 'scale',
    'personality', left(p_goblin ->> 'personality', 20)
  ));
  return query
    insert into public.visits as v (from_burgo, to_burgo, goblin, cargo, guest_note, arrives_at)
    values (v_from, p_to, v_goblin, v_cargo, left(nullif(trim(p_note), ''), 140),
            now() + make_interval(secs => least(greatest(coalesce(p_seconds, 120), 60), 900)))
    returning v.id, v.arrives_at;
end;
$$;

-- El dueño del viajero recoge el resultado cuando el duende ha llegado.
-- Si el burgo destino tiene mercado, la mercancía se vende (mejor precio que en casa)
-- y el anfitrión gana una tasa del 10 %. Si no, la mercancía vuelve y trae un pequeño regalo.
create function public.collect_visit(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_from uuid := public.my_burgo_id();
  v public.visits%rowtype;
  t public.burgos%rowtype;
  v_value numeric := 0;
  v_pay int;
  v_fee int := 0;
  v_outcome text;
begin
  select * into v from public.visits where public.visits.id = p_id and from_burgo = v_from for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  select * into t from public.burgos where public.burgos.id = v.to_burgo;
  if v.status = 'travelling' then
    if now() < v.arrives_at then
      return jsonb_build_object('status', 'travelling', 'arrives_at', v.arrives_at);
    end if;
    v_value := coalesce((v.cargo ->> 'madera')::numeric, 0) * 0.5
             + coalesce((v.cargo ->> 'piedra')::numeric, 0) * 0.6
             + coalesce((v.cargo ->> 'comida')::numeric, 0) * 0.4
             + coalesce((v.cargo ->> 'cristal')::numeric, 0) * 4;
    if t.has_market and v_value > 0 then
      v_outcome := 'sold';
      v_pay := ceil(v_value * 1.25)::int + 2;
      v_fee := greatest(1, ceil(v_pay * 0.1)::int);
    else
      v_outcome := 'returned';
      v_pay := 3;
    end if;
    update public.visits set status = 'collected', outcome = v_outcome, payment = v_pay, host_fee = v_fee, resolved_at = now()
      where public.visits.id = v.id
      returning * into v;
  end if;
  return jsonb_build_object(
    'status', v.status, 'outcome', v.outcome, 'payment', v.payment, 'cargo', v.cargo,
    'burgo', t.name, 'biome', t.biome,
    'ruler', (select display_name from public.profiles where public.profiles.id = t.owner)
  );
end;
$$;

-- El anfitrión cobra las tasas de su mercado por las ventas de los visitantes
create function public.claim_market_fees()
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.my_burgo_id();
  v_oro int;
  v_n int;
begin
  if v_me is null then return jsonb_build_object('oro', 0, 'visits', 0); end if;
  with c as (
    update public.visits set host_fee_claimed = true
    where to_burgo = v_me and outcome = 'sold' and host_fee_claimed = false
    returning host_fee
  ) select coalesce(sum(host_fee), 0)::int, count(*)::int into v_oro, v_n from c;
  return jsonb_build_object('oro', v_oro, 'visits', v_n);
end;
$$;

-- Duendes de otros jugadores que han llegado (o están por llegar) a mi burgo
create function public.recent_visitors(p_hours int default 24)
returns table (id uuid, goblin jsonb, guest_note text, from_name text, from_ruler text, cargo jsonb, outcome text, arrives_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select v.id, v.goblin, v.guest_note, b.name, coalesce(p.display_name, 'Burgomaestre'), v.cargo, v.outcome, v.arrives_at
  from public.visits v
  join public.burgos b on b.id = v.from_burgo
  left join public.profiles p on p.id = b.owner
  where v.to_burgo = public.my_burgo_id()
    and v.arrives_at > now() - make_interval(hours => least(greatest(coalesce(p_hours, 24), 1), 168))
    and v.arrives_at < now() + interval '15 minutes'
  order by v.arrives_at desc
  limit 40;
$$;

-- Ver un burgo público (para la futura visita en modo lectura)
create function public.get_public_burgo(p_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', b.id, 'name', b.name, 'biome', b.biome, 'place', b.place, 'save', b.save,
                            'ruler', coalesce(p.display_name, 'Burgomaestre'))
  from public.burgos b left join public.profiles p on p.id = b.owner
  where b.id = p_id and (b.is_public or b.owner = (select auth.uid()));
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.my_burgo_id()', 'public.list_neighbors(int)', 'public.send_visit(uuid, jsonb, jsonb, text, int)',
    'public.collect_visit(uuid)', 'public.claim_market_fees()', 'public.recent_visitors(int)', 'public.get_public_burgo(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
