import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CalendarDays, ExternalLink, FileText, Package, ClipboardList } from 'lucide-react'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getProfile } from '@/lib/supabase/get-profile'
import { signOut } from '@/lib/actions/auth'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export const dynamic = 'force-dynamic'

const STATUS_LABELS: Record<string, string> = {
  draft: 'Borrador',
  in_progress: 'En ejecución',
  completed: 'Completada',
  cancelled: 'Cancelada',
}

const TYPE_LABELS: Record<string, string> = {
  maintenance: 'Mantenimiento',
  installation: 'Instalación',
  manufacture: 'Fabricación ASME',
  fabrication: 'Fabricación estructural',
}

type OrderPdfDoc = {
  id: string
  work_order_id: string
  file_name: string
  storage_path: string
  notes: string | null
  signedUrl: string | null
}

type MaterialRow = {
  work_order_id: string
  quantity: number | null
  unit: string | null
  material_name: string
}

type CustomerRow = {
  id: string
  name: string
  tax_id: string | null
}

type PortalOrderRow = {
  id: string
  wo_number: string
  wo_type: string
  status: string
  start_date: string | null
  end_date: string | null
  notes: string | null
  order_pdf_path: string | null
  order_pdf_name: string | null
  assets: { tag: string; serial_number: string | null } | null
}

type PortalAssetRow = {
  id: string
  tag: string
  serial_number: string | null
}

export default async function PortalPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>
}) {
  const { status: rawStatus } = await searchParams
  const activeStatus =
    rawStatus && Object.prototype.hasOwnProperty.call(STATUS_LABELS, rawStatus)
      ? rawStatus
      : 'all'

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')
  if (user.user_metadata?.must_change_password === true) {
    redirect('/cambiar-contrasena')
  }

  const profile = await getProfile()
  if (!profile) redirect('/login')
  if (profile.role === 'engineer' || profile.role === 'admin') redirect('/admin')
  if (profile.role === 'technician') redirect('/staff')

  const customerId = profile.customer_id?.trim() || null

  if (!customerId) {
    return (
      <main className="mx-auto max-w-4xl space-y-6 p-6 text-sm">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div>
            <h1 className="text-xl font-semibold">Mis trabajos con COLMETGAS</h1>
            <p className="text-xs text-muted-foreground">{profile.full_name || user.email}</p>
          </div>
          <form action={signOut}>
            <button type="submit" className="underline">
              Cerrar sesión
            </button>
          </form>
        </header>
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            Tu cuenta de cliente aún no está vinculada a una empresa. Contacta a COLMETGAS para
            asignar tu perfil.
          </CardContent>
        </Card>
      </main>
    )
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const [customerRes, ordersRes, assetsRes, staffRosterRes] = await Promise.all([
    db.from('customers').select('id, name, tax_id').eq('id', customerId).maybeSingle(),
    db
      .from('work_orders')
      .select(
        'id, wo_number, wo_type, status, start_date, end_date, notes, order_pdf_path, order_pdf_name, assets(tag, serial_number)',
      )
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false }),
    db
      .from('assets')
      .select('id, tag, serial_number')
      .eq('customer_id', customerId)
      .order('tag'),
    db
      .from('employee_records')
      .select('position_title, employment_status, profiles(full_name)')
      .eq('employment_status', 'active'),
  ])

  const customer = (customerRes.data ?? null) as CustomerRow | null
  const allOrders = (ordersRes.data ?? []) as PortalOrderRow[]
  const assets = (assetsRes.data ?? []) as PortalAssetRow[]
  const allowedOrderIds = allOrders.map((o) => o.id)

  const pdfsByOrder = new Map<string, OrderPdfDoc[]>()
  const materialsByOrder = new Map<string, MaterialRow[]>()
  let pdfsError = false

  if (allowedOrderIds.length > 0) {
    const [{ data: rawPdfs, error }, { data: rawMaterials }] = await Promise.all([
      db
        .from('work_order_pdfs')
        .select('id, work_order_id, file_name, storage_path, notes')
        .in('work_order_id', allowedOrderIds)
        .order('created_at', { ascending: false }),
      db
        .from('work_order_materials')
        .select('work_order_id, quantity, material_batches(unit, materials(name))')
        .in('work_order_id', allowedOrderIds),
    ])

    if (error) {
      pdfsError = true
    } else {
      const allowedSet = new Set(allowedOrderIds)
      const signedPdfs: OrderPdfDoc[] = await Promise.all(
        ((rawPdfs ?? []) as Omit<OrderPdfDoc, 'signedUrl'>[])
          .filter((doc) => allowedSet.has(doc.work_order_id))
          .map(async (doc) => {
            const { data: signed } = await db.storage
              .from('work-order-docs')
              .createSignedUrl(doc.storage_path, 60 * 15)
            return {
              ...doc,
              notes: doc.notes ?? null,
              signedUrl: signed?.signedUrl ?? null,
            }
          }),
      )

      for (const doc of signedPdfs) {
        const current = pdfsByOrder.get(doc.work_order_id) ?? []
        current.push(doc)
        pdfsByOrder.set(doc.work_order_id, current)
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const m of (rawMaterials ?? []) as any[]) {
      const row: MaterialRow = {
        work_order_id: m.work_order_id,
        quantity: m.quantity ?? null,
        unit: m.material_batches?.unit ?? null,
        material_name: m.material_batches?.materials?.name ?? 'Material',
      }
      const list = materialsByOrder.get(m.work_order_id) ?? []
      list.push(row)
      materialsByOrder.set(m.work_order_id, list)
    }
  }

  for (const o of allOrders) {
    const existing = pdfsByOrder.get(o.id) ?? []
    if (existing.length === 0 && o.order_pdf_path) {
      const { data: signed } = await db.storage
        .from('work-order-docs')
        .createSignedUrl(o.order_pdf_path, 60 * 15)
      pdfsByOrder.set(o.id, [
        {
          id: `legacy-${o.id}`,
          work_order_id: o.id,
          file_name: o.order_pdf_name ?? 'Documento de orden.pdf',
          storage_path: o.order_pdf_path,
          notes: null,
          signedUrl: signed?.signedUrl ?? null,
        },
      ])
    }
  }

  const filteredOrders =
    activeStatus !== 'all' ? allOrders.filter((o) => o.status === activeStatus) : allOrders

  const inProgressCount = allOrders.filter((o) => o.status === 'in_progress').length
  const completedCount = allOrders.filter((o) => o.status === 'completed').length
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const staffRoster = (staffRosterRes.data ?? []) as any[]

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-xl font-semibold">
            {customer?.name ? `Portal Cliente — ${customer.name}` : 'Mis trabajos con COLMETGAS'}
          </h1>
          <p className="text-xs text-muted-foreground">
            {profile.full_name || user.email}
            {customer?.tax_id ? ` · NIT ${customer.tax_id}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <Link href="/admin/calendar" className="inline-flex items-center gap-1 text-xs underline">
            <CalendarDays className="h-3.5 w-3.5" />
            Calendario
          </Link>
          <form action={signOut}>
            <button type="submit" className="underline">
              Cerrar sesión
            </button>
          </form>
        </div>
      </header>

      {(ordersRes.error || assetsRes.error || pdfsError) && (
        <p className="text-destructive">
          No se pudo cargar parte de la información. Recargue la página.
        </p>
      )}

      <section className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center justify-between pt-4">
            <div>
              <p className="text-xs text-muted-foreground">Órdenes totales</p>
              <p className="text-lg font-semibold">{allOrders.length}</p>
            </div>
            <ClipboardList className="h-5 w-5 text-muted-foreground" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between pt-4">
            <div>
              <p className="text-xs text-muted-foreground">En ejecución / Completadas</p>
              <p className="text-lg font-semibold">
                {inProgressCount} / {completedCount}
              </p>
            </div>
            <Badge variant="secondary">Seguimiento</Badge>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between pt-4">
            <div>
              <p className="text-xs text-muted-foreground">Equipos registrados</p>
              <p className="text-lg font-semibold">{assets.length}</p>
            </div>
            <Package className="h-5 w-5 text-muted-foreground" />
          </CardContent>
        </Card>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Órdenes de trabajo</h2>
          <div className="flex flex-wrap gap-1.5">
            <Link href="/portal">
              <Badge variant={activeStatus === 'all' ? 'default' : 'outline'}>Todas</Badge>
            </Link>
            {Object.entries(STATUS_LABELS).map(([key, label]) => (
              <Link key={key} href={`/portal?status=${key}`}>
                <Badge variant={activeStatus === key ? 'default' : 'outline'}>{label}</Badge>
              </Link>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {filteredOrders.map((o) => {
            const docs = pdfsByOrder.get(o.id) ?? []
            const mats = materialsByOrder.get(o.id) ?? []
            return (
              <Card key={o.id}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="font-mono text-base">
                      {o.wo_number}{' '}
                      <span className="font-sans text-sm font-normal text-muted-foreground">
                        · {TYPE_LABELS[o.wo_type] ?? o.wo_type.replaceAll('_', ' ')}
                      </span>
                    </CardTitle>
                    <Badge variant={o.status === 'completed' ? 'secondary' : 'default'}>
                      {STATUS_LABELS[o.status] ?? o.status.replaceAll('_', ' ')}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
                    <span>Inicio: {o.start_date ?? 'sin fecha'}</span>
                    <span>Fin: {o.end_date ?? 'sin fecha'}</span>
                    {o.assets?.tag && (
                      <span>
                        Equipo: <strong className="text-foreground">{o.assets.tag}</strong>
                        {o.assets.serial_number ? ` (serie ${o.assets.serial_number})` : ''}
                      </span>
                    )}
                  </div>

                  {o.notes && <p className="whitespace-pre-line text-sm">{o.notes}</p>}

                  {mats.length > 0 && (
                    <div className="space-y-1 border-t pt-2.5 text-xs">
                      <p className="font-medium text-muted-foreground">
                        Materiales utilizados (sin precios)
                      </p>
                      <ul className="list-disc pl-4">
                        {mats.map((m, idx) => (
                          <li key={`${o.id}-mat-${idx}`}>
                            {m.material_name} — {m.quantity ?? 0} {m.unit ?? ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {docs.length > 0 && (
                    <div className="space-y-1.5 border-t pt-2.5">
                      <p className="text-xs font-medium text-muted-foreground">
                        Documentos y evidencias ({docs.length})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {docs.map((doc) =>
                          doc.signedUrl ? (
                            <a
                              key={doc.id}
                              href={doc.signedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary hover:text-primary-foreground"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              <span className="max-w-[220px] truncate">{doc.file_name}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span
                              key={doc.id}
                              className="rounded-full border px-3 py-1 text-xs text-muted-foreground"
                            >
                              {doc.file_name}
                            </span>
                          ),
                        )}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      </section>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Equipo técnico (ficha técnica)</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2">
          {staffRoster.map((person, idx) => (
            <div key={idx} className="rounded-md border px-3 py-2 text-xs">
              <p className="font-medium">{person.profiles?.full_name || 'Integrante COLMETGAS'}</p>
              <p className="text-muted-foreground">{person.position_title || 'Técnico operativo'}</p>
            </div>
          ))}
          {!staffRoster.length && (
            <p className="text-muted-foreground">Sin fichas técnicas publicadas.</p>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
