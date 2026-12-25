-- Run this once in the Supabase SQL editor.
create table if not exists public.whot_rooms (
  code text primary key,
    mode text not null default 'private' check (mode in ('private', 'quick')),
      status text not null default 'waiting' check (status in ('waiting', 'playing', 'finished')),
        max_players int not null check (max_players between 2 and 4),
          host_id text not null,
            players jsonb not null default '[]'::jsonb,
              state jsonb, -- { variant } while waiting, full GameState once started
                version int not null default 0,
                  created_at timestamptz not null default now(),
                    updated_at timestamptz not null default now()
                    );

                    create index if not exists whot_rooms_matchmaking_idx
                      on public.whot_rooms (mode, status, created_at);

                      -- Only the server (service role) touches this table. Hands and player tokens stay private.
                      alter table public.whot_rooms enable row level security;
                      