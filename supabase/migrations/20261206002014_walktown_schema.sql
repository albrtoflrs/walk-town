-- Walk-town: multijugador asíncrono (burgos en la nube y visitas de duendes)

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Burgomaestre' check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now()
);

create table public.burgos (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null unique references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  biome text not null check (char_length(biome) <= 20),
  place text not null default 'wall' check (place in ('wall', 'floor', 'maqueta')),
  salon_level int not null default 1 check (salon_level between 1 and 10),
  population int not null default 0 check (population between 0 and 500),
  has_market boolean not null default false,
  save jsonb not null,
  is_public boolean not null default true,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint save_size check (pg_column_size(save) < 200000)
);
create index burgos_public_recent on public.burgos (is_public, updated_at desc);

create table public.visits (
  id uuid primary key default gen_random_uuid(),
  from_burgo uuid not null references public.burgos(id) on delete cascade,
  to_burgo uuid not null references public.burgos(id) on delete cascade,
  goblin jsonb not null check (pg_column_size(goblin) < 4000),
  cargo jsonb not null default '{}'::jsonb,
  guest_note text check (char_length(guest_note) <= 140),
  status text not null default 'travelling' check (status in ('travelling', 'collected')),
  outcome text check (outcome in ('sold', 'returned')),
  payment int not null default 0,
  host_fee int not null default 0,
  host_fee_claimed boolean not null default false,
  created_at timestamptz not null default now(),
  arrives_at timestamptz not null,
  resolved_at timestamptz,
  constraint not_self check (from_burgo <> to_burgo)
);
create index visits_to_recent on public.visits (to_burgo, arrives_at desc);
create index visits_from_status on public.visits (from_burgo, status);
create index visits_fees on public.visits (to_burgo) where outcome = 'sold' and host_fee_claimed = false;

-- RLS: cada quien solo ve y toca lo suyo. Las visitas solo se manejan con funciones (sin acceso directo).
alter table public.profiles enable row level security;
alter table public.burgos enable row level security;
alter table public.visits enable row level security;

create policy "perfil propio: leer" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "perfil propio: crear" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "perfil propio: editar" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "burgo propio: leer" on public.burgos for select to authenticated using ((select auth.uid()) = owner);
create policy "burgo propio: crear" on public.burgos for insert to authenticated with check ((select auth.uid()) = owner);
create policy "burgo propio: editar" on public.burgos for update to authenticated using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner);
create policy "burgo propio: borrar" on public.burgos for delete to authenticated using ((select auth.uid()) = owner);

-- Perfil automático al registrarse
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- updated_at automático
create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger burgos_touch before update on public.burgos
  for each row execute function public.touch_updated_at();
