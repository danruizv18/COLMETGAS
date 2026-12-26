import Link from 'next/link'
import { Package, AlertTriangle, Clock, Users, ClipboardList, HardHat } from 'lucide-react'
import { requireRole } from '@/lib/supabase/require-role'
import { getOperationalStats } from '@/lib/dashboard/stats'
import { StatCard } from '@/components/admin/stat-card'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export const dynamic = 'force-dynamic'

const WO_LABEL: Record<string, string> = {
  draft: 'Borrador',
  in_progress: 'En ejecución',
  completed: 'Completadas',
  cancelled: 'Canceladas',
}

export default async function AdminDashboard() {
  await requireRole('admin', 'engineer')
  const s = await getOperationalStats()

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Panel de administración</h1>
        <p className="text-sm text-muted-foreground">Resumen de la empresa: clientes, activos, órdenes y personal.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard title="Clientes" value={s.customers} icon={Users} href="/admin/customers" />
        <StatCard title="Activos en servicio" value={s.totalAssets} hint={`${s.neverInspected} sin ninguna inspección`} icon={Package} href="/admin/assets" />
        <StatCard title="Personal activo" value={s.activeEmployees} hint={`${s.pendingClearance} retirados sin paz y salvo`} icon={HardHat} href="/admin/personnel" />
        <StatCard title="Inspecciones vencidas" value={s.overdue.length} hint="Requieren atención inmediata" icon={AlertTriangle} tone="danger" href="/admin/assets" />
        <StatCard title="Inspecciones en 30 días" value={s.dueSoon.length} hint="Próximas a vencer" icon={Clock} tone="warn" href="/admin/calendar" />
        <StatCard title="Órdenes en ejecución" value={s.activeOrders.length} hint={`${s.orders.length} órdenes en total`} icon={ClipboardList} href="/admin/work-orders" />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Órdenes por estado</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {Object.entries(WO_LABEL).map(([k, label]) => (
              <div key={k} className="flex justify-between border-b py-1.5">
                <span>{label}</span>
                <span className="font-medium">{s.woByStatus[k] ?? 0}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Órdenes recientes</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {s.orders.slice(0, 6).map((o) => (
              <Link key={o.id} href={`/admin/work-orders/${o.id}`} className="flex justify-between border-b py-1.5 hover:underline">
                <span><span className="font-mono">{o.wo_number}</span> <span className="text-muted-foreground">· {o.customers?.name ?? '—'}</span></span>
                <span className="text-muted-foreground">{WO_LABEL[o.status] ?? o.status}</span>
              </Link>
            ))}
            {!s.orders.length && <p className="py-2 text-muted-foreground">Aún no hay órdenes de trabajo.</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
