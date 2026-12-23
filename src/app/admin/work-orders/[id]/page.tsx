import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createServiceClient as createClient } from '@/lib/supabase/server'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Pencil, Plus, FileText, ExternalLink, ArrowLeft, Lock } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { ConsumptionForm } from '@/components/materials/consumption-form'
import { recordConsumption } from '@/lib/actions/materials'
import {
  WorkOrderDetailPanel,
  type OrderPdfItem,
  type ReceiptItem,
  type TechnicianOption,
  type WorkOrderDetailData,
} from '@/components/work-orders/work-order-detail-drawer'
import type { WorkOrder, WoStatus, WoType } from '@/lib/database.types'
import type { BatchOption } from '@/components/materials/consumption-form'

export const dynamic = 'force-dynamic'

const WO_TYPE_LABELS: Record<WoType, string> = {
  maintenance: 'Mantenimiento',
  installation: 'Instalación',
  manufacture: 'Fabricación ASME',
  fabrication: 'Fabricación Estructural',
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

type ConsumptionRow = {
  id: string
  quantity_used: number
  used_date: string
  material_batches: {
    id: string
    batch_number: string
    heat_number: string | null
    supplier: string | null
    mtr_file_path: string | null
    materials: { description: string; unit_of_measure: string }
  }
  mtrUrl: string | null
}

type ExtendedWorkOrder = WorkOrder & {
  customers: { name: string } | null
  description?: string | null
  order_pdf_path?: string | null
  order_pdf_name?: string | null
  billed_amount?: number | string | null
  material_cost?: number | string | null
}

export default async function WorkOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = (await createClient()) as any

  const [
    { data: rawWO },
    { data: rawReceipts },
    { data: rawOrderPdfs },
    { data: rawProfiles },
    { data: rawAssignedTechs },
    { data: rawConsumptions },
    { data: rawBatches },
    { data: rawStock },
  ] = await Promise.all([
    supabase
      .from('work_orders')
      .select('*, customers(name)')
      .eq('id', id)
      .single(),
    supabase
      .from('work_order_receipts')
      .select('id, file_name, storage_path, amount, notes, created_at')
      .eq('work_order_id', id)
      .order('created_at', { ascending: false }),
    supabase
      .from('work_order_pdfs')
      .select('id, file_name, storage_path, notes, created_at')
      .eq('work_order_id', id)
      .order('created_at', { ascending: false }),
    supabase
      .from('profiles')
      .select('id, full_name, role')
      .in('role', ['technician', 'engineer', 'admin'])
      .order('full_name', { ascending: true }),
    supabase
      .from('work_order_technicians')
      .select('technician_id')
      .eq('work_order_id', id),
    supabase
      .from('material_consumption')
      .select(`
        id, quantity_used, used_date,
        material_batches!inner(
          id, batch_number, heat_number, supplier, mtr_file_path,
          materials!inner(description, unit_of_measure)
        )
      `)
      .eq('work_order_id', id)
      .order('used_date', { ascending: false }),
    supabase
      .from('material_batches')
      .select('id, batch_number, heat_number, material_id, materials!inner(id, description, unit_of_measure)'),
    supabase.from('v_batch_stock').select('batch_id, available'),
  ])

  if (!rawWO) notFound()

  const wo = rawWO as ExtendedWorkOrder
  const isLocked = wo.status === 'completed' || wo.status === 'cancelled'

  const receipts: ReceiptItem[] = ((rawReceipts ?? []) as ReceiptItem[]).map((r) => ({
    id: r.id,
    file_name: r.file_name,
    storage_path: r.storage_path,
    amount: Number(r.amount ?? 0),
    notes: r.notes ?? null,
    created_at: r.created_at,
  }))

  const orderPdfs: OrderPdfItem[] = ((rawOrderPdfs ?? []) as OrderPdfItem[]).map((d) => ({
    id: d.id,
    file_name: d.file_name,
    storage_path: d.storage_path,
    notes: d.notes ?? null,
    created_at: d.created_at,
  }))

  const techniciansCatalog: TechnicianOption[] = ((rawProfiles ?? []) as {
    id: string
    full_name: string | null
    role?: string | null
  }[]).map((p) => ({
    id: p.id,
    full_name: p.full_name || 'Sin nombre',
    role: p.role ?? null,
  }))

  const technicianIds: string[] = ((rawAssignedTechs ?? []) as { technician_id: string }[])
    .map((row) => row.technician_id)
    .filter(Boolean)

  const assignedTechNames = techniciansCatalog
    .filter((t) => technicianIds.includes(t.id))
    .map((t) => t.full_name)

  const detailData: WorkOrderDetailData = {
    id: wo.id,
    code: wo.wo_number,
    title: wo.customers?.name ? `${wo.wo_number} — ${wo.customers.name}` : wo.wo_number,
    description: wo.description ?? wo.notes ?? '',
    start_date: wo.start_date ?? null,
    end_date: wo.end_date ?? null,
    technician_ids: technicianIds,
    technicians_catalog: techniciansCatalog,
    order_pdf_path: wo.order_pdf_path ?? null,
    order_pdf_name: wo.order_pdf_name ?? null,
    order_pdfs: orderPdfs,
    billed_amount: Number(wo.billed_amount ?? 0),
    material_cost: Number(wo.material_cost ?? 0),
    receipts,
  }

  const consumptions: ConsumptionRow[] = await Promise.all(
    ((rawConsumptions ?? []) as ConsumptionRow[]).map(async (c) => {
      let mtrUrl: string | null = null
      if (c.material_batches?.mtr_file_path) {
        const { data } = await supabase.storage
          .from('documents')
          .createSignedUrl(c.material_batches.mtr_file_path, 3600)
        mtrUrl = data?.signedUrl ?? null
      }
      return { ...c, mtrUrl }
    })
  )

  const stockMap: Record<string, number> = {}
  for (const s of rawStock ?? []) stockMap[s.batch_id] = Number(s.available)

  const batchOptions: BatchOption[] = ((rawBatches ?? []) as {
    id: string
    batch_number: string
    heat_number: string | null
    material_id: string
    materials: { id: string; description: string; unit_of_measure: string }
  }[])
    .filter((b) => (stockMap[b.id] ?? 0) > 0)
    .map((b) => ({
      id: b.id,
      batch_number: b.batch_number,
      heat_number: b.heat_number,
      material_id: b.material_id,
      material_description: b.materials.description,
      unit_of_measure: b.materials.unit_of_measure,
      available: stockMap[b.id] ?? 0,
    }))

  const consumptionAction = recordConsumption.bind(null, id)

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link
            href="/admin/work-orders"
            className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver a Órdenes de Trabajo
          </Link>
          <h1 className="text-2xl font-bold tracking-tight font-mono">{wo.wo_number}</h1>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <Badge variant={STATUS_VARIANT[wo.status]}>{STATUS_LABELS[wo.status]}</Badge>
            <span className="text-sm text-muted-foreground">{WO_TYPE_LABELS[wo.wo_type]}</span>
            <span className="text-sm text-muted-foreground">·</span>
            <span className="text-sm text-muted-foreground">{wo.customers?.name ?? '—'}</span>
          </div>
        </div>
        {!isLocked && (
          <Link
            href={`/admin/work-orders/${id}/edit`}
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            <Pencil className="mr-2 h-3.5 w-3.5" />
            Editar
          </Link>
        )}
      </div>

      {isLocked && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            Esta orden está {STATUS_LABELS[wo.status].toLowerCase()}: solo lectura. No se permite
            editar ni registrar consumos.
          </span>
        </div>
      )}

      {(wo.start_date || wo.end_date || assignedTechNames.length > 0 || wo.notes) && (
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">Inicio</p>
              <p className="font-medium">{wo.start_date ?? 'Obligatoria / Sin definir'}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">Fin</p>
              <p className="font-medium">{wo.end_date ?? '—'}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-muted-foreground">Técnicos</p>
              <p className="font-medium">
                {assignedTechNames.length > 0 ? assignedTechNames.join(', ') : '—'}
              </p>
            </CardContent>
          </Card>
          {wo.notes && (
            <Card className="md:col-span-3">
              <CardContent className="pt-4">
                <p className="text-xs text-muted-foreground">Notas</p>
                <p className="text-sm">{wo.notes}</p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <WorkOrderDetailPanel order={detailData} />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Materiales Consumidos ({consumptions.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Material</TableHead>
                <TableHead>Lote</TableHead>
                <TableHead>Colada (Heat)</TableHead>
                <TableHead>Proveedor</TableHead>
                <TableHead className="text-right">Cantidad</TableHead>
                <TableHead>Fecha Uso</TableHead>
                <TableHead>MTR</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {consumptions.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="text-sm font-medium">
                    {c.material_batches?.materials?.description}
                  </TableCell>
                  <TableCell className="font-mono text-sm">{c.material_batches?.batch_number}</TableCell>
                  <TableCell className="font-mono text-sm">{c.material_batches?.heat_number ?? '—'}</TableCell>
                  <TableCell className="text-sm">{c.material_batches?.supplier ?? '—'}</TableCell>
                  <TableCell className="text-right font-mono text-sm">
                    {Number(c.quantity_used).toFixed(3)} {c.material_batches?.materials?.unit_of_measure}
                  </TableCell>
                  <TableCell className="text-sm">{c.used_date}</TableCell>
                  <TableCell>
                    {c.mtrUrl ? (
                      <a
                        href={c.mtrUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                      >
                        <FileText className="h-3 w-3" />
                        MTR
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {!consumptions.length && (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                    Sin consumos registrados
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {!isLocked && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Plus className="h-4 w-4" />
              Registrar Consumo de Material
            </CardTitle>
          </CardHeader>
          <CardContent>
            {batchOptions.length > 0 ? (
              <ConsumptionForm action={consumptionAction} batches={batchOptions} />
            ) : (
              <p className="text-sm text-muted-foreground">
                No hay lotes con stock disponible.{' '}
                <Link href="/admin/materials" className="underline">
                  Registrar un lote
                </Link>
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
