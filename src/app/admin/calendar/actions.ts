'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = async () => (await createClient()) as any

export interface NeedItem {
  id: string
  label: string
  checked: boolean
}

function buildIsoFromBogota(dateStr: string, timeStr?: string | null): string {
  const safeTime = timeStr && /^\d{2}:\d{2}(:\d{2})?$/.test(timeStr)
    ? (timeStr.length === 5 ? `${timeStr}:00` : timeStr)
    : '08:00:00'
  // Colombia es UTC-5 sin horario de verano
  return `${dateStr}T${safeTime}-05:00`
}

function parseNeedsToItems(needsText: string | null, existingItems?: NeedItem[]): NeedItem[] {
  if (!needsText) return []
  const lines = needsText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  return lines.map((raw, idx) => {
    const checkedMatch = /^\[[xX]\]\s*/.test(raw)
    const cleanLabel = raw.replace(/^\s*\[[ xX]\]\s*/, '').trim()
    const prev = existingItems?.[idx]
    return {
      id: prev?.id ?? `need-${idx}-${cleanLabel.slice(0, 12)}`,
      label: cleanLabel,
      checked: checkedMatch || Boolean(prev?.checked),
    }
  })
}

export async function saveEvent(form: FormData) {
  const v = (k: string) => String(form.get(k) ?? '').trim() || null
  const id = v('id')
  const title = v('title')
  const eventDate = v('event_date')
  const eventTime = v('event_time')
  const description = v('description') ?? v('notes')
  const location = v('location')
  const needsRaw = v('needs')
  const customerId = v('customer_id') || v('client_id')

  if (!title || !eventDate) {
    throw new Error('El título y la fecha son obligatorios')
  }

  const startAt = buildIsoFromBogota(eventDate, eventTime)
  const requiredItems = parseNeedsToItems(needsRaw)

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const payload: Record<string, unknown> = {
    title,
    description,
    location,
    start_at: startAt,
    end_at: startAt,
    required_items: requiredItems,
    client_id: customerId,
    customer_id: customerId,
    visible_to_client: form.get('visible_to_client') === 'on',
  }

  const table = (await db()).from('calendar_events')
  const { error } = id
    ? await table.update(payload).eq('id', id)
    : await table.insert({ ...payload, created_by: user?.id ?? null })

  if (error) throw new Error(error.message)
  revalidatePath('/admin/calendar')
  redirect(`/admin/calendar?d=${eventDate}`)
}

export async function toggleNeedItem(eventId: string, itemId: string) {
  const { data: row, error: fetchError } = await (await db())
    .from('calendar_events')
    .select('required_items')
    .eq('id', eventId)
    .single()

  if (fetchError || !row) throw new Error(fetchError?.message ?? 'Evento no encontrado')

  const items: NeedItem[] = Array.isArray(row.required_items) ? row.required_items : []
  const updated = items.map((item) =>
    item.id === itemId ? { ...item, checked: !item.checked } : item
  )

  const { error } = await (await db())
    .from('calendar_events')
    .update({ required_items: updated })
    .eq('id', eventId)

  if (error) throw new Error(error.message)
  revalidatePath('/admin/calendar')
}

export async function deleteEvent(id: string) {
  const { error } = await (await db()).from('calendar_events').delete().eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/admin/calendar')
}
