-- WaxLyrical database. Paste into Supabase > SQL Editor > New query > Run.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (char_length(username) between 2 and 20),
  created_at timestamptz default now()
);

create table if not exists public.results (
  user_id uuid not null references public.profiles(id) on delete cascade,
  puzzle_no int not null check (puzzle_no > 0),
  score int not null check (score between 0 and 10),
  won boolean not null,
  reveals int not null default 0,
  wrong int not null default 0,
  hints int not null default 0,
  played_at timestamptz default now(),
  primary key (user_id, puzzle_no)
);

alter table public.profiles enable row level security;
alter table public.results enable row level security;

-- Anyone can see usernames and scores (needed for leaderboards).
create policy "profiles readable" on public.profiles for select using (true);
create policy "results readable" on public.results for select using (true);

-- You can only create/edit your own profile and your own results.
create policy "own profile insert" on public.profiles for insert with check (auth.uid() = id);
create policy "own profile update" on public.profiles for update using (auth.uid() = id);
create policy "own result insert" on public.results for insert with check (auth.uid() = user_id);
-- No update policy on results: one submission per puzzle, no do-overs.

create index if not exists results_puzzle_score on public.results (puzzle_no, score desc, played_at);

-- All-time leaderboard: total points across every daily puzzle.
create or replace view public.leaderboard_alltime with (security_invoker = true) as
  select p.id as user_id, p.username, coalesce(sum(r.score), 0)::int as points, count(r.puzzle_no)::int as played
  from public.profiles p join public.results r on r.user_id = p.id
  group by p.id, p.username;
grant select on public.leaderboard_alltime to anon, authenticated;

-- Usernames are unique regardless of case.
create unique index if not exists profiles_username_lower on public.profiles (lower(username));
