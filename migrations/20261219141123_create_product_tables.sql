-- Milestone 1: the six tables from SPEC.md section 4.
-- Every table has an owner, row level security and one owner-only policy per operation.
-- Child rows reference their parent by (parent id, owner_id), so a child can only point at a
-- parent with the same owner, and deleting a parent deletes its children.
-- Firmware bytes are never stored: a release keeps only the image's name, SHA-256 and size.

create table public.products (
  id         bigint generated always as identity primary key,
  owner_id   text not null default auth.uid() references auth."user"(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 120),
  category   text check (char_length(category) <= 60),
  created_at timestamptz not null default now(),
  unique (id, owner_id),
  unique (owner_id, name)
);

create table public.releases (
  id                 bigint generated always as identity primary key,
  owner_id           text not null default auth.uid() references auth."user"(id) on delete cascade,
  product_id         bigint not null,
  version            text not null check (char_length(version) between 1 and 60),
  released_on        date,
  units_sold         bigint check (units_sold >= 0),
  image_name         text check (char_length(image_name) <= 255),
  image_sha256       text check (image_sha256 ~ '^[0-9a-f]{64}$'),
  image_size         bigint check (image_size > 0),
  scanned_at         timestamptz,
  scanner_version    text check (char_length(scanner_version) <= 20),
  tracked_components text[] check (cardinality(tracked_components) <= 200),
  created_at         timestamptz not null default now(),
  unique (id, owner_id),
  unique (product_id, version),
  foreign key (product_id, owner_id) references public.products (id, owner_id) on delete cascade,
  -- A scan is all or nothing: either every scan field is set or none is.
  check (num_nulls(image_sha256, image_size, scanned_at, scanner_version, tracked_components) in (0, 5))
);

create table public.components (
  id         bigint generated always as identity primary key,
  owner_id   text not null default auth.uid() references auth."user"(id) on delete cascade,
  release_id bigint not null,
  name       text not null check (char_length(name) between 1 and 60),
  version    text not null check (char_length(version) between 1 and 60),
  file_path  text not null check (char_length(file_path) <= 1024),
  evidence   text not null check (char_length(evidence) <= 300),
  created_at timestamptz not null default now(),
  unique (release_id, name),
  foreign key (release_id, owner_id) references public.releases (id, owner_id) on delete cascade
);

create table public.manual_advisories (
  id          bigint generated always as identity primary key,
  owner_id    text not null default auth.uid() references auth."user"(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  component   text not null check (char_length(component) between 1 and 60),
  range_start text check (char_length(range_start) <= 60),
  range_end   text check (char_length(range_end) <= 60),
  fixed_in    text check (char_length(fixed_in) <= 60),
  source_url  text check (source_url ~ '^https?://' and char_length(source_url) <= 2048),
  received_on date,
  created_at  timestamptz not null default now(),
  unique (id, owner_id)
);

-- An advisory is either a CVE from data/advisories.json or one of the user's manual advisories.
create table public.decisions (
  id                 bigint generated always as identity primary key,
  owner_id           text not null default auth.uid() references auth."user"(id) on delete cascade,
  release_id         bigint not null,
  cve_id             text check (cve_id ~ '^CVE-[0-9]{4}-[0-9]{4,}$'),
  manual_advisory_id bigint,
  result             text not null check (result in ('in_range', 'outside_range', 'not_seen', 'cannot_tell')),
  decision           text not null check (char_length(decision) between 1 and 60),
  reason             text not null check (char_length(reason) between 1 and 2000),
  decided_at         timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  check (num_nonnulls(cve_id, manual_advisory_id) = 1),
  foreign key (release_id, owner_id) references public.releases (id, owner_id) on delete cascade,
  foreign key (manual_advisory_id, owner_id) references public.manual_advisories (id, owner_id) on delete cascade
);

create table public.incidents (
  id                   bigint generated always as identity primary key,
  owner_id             text not null default auth.uid() references auth."user"(id) on delete cascade,
  cve_id               text check (cve_id ~ '^CVE-[0-9]{4}-[0-9]{4,}$'),
  manual_advisory_id   bigint,
  aware_at             timestamptz not null default now(),
  warning_sent_at      timestamptz,
  notification_sent_at timestamptz,
  closed_at            timestamptz,
  notes                text check (char_length(notes) <= 5000),
  created_at           timestamptz not null default now(),
  check (num_nonnulls(cve_id, manual_advisory_id) = 1),
  foreign key (manual_advisory_id, owner_id) references public.manual_advisories (id, owner_id) on delete cascade
);

create index releases_product_id_idx on public.releases (product_id, owner_id);
create index components_release_id_idx on public.components (release_id, owner_id);
create index decisions_release_id_idx on public.decisions (release_id, owner_id);
create index decisions_manual_advisory_id_idx on public.decisions (manual_advisory_id, owner_id);
create index incidents_manual_advisory_id_idx on public.incidents (manual_advisory_id, owner_id);

-- products
create index products_owner_id_idx on public.products (owner_id);
alter table public.products enable row level security;
create policy "products_select_own" on public.products for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "products_insert_own" on public.products for insert
  to authenticated with check ((select auth.uid()) = owner_id);
create policy "products_update_own" on public.products for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "products_delete_own" on public.products for delete
  to authenticated using ((select auth.uid()) = owner_id);
grant select, insert, update, delete on public.products to authenticated;

-- releases
create index releases_owner_id_idx on public.releases (owner_id);
alter table public.releases enable row level security;
create policy "releases_select_own" on public.releases for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "releases_insert_own" on public.releases for insert
  to authenticated with check ((select auth.uid()) = owner_id);
create policy "releases_update_own" on public.releases for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "releases_delete_own" on public.releases for delete
  to authenticated using ((select auth.uid()) = owner_id);
grant select, insert, update, delete on public.releases to authenticated;

-- components
create index components_owner_id_idx on public.components (owner_id);
alter table public.components enable row level security;
create policy "components_select_own" on public.components for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "components_insert_own" on public.components for insert
  to authenticated with check ((select auth.uid()) = owner_id);
create policy "components_update_own" on public.components for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "components_delete_own" on public.components for delete
  to authenticated using ((select auth.uid()) = owner_id);
grant select, insert, update, delete on public.components to authenticated;

-- manual_advisories
create index manual_advisories_owner_id_idx on public.manual_advisories (owner_id);
alter table public.manual_advisories enable row level security;
create policy "manual_advisories_select_own" on public.manual_advisories for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "manual_advisories_insert_own" on public.manual_advisories for insert
  to authenticated with check ((select auth.uid()) = owner_id);
create policy "manual_advisories_update_own" on public.manual_advisories for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "manual_advisories_delete_own" on public.manual_advisories for delete
  to authenticated using ((select auth.uid()) = owner_id);
grant select, insert, update, delete on public.manual_advisories to authenticated;

-- decisions
create index decisions_owner_id_idx on public.decisions (owner_id);
alter table public.decisions enable row level security;
create policy "decisions_select_own" on public.decisions for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "decisions_insert_own" on public.decisions for insert
  to authenticated with check ((select auth.uid()) = owner_id);
create policy "decisions_update_own" on public.decisions for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "decisions_delete_own" on public.decisions for delete
  to authenticated using ((select auth.uid()) = owner_id);
grant select, insert, update, delete on public.decisions to authenticated;

-- incidents
create index incidents_owner_id_idx on public.incidents (owner_id);
alter table public.incidents enable row level security;
create policy "incidents_select_own" on public.incidents for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "incidents_insert_own" on public.incidents for insert
  to authenticated with check ((select auth.uid()) = owner_id);
create policy "incidents_update_own" on public.incidents for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "incidents_delete_own" on public.incidents for delete
  to authenticated using ((select auth.uid()) = owner_id);
grant select, insert, update, delete on public.incidents to authenticated;

-- Saves one scan onto a release in a single transaction: the image facts on the release, and its
-- component list replacing any earlier one. security invoker, so the caller's policies apply:
-- another user's release matches no row and the call fails.
create function public.save_scan(
  p_release_id      bigint,
  p_image_name      text,
  p_image_sha256    text,
  p_image_size      bigint,
  p_scanner_version text,
  p_tracked         text[],
  p_components      jsonb
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if jsonb_typeof(p_components) <> 'array' or jsonb_array_length(p_components) > 200 then
    raise exception 'components must be an array of at most 200 items' using errcode = '22023';
  end if;

  update public.releases
     set image_name = p_image_name,
         image_sha256 = p_image_sha256,
         image_size = p_image_size,
         scanned_at = now(),
         scanner_version = p_scanner_version,
         tracked_components = p_tracked
   where id = p_release_id;
  if not found then
    raise exception 'release not found' using errcode = 'P0002';
  end if;

  delete from public.components where release_id = p_release_id;

  insert into public.components (release_id, name, version, file_path, evidence)
  select p_release_id, c->>'name', c->>'version', c->>'path', c->>'evidence'
    from jsonb_array_elements(p_components) as c;
end;
$$;

revoke all on function public.save_scan(bigint, text, text, bigint, text, text[], jsonb) from public;
grant execute on function public.save_scan(bigint, text, text, bigint, text, text[], jsonb) to authenticated;
