'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronRight } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { WorkOrder, WoStatus, WoType } from '@/lib/database.types'

export type WorkOrderListItem = WorkOrder & {
  customers: { name: string } | null
  billed_amount?: number | string | null
  material_cost?: number | string | null
}

const WO_TYPE_LABELS: Record<WoType, string> = {
  maintenance: 'Mantenimiento',
  installation: 'Instalación',
  manufacture: 'Fab. ASME',
  fabrication: 'Fab. Estructural',
}

const STATUS_LABELS: Record<WoStatus, string> = {
  draft: 'Borrador',
  in_progress: 'En Ejecución',
  completed: 'Completada',
  cancelled: 'Cancelada',
}

const STATUS_VARIANT: Record<WoStatus, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  draft: 'outline',
  in_progress: 'default',
  completed: 'secondary',
  cancelled: 'destructive',
}

const cop = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

export function WorkOrdersTableClient({
  workOrders,
  emptyCustomerName,
}: {
  workOrders: WorkOrderListItem[]
  emptyCustomerName?: string
}) {
  const router = useRouter()

  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>N° OT</TableHead>
            <TableHead>Cliente</TableHead>
            <TableHead>Tipo</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead>Ganancia</TableHead>
            <TableHead>Inicio</TableHead>
            <TableHead>Fin</TableHead>
            <TableHead className="w-10" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {workOrders.map((wo) => {
            const billed = Number(wo.billed_amount ?? 0)
            const cost = Number(wo.material_cost ?? 0)
            const profit = billed - cost

            return (
              <TableRow
                key={wo.id}
                onClick={() => router.push(`/admin/work-orders/${wo.id}`)}
                className="group cursor-pointer"
              >
                <TableCell className="font-mono text-sm font-medium">{wo.wo_number}</TableCell>
                <TableCell className="text-sm">{wo.customers?.name ?? '—'}</TableCell>
                <TableCell className="text-sm">{WO_TYPE_LABELS[wo.wo_type]}</TableCell>
                <TableCell>
                  <Badge variant={STATUS_VARIANT[wo.status]}>{STATUS_LABELS[wo.status]}</Badge>
                </TableCell>
                <TableCell
                  className={`text-sm font-medium ${
                    profit >= 0 ? 'text-emerald-600' : 'text-red-600'
                  }`}
                >
                  {cop.format(profit)}
                </TableCell>
                <TableCell className="text-sm">{wo.start_date ?? '—'}</TableCell>
                <TableCell className="text-sm">{wo.end_date ?? '—'}</TableCell>
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <Link
                    href={`/admin/work-orders/${wo.id}`}
                    title="Ver detalle de OT"
                    className={buttonVariants({
                      size: 'icon',
                      variant: 'ghost',
                      className: 'opacity-70 group-hover:opacity-100',
                    })}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </TableCell>
              </TableRow>
            )
          })}
          {!workOrders.length && (
            <TableRow>
              <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                Sin órdenes de trabajo
                {emptyCustomerName ? ` para ${emptyCustomerName}` : ''}.{' '}
                <Link href="/admin/work-orders/new" className="underline">
                  Crear una
                </Link>
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
}
