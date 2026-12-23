import crypto from 'node:crypto'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { ArrowLeft, ExternalLink, FileText } from 'lucide-react'
import { createServiceClient as createClient } from '@/lib/supabase/server'
import { requireRole } from '@/lib/supabase/require-role'
import {
  reactivateEmployeeAction,
  terminateEmployeeAction,
} from '@/lib/actions/personnel'
import { PersonnelAvatarPicker } from '@/components/admin/personnel-avatar-picker'
import { CityDepartmentFields } from '@/components/customers/city-department-fields'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

export const dynamic = 'force-dynamic'

const MAX_DOC_BYTES = 50 * 1024 * 1024

const ROLE_LABEL: Record<string, string> = {
  technician: 'Técnico',
  engineer: 'Ingeniero',
  admin: 'Administrador',
  client: 'Cliente',
}

const CLEARANCE_LABELS: Record<string, string> = {
  pending: 'Pendiente',
  in_review: 'En revisión',
  cleared: 'Paz y salvo aprobado',
  blocked: 'Bloqueado por deuda',
}

const DOC_TYPE_LABELS: Record<string, string> = {
  paz_y_salvo: 'Paz y salvo',
  certificado_laboral: 'Certificado laboral',
  contrato: 'Contrato',
  sst: 'SST / Carnet',
  otro: 'Otro',
}

const cop = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

function sanitizeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function recalculateEmployeeDebt(db: any, employeeId: string) {
  const { data: openDebts } = await db
    .from('employee_debts')
    .select('amount_cop')
    .eq('employee_id', employeeId)
    .eq('status', 'open')

  const total = (openDebts ?? []).reduce(
    (acc: number, row: { amount_cop?: number | string | null }) =>
      acc + Number(row.amount_cop ?? 0),
    0,
  )

  await db
    .from('employee_records')
    .update({ pending_debt_cop: total })
    .eq('id', employeeId)
}

async function saveEmployeeProfileAction(formData: FormData) {
  'use server'
  await requireRole('admin', 'engineer')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createClient()) as any

  const profileId = String(formData.get('profile_id') ?? '').trim()
  if (!profileId) return

  const positionTitle = String(formData.get('position_title') ?? '').trim()
  const documentNumber = String(formData.get('document_number') ?? '').trim()
  const hireDate = String(formData.get('hire_date') ?? '').trim()
  const phone = String(formData.get('phone') ?? '').trim()
  const email = String(formData.get('email') ?? '').trim()
  const department = String(formData.get('department') ?? '').trim()
  const city = String(formData.get('city') ?? '').trim()
  const neighborhood = String(formData.get('neighborhood') ?? '').trim()
  const emergencyContactName = String(formData.get('emergency_contact_name') ?? '').trim() || null
  const emergencyContactPhone = String(formData.get('emergency_contact_phone') ?? '').trim() || null

  if (
    !positionTitle ||
    !documentNumber ||
    !hireDate ||
    !phone ||
    !email ||
    !department ||
    !city ||
    !neighborhood
  ) {
    return
  }

  await db.from('employee_records').upsert(
    {
      profile_id: profileId,
      position_title: positionTitle,
      document_number: documentNumber,
      hire_date: hireDate,
      employment_status: String(formData.get('employment_status') ?? 'active').trim() || 'active',
      phone,
      email,
      department,
      city,
      neighborhood,
      address: String(formData.get('address') ?? '').trim() || null,
      blood_type: String(formData.get('blood_type') ?? '').trim() || null,
      emergency_contact_name: emergencyContactName,
      emergency_contact_phone: emergencyContactPhone,
      bio_notes: String(formData.get('bio_notes') ?? '').trim() || null,
    },
    { onConflict: 'profile_id' },
  )

  revalidatePath('/admin/personnel')
  revalidatePath(`/admin/personnel/${profileId}`)
  revalidatePath('/staff')
}

async function updateClearanceAction(formData: FormData) {
  'use server'
  await requireRole('admin', 'engineer')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createClient()) as any

  const profileId = String(formData.get('profile_id') ?? '').trim()
  const employeeId = String(formData.get('employee_id') ?? '').trim()
  if (!employeeId) return

  await db
    .from('employee_records')
    .update({
      clearance_status: String(formData.get('clearance_status') ?? 'pending'),
      clearance_notes: String(formData.get('clearance_notes') ?? '').trim() || null,
      clearance_updated_at: new Date().toISOString(),
    })
    .eq('id', employeeId)

  revalidatePath('/admin/personnel')
  revalidatePath(`/admin/personnel/${profileId}`)
  revalidatePath('/staff')
}

async function addDebtAction(formData: FormData) {
  'use server'
  await requireRole('admin', 'engineer')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createClient()) as any

  const profileId = String(formData.get('profile_id') ?? '').trim()
  const employeeId = String(formData.get('employee_id') ?? '').trim()
  const description = String(formData.get('description') ?? '').trim()
  const amountCop = Number(String(formData.get('amount_cop') ?? '0').replace(/[^\d.]/g, ''))

  if (!employeeId || !description) return

  await db.from('employee_debts').insert({
    employee_id: employeeId,
    category: String(formData.get('category') ?? 'equipo'),
    description,
    amount_cop: Number.isFinite(amountCop) ? amountCop : 0,
    status: 'open',
  })

  await recalculateEmployeeDebt(db, employeeId)
  revalidatePath('/admin/personnel')
  revalidatePath(`/admin/personnel/${profileId}`)
  revalidatePath('/staff')
}

async function settleDebtAction(formData: FormData) {
  'use server'
  await requireRole('admin', 'engineer')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createClient()) as any

  const profileId = String(formData.get('profile_id') ?? '').trim()
  const debtId = String(formData.get('debt_id') ?? '').trim()
  const employeeId = String(formData.get('employee_id') ?? '').trim()
  if (!debtId || !employeeId) return

  await db
    .from('employee_debts')
    .update({ status: 'settled', settled_at: new Date().toISOString() })
    .eq('id', debtId)

  await recalculateEmployeeDebt(db, employeeId)
  revalidatePath('/admin/personnel')
  revalidatePath(`/admin/personnel/${profileId}`)
  revalidatePath('/staff')
}

async function uploadEmployeeDocAction(formData: FormData) {
  'use server'
  await requireRole('admin', 'engineer')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createClient()) as any

  const profileId = String(formData.get('profile_id') ?? '').trim()
  const employeeId = String(formData.get('employee_id') ?? '').trim()
  const title = String(formData.get('title') ?? '').trim()
  const file = formData.get('file') as File | null

  if (!employeeId || !title || !file || file.size === 0 || file.size > MAX_DOC_BYTES) return

  const storagePath = `employees/${employeeId}/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`
  const buffer = Buffer.from(await file.arrayBuffer())

  const { error: upErr } = await db.storage
    .from('work-order-docs')
    .upload(storagePath, buffer, {
      contentType: file.type || 'application/pdf',
      upsert: false,
    })

  if (upErr) return

  const { error: insErr } = await db.from('employee_documents').insert({
    employee_id: employeeId,
    doc_type: String(formData.get('doc_type') ?? 'paz_y_salvo').trim(),
    title,
    file_name: file.name,
    storage_path: storagePath,
  })

  if (insErr) {
    await db.storage.from('work-order-docs').remove([storagePath])
    return
  }

  revalidatePath('/admin/personnel')
  revalidatePath(`/admin/personnel/${profileId}`)
  revalidatePath('/staff')
}

async function handleTerminate(formData: FormData) {
  'use server'
  await terminateEmployeeAction(formData)
}

async function handleReactivate(formData: FormData) {
  'use server'
  await reactivateEmployeeAction(formData)
}

export default async function PersonnelDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  await requireRole('admin', 'engineer')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createClient()) as any

  const [{ data: profile }, { data: emp }, { data: rawAssigned }] = await Promise.all([
    db.from('profiles').select('id, full_name, role').eq('id', id).maybeSingle(),
    db.from('employee_records').select('*').eq('profile_id', id).maybeSingle(),
    db
      .from('work_order_technicians')
      .select(
        'role_note, work_orders(id, wo_number, wo_type, status, start_date, end_date, customers(name))',
      )
      .eq('technician_id', id),
  ])

  if (!profile) notFound()

  let avatarUrl: string | null = null
  if (emp?.avatar_path) {
    const { data } = await db.storage
      .from('work-order-docs')
      .createSignedUrl(emp.avatar_path, 60 * 30)
    avatarUrl = data?.signedUrl ?? null
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let debts: any[] = []
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let documents: any[] = []

  if (emp?.id) {
    const [{ data: rawDebts }, { data: rawDocs }] = await Promise.all([
      db
        .from('employee_debts')
        .select('*')
        .eq('employee_id', emp.id)
        .order('created_at', { ascending: false }),
      db
        .from('employee_documents')
        .select('*')
        .eq('employee_id', emp.id)
        .order('created_at', { ascending: false }),
    ])

    debts = rawDebts ?? []
    documents = await Promise.all(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (rawDocs ?? []).map(async (doc: any) => {
        const { data } = await db.storage
          .from('work-order-docs')
          .createSignedUrl(doc.storage_path, 60 * 15)
        return { ...doc, signedUrl: data?.signedUrl ?? null }
      }),
    )
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const assigned = (rawAssigned ?? []).filter((r: any) => r.work_orders !== null)
  const openDebts = debts.filter((d) => d.status === 'open')
  const clearance = emp?.clearance_status ?? 'pending'
  const roleName = ROLE_LABEL[profile.role] ?? profile.role
  const positionName = emp?.position_title || 'Sin cargo asignado'

  const profileFormKey = [
    profile.id,
    emp?.id ?? 'new',
    emp?.updated_at ?? '',
    emp?.position_title ?? '',
    emp?.document_number ?? '',
    emp?.hire_date ?? '',
    emp?.employment_status ?? 'active',
  ].join('|')

  const contractFormKey = [
    profile.id,
    emp?.id ?? 'new',
    emp?.employment_status ?? 'active',
    emp?.termination_date ?? '',
    emp?.termination_reason ?? '',
  ].join('|')

  const clearanceFormKey = [
    emp?.id ?? profile.id,
    clearance,
    emp?.clearance_updated_at ?? '',
    emp?.clearance_notes ?? '',
  ].join('|')

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/personnel"
          className="mb-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a Personal
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <PersonnelAvatarPicker
              profileId={profile.id}
              fullName={profile.full_name}
              avatarUrl={avatarUrl}
              size="lg"
            />
            <div>
              <h1 className="text-2xl font-bold tracking-tight">
                {profile.full_name || 'Sin nombre'}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge variant="outline">Cargo: {positionName}</Badge>
                <Badge variant="secondary">Acceso: {roleName}</Badge>
                <Badge variant={clearance === 'cleared' ? 'secondary' : 'outline'}>
                  {CLEARANCE_LABELS[clearance] ?? clearance}
                </Badge>
              </div>
            </div>
          </div>

          <Link
            href={`/admin/personnel/${profile.id}/pdf?type=paz_y_salvo`}
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Generar PDF / Imprimir
          </Link>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Ficha técnica y datos personales</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            key={profileFormKey}
            action={saveEmployeeProfileAction}
            className="grid gap-3 sm:grid-cols-3"
          >
            <input type="hidden" name="profile_id" value={profile.id} />

            <label className="space-y-1 text-xs font-medium">
              <span>Cargo laboral *</span>
              <Input
                name="position_title"
                defaultValue={emp?.position_title ?? ''}
                placeholder="Ej. Técnico soldador"
                required
              />
            </label>

            <label className="space-y-1 text-xs font-medium">
              <span>Cédula / Documento *</span>
              <Input
                name="document_number"
                defaultValue={emp?.document_number ?? ''}
                placeholder="Número de documento"
                required
              />
            </label>

            <label className="space-y-1 text-xs font-medium">
              <span>Fecha de ingreso *</span>
              <Input type="date" name="hire_date" defaultValue={emp?.hire_date ?? ''} required />
            </label>

            <label className="space-y-1 text-xs font-medium">
              <span>Teléfono *</span>
              <Input name="phone" defaultValue={emp?.phone ?? ''} placeholder="Teléfono" required />
            </label>

            <label className="space-y-1 text-xs font-medium">
              <span>Correo electrónico *</span>
              <Input name="email" defaultValue={emp?.email ?? ''} placeholder="Correo personal" required />
            </label>

            <label className="space-y-1 text-xs font-medium">
              <span>Tipo de sangre / RH (opcional)</span>
              <Input name="blood_type" defaultValue={emp?.blood_type ?? ''} placeholder="Ej. O+" />
            </label>

            <div className="sm:col-span-2">
              <CityDepartmentFields
                defaultDepartment={emp?.department ?? ''}
                defaultCity={emp?.city ?? ''}
              />
            </div>

            <label className="space-y-1 text-xs font-medium">
              <span>Barrio *</span>
              <Input
                name="neighborhood"
                defaultValue={emp?.neighborhood ?? ''}
                placeholder="Ej. Centro"
                required
              />
            </label>

            <label className="space-y-1 text-xs font-medium sm:col-span-2">
              <span>Dirección (opcional)</span>
              <Input
                name="address"
                defaultValue={emp?.address ?? ''}
                placeholder="Calle / Carrera / Apto"
              />
            </label>

            <label className="space-y-1 text-xs font-medium">
              <span>Estado laboral</span>
              <select
                name="employment_status"
                defaultValue={emp?.employment_status ?? 'active'}
                className="h-9 w-full rounded-md border bg-background px-2 text-sm font-normal"
              >
                <option value="active">Activo</option>
                <option value="inactive">Inactivo</option>
                <option value="retired">Fin de contrato</option>
              </select>
            </label>

            <label className="space-y-1 text-xs font-medium">
              <span>Contacto de emergencia (opcional)</span>
              <Input
                name="emergency_contact_name"
                defaultValue={emp?.emergency_contact_name ?? ''}
                placeholder="Nombre del contacto"
              />
            </label>

            <label className="space-y-1 text-xs font-medium">
              <span>Teléfono de emergencia (opcional)</span>
              <Input
                name="emergency_contact_phone"
                defaultValue={emp?.emergency_contact_phone ?? ''}
                placeholder="Teléfono del contacto"
              />
            </label>

            <label className="space-y-1 text-xs font-medium sm:col-span-3">
              <span>Certificaciones, observaciones y tallas (opcional)</span>
              <Textarea
                name="bio_notes"
                defaultValue={emp?.bio_notes ?? ''}
                rows={2}
                placeholder="Certificaciones, observaciones, tallas de dotación..."
              />
            </label>

            <div className="sm:col-span-3 flex justify-end">
              <Button type="submit">Guardar ficha técnica</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Vigencia del contrato y baja</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Ingreso: <strong>{emp?.hire_date ?? 'Sin registrar'}</strong>
            {emp?.termination_date && (
              <>
                {' '}
                · Fin de contrato:{' '}
                <strong className="text-destructive">{emp.termination_date}</strong>
              </>
            )}
          </p>

          <form key={contractFormKey} action={handleTerminate} className="space-y-2">
            <input type="hidden" name="profile_id" value={profile.id} />
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-medium">
                <span>Tipo de baja</span>
                <select
                  name="employment_status"
                  defaultValue={emp?.employment_status === 'inactive' ? 'inactive' : 'retired'}
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm font-normal"
                >
                  <option value="retired">Fin de contrato</option>
                  <option value="inactive">Inactivo temporal</option>
                </select>
              </label>

              <label className="space-y-1 text-xs font-medium">
                <span>Fecha de fin de contrato / baja *</span>
                <Input
                  name="termination_date"
                  type="date"
                  defaultValue={emp?.termination_date ?? ''}
                  required
                />
              </label>
            </div>
            <Input
              name="termination_reason"
              defaultValue={emp?.termination_reason ?? ''}
              placeholder="Motivo (ej. terminación de obra, renuncia)"
            />
            <Button type="submit" size="sm" variant="destructive">
              Registrar baja / fin de contrato
            </Button>
          </form>

          {emp?.employment_status && emp.employment_status !== 'active' && (
            <form action={handleReactivate} className="border-t pt-2">
              <input type="hidden" name="profile_id" value={profile.id} />
              <Button type="submit" size="sm" variant="outline">
                Reactivar empleado
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Trabajos y órdenes realizadas ({assigned.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {assigned.map((row: any) => {
            const wo = row.work_orders
            return (
              <Link
                key={wo.id}
                href={`/admin/work-orders/${wo.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 hover:bg-muted/50"
              >
                <div>
                  <span className="font-mono font-medium">{wo.wo_number}</span>
                  <span className="text-muted-foreground">
                    {' '}
                    · {wo.customers?.name ?? 'Cliente'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span>{wo.start_date ?? 'sin fecha'}</span>
                  <Badge variant="outline">{wo.status.replaceAll('_', ' ')}</Badge>
                </div>
              </Link>
            )
          })}
          {!assigned.length && (
            <p className="py-4 text-center text-muted-foreground">
              Aún no tiene órdenes de trabajo asignadas.
            </p>
          )}
        </CardContent>
      </Card>

      {emp && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Paz y salvo y deudas (solo Admin / Ingeniero)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form key={clearanceFormKey} action={updateClearanceAction} className="space-y-2">
                <input type="hidden" name="profile_id" value={profile.id} />
                <input type="hidden" name="employee_id" value={emp.id} />
                <select
                  name="clearance_status"
                  defaultValue={clearance}
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                >
                  <option value="pending">Pendiente</option>
                  <option value="in_review">En revisión</option>
                  <option value="cleared">Paz y salvo aprobado</option>
                  <option value="blocked">Bloqueado por deuda</option>
                </select>
                <Input
                  name="clearance_notes"
                  defaultValue={emp.clearance_notes ?? ''}
                  placeholder="Observación de paz y salvo"
                />
                <Button type="submit" size="sm" variant="outline">
                  Actualizar estado
                </Button>
              </form>

              <div className="space-y-2 border-t pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">Deudas abiertas ({openDebts.length})</span>
                  <span className="font-mono font-semibold text-destructive">
                    {cop.format(Number(emp.pending_debt_cop ?? 0))}
                  </span>
                </div>

                <form action={addDebtAction} className="grid gap-2">
                  <input type="hidden" name="profile_id" value={profile.id} />
                  <input type="hidden" name="employee_id" value={emp.id} />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      name="category"
                      defaultValue="equipo"
                      className="h-9 rounded-md border bg-background px-2 text-xs"
                    >
                      <option value="equipo">Equipo</option>
                      <option value="herramienta">Herramienta</option>
                      <option value="anticipo">Anticipo</option>
                      <option value="dotacion">Dotación</option>
                      <option value="otro">Otro</option>
                    </select>
                    <Input name="amount_cop" type="number" min="0" placeholder="$ COP" required />
                  </div>
                  <div className="flex gap-2">
                    <Input name="description" placeholder="Concepto / qué debe" required />
                    <Button type="submit" size="sm">
                      Agregar
                    </Button>
                  </div>
                </form>

                <div className="space-y-1">
                  {openDebts.map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between rounded border px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate">
                        [{d.category}] {d.description} ·{' '}
                        <strong className="font-mono">{cop.format(Number(d.amount_cop || 0))}</strong>
                      </span>
                      <form action={settleDebtAction}>
                        <input type="hidden" name="profile_id" value={profile.id} />
                        <input type="hidden" name="debt_id" value={d.id} />
                        <input type="hidden" name="employee_id" value={emp.id} />
                        <Button type="submit" size="sm" variant="ghost" className="h-6 px-2">
                          Saldar
                        </Button>
                      </form>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Documentos y paz y salvos ({documents.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form action={uploadEmployeeDocAction} className="space-y-2">
                <input type="hidden" name="profile_id" value={profile.id} />
                <input type="hidden" name="employee_id" value={emp.id} />
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    name="doc_type"
                    defaultValue="paz_y_salvo"
                    className="h-9 rounded-md border bg-background px-2 text-xs"
                  >
                    <option value="paz_y_salvo">Paz y salvo</option>
                    <option value="certificado_laboral">Certificado laboral</option>
                    <option value="contrato">Contrato</option>
                    <option value="sst">SST / Carnet</option>
                    <option value="otro">Otro</option>
                  </select>
                  <Input name="title" placeholder="Título del documento" required />
                </div>
                <div className="flex gap-2">
                  <Input type="file" name="file" accept="application/pdf,.pdf" required />
                  <Button type="submit" size="sm" variant="secondary">
                    Subir PDF
                  </Button>
                </div>
              </form>

              <div className="space-y-2 border-t pt-3">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 font-medium">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-primary" />
                        <span className="truncate">{doc.title}</span>
                      </p>
                      <p className="text-muted-foreground">
                        {DOC_TYPE_LABELS[doc.doc_type] ?? doc.doc_type} · {doc.issued_date}
                      </p>
                    </div>
                    {doc.signedUrl && (
                      <a
                        href={doc.signedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 font-medium text-primary hover:bg-primary hover:text-primary-foreground"
                      >
                        Descargar
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                ))}
                {!documents.length && (
                  <p className="py-3 text-center text-xs text-muted-foreground">
                    Sin documentos cargados todavía.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
