import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { getProfile } from '@/lib/supabase/get-profile'
import { isAdminOrEngineer } from '@/lib/auth/roles'
import { saveEvent, toggleNeedItem, deleteEvent, type NeedItem } from './actions'

const box = 'w-full rounded-md border bg-card px-2 py-1.5 text-sm'

function formatBogotaDate(isoStr: string | null | undefined): string {
  if (!isoStr) return ''
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(isoStr))
}

function formatBogotaTime(isoStr: string | null | undefined): string {
  if (!isoStr) return ''
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Bogota',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(isoStr))
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ d?: string; edit?: string }>
}) {
  const sp = await searchParams
  const profile = await getProfile()
  const canManage = isAdminOrEngineer(profile?.role)
  const isClient = profile?.role === 'client'
  const customerId = profile?.customer_id ?? null

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.d ?? '') ? sp.d! : today
  const [y, m] = day.split('-').map(Number)
  const iso = (date: Date) => date.toISOString().slice(0, 10)
  const first = iso(new Date(Date.UTC(y, m - 1, 1)))
  const last = iso(new Date(Date.UTC(y, m, 0)))
  const offset = (new Date(first).getUTCDay() + 6) % 7

  const rangeStart = `${first}T00:00:00-05:00`
  const rangeEnd = `${last}T23:59:59-05:00`

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createClient()) as any

  let eventsQuery = db
    .from('calendar_events')
    .select('*, customers:client_id(name)')
    .gte('start_at', rangeStart)
    .lte('start_at', rangeEnd)
    .order('start_at', { ascending: true })

  if (isClient) {
    eventsQuery = eventsQuery.eq('visible_to_client', true)
    if (customerId) eventsQuery = eventsQuery.eq('client_id', customerId)
  }

  const [monthRes, customersRes, ordersRes] = await Promise.all([
    eventsQuery,
    canManage ? db.from('customers').select('id, name').order('name') : Promise.resolve({ data: [] }),
    db.from('work_orders').select('id, wo_number, start_date').gte('start_date', first).lte('start_date', last),
  ])

  if (monthRes.error) {
    return <p className="text-sm text-destructive">No se pudo cargar el calendario: {monthRes.error.message}</p>
  }

  /* eslint-disable @typescript-eslint/no-explicit-any */
  const rawEvents: any[] = monthRes.data ?? []
  const events = rawEvents.map((e) => ({
    ...e,
    customer_id: e.client_id ?? e.customer_id ?? '',
    event_date: formatBogotaDate(e.start_at),
    event_time: formatBogotaTime(e.start_at),
    items: (Array.isArray(e.required_items) ? e.required_items : []) as NeedItem[],
  }))

  const editing = canManage ? events.find((e) => e.id === sp.edit) : undefined
  const editingNeedsText =
    editing?.items
      ?.map((i: NeedItem) => `${i.checked ? '[x]' : '[ ]'} ${i.label}`)
      .join('\n') ?? ''

  const title = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(first)
  )
  const go = (n: number) => `/admin/calendar?d=${iso(new Date(Date.UTC(y, m - 1 + n, 1)))}`
  const dayEvents = events.filter((e) => e.event_date === day)

  return (
    <div className={canManage ? 'grid gap-6 xl:grid-cols-[1fr_20rem]' : 'space-y-4'}>
      <section className="space-y-3">
        <div className="flex items-center justify-between text-sm">
          <h1 className="text-xl font-semibold first-letter:uppercase">{title}</h1>
          <div className="flex gap-4">
            <Link href={go(-1)}>Anterior</Link>
            <Link href="/admin/calendar">Hoy</Link>
            <Link href={go(1)}>Siguiente</Link>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-px border bg-border text-xs">
          {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((n) => (
            <div key={n} className="bg-card p-1 font-medium">
              {n}
            </div>
          ))}
          {Array.from({ length: offset }, (_, i) => (
            <div key={`x${i}`} className="bg-muted" />
          ))}
          {Array.from({ length: Number(last.slice(8)) }, (_, i) => {
            const date = `${first.slice(0, 8)}${String(i + 1).padStart(2, '0')}`
            return (
              <Link
                key={date}
                href={`/admin/calendar?d=${date}`}
                className={`min-h-20 min-w-0 bg-card p-1 ${date === day ? 'ring-2 ring-inset ring-primary' : ''}`}
              >
                <span className={date === today ? 'font-bold underline' : ''}>{i + 1}</span>
                {events
                  .filter((e) => e.event_date === date)
                  .map((e) => (
                    <div key={e.id} className="truncate">
                      {e.title}
                    </div>
                  ))}
                {!isClient &&
                  (ordersRes.data ?? [])
                    .filter((o: any) => o.start_date === date)
                    .map((o: any) => (
                      <div key={o.id} className="truncate text-muted-foreground">
                        OT {o.wo_number}
                      </div>
                    ))}
              </Link>
            )
          })}
        </div>

        <h2 className="font-semibold">Agenda del {day}</h2>
        {dayEvents.length === 0 && (
          <p className="text-sm text-muted-foreground">Nada programado para este día.</p>
        )}
        {dayEvents.map((e) => (
          <article key={e.id} className="space-y-2 rounded-md border bg-card p-3 text-sm">
            <p className="font-medium">
              {e.event_time} {e.title}
            </p>
            {!isClient && e.customers?.name && <p>Cliente: {e.customers.name}</p>}
            {e.location && <p className="text-muted-foreground">Ubicación: {e.location}</p>}

            {e.items.length > 0 && (
              <div className="space-y-1">
                <p className="font-medium">Materiales / Necesidades:</p>
                <ul className="space-y-1">
                  {e.items.map((item: NeedItem, idx: number) => (
                    <li key={item.id ?? `${e.id}-${idx}`}>
                      {canManage ? (
                        <form action={toggleNeedItem.bind(null, e.id, item.id)}>
                          <button type="submit" className="flex items-center gap-2 text-left hover:underline">
                            <span>{item.checked ? '☑' : '☐'}</span>
                            <span className={item.checked ? 'line-through opacity-60' : ''}>{item.label}</span>
                          </button>
                        </form>
                      ) : (
                        <span className="flex items-center gap-2">
                          <span>{item.checked ? '☑' : '☐'}</span>
                          <span className={item.checked ? 'line-through opacity-60' : ''}>{item.label}</span>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {e.description && <p className="whitespace-pre-line text-muted-foreground">{e.description}</p>}

            {canManage && (
              <div className="flex gap-4 underline">
                <Link href={`/admin/calendar?d=${day}&edit=${e.id}`}>Editar</Link>
                <details>
                  <summary>Eliminar</summary>
                  <form action={deleteEvent.bind(null, e.id)}>
                    <button className="text-destructive">Confirmar</button>
                  </form>
                </details>
              </div>
            )}
          </article>
        ))}
      </section>

      {canManage && (
        <aside className="space-y-6">
          <form key={editing?.id ?? day} action={saveEvent} className="space-y-2">
            <h2 className="font-semibold">{editing ? 'Editar evento' : 'Nuevo evento'}</h2>
            <input type="hidden" name="id" value={editing?.id ?? ''} />
            <input name="title" required placeholder="Título" aria-label="Título" defaultValue={editing?.title ?? ''} className={box} />
            <input name="event_date" type="date" required aria-label="Fecha" defaultValue={editing?.event_date ?? day} className={box} />
            <input name="event_time" type="time" aria-label="Hora" defaultValue={editing?.event_time ?? '08:00'} className={box} />
            <select name="customer_id" aria-label="Cliente" defaultValue={editing?.customer_id ?? ''} className={box}>
              <option value="">Sin cliente</option>
              {(customersRes.data ?? []).map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input name="location" placeholder="Ubicación / dirección" aria-label="Ubicación" defaultValue={editing?.location ?? ''} className={box} />
            <textarea
              name="needs"
              rows={3}
              placeholder="Materiales o necesidades (uno por línea)"
              aria-label="Materiales o necesidades"
              defaultValue={editingNeedsText}
              className={box}
            />
            <textarea
              name="description"
              rows={2}
              placeholder="Descripción o notas"
              aria-label="Descripción o notas"
              defaultValue={editing?.description ?? ''}
              className={box}
            />
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="visible_to_client" defaultChecked={editing?.visible_to_client ?? true} />
              Visible para el cliente
            </label>
            <button type="submit" className="w-full rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">
              {editing ? 'Guardar cambios' : 'Crear evento'}
            </button>
          </form>
        </aside>
      )}
    </div>
  )
}
