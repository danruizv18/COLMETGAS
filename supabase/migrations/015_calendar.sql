create table calendar_events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  kind        text not null default 'tarea',
  event_date  date not null,
  event_time  time,
  priority    text not null default 'normal',
  needs       text,
  notes       text,
  customer_id uuid references customers(id) on delete set null,
  done        boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger trg_calendar_events_updated_at before update on calendar_events
  for each row execute function set_updated_at();
create index idx_calendar_events_date on calendar_events(event_date);
alter table calendar_events enable row level security;
create policy "calendar_staff" on calendar_events for all to authenticated
  using (get_my_role() in ('admin','engineer','technician'))
  with check (get_my_role() in ('admin','engineer','technician'));
