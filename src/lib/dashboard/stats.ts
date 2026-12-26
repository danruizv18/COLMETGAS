import { createServiceClient } from '@/lib/supabase/server'

export type DueItem = {
  asset_id: string
  tag: string
  customer: string | null
  next_due_date: string
  days: number // negativo = vencida
}

const MS_DAY = 86_400_000

/**
 * Estadísticas operativas compartidas por los portales de administrador e ingeniero.
 * Solo cuenta la ÚLTIMA inspección de cada activo (una inspección vieja ya repetida no está "vencida").
 */
export async function getOperationalStats() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any
  const today = new Date()
  const todayStr = today.toISOString().split('T')[0]

  const [assetsRes, inspRes, woRes, custRes, empRes] = await Promise.all([
    db.from('assets').select('id, tag, status, customers(name)').neq('status', 'decommissioned'),
    db
      .from('asset_inspections')
      .select('asset_id, inspection_date, next_due_date')
      .order('inspection_date', { ascending: false }),
    db.from('work_orders').select('id, wo_number, status, wo_type, start_date, customers(name)').order('created_at', { ascending: false }),
    db.from('customers').select('id', { count: 'exact', head: true }),
    db.from('employee_records').select('id, employment_status, clearance_status'),
  ])

  const assets = (assetsRes.data ?? []) as { id: string; tag: string; status: string; customers: { name: string } | null }[]
  const byAsset = new Map(assets.map((a) => [a.id, a]))

  const latest = new Map<string, { next_due_date: string | null }>()
  for (const i of (inspRes.data ?? []) as { asset_id: string; next_due_date: string | null }[]) {
    if (!latest.has(i.asset_id)) latest.set(i.asset_id, i) // ya viene ordenado desc
  }

  const overdue: DueItem[] = []
  const dueSoon: DueItem[] = []
  for (const [assetId, insp] of latest) {
    const asset = byAsset.get(assetId)
    if (!asset || !insp.next_due_date) continue
    const days = Math.round((new Date(insp.next_due_date).getTime() - new Date(todayStr).getTime()) / MS_DAY)
    const item: DueItem = {
      asset_id: assetId,
      tag: asset.tag,
      customer: asset.customers?.name ?? null,
      next_due_date: insp.next_due_date,
      days,
    }
    if (days < 0) overdue.push(item)
    else if (days <= 30) dueSoon.push(item)
  }
  overdue.sort((a, b) => a.days - b.days)
  dueSoon.sort((a, b) => a.days - b.days)

  const neverInspected = assets.filter((a) => !latest.has(a.id)).length

  const orders = (woRes.data ?? []) as {
    id: string
    wo_number: string
    status: string
    wo_type: string
    start_date: string | null
    customers: { name: string } | null
  }[]
  const woByStatus = orders.reduce<Record<string, number>>((acc, o) => {
    acc[o.status] = (acc[o.status] ?? 0) + 1
    return acc
  }, {})

  const employees = (empRes.data ?? []) as { employment_status: string; clearance_status: string }[]

  return {
    totalAssets: assets.length,
    neverInspected,
    overdue,
    dueSoon,
    orders,
    woByStatus,
    activeOrders: orders.filter((o) => o.status === 'in_progress'),
    customers: custRes.count ?? 0,
    activeEmployees: employees.filter((e) => e.employment_status === 'active').length,
    pendingClearance: employees.filter((e) => e.clearance_status !== 'cleared' && e.employment_status !== 'active').length,
  }
}
