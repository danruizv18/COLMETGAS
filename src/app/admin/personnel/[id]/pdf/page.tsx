import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { createServiceClient as createClient } from '@/lib/supabase/server'
import { requireRole } from '@/lib/supabase/require-role'
import { PrintDocumentButton } from '@/components/admin/print-document-button'
import { buttonVariants } from '@/components/ui/button'

export const dynamic = 'force-dynamic'

type DocKind = 'paz_y_salvo' | 'certificado_laboral' | 'ficha'

const cop = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

function formatDateEs(value?: string | null) {
  if (!value) return 'No registrada'
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('es-CO', { dateStyle: 'long' }).format(date)
}

export default async function PersonnelPdfPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ type?: string }>
}) {
  const { id } = await params
  const { type } = await searchParams
  await requireRole('admin', 'engineer')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createClient()) as any

  const docType: DocKind =
    type === 'certificado_laboral' || type === 'ficha' ? type : 'paz_y_salvo'

  const [{ data: profile }, { data: emp }] = await Promise.all([
    db.from('profiles').select('id, full_name, role').eq('id', id).maybeSingle(),
    db.from('employee_records').select('*').eq('profile_id', id).maybeSingle(),
  ])

  if (!profile) notFound()

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let debts: any[] = []
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let clearanceItems: any[] = []

  if (emp?.id) {
    const [{ data: rawDebts }, { data: rawClearance }] = await Promise.all([
      db
        .from('employee_debts')
        .select('*')
        .eq('employee_id', emp.id)
        .order('created_at', { ascending: false }),
      db
        .from('personnel_clearance_items')
        .select('*')
        .eq('personnel_id', emp.id)
        .order('created_at', { ascending: true }),
    ])
    debts = rawDebts ?? []
    clearanceItems = rawClearance ?? []
  }

  const openDebts = debts.filter((d) => d.status === 'open')
  const pendingClearance = clearanceItems.filter((c) => !c.cleared)
  const totalOpenDebt = openDebts.reduce(
    (acc, row) => acc + Number(row.amount_cop ?? 0),
    0,
  )
  const isCleared =
    emp?.clearance_status === 'cleared' &&
    openDebts.length === 0 &&
    pendingClearance.length === 0

  const emittedAt = new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'long',
  }).format(new Date())

  const folio = `DOC-${id.slice(0, 8).toUpperCase()}-${new Date().getFullYear()}`

  const titleByType: Record<DocKind, string> = {
    paz_y_salvo: 'CONSTANCIA DE PAZ Y SALVO LABORAL Y OPERATIVO',
    certificado_laboral: 'CERTIFICACIÓN LABORAL',
    ficha: 'HOJA DE VIDA Y FICHA TÉCNICA DE PERSONAL',
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/personnel/${id}`}
            className={buttonVariants({ variant: 'outline', size: 'sm', className: 'gap-1' })}
          >
            <ArrowLeft className="h-4 w-4" />
            Volver a ficha
          </Link>
          <Link
            href={`/admin/personnel/${id}/pdf?type=paz_y_salvo`}
            className={buttonVariants({
              variant: docType === 'paz_y_salvo' ? 'default' : 'ghost',
              size: 'sm',
            })}
          >
            Paz y salvo
          </Link>
          <Link
            href={`/admin/personnel/${id}/pdf?type=certificado_laboral`}
            className={buttonVariants({
              variant: docType === 'certificado_laboral' ? 'default' : 'ghost',
              size: 'sm',
            })}
          >
            Certificado laboral
          </Link>
          <Link
            href={`/admin/personnel/${id}/pdf?type=ficha`}
            className={buttonVariants({
              variant: docType === 'ficha' ? 'default' : 'ghost',
              size: 'sm',
            })}
          >
            Ficha completa
          </Link>
        </div>

        <PrintDocumentButton />
      </div>

      <article className="print-sheet rounded-xl border bg-white p-8 text-zinc-900 shadow-sm sm:p-12">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-zinc-900 pb-5">
          <div>
            <p className="text-xs font-bold tracking-widest text-zinc-500 uppercase">
              Colmetgas · Gestión Humana y Operaciones
            </p>
            <h1 className="mt-1 text-xl font-bold tracking-tight">
              {titleByType[docType]}
            </h1>
            <p className="mt-1 text-xs text-zinc-600">
              Documento generado automáticamente desde el expediente digital del trabajador
            </p>
          </div>
          <div className="text-right text-xs text-zinc-600">
            <p className="font-mono font-semibold text-zinc-900">Radicado: {folio}</p>
            <p>Fecha de emisión: {emittedAt}</p>
            <p>
              Lugar: {emp?.city || 'Facatativá'}, {emp?.department || 'Cundinamarca'}
            </p>
          </div>
        </header>

        <section className="mt-7 space-y-5 text-sm leading-relaxed">
          {docType === 'paz_y_salvo' && (
            <>
              <p>
                Quien suscribe hace constar que <strong>{profile.full_name || 'Sin nombre'}</strong>,
                identificado(a) con documento número{' '}
                <strong>{emp?.document_number || 'Sin registrar'}</strong>, vinculado(a) en el cargo de{' '}
                <strong>{emp?.position_title || 'No especificado'}</strong> desde el{' '}
                <strong>{formatDateEs(emp?.hire_date)}</strong>
                {emp?.termination_date ? (
                  <>
                    {' '}
                    y con retiro/fin de contrato registrado el{' '}
                    <strong>{formatDateEs(emp.termination_date)}</strong>
                  </>
                ) : null}
                , presenta el siguiente estado de obligaciones a la fecha:
              </p>

              <div className="rounded-lg border border-zinc-300 bg-zinc-50 p-4 text-xs">
                <p>
                  <strong>Estado de paz y salvo:</strong>{' '}
                  {isCleared
                    ? 'APROBADO — Sin obligaciones ni ítems pendientes.'
                    : `NO APROBADO / EN REVISIÓN — ${pendingClearance.length} ítem(s) pendiente(s) · Saldo pendiente: ${cop.format(totalOpenDebt)} (${openDebts.length} deuda(s) abierta(s)).`}
                </p>
                {emp?.clearance_notes && (
                  <p className="mt-1.5">
                    <strong>Observaciones de revisión:</strong> {emp.clearance_notes}
                  </p>
                )}
              </div>

              {clearanceItems.length > 0 && (
                <div className="space-y-2">
                  <h2 className="text-xs font-bold tracking-wider text-zinc-700 uppercase">
                    Checklist de paz y salvo ({clearanceItems.length})
                  </h2>
                  <table className="w-full border-collapse border border-zinc-300 text-xs">
                    <thead>
                      <tr className="bg-zinc-100 text-left">
                        <th className="border border-zinc-300 px-3 py-2">Categoría</th>
                        <th className="border border-zinc-300 px-3 py-2">Concepto</th>
                        <th className="border border-zinc-300 px-3 py-2">Observaciones</th>
                        <th className="border border-zinc-300 px-3 py-2">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {clearanceItems.map((item) => (
                        <tr key={item.id}>
                          <td className="border border-zinc-300 px-3 py-1.5">{item.category}</td>
                          <td className="border border-zinc-300 px-3 py-1.5">{item.title}</td>
                          <td className="border border-zinc-300 px-3 py-1.5">{item.notes || '—'}</td>
                          <td className="border border-zinc-300 px-3 py-1.5">
                            {item.cleared ? 'Aprobado' : 'Pendiente'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {docType === 'certificado_laboral' && (
            <>
              <p>
                Por medio de la presente se certifica que{' '}
                <strong>{profile.full_name || 'Sin nombre'}</strong>, identificado(a) con documento{' '}
                <strong>{emp?.document_number || 'Sin registrar'}</strong>, labora / laboró en la
                organización desempeñando el cargo de{' '}
                <strong>{emp?.position_title || 'No especificado'}</strong>, con fecha de ingreso{' '}
                <strong>{formatDateEs(emp?.hire_date)}</strong>
                {emp?.termination_date
                  ? ` y fecha de retiro ${formatDateEs(emp.termination_date)}`
                  : ' (vinculación vigente a la fecha)'}
                .
              </p>
              {emp?.termination_reason && (
                <p className="text-xs text-zinc-700">
                  <strong>Motivo de retiro registrado:</strong> {emp.termination_reason}
                </p>
              )}
            </>
          )}

          {docType === 'ficha' && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-zinc-300 p-4 text-xs">
              <p><strong>Nombre:</strong> {profile.full_name || '—'}</p>
              <p><strong>Documento:</strong> {emp?.document_number || '—'}</p>
              <p><strong>Cargo:</strong> {emp?.position_title || '—'}</p>
              <p><strong>Ingreso:</strong> {formatDateEs(emp?.hire_date)}</p>
              <p><strong>Teléfono:</strong> {emp?.phone || '—'}</p>
              <p><strong>Correo:</strong> {emp?.email || '—'}</p>
              <p>
                <strong>Ubicación:</strong>{' '}
                {[emp?.neighborhood, emp?.city, emp?.department].filter(Boolean).join(', ') || '—'}
              </p>
              <p><strong>RH:</strong> {emp?.blood_type || '—'}</p>
              <p><strong>Talla / dotación:</strong> {emp?.attire_size || '—'}</p>
              <p className="col-span-2">
                <strong>Contacto de emergencia:</strong>{' '}
                {[emp?.emergency_contact_name, emp?.emergency_contact_phone]
                  .filter(Boolean)
                  .join(' · ') || '—'}
              </p>
              <p className="col-span-2">
                <strong>Observaciones / certificaciones:</strong> {emp?.bio_notes || '—'}
              </p>
            </div>
          )}

          <div className="space-y-2">
            <h2 className="text-xs font-bold tracking-wider text-zinc-700 uppercase">
              Detalle de novedades / deudas registradas ({debts.length})
            </h2>
            {debts.length > 0 ? (
              <table className="w-full border-collapse border border-zinc-300 text-xs">
                <thead>
                  <tr className="bg-zinc-100 text-left">
                    <th className="border border-zinc-300 px-3 py-2">Categoría</th>
                    <th className="border border-zinc-300 px-3 py-2">Concepto</th>
                    <th className="border border-zinc-300 px-3 py-2">Estado</th>
                    <th className="border border-zinc-300 px-3 py-2 text-right">Valor COP</th>
                  </tr>
                </thead>
                <tbody>
                  {debts.map((d) => (
                    <tr key={d.id}>
                      <td className="border border-zinc-300 px-3 py-1.5">{d.category}</td>
                      <td className="border border-zinc-300 px-3 py-1.5">{d.description}</td>
                      <td className="border border-zinc-300 px-3 py-1.5">
                        {d.status === 'settled' ? 'Saldado' : 'Abierto'}
                      </td>
                      <td className="border border-zinc-300 px-3 py-1.5 text-right font-mono">
                        {cop.format(Number(d.amount_cop || 0))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-xs text-zinc-500">
                No hay novedades ni deudas registradas en el historial del trabajador.
              </p>
            )}
          </div>
        </section>

        <footer className="mt-14 grid grid-cols-2 gap-10 pt-6 text-center text-xs">
          <div className="border-t border-zinc-800 pt-2">
            <p className="font-semibold">Firma responsable / Gerencia o SST</p>
            <p className="text-zinc-500">Sello y autorización</p>
          </div>
          <div className="border-t border-zinc-800 pt-2">
            <p className="font-semibold">{profile.full_name || 'Trabajador'}</p>
            <p className="text-zinc-500">C.C. {emp?.document_number || '____________'}</p>
          </div>
        </footer>
      </article>
    </div>
  )
}
