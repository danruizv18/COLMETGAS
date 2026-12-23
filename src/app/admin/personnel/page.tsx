import { createServiceClient as createClient } from '@/lib/supabase/server'
import { requireRole } from '@/lib/supabase/require-role'
import {
  PersonnelDirectoryView,
  type PersonnelCardItem,
} from '@/components/admin/personnel-directory-view'

export const dynamic = 'force-dynamic'

type ProfileRow = {
  id: string
  full_name: string | null
  role: string
}

type EmployeeRow = {
  id: string
  profile_id: string
  position_title: string | null
  document_number: string | null
  hire_date: string | null
  termination_date: string | null
  employment_status: string | null
  phone: string | null
  avatar_path: string | null
  clearance_status: string | null
  pending_debt_cop: number | string | null
}

type WoTechRow = {
  technician_id: string
  work_order_id: string
}

export default async function PersonnelPage() {
  await requireRole('admin', 'engineer')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createClient()) as any

  const [{ data: rawProfiles }, { data: rawEmployees }, { data: rawWoTechs }] =
    await Promise.all([
      db
        .from('profiles')
        .select('id, full_name, role')
        .in('role', ['technician', 'engineer'])
        .order('full_name', { ascending: true }),
      db
        .from('employee_records')
        .select(
          'id, profile_id, position_title, document_number, hire_date, termination_date, employment_status, phone, avatar_path, clearance_status, pending_debt_cop',
        ),
      db.from('work_order_technicians').select('technician_id, work_order_id'),
    ])

  const profiles = (rawProfiles ?? []) as ProfileRow[]
  const employees = (rawEmployees ?? []) as EmployeeRow[]
  const woTechs = (rawWoTechs ?? []) as WoTechRow[]

  const empByProfile = new Map(employees.map((e) => [e.profile_id, e]))
  const woCountByProfile = new Map<string, number>()
  for (const row of woTechs) {
    woCountByProfile.set(
      row.technician_id,
      (woCountByProfile.get(row.technician_id) ?? 0) + 1,
    )
  }

  const cards: PersonnelCardItem[] = await Promise.all(
    profiles.map(async (p) => {
      const emp = empByProfile.get(p.id)
      let avatarUrl: string | null = null
      if (emp?.avatar_path) {
        const { data } = await db.storage
          .from('work-order-docs')
          .createSignedUrl(emp.avatar_path, 60 * 30)
        avatarUrl = data?.signedUrl ?? null
      }
      return {
        profile: p,
        emp: emp
          ? {
              position_title: emp.position_title,
              hire_date: emp.hire_date,
              termination_date: emp.termination_date,
              employment_status: emp.employment_status,
              clearance_status: emp.clearance_status,
              pending_debt_cop: emp.pending_debt_cop,
            }
          : undefined,
        avatarUrl,
        woCount: woCountByProfile.get(p.id) ?? 0,
      }
    }),
  )

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Personal</h1>
        <p className="text-sm text-muted-foreground">
          Consulta el personal registrado o abre el modal para invitar un nuevo técnico.
        </p>
      </div>

      <PersonnelDirectoryView cards={cards} />
    </div>
  )
}
