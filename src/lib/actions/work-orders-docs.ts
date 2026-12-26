'use server'

import crypto from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/supabase/require-role'
import { createClient, createServiceClient } from '@/lib/supabase/server'

const BUCKET = 'work-order-docs'
const MAX_ORDER_PDFS_PER_ORDER = 10
const MAX_RECEIPTS_PER_ORDER = 10
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024 // 50 MB
const LOCKED_WO_STATUSES = new Set(['completed', 'cancelled'])

function sanitizeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

async function getAuthContext() {
  const authClient = await createClient()
  const {
    data: { user },
  } = await authClient.auth.getUser()

  if (!user) return { userId: null, role: null }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any
  const { data: profile } = await db
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()

  return { userId: user.id, role: (profile?.role as string | null) ?? null }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function assertWorkOrderEditable(db: any, workOrderId: string) {
  const { data, error } = await db
    .from('work_orders')
    .select('status')
    .eq('id', workOrderId)
    .maybeSingle()

  if (error) return error.message
  if (!data) return 'Orden de trabajo no encontrada.'
  if (LOCKED_WO_STATUSES.has(data.status)) {
    return 'La orden de trabajo está finalizada o cancelada; no se pueden modificar datos ni archivos.'
  }
  return null
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function recalculateMaterialCost(db: any, workOrderId: string) {
  const { data: receipts, error } = await db
    .from('work_order_receipts')
    .select('amount')
    .eq('work_order_id', workOrderId)

  if (error) return

  const total = (receipts ?? []).reduce(
    (acc: number, row: { amount?: number | string | null }) =>
      acc + Number(row.amount ?? 0),
    0,
  )

  await db
    .from('work_orders')
    .update({ material_cost: total })
    .eq('id', workOrderId)
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function syncPrimaryOrderPdf(db: any, workOrderId: string) {
  const { data: latest } = await db
    .from('work_order_pdfs')
    .select('storage_path, file_name')
    .eq('work_order_id', workOrderId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  await db
    .from('work_orders')
    .update({
      order_pdf_path: latest?.storage_path ?? null,
      order_pdf_name: latest?.file_name ?? null,
    })
    .eq('id', workOrderId)
}

export async function updateWorkOrderFinancials(
  workOrderId: string,
  input: { description: string; billedAmount: number },
) {
  await requireRole('admin', 'engineer')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const lockedError = await assertWorkOrderEditable(db, workOrderId)
  if (lockedError) return { error: lockedError }

  const { error } = await db
    .from('work_orders')
    .update({
      description: input.description.trim(),
      billed_amount: Number.isFinite(input.billedAmount) ? input.billedAmount : 0,
    })
    .eq('id', workOrderId)

  if (error) return { error: error.message }

  revalidatePath('/admin/work-orders')
  revalidatePath(`/admin/work-orders/${workOrderId}`)
  return { ok: true }
}

export async function updateWorkOrderScheduleAndTechs(
  workOrderId: string,
  input: {
    start_date: string
    end_date: string | null
    technician_ids: string[]
  },
) {
  await requireRole('admin', 'engineer', 'technician')

  const startDate = input.start_date?.trim()
  const endDate = input.end_date?.trim() || null

  if (!startDate) {
    return { error: 'La fecha de inicio es obligatoria.' }
  }
  if (endDate && endDate < startDate) {
    return { error: 'La fecha de fin no puede ser anterior a la de inicio.' }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const lockedError = await assertWorkOrderEditable(db, workOrderId)
  if (lockedError) return { error: lockedError }

  const { error: woError } = await db
    .from('work_orders')
    .update({
      start_date: startDate,
      end_date: endDate,
    })
    .eq('id', workOrderId)

  if (woError) return { error: woError.message }

  const uniqueTechIds = Array.from(new Set((input.technician_ids ?? []).filter(Boolean)))

  const { error: delError } = await db
    .from('work_order_technicians')
    .delete()
    .eq('work_order_id', workOrderId)

  if (delError) return { error: delError.message }

  if (uniqueTechIds.length > 0) {
    const rows = uniqueTechIds.map((technician_id) => ({
      work_order_id: workOrderId,
      technician_id,
    }))
    const { error: insError } = await db.from('work_order_technicians').insert(rows)
    if (insError) return { error: insError.message }
  }

  revalidatePath('/admin/work-orders')
  revalidatePath(`/admin/work-orders/${workOrderId}`)
  return { ok: true }
}

export async function uploadWorkOrderPdfsBatch(workOrderId: string, formData: FormData) {
  await requireRole('admin', 'engineer', 'technician')
  const { userId } = await getAuthContext()

  const rawFiles = formData
    .getAll('files')
    .filter((entry): entry is File => entry instanceof File && entry.size > 0)

  if (rawFiles.length === 0) {
    return { error: 'Selecciona al menos un archivo PDF.' }
  }

  for (const file of rawFiles) {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      return { error: `El archivo "${file.name}" no es un PDF válido.` }
    }
  }

  const totalBytes = rawFiles.reduce((acc, f) => acc + f.size, 0)
  if (totalBytes > MAX_UPLOAD_BYTES) {
    return { error: 'El conjunto de PDFs supera el límite de 50 MB.' }
  }

  const notes = String(formData.get('notes') ?? '').trim()
  const rawKind = String(formData.get('kind') ?? 'order_pdf')
  const kind =
    rawKind === 'photo_evidence' || rawKind === 'evidence_bundle' ? rawKind : 'order_pdf'

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const lockedError = await assertWorkOrderEditable(db, workOrderId)
  if (lockedError) return { error: lockedError }

  const { count, error: countError } = await db
    .from('work_order_pdfs')
    .select('id', { count: 'exact', head: true })
    .eq('work_order_id', workOrderId)

  if (countError) return { error: countError.message }

  const remainingSlots = MAX_ORDER_PDFS_PER_ORDER - (count ?? 0)
  if (remainingSlots <= 0) {
    return {
      error: `Esta orden ya alcanzó el límite máximo de ${MAX_ORDER_PDFS_PER_ORDER} PDFs.`,
    }
  }

  if (rawFiles.length > remainingSlots) {
    return {
      error: `Solo puedes subir ${remainingSlots} PDF(s) más (límite: ${MAX_ORDER_PDFS_PER_ORDER} por orden).`,
    }
  }

  const rowsToInsert: Array<{
    work_order_id: string
    file_name: string
    storage_path: string
    notes: string | null
    uploaded_by: string | null
    kind: string
  }> = []
  const uploadedPaths: string[] = []

  for (const file of rawFiles) {
    const storagePath = `orders/${workOrderId}/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`
    const buffer = Buffer.from(await file.arrayBuffer())

    const { error: uploadError } = await db.storage
      .from(BUCKET)
      .upload(storagePath, buffer, { contentType: 'application/pdf', upsert: false })

    if (uploadError) {
      if (uploadedPaths.length > 0) {
        await db.storage.from(BUCKET).remove(uploadedPaths)
      }
      return { error: `Error subiendo "${file.name}": ${uploadError.message}` }
    }

    uploadedPaths.push(storagePath)
    rowsToInsert.push({
      work_order_id: workOrderId,
      file_name: file.name,
      storage_path: storagePath,
      notes: notes || null,
      uploaded_by: userId,
      kind,
    })
  }

  const { error: insertError } = await db.from('work_order_pdfs').insert(rowsToInsert)
  if (insertError) {
    await db.storage.from(BUCKET).remove(uploadedPaths)
    return { error: insertError.message }
  }

  await syncPrimaryOrderPdf(db, workOrderId)

  revalidatePath('/admin/work-orders')
  revalidatePath(`/admin/work-orders/${workOrderId}`)
  revalidatePath('/staff')
  revalidatePath('/portal')
  return { ok: true }
}

export async function deleteWorkOrderPdf(
  docId: string,
  workOrderId: string,
  storagePath: string,
) {
  await requireRole('admin', 'engineer', 'technician')
  const { userId, role } = await getAuthContext()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const lockedError = await assertWorkOrderEditable(db, workOrderId)
  if (lockedError) return { error: lockedError }

  const isPrivileged = role === 'admin' || role === 'engineer'
  if (!isPrivileged) {
    const { data: docRow } = await db
      .from('work_order_pdfs')
      .select('uploaded_by')
      .eq('id', docId)
      .maybeSingle()

    if (!docRow || !userId || docRow.uploaded_by !== userId) {
      return { error: 'Solo puedes eliminar las evidencias o PDFs que tú subiste.' }
    }
  }

  await db.storage.from(BUCKET).remove([storagePath])
  const { error } = await db.from('work_order_pdfs').delete().eq('id', docId)
  if (error) return { error: error.message }

  await syncPrimaryOrderPdf(db, workOrderId)

  revalidatePath('/admin/work-orders')
  revalidatePath(`/admin/work-orders/${workOrderId}`)
  revalidatePath('/staff')
  revalidatePath('/portal')
  return { ok: true }
}

export async function uploadWorkOrderPdf(workOrderId: string, formData: FormData) {
  await requireRole('admin', 'engineer', 'technician')
  const { userId } = await getAuthContext()
  const file = formData.get('file') as File | null

  if (!file || file.size === 0) return { error: 'Selecciona un archivo PDF.' }
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    return { error: 'Solo se permiten archivos PDF.' }
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { error: 'El PDF supera el límite de 50 MB.' }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const lockedError = await assertWorkOrderEditable(db, workOrderId)
  if (lockedError) return { error: lockedError }

  const storagePath = `orders/${workOrderId}/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`
  const buffer = Buffer.from(await file.arrayBuffer())

  const { error: uploadError } = await db.storage
    .from(BUCKET)
    .upload(storagePath, buffer, { contentType: 'application/pdf', upsert: false })

  if (uploadError) return { error: uploadError.message }

  const { error: insertError } = await db.from('work_order_pdfs').insert({
    work_order_id: workOrderId,
    file_name: file.name,
    storage_path: storagePath,
    notes: null,
    uploaded_by: userId,
    kind: 'order_pdf',
  })

  if (insertError) {
    await db.storage.from(BUCKET).remove([storagePath])
    return { error: insertError.message }
  }

  await syncPrimaryOrderPdf(db, workOrderId)

  revalidatePath('/admin/work-orders')
  revalidatePath(`/admin/work-orders/${workOrderId}`)
  revalidatePath('/staff')
  revalidatePath('/portal')
  return { ok: true }
}

export async function uploadMaterialReceiptsBatch(workOrderId: string, formData: FormData) {
  await requireRole('admin', 'engineer', 'technician')
  const { userId } = await getAuthContext()

  const rawFiles = formData
    .getAll('files')
    .filter((entry): entry is File => entry instanceof File && entry.size > 0)

  if (rawFiles.length === 0) {
    return { error: 'Selecciona al menos un archivo PDF.' }
  }

  for (const file of rawFiles) {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      return { error: `El archivo "${file.name}" no es un PDF válido.` }
    }
  }

  const totalBytes = rawFiles.reduce((acc, f) => acc + f.size, 0)
  if (totalBytes > MAX_UPLOAD_BYTES) {
    return { error: 'El conjunto de PDFs supera el límite de 50 MB.' }
  }

  const amount = Number(formData.get('amount') ?? 0)
  const notes = String(formData.get('notes') ?? '').trim()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const lockedError = await assertWorkOrderEditable(db, workOrderId)
  if (lockedError) return { error: lockedError }

  const { count, error: countError } = await db
    .from('work_order_receipts')
    .select('id', { count: 'exact', head: true })
    .eq('work_order_id', workOrderId)

  if (countError) return { error: countError.message }

  const currentCount = count ?? 0
  const remainingSlots = MAX_RECEIPTS_PER_ORDER - currentCount

  if (remainingSlots <= 0) {
    return {
      error: `Esta orden ya alcanzó el límite máximo de ${MAX_RECEIPTS_PER_ORDER} recibos PDF.`,
    }
  }

  if (rawFiles.length > remainingSlots) {
    return {
      error: `Solo puedes subir ${remainingSlots} PDF(s) más (límite: ${MAX_RECEIPTS_PER_ORDER} por orden).`,
    }
  }

  const perFileAmount =
    Number.isFinite(amount) && amount > 0 ? amount / rawFiles.length : 0

  const rowsToInsert: Array<{
    work_order_id: string
    file_name: string
    storage_path: string
    amount: number
    notes: string | null
    uploaded_by: string | null
  }> = []

  const uploadedPaths: string[] = []

  for (const file of rawFiles) {
    const storagePath = `receipts/${workOrderId}/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`
    const buffer = Buffer.from(await file.arrayBuffer())

    const { error: uploadError } = await db.storage
      .from(BUCKET)
      .upload(storagePath, buffer, { contentType: 'application/pdf', upsert: false })

    if (uploadError) {
      if (uploadedPaths.length > 0) {
        await db.storage.from(BUCKET).remove(uploadedPaths)
      }
      return { error: `Error subiendo "${file.name}": ${uploadError.message}` }
    }

    uploadedPaths.push(storagePath)
    rowsToInsert.push({
      work_order_id: workOrderId,
      file_name: file.name,
      storage_path: storagePath,
      amount: perFileAmount,
      notes: notes || null,
      uploaded_by: userId,
    })
  }

  const { error: insertError } = await db.from('work_order_receipts').insert(rowsToInsert)
  if (insertError) {
    await db.storage.from(BUCKET).remove(uploadedPaths)
    return { error: insertError.message }
  }

  await recalculateMaterialCost(db, workOrderId)

  revalidatePath('/admin/work-orders')
  revalidatePath(`/admin/work-orders/${workOrderId}`)
  return { ok: true }
}

export async function uploadMaterialReceiptPdf(workOrderId: string, formData: FormData) {
  await requireRole('admin', 'engineer', 'technician')
  const { userId } = await getAuthContext()
  const file = formData.get('file') as File | null
  const amount = Number(formData.get('amount') ?? 0)
  const notes = String(formData.get('notes') ?? '').trim()

  if (!file || file.size === 0) return { error: 'Selecciona el PDF del recibo.' }
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    return { error: 'El recibo debe ser un archivo PDF.' }
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { error: 'El PDF supera el límite de 50 MB.' }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const lockedError = await assertWorkOrderEditable(db, workOrderId)
  if (lockedError) return { error: lockedError }

  const { count, error: countError } = await db
    .from('work_order_receipts')
    .select('id', { count: 'exact', head: true })
    .eq('work_order_id', workOrderId)

  if (countError) return { error: countError.message }
  if ((count ?? 0) >= MAX_RECEIPTS_PER_ORDER) {
    return {
      error: `Esta orden ya alcanzó el límite máximo de ${MAX_RECEIPTS_PER_ORDER} recibos PDF.`,
    }
  }

  const storagePath = `receipts/${workOrderId}/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`
  const buffer = Buffer.from(await file.arrayBuffer())

  const { error: uploadError } = await db.storage
    .from(BUCKET)
    .upload(storagePath, buffer, { contentType: 'application/pdf', upsert: false })

  if (uploadError) return { error: uploadError.message }

  const { error: insertError } = await db.from('work_order_receipts').insert({
    work_order_id: workOrderId,
    file_name: file.name,
    storage_path: storagePath,
    amount: Number.isFinite(amount) ? amount : 0,
    notes: notes || null,
    uploaded_by: userId,
  })

  if (insertError) return { error: insertError.message }

  await recalculateMaterialCost(db, workOrderId)

  revalidatePath('/admin/work-orders')
  revalidatePath(`/admin/work-orders/${workOrderId}`)
  return { ok: true }
}

export async function deleteMaterialReceipt(receiptId: string, workOrderId: string, storagePath: string) {
  await requireRole('admin', 'engineer')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const lockedError = await assertWorkOrderEditable(db, workOrderId)
  if (lockedError) return { error: lockedError }

  await db.storage.from(BUCKET).remove([storagePath])
  const { error } = await db.from('work_order_receipts').delete().eq('id', receiptId)
  if (error) return { error: error.message }

  await recalculateMaterialCost(db, workOrderId)

  revalidatePath('/admin/work-orders')
  revalidatePath(`/admin/work-orders/${workOrderId}`)
  return { ok: true }
}

export async function getSignedDocUrl(storagePath: string) {
  await requireRole('admin', 'engineer', 'technician', 'client')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any
  const { data, error } = await db.storage.from(BUCKET).createSignedUrl(storagePath, 60 * 10)
  if (error) return { error: error.message }
  return { url: data.signedUrl }
}
