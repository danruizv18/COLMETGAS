-- 016 · Sincroniza el esquema con lo que usa la aplicación.
--
-- Es IDEMPOTENTE y NO DESTRUCTIVA: puede ejecutarse sobre la base que ya tiene datos
-- (usa "if not exists" y nunca borra tablas, columnas ni filas). Ejecutar completa en el
-- SQL Editor de Supabase. Si algo ya existía, simplemente se omite.

-- ─────────────────────────────────────────────────────────────
-- 1) Perfiles: datos de contacto y vínculo único con el cliente
-- ─────────────────────────────────────────────────────────────
alter table profiles add column if not exists email text;
alter table profiles add column if not exists phone text;

-- La app usaba dos columnas para lo mismo (client_id y customer_id). Queda customer_id.
-- Si existe client_id (de versiones anteriores), se copia a customer_id sin borrar nada.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'profiles' and column_name = 'client_id') then
    execute $q$
      update profiles p
         set customer_id = p.client_id
       where p.customer_id is null
         and p.client_id is not null
         and exists (select 1 from customers c where c.id = p.client_id)
    $q$;
  end if;
end $$;

-- Rellena el correo de perfiles existentes desde auth.users.
update profiles p set email = u.email
  from auth.users u
 where u.id = p.id and p.email is null;

create index if not exists idx_profiles_email on profiles (lower(email));

-- ─────────────────────────────────────────────────────────────
-- 2) Clientes: columnas que el formulario ya envía
-- ─────────────────────────────────────────────────────────────
alter table customers add column if not exists nit           text;
alter table customers add column if not exists contact_name  text;
alter table customers add column if not exists contact_phone text;
alter table customers add column if not exists contact_email text;
alter table customers add column if not exists phone         text;
alter table customers add column if not exists email         text;
alter table customers add column if not exists city          text;
alter table customers add column if not exists department    text;
alter table customers add column if not exists notes         text;

-- ─────────────────────────────────────────────────────────────
-- 3) Activos y órdenes: vínculos con el personal y documentos
-- ─────────────────────────────────────────────────────────────
alter table assets add column if not exists assigned_technician_id uuid references profiles(id) on delete set null;
create index if not exists idx_assets_assigned_technician on assets (assigned_technician_id);

alter table work_orders add column if not exists order_pdf_path text;
alter table work_orders add column if not exists order_pdf_name text;

-- Quién ejecutó la inspección: ahora apunta a la persona del personal (profiles).
-- technician_id (tabla antigua personnel) se conserva para no perder el histórico.
alter table asset_inspections add column if not exists inspector_id uuid references profiles(id) on delete set null;
create index if not exists idx_inspections_inspector on asset_inspections (inspector_id);

-- Quién registró cada consumo de material y desde qué orden (ya existía work_order_id).
alter table material_consumption add column if not exists recorded_by uuid references profiles(id) on delete set null;
create index if not exists idx_material_consumption_wo on material_consumption (work_order_id);

-- ─────────────────────────────────────────────────────────────
-- 4) Personal (ficha completa de cada empleado)
-- ─────────────────────────────────────────────────────────────
create table if not exists employee_records (
  id                      uuid primary key default gen_random_uuid(),
  profile_id              uuid not null unique references profiles(id) on delete cascade,
  document_number         text,
  position_title          text,
  hire_date               date,
  employment_status       text not null default 'active',   -- active | retired | terminated
  termination_date        date,
  termination_reason      text,
  phone                   text,
  email                   text,
  department              text,
  city                    text,
  neighborhood            text,
  address                 text,
  blood_type              text,
  emergency_contact_name  text,
  emergency_contact_phone text,
  bio_notes               text,
  avatar_path             text,
  clearance_status        text not null default 'pending',  -- pending | in_review | cleared | blocked
  clearance_notes         text,
  clearance_updated_at    timestamptz,
  pending_debt_cop        numeric(14, 0) not null default 0,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
-- Si la tabla ya existía de una versión anterior, se completan las columnas que falten.
alter table employee_records add column if not exists document_number text;
alter table employee_records add column if not exists position_title text;
alter table employee_records add column if not exists hire_date date;
alter table employee_records add column if not exists employment_status text not null default 'active';
alter table employee_records add column if not exists termination_date date;
alter table employee_records add column if not exists termination_reason text;
alter table employee_records add column if not exists phone text;
alter table employee_records add column if not exists email text;
alter table employee_records add column if not exists department text;
alter table employee_records add column if not exists city text;
alter table employee_records add column if not exists neighborhood text;
alter table employee_records add column if not exists address text;
alter table employee_records add column if not exists blood_type text;
alter table employee_records add column if not exists emergency_contact_name text;
alter table employee_records add column if not exists emergency_contact_phone text;
alter table employee_records add column if not exists bio_notes text;
alter table employee_records add column if not exists avatar_path text;
alter table employee_records add column if not exists clearance_status text not null default 'pending';
alter table employee_records add column if not exists clearance_notes text;
alter table employee_records add column if not exists clearance_updated_at timestamptz;
alter table employee_records add column if not exists pending_debt_cop numeric(14, 0) not null default 0;

create unique index if not exists uq_employee_records_document on employee_records (document_number)
  where document_number is not null;

create table if not exists employee_debts (
  id          uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employee_records(id) on delete cascade,
  category    text not null default 'equipo',
  description text not null,
  amount_cop  numeric(14, 0) not null default 0,
  status      text not null default 'open',               -- open | settled
  settled_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists idx_employee_debts_employee on employee_debts (employee_id, status);

create table if not exists employee_documents (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references employee_records(id) on delete cascade,
  doc_type     text not null default 'paz_y_salvo',
  title        text not null,
  file_name    text,
  storage_path text not null,
  issued_date  date,
  notes        text,
  created_at   timestamptz not null default now()
);
create index if not exists idx_employee_documents_employee on employee_documents (employee_id);

-- ─────────────────────────────────────────────────────────────
-- 5) Órdenes de trabajo: técnicos asignados, recibos y PDFs
-- ─────────────────────────────────────────────────────────────
create table if not exists work_order_technicians (
  id            uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references work_orders(id) on delete cascade,
  technician_id uuid not null references profiles(id) on delete cascade,
  role_note     text,
  created_at    timestamptz not null default now(),
  unique (work_order_id, technician_id)
);
create index if not exists idx_wo_technicians_technician on work_order_technicians (technician_id);

create table if not exists work_order_receipts (
  id            uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references work_orders(id) on delete cascade,
  file_name     text not null,
  storage_path  text not null,
  amount        numeric(14, 2),
  notes         text,
  created_at    timestamptz not null default now()
);
create index if not exists idx_wo_receipts_wo on work_order_receipts (work_order_id);

create table if not exists work_order_pdfs (
  id            uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references work_orders(id) on delete cascade,
  file_name     text not null,
  storage_path  text not null,
  notes         text,
  created_at    timestamptz not null default now()
);
create index if not exists idx_wo_pdfs_wo on work_order_pdfs (work_order_id);

-- ─────────────────────────────────────────────────────────────
-- 6) Triggers updated_at
-- ─────────────────────────────────────────────────────────────
drop trigger if exists trg_employee_records_updated_at on employee_records;
create trigger trg_employee_records_updated_at before update on employee_records
  for each row execute function set_updated_at();

-- ─────────────────────────────────────────────────────────────
-- 7) RLS: administrador e ingeniero todo; técnico solo lo propio.
--    (La app accede con la llave de servicio tras validar el rol; esto protege el acceso directo.)
-- ─────────────────────────────────────────────────────────────
alter table employee_records        enable row level security;
alter table employee_debts          enable row level security;
alter table employee_documents      enable row level security;
alter table work_order_technicians  enable row level security;
alter table work_order_receipts     enable row level security;
alter table work_order_pdfs         enable row level security;

drop policy if exists "employee_records_manage" on employee_records;
create policy "employee_records_manage" on employee_records for all to authenticated
  using (get_my_role() in ('admin','engineer')) with check (get_my_role() in ('admin','engineer'));
drop policy if exists "employee_records_own" on employee_records;
create policy "employee_records_own" on employee_records for select to authenticated
  using (profile_id = auth.uid());

drop policy if exists "employee_debts_manage" on employee_debts;
create policy "employee_debts_manage" on employee_debts for all to authenticated
  using (get_my_role() in ('admin','engineer')) with check (get_my_role() in ('admin','engineer'));
drop policy if exists "employee_debts_own" on employee_debts;
create policy "employee_debts_own" on employee_debts for select to authenticated
  using (employee_id in (select id from employee_records where profile_id = auth.uid()));

drop policy if exists "employee_documents_manage" on employee_documents;
create policy "employee_documents_manage" on employee_documents for all to authenticated
  using (get_my_role() in ('admin','engineer')) with check (get_my_role() in ('admin','engineer'));
drop policy if exists "employee_documents_own" on employee_documents;
create policy "employee_documents_own" on employee_documents for select to authenticated
  using (employee_id in (select id from employee_records where profile_id = auth.uid()));

drop policy if exists "wo_technicians_manage" on work_order_technicians;
create policy "wo_technicians_manage" on work_order_technicians for all to authenticated
  using (get_my_role() in ('admin','engineer')) with check (get_my_role() in ('admin','engineer'));
drop policy if exists "wo_technicians_own" on work_order_technicians;
create policy "wo_technicians_own" on work_order_technicians for select to authenticated
  using (technician_id = auth.uid());

drop policy if exists "wo_receipts_manage" on work_order_receipts;
create policy "wo_receipts_manage" on work_order_receipts for all to authenticated
  using (get_my_role() in ('admin','engineer')) with check (get_my_role() in ('admin','engineer'));

drop policy if exists "wo_pdfs_manage" on work_order_pdfs;
create policy "wo_pdfs_manage" on work_order_pdfs for all to authenticated
  using (get_my_role() in ('admin','engineer')) with check (get_my_role() in ('admin','engineer'));
drop policy if exists "wo_pdfs_staff_assigned" on work_order_pdfs;
create policy "wo_pdfs_staff_assigned" on work_order_pdfs for select to authenticated
  using (work_order_id in (select work_order_id from work_order_technicians where technician_id = auth.uid()));
drop policy if exists "wo_pdfs_client_own" on work_order_pdfs;
create policy "wo_pdfs_client_own" on work_order_pdfs for select to authenticated
  using (get_my_role() = 'client'
         and work_order_id in (select id from work_orders where customer_id = get_my_customer_id()));

-- ─────────────────────────────────────────────────────────────
-- 8) Storage: bucket privado de documentos de OT y personal (fotos, paz y salvos)
-- ─────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('work-order-docs', 'work-order-docs', false)
on conflict (id) do nothing;
