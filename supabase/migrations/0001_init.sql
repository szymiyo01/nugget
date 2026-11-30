create extension if not exists pgcrypto with schema extensions;

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  plan text not null default 'free' check (plan in ('free','starter','growth','scale')),
  created_at timestamptz not null default now()
);

create table public.members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','member')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index members_user_idx on public.members (user_id);

create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null default 'Default',
  prefix text not null,
  key_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index api_keys_ws_idx on public.api_keys (workspace_id);

-- One row per repeated job. Stats are cumulative; the verdict is computed when read.
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  fingerprint text not null,
  signature text not null,
  name text not null,
  provider text not null,
  models text[] not null default '{}',
  calls_count bigint not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cost_usd numeric(14,6) not null default 0,
  median_output_tokens int not null default 0,
  json_rate real not null default 0,
  distinct_output_rate real not null default 1,
  sample_input text,
  sample_output text,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  unique (workspace_id, fingerprint)
);

create table public.calls (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete set null,
  provider text not null,
  model text not null,
  system text,
  input text not null,
  output text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  latency_ms int,
  raw jsonb,
  created_at timestamptz not null default now()
);
create index calls_ws_time_idx on public.calls (workspace_id, created_at desc);
create index calls_job_time_idx on public.calls (job_id, created_at desc);

create table public.waitlist (
  id bigint generated always as identity primary key,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  source text check (char_length(source) <= 40),
  created_at timestamptz not null default now()
);
create unique index waitlist_email_idx on public.waitlist (lower(email));

create or replace function public.is_member(ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.workspace_id = ws and m.user_id = (select auth.uid()));
$$;

alter table public.workspaces enable row level security;
alter table public.members enable row level security;
alter table public.api_keys enable row level security;
alter table public.jobs enable row level security;
alter table public.calls enable row level security;
alter table public.waitlist enable row level security;

create policy "members read workspace" on public.workspaces for select to authenticated using ((select public.is_member(id)));
create policy "members rename workspace" on public.workspaces for update to authenticated using ((select public.is_member(id))) with check ((select public.is_member(id)));
create policy "members read members" on public.members for select to authenticated using ((select public.is_member(workspace_id)));
create policy "members read keys" on public.api_keys for select to authenticated using ((select public.is_member(workspace_id)));
create policy "members read jobs" on public.jobs for select to authenticated using ((select public.is_member(workspace_id)));
create policy "members rename jobs" on public.jobs for update to authenticated using ((select public.is_member(workspace_id))) with check ((select public.is_member(workspace_id)));
create policy "members read calls" on public.calls for select to authenticated using ((select public.is_member(workspace_id)));
create policy "anyone joins waitlist" on public.waitlist for insert to anon, authenticated with check (true);

create or replace function public.create_workspace(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare ws uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select m.workspace_id into ws from public.members m where m.user_id = auth.uid() limit 1;
  if ws is not null then return ws; end if;
  insert into public.workspaces(name) values (coalesce(nullif(trim(p_name), ''), 'My workspace')) returning id into ws;
  insert into public.members(workspace_id, user_id, role) values (ws, auth.uid(), 'owner');
  return ws;
end $$;

create or replace function public.create_api_key(p_workspace uuid, p_name text default 'Default') returns text
language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  if not public.is_member(p_workspace) then raise exception 'forbidden'; end if;
  k := 'nk_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.api_keys(workspace_id, name, prefix, key_hash)
  values (p_workspace, left(coalesce(nullif(trim(p_name), ''), 'Default'), 40), left(k, 10), encode(extensions.digest(k, 'sha256'), 'hex'));
  return k;
end $$;

create or replace function public.revoke_api_key(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.api_keys set revoked_at = now()
  where id = p_id and revoked_at is null and public.is_member(workspace_id);
end $$;

-- Existing job signatures for a key's workspace, so a new batch joins the jobs it belongs to.
create or replace function public.job_signatures(p_key text)
returns table (fingerprint text, signature text, name text)
language plpgsql security definer set search_path = '' as $$
declare ws uuid;
begin
  select k.workspace_id into ws from public.api_keys k
  where k.key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex') and k.revoked_at is null;
  if ws is null then raise exception 'invalid api key' using errcode = '28000'; end if;
  return query select j.fingerprint, j.signature, j.name from public.jobs j where j.workspace_id = ws order by j.calls_count desc limit 500;
end $$;

create or replace function public.ingest(p_key text, p_jobs jsonb, p_calls jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare ws uuid; n int;
begin
  select k.workspace_id into ws from public.api_keys k
  where k.key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex') and k.revoked_at is null;
  if ws is null then raise exception 'invalid api key' using errcode = '28000'; end if;
  if jsonb_array_length(p_calls) > 500 then raise exception 'batch too large'; end if;

  update public.api_keys set last_used_at = now()
  where key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex') and (last_used_at is null or last_used_at < now() - interval '1 minute');

  insert into public.jobs as j (workspace_id, fingerprint, signature, name, provider, models, calls_count, input_tokens, output_tokens, cost_usd,
    median_output_tokens, json_rate, distinct_output_rate, sample_input, sample_output)
  select ws, x.fingerprint, left(x.signature, 4000), left(x.name, 60), x.provider, x.models, x.calls_count, x.input_tokens, x.output_tokens, x.cost_usd,
    x.median_output_tokens, x.json_rate, x.distinct_output_rate, left(x.sample_input, 2000), left(x.sample_output, 2000)
  from jsonb_to_recordset(p_jobs) as x(fingerprint text, signature text, name text, provider text, models text[], calls_count bigint, input_tokens bigint,
    output_tokens bigint, cost_usd numeric, median_output_tokens int, json_rate real, distinct_output_rate real, sample_input text, sample_output text)
  on conflict (workspace_id, fingerprint) do update set
    calls_count = j.calls_count + excluded.calls_count,
    input_tokens = j.input_tokens + excluded.input_tokens,
    output_tokens = j.output_tokens + excluded.output_tokens,
    cost_usd = j.cost_usd + excluded.cost_usd,
    models = (select array_agg(distinct m) from unnest(j.models || excluded.models) m),
    median_output_tokens = ((j.median_output_tokens * j.calls_count + excluded.median_output_tokens * excluded.calls_count) / greatest(1, j.calls_count + excluded.calls_count))::int,
    json_rate = (j.json_rate * j.calls_count + excluded.json_rate * excluded.calls_count) / greatest(1, j.calls_count + excluded.calls_count),
    distinct_output_rate = (j.distinct_output_rate * j.calls_count + excluded.distinct_output_rate * excluded.calls_count) / greatest(1, j.calls_count + excluded.calls_count),
    last_seen = now();

  insert into public.calls (workspace_id, job_id, provider, model, system, input, output, input_tokens, output_tokens, latency_ms, raw, created_at)
  select ws, j.id, x.provider, x.model, left(x.system, 20000), left(x.input, 20000), left(x.output, 20000), x.input_tokens, x.output_tokens, x.latency_ms, x.raw, coalesce(x.created_at, now())
  from jsonb_to_recordset(p_calls) as x(fingerprint text, provider text, model text, system text, input text, output text,
    input_tokens int, output_tokens int, latency_ms int, raw jsonb, created_at timestamptz)
  left join public.jobs j on j.workspace_id = ws and j.fingerprint = x.fingerprint;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.is_member(uuid) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;
revoke all on function public.ingest(text, jsonb, jsonb) from public;
grant execute on function public.ingest(text, jsonb, jsonb) to anon, authenticated;
revoke all on function public.job_signatures(text) from public;
grant execute on function public.job_signatures(text) to anon, authenticated;
revoke all on function public.create_workspace(text) from public, anon;
grant execute on function public.create_workspace(text) to authenticated;
revoke all on function public.create_api_key(uuid, text) from public, anon;
grant execute on function public.create_api_key(uuid, text) to authenticated;
revoke all on function public.revoke_api_key(uuid) from public, anon;
grant execute on function public.revoke_api_key(uuid) to authenticated;
