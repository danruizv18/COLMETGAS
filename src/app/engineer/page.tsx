import Link from 'next/link'
import { AlertTriangle, Clock, Wrench } from 'lucide-react'
import { requireRole } from '@/lib/supabase/require-role'
import { getOperationalStats, type DueItem } from '@/lib/dashboard/stats'
import { StatCard } from '@/components/admin/stat-card'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export const dynamic = 'force-dynamic'

function DueList({ items, empty }: { items: DueItem[]; empty: string }) {
  if (!items.length) return <p className="py-2 text-sm text-muted-foreground">{empty}</p>
  return (
    <div className="space-y-1 text-sm">
      {items.slice(0, 8).map((i) => (
        <Link key={i.asset_id} href={`/admin/assets/${i.asset_id}`} className="flex justify-between border-b py-1.5 hover:underline">
          <span><span className="font-mono">{i.tag}</span> <span className="text-muted-foreground">· {i.customer ?? '—'}</span></span>
          <span className={i.days < 0 ? 'font-medium text-destructive' : 'text-muted-foreground'}>
            {i.days < 0 ? `vencida hace ${-i.days} d` : i.days === 0 ? 'vence hoy' : `en ${i.days} d`}
          </span>
        </Link>
      ))}
    </div>
  )
}

// Portal del ingeniero: foco técnico-operativo (inspecciones, órdenes en campo, activos).
export default async function EngineerPortalPage() {
  await requireRole('engineer', 'admin')
  const s = await getOperationalStats()

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Portal de Ingeniería</h1>
        <p className="text-sm text-muted-foreground">Qué hay que inspeccionar, qué se está ejecutando y qué requiere atención.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Inspecciones vencidas" value={s.overdue.length} icon={AlertTriangle} tone="danger" href="/admin/assets" />
        <StatCard title="Vencen en 30 días" value={s.dueSoon.length} icon={Clock} tone="warn" href="/admin/calendar" />
        <StatCard title="Órdenes en ejecución" value={s.activeOrders.length} icon={Wrench} href="/admin/work-orders" />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Inspecciones vencidas</CardTitle></CardHeader>
          <CardContent><DueList items={s.overdue} empty="Ningún activo con inspección vencida." /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Próximas inspecciones (30 días)</CardTitle></CardHeader>
          <CardContent><DueList items={s.dueSoon} empty="No hay inspecciones próximas a vencer." /></CardContent>
        </Card>
        <Card className="md:col-span-2">
          <CardHeader><CardTitle className="text-base">Órdenes en ejecución</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {s.activeOrders.map((o) => (
              <Link key={o.id} href={`/admin/work-orders/${o.id}`} className="flex justify-between border-b py-1.5 hover:underline">
                <span><span className="font-mono">{o.wo_number}</span> <span className="text-muted-foreground">· {o.customers?.name ?? '—'}</span></span>
                <span className="text-muted-foreground">{o.start_date ?? 'sin fecha de inicio'}</span>
              </Link>
            ))}
            {!s.activeOrders.length && <p className="py-2 text-muted-foreground">No hay órdenes en ejecución.</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
