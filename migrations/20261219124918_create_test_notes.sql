-- Milestone 0 test table: proves sign-in and owner-only rows end to end.
-- Removed by a later migration once the product tables exist.
create table public.test_notes (
  id         bigint generated always as identity primary key,
  owner_id   text not null default auth.uid() references auth."user"(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now()
);

create index test_notes_owner_id_idx on public.test_notes (owner_id);

alter table public.test_notes enable row level security;

create policy "test_notes_select_own" on public.test_notes for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "test_notes_insert_own" on public.test_notes for insert
  to authenticated with check ((select auth.uid()) = owner_id);
create policy "test_notes_update_own" on public.test_notes for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "test_notes_delete_own" on public.test_notes for delete
  to authenticated using ((select auth.uid()) = owner_id);

-- Nothing for anon. Signed-in users reach the table, and the policies limit them to their own rows.
grant select, insert, update, delete on public.test_notes to authenticated;
