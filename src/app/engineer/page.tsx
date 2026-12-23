import Link from 'next/link'
import { createServiceClient as createClient } from '@/lib/supabase/server'
import { requireRole } from '@/lib/supabase/require-role'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { buttonVariants } from '@/components/ui/button'

export const dynamic = 'force-dynamic'

export default async function EngineerPortalPage() {
  await requireRole('engineer', 'admin')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createClient()) as any

  const [{ data: orders }, { data: pendingEmployees }] = await Promise.all([
    db
      .from('work_orders')
      .select('id, wo_number, status, start_date')
      .order('created_at', { ascending: false })
      .limit(15),
    db
      .from('employee_records')
      .select('id, position_title, clearance_status, pending_debt_cop')
      .neq('clearance_status', 'cleared'),
  ])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Mando Total — Ingeniería</h1>
          <p className="text-sm text-muted-foreground">
            Acceso completo a operación, finanzas, usuarios, personal y paz y salvos.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            Panel Admin
          </Link>
          <Link href="/admin/personnel" className={buttonVariants({ size: 'sm' })}>
            Personal y Deudas
          </Link>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Órdenes recientes ({orders?.length ?? 0})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(orders ?? []).map((wo: any) => (
              <Link
                key={wo.id}
                href={`/admin/work-orders/${wo.id}`}
                className="flex justify-between border-b py-1.5 hover:underline"
              >
                <span className="font-mono">{wo.wo_number}</span>
                <span className="text-muted-foreground">{wo.status}</span>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Personal sin paz y salvo ({pendingEmployees?.length ?? 0})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(pendingEmployees ?? []).map((emp: any) => (
              <div key={emp.id} className="flex justify-between border-b py-1.5">
                <span>{emp.position_title ?? 'Empleado'}</span>
                <span className="text-muted-foreground">{emp.clearance_status}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
