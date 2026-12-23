import Link from 'next/link'
import { redirect } from 'next/navigation'
import { FileText, ExternalLink } from 'lucide-react'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { getProfile } from '@/lib/supabase/get-profile'
import { signOut } from '@/lib/actions/auth'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export const dynamic = 'force-dynamic'

const DOC_TYPE_LABELS: Record<string, string> = {
  paz_y_salvo: 'Paz y salvo',
  certificado_laboral: 'Certificado laboral',
  contrato: 'Contrato',
  sst: 'SST / Carnet',
  otro: 'Otro',
}

const CLEARANCE_LABELS: Record<string, string> = {
  pending: 'Pendiente de validación',
  in_review: 'En revisión por empresa',
  cleared: 'Paz y salvo aprobado',
  blocked: 'Bloqueado por pendiente/deuda',
}

const cop = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

export default async function StaffPortalPage() {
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
  if (profile.role === 'client') redirect('/portal')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const [{ data: emp }, { data: rawAssigned }] = await Promise.all([
    db
      .from('employee_records')
      .select(
        'id, document_number, position_title, hire_date, employment_status, phone, clearance_status, pending_debt_cop, clearance_notes',
      )
      .eq('profile_id', profile.id)
      .maybeSingle(),
    db
      .from('work_order_technicians')
      .select(
        'role_note, work_orders(id, wo_number, wo_type, status, start_date, end_date, notes, customers(name))',
      )
      .eq('technician_id', profile.id),
  ])

  const assigned = (rawAssigned ?? []).filter((row: any) => row.work_orders !== null)

  let openDebts: any[] = []
  let documents: any[] = []

  if (emp?.id) {
    const [{ data: rawDebts }, { data: rawDocs }] = await Promise.all([
      db
        .from('employee_debts')
        .select('id, category, description, amount_cop, status, created_at')
        .eq('employee_id', emp.id)
        .eq('status', 'open')
        .order('created_at', { ascending: false }),
      db
        .from('employee_documents')
        .select('id, doc_type, title, file_name, storage_path, issued_date, notes')
        .eq('employee_id', emp.id)
        .order('created_at', { ascending: false }),
    ])

    openDebts = rawDebts ?? []
    documents = await Promise.all(
      (rawDocs ?? []).map(async (doc: any) => {
        const { data: signed } = await db.storage
          .from('work-order-docs')
          .createSignedUrl(doc.storage_path, 60 * 15)
        return { ...doc, signedUrl: signed?.signedUrl ?? null }
      }),
    )
  }

  const text = (s: string) => s.replaceAll('_', ' ')
  const clearance = emp?.clearance_status ?? 'pending'

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-xl font-semibold">Portal de Personal — COLMETGAS</h1>
          <p className="text-xs text-muted-foreground">
            {profile.full_name || user.email} · {emp?.position_title ?? 'Técnico'}
            {emp?.document_number ? ` · CC ${emp.document_number}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-4">
          {profile.role === 'engineer' && (
            <Link href="/engineer" className="text-xs underline">
              Mando Total
            </Link>
          )}
          {profile.role === 'admin' && (
            <Link href="/admin" className="text-xs underline">
              Panel Admin
            </Link>
          )}
          <form action={signOut}>
            <button type="submit" className="underline">
              Cerrar sesión
            </button>
          </form>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Estado de paz y salvo</p>
            <p className="font-medium">{CLEARANCE_LABELS[clearance] ?? clearance}</p>
            {emp?.clearance_notes && (
              <p className="mt-1 text-xs text-muted-foreground">{emp.clearance_notes}</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Pendientes / Deudas abiertas</p>
            <p className="font-mono font-semibold text-destructive">
              {cop.format(Number(emp?.pending_debt_cop ?? 0))}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-muted-foreground">Fecha de ingreso</p>
            <p className="font-medium">{emp?.hire_date ?? '—'}</p>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Conceptos pendientes reportados por la empresa ({openDebts.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {openDebts.map((d) => (
            <div
              key={d.id}
              className="flex items-center justify-between rounded-md border px-3 py-2"
            >
              <div>
                <p className="font-medium">{d.description}</p>
                <p className="text-xs text-muted-foreground capitalize">{d.category}</p>
              </div>
              <span className="font-mono font-semibold">
                {cop.format(Number(d.amount_cop || 0))}
              </span>
            </div>
          ))}
          {!openDebts.length && (
            <p className="py-2 text-muted-foreground">No tienes deudas ni pendientes abiertos.</p>
          )}
        </CardContent>
      </Card>

      <Card id="documents">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Mis paz y salvos y documentos ({documents.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2.5"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-primary" />
                  <span className="font-medium">{doc.title}</span>
                  <Badge variant="outline">
                    {DOC_TYPE_LABELS[doc.doc_type] ?? text(doc.doc_type)}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {doc.file_name} · Emitido: {doc.issued_date}
                </p>
              </div>
              {doc.signedUrl && (
                <a
                  href={doc.signedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary hover:bg-primary hover:text-primary-foreground"
                >
                  Ver / Descargar PDF
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          ))}
          {!documents.length && (
            <p className="py-4 text-center text-muted-foreground">
              Aún no tienes paz y salvos emitidos.
            </p>
          )}
        </CardContent>
      </Card>

      <Card id="work-orders">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Órdenes de trabajo asignadas ({assigned.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {assigned.map((row: any) => {
            const wo = row.work_orders
            return (
              <article key={wo.id} className="rounded-md border bg-card p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono font-medium">
                    {wo.wo_number}{' '}
                    <span className="font-sans font-normal text-muted-foreground">
                      · {wo.customers?.name ?? 'Cliente'}
                    </span>
                  </p>
                  <Badge variant="secondary">{text(wo.status)}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Tipo: {text(wo.wo_type)} · Inicio: {wo.start_date ?? 'sin fecha'} · Fin:{' '}
                  {wo.end_date ?? 'sin fecha'}
                </p>
              </article>
            )
          })}
          {!assigned.length && (
            <p className="py-4 text-center text-muted-foreground">
              No tienes órdenes de trabajo asignadas por el momento.
            </p>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
