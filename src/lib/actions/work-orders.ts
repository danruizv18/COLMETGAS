'use server'

import { requireRole } from '@/lib/supabase/require-role'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createServiceClient as createClient } from '@/lib/supabase/server'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DB = any

const LOCKED_WO_STATUSES = new Set(['completed', 'cancelled'])

const WorkOrderSchema = z.object({
  wo_number: z.string().min(1, 'Número de OT requerido'),
  customer_id: z.string().uuid('Cliente requerido'),
  location_id: z.string().uuid().optional().or(z.literal('')),
  asset_id: z.string().uuid().optional().or(z.literal('')),
  wo_type: z.enum(['maintenance', 'installation', 'manufacture', 'fabrication']),
  status: z.enum(['draft', 'in_progress', 'completed', 'cancelled']).default('draft'),
  start_date: z.string().optional(),
  end_date: z.string().optional(),
  notes: z.string().optional(),
})

const WO_TYPE_TITLE: Record<z.infer<typeof WorkOrderSchema>['wo_type'], string> = {
  maintenance: 'Mantenimiento',
  installation: 'Instalación',
  manufacture: 'Fabricación ASME',
  fabrication: 'Fabricación Estructural',
}

function buildDefaultTitle(
  woNumber: string,
  woType: z.infer<typeof WorkOrderSchema>['wo_type'],
  notes: string | null,
) {
  const firstLine = notes?.split('\n')[0]?.trim()
  if (firstLine) {
    return `${woNumber} · ${firstLine.slice(0, 100)}`
  }
  return `${woNumber} · ${WO_TYPE_TITLE[woType]}`
}

async function assertWorkOrderEditable(db: DB, workOrderId: string) {
  const { data, error } = await db
    .from('work_orders')
    .select('status')
    .eq('id', workOrderId)
    .maybeSingle()

  if (error) return { error: error.message }
  if (!data) return { error: 'Orden de trabajo no encontrada.' }
  if (LOCKED_WO_STATUSES.has(data.status)) {
    return {
      error:
        'La orden de trabajo está finalizada o cancelada y no permite modificaciones.',
    }
  }
  return { ok: true }
}

export type WorkOrderFormState = {
  errors?: Record<string, string[]>
  message?: string
}

export async function createWorkOrder(
  _prev: WorkOrderFormState,
  formData: FormData,
): Promise<WorkOrderFormState> {
  await requireRole()
  const parsed = WorkOrderSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors }

  const { location_id, asset_id, start_date, end_date, notes, customer_id, ...rest } = parsed.data
  const cleanNotes = notes?.trim() || null
  const title = buildDefaultTitle(rest.wo_number, rest.wo_type, cleanNotes)
  const supabase = (await createClient()) as DB

  const { error } = await supabase.from('work_orders').insert({
    ...rest,
    title,
    customer_id,
    client_id: customer_id,
    location_id: location_id || null,
    asset_id: asset_id || null,
    start_date: start_date || null,
    end_date: end_date || null,
    notes: cleanNotes,
    description: cleanNotes,
  })

  if (error) return { message: error.message }
  revalidatePath('/admin/work-orders')
  return { message: 'ok' }
}

export async function updateWorkOrder(
  id: string,
  _prev: WorkOrderFormState,
  formData: FormData,
): Promise<WorkOrderFormState> {
  await requireRole()
  const parsed = WorkOrderSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors }

  const { location_id, asset_id, start_date, end_date, notes, customer_id, ...rest } = parsed.data
  const cleanNotes = notes?.trim() || null
  const supabase = (await createClient()) as DB

  const lockCheck = await assertWorkOrderEditable(supabase, id)
  if ('error' in lockCheck) return { message: lockCheck.error }

  const { error } = await supabase
    .from('work_orders')
    .update({
      ...rest,
      customer_id,
      client_id: customer_id,
      location_id: location_id || null,
      asset_id: asset_id || null,
      start_date: start_date || null,
      end_date: end_date || null,
      notes: cleanNotes,
    })
    .eq('id', id)

  if (error) return { message: error.message }
  revalidatePath('/admin/work-orders')
  revalidatePath(`/admin/work-orders/${id}`)
  return { message: 'ok' }
}

export async function reopenWorkOrder(workOrderId: string) {
  await requireRole('admin', 'engineer')
  const supabase = (await createClient()) as DB

  const { error } = await supabase
    .from('work_orders')
    .update({ status: 'in_progress' })
    .eq('id', workOrderId)

  if (error) return { error: error.message }
  revalidatePath('/admin/work-orders')
  revalidatePath(`/admin/work-orders/${workOrderId}`)
  return { ok: true }
}
