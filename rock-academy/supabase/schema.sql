-- شغّل الملف ده مرة واحدة في Supabase → SQL Editor → New query → Run
create table if not exists coaches (
  seq        bigint generated always as identity,
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  phone      text not null default '',
  sports     text[] not null default '{}'
);

create table if not exists players (
  seq        bigint generated always as identity,
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  phone      text not null default '',
  age        int  not null default 0,
  weight     numeric not null default 0,
  level      text not null default 'مبتدئ',
  fee        numeric not null default 0,
  sport      text not null,
  coach_id   uuid references coaches(id) on delete restrict,
  join_date  date not null default current_date
);

create table if not exists attendance (
  seq        bigint generated always as identity,
  id         uuid primary key default gen_random_uuid(),
  date       date not null,
  sport      text not null,
  player_id  uuid not null references players(id) on delete cascade,
  present    boolean not null default false,
  unique (date, sport, player_id)
);

create table if not exists payments (
  seq            bigint generated always as identity,
  id             uuid primary key default gen_random_uuid(),
  player_id      uuid not null references players(id) on delete cascade,
  amount         numeric not null check (amount > 0),
  month          text not null,
  date           date not null default current_date,
  sport          text not null default '',
  coach_id       uuid references coaches(id) on delete restrict,
  academy_share  numeric not null default 0,
  coach_share    numeric not null default 0
);

create index if not exists players_coach_idx    on players(coach_id);
create index if not exists attendance_date_idx  on attendance(date);
create index if not exists payments_month_idx   on payments(month);
create index if not exists payments_player_idx  on payments(player_id);

-- الأمان: نقفل الوصول المباشر من المتصفح. السيرفر بس (بمفتاح service/secret) هو اللي بيكلم الجداول.
alter table coaches    enable row level security;
alter table players    enable row level security;
alter table attendance enable row level security;
alter table payments   enable row level security;
