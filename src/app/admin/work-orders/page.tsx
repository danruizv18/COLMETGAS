import Link from 'next/link'
import { createServiceClient as createClient } from '@/lib/supabase/server'
import { Badge } from '@/components/ui/badge'
import { Plus, X } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import {
  WorkOrdersTableClient,
  type WorkOrderListItem,
} from '@/components/work-orders/work-orders-table-client'
import type { WoStatus, WoType } from '@/lib/database.types'

export const dynamic = 'force-dynamic'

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

function buildWorkOrdersHref(params: {
  customer_id?: string
  status?: string
  type?: string
}) {
  const qs = new URLSearchParams()
  if (params.customer_id) qs.set('customer_id', params.customer_id)
  if (params.status) qs.set('status', params.status)
  if (params.type) qs.set('type', params.type)
  const str = qs.toString()
  return str ? `/admin/work-orders?${str}` : '/admin/work-orders'
}

export default async function WorkOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; type?: string; customer_id?: string }>
}) {
  const filters = await searchParams
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = (await createClient()) as any

  let query = supabase
    .from('work_orders')
    .select('*, customers(name)')
    .order('created_at', { ascending: false })

  if (filters.customer_id) query = query.eq('customer_id', filters.customer_id)
  if (filters.status) query = query.eq('status', filters.status)
  if (filters.type) query = query.eq('wo_type', filters.type)

  const [{ data: rawWOs }, selectedCustomerRes] = await Promise.all([
    query,
    filters.customer_id
      ? supabase.from('customers').select('id, name, tax_id').eq('id', filters.customer_id).single()
      : Promise.resolve({ data: null }),
  ])

  const workOrders = (rawWOs ?? []) as WorkOrderListItem[]
  const selectedCustomer = selectedCustomerRes?.data as
    | { id: string; name: string; tax_id: string | null }
    | null

  const statuses: WoStatus[] = ['draft', 'in_progress', 'completed', 'cancelled']
  const types: WoType[] = ['maintenance', 'installation', 'manufacture', 'fabrication']

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Órdenes de Trabajo</h1>
          <p className="text-sm text-muted-foreground">
            {workOrders.length} encontradas
            {selectedCustomer ? ` para ${selectedCustomer.name}` : ''}
          </p>
        </div>
        <Link href="/admin/work-orders/new" className={buttonVariants()}>
          <Plus className="mr-2 h-4 w-4" />
          Nueva OT
        </Link>
      </div>

      {filters.customer_id && (
        <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-4 py-2.5 text-sm">
          <div>
            Filtrando órdenes del cliente:{' '}
            <span className="font-semibold">{selectedCustomer?.name ?? 'Cliente seleccionado'}</span>
            {selectedCustomer?.tax_id && (
              <span className="ml-2 text-xs text-muted-foreground">(NIT {selectedCustomer.tax_id})</span>
            )}
          </div>
          <Link
            href={buildWorkOrdersHref({ status: filters.status, type: filters.type })}
            className="inline-flex items-center gap-1 text-xs font-medium underline"
          >
            <X className="h-3.5 w-3.5" />
            Quitar filtro de cliente
          </Link>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Link href={buildWorkOrdersHref({ customer_id: filters.customer_id })}>
          <Badge variant={!filters.status && !filters.type ? 'default' : 'outline'}>Todas</Badge>
        </Link>
        {statuses.map((s) => (
          <Link
            key={s}
            href={buildWorkOrdersHref({ customer_id: filters.customer_id, status: s })}
          >
            <Badge variant={filters.status === s ? 'default' : 'outline'}>{STATUS_LABELS[s]}</Badge>
          </Link>
        ))}
        <span className="text-muted-foreground text-sm self-center">|</span>
        {types.map((t) => (
          <Link
            key={t}
            href={buildWorkOrdersHref({ customer_id: filters.customer_id, type: t })}
          >
            <Badge variant={filters.type === t ? 'default' : 'outline'}>{WO_TYPE_LABELS[t]}</Badge>
          </Link>
        ))}
      </div>

      <WorkOrdersTableClient
        workOrders={workOrders}
        emptyCustomerName={selectedCustomer?.name}
      />
    </div>
  )
}
