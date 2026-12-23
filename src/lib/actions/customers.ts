'use server'

import crypto from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireRole } from '@/lib/supabase/require-role'
import { createServiceClient as createClient } from '@/lib/supabase/server'
import { sendEmail } from '@/lib/notifications/gmail'

const CustomerSchema = z.object({
  name: z.string().trim().min(2, 'La razón social es obligatoria'),
  tax_id: z.string().trim().min(5, 'El NIT es obligatorio'),
  contact_name: z.string().trim().min(2, 'El nombre de contacto es obligatorio'),
  contact_phone: z.string().trim().min(6, 'El teléfono es obligatorio'),
  contact_email: z.string().trim().email('Ingrese un correo electrónico válido'),
  city: z.string().trim().min(2, 'La ciudad es obligatoria'),
  department: z.string().trim().min(2, 'El departamento es obligatorio'),
  notes: z.string().trim().optional().or(z.literal('')),
})

export type CustomerFormState = {
  errors?: Record<string, string[]>
  message?: string
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DB = any

type CustomerRecord = {
  id: string
  name: string
  contact_name: string
  contact_email: string
  contact_phone: string
  city: string
  department: string
  notes?: string | null
}

function generateTempPassword(): string {
  const raw = crypto.randomBytes(9).toString('base64url')
  return `Colm#${raw.slice(0, 10)}1A`
}

async function syncClientRow(db: DB, customer: CustomerRecord) {
  const { error } = await db
    .from('clients')
    .upsert(
      {
        id: customer.id,
        name: customer.name,
        email: customer.contact_email,
        phone: customer.contact_phone,
        city: customer.city,
        department: customer.department,
        notes: customer.notes ?? '',
      },
      { onConflict: 'id' },
    )

  return error ? `No se pudo sincronizar el cliente en clients: ${error.message}` : undefined
}

async function saveClientAccess(
  db: DB,
  customer: CustomerRecord,
  tempPassword: string,
) {
  const syncError = await syncClientRow(db, customer)
  if (syncError) return syncError

  const normalizedEmail = customer.contact_email.trim().toLowerCase()

  const { data: existingByClient } = await db
    .from('profiles')
    .select('id')
    .eq('client_id', customer.id)
    .eq('role', 'client')
    .limit(1)

  let authUserId: string | undefined = existingByClient?.[0]?.id

  if (!authUserId) {
    const { data: existingByEmail } = await db
      .from('profiles')
      .select('id')
      .ilike('email', normalizedEmail)
      .limit(1)

    authUserId = existingByEmail?.[0]?.id
  }

  if (!authUserId) {
    let page = 1
    const perPage = 200
    while (!authUserId) {
      const { data: usersPage, error: listError } = await db.auth.admin.listUsers({
        page,
        perPage,
      })
      if (listError) {
        return `No se pudo consultar usuarios existentes: ${listError.message}`
      }
      const match = usersPage.users.find(
        (u: { id: string; email?: string }) => u.email?.toLowerCase() === normalizedEmail,
      )
      if (match) {
        authUserId = match.id
        break
      }
      if (usersPage.users.length < perPage) break
      page += 1
    }
  }

  const metadata = {
    full_name: customer.contact_name,
    role: 'client',
    client_id: customer.id,
    must_change_password: true,
  }

  if (authUserId) {
    const { error: updateError } = await db.auth.admin.updateUserById(authUserId, {
      email: customer.contact_email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: metadata,
    })
    if (updateError) {
      return `No se pudo actualizar el acceso: ${updateError.message}`
    }
  } else {
    const { data: createdUser, error: createError } = await db.auth.admin.createUser({
      email: customer.contact_email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: metadata,
    })
    if (createError) {
      return `No se pudo crear el acceso: ${createError.message}`
    }
    authUserId = createdUser.user.id
  }

  const { error: profileError } = await db
    .from('profiles')
    .upsert(
      {
        id: authUserId,
        email: customer.contact_email,
        full_name: customer.contact_name,
        role: 'client',
        client_id: customer.id,
      },
      { onConflict: 'id' },
    )

  if (profileError) {
    return profileError.message
  }
}

async function notifyNewCustomer(params: {
  to: string
  customerName: string
  contactName: string
  tempPassword: string
}) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
  const loginUrl = `${siteUrl}/login`

  const subject = '¡Bienvenido a COLMETGAS INGENIERÍA SAS! — Acceso al Portal de Clientes'
  const body = [
    `Estimado(a) ${params.contactName},`,
    '',
    'Es un gusto darle la bienvenida. En nombre de todo el equipo de COLMETGAS INGENIERÍA SAS,',
    'le agradecemos sinceramente por confiar en nosotros y permitirnos acompañar la gestión técnica',
    `y operativa de ${params.customerName}.`,
    '',
    'Hemos habilitado su acceso exclusivo en modo consulta a nuestro Portal de Clientes, donde podrá',
    'revisar el estado de sus órdenes de trabajo, programación y seguimiento de equipos.',
    '',
    'DATOS DE ACCESO INICIAL',
    `  Enlace al portal:    ${loginUrl}`,
    `  Correo electrónico:  ${params.to}`,
    `  Contraseña temporal: ${params.tempPassword}`,
    '',
    'IMPORTANTE:',
    'Por su seguridad, al iniciar sesión por primera vez el sistema le solicitará establecer',
    'una nueva contraseña personal antes de ingresar al portal.',
    '',
    'Si tiene alguna duda o requiere soporte, no dude en comunicarse con su ingeniero asignado.',
    '',
    'Atentamente,',
    'COLMETGAS INGENIERÍA SAS',
    'notificaciones@colmetgasingenieria.com',
  ].join('\n')

  await sendEmail({
    to: params.to,
    subject,
    body,
  })
}

export async function createCustomer(
  _prev: CustomerFormState,
  formData: FormData,
): Promise<CustomerFormState> {
  await requireRole('admin', 'engineer', 'technician')
  const raw = Object.fromEntries(formData)
  const parsed = CustomerSchema.safeParse(raw)

  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors }
  }

  const data = parsed.data
  const normalizedTaxId = data.tax_id.trim()
  const cleanNotes = data.notes?.trim() || ''
  const tempPassword = generateTempPassword()
  const supabase = (await createClient()) as DB

  const payload = {
    name: data.name,
    tax_id: normalizedTaxId,
    nit: normalizedTaxId,
    contact_name: data.contact_name,
    contact_phone: data.contact_phone,
    phone: data.contact_phone,
    contact_email: data.contact_email,
    email: data.contact_email,
    city: data.city,
    department: data.department,
    notes: cleanNotes,
  }

  const { data: existingCustomer } = await supabase
    .from('customers')
    .select('id')
    .eq('tax_id', normalizedTaxId)
    .limit(1)
    .maybeSingle()

  let customerRow!: CustomerRecord

  if (existingCustomer?.id) {
    const { data: updated, error: updateError } = await supabase
      .from('customers')
      .update(payload)
      .eq('id', existingCustomer.id)
      .select('id, name, contact_name, contact_email, contact_phone, city, department, notes')
      .single()

    if (updateError) {
      return { message: updateError.message }
    }
    customerRow = updated
  } else {
    const { data: created, error } = await supabase
      .from('customers')
      .insert(payload)
      .select('id, name, contact_name, contact_email, contact_phone, city, department, notes')
      .single()

    if (error) {
      return { message: error.message }
    }
    customerRow = created
  }

  const failed = await saveClientAccess(supabase, customerRow, tempPassword)
  if (failed) {
    if (!existingCustomer?.id) {
      await supabase.from('clients').delete().eq('id', customerRow.id)
      await supabase.from('customers').delete().eq('id', customerRow.id)
    }
    return { message: failed }
  }

  try {
    await notifyNewCustomer({
      to: data.contact_email,
      customerName: data.name,
      contactName: data.contact_name,
      tempPassword,
    })
  } catch (notifyErr) {
    revalidatePath('/admin/customers')
    const detail = notifyErr instanceof Error ? notifyErr.message : 'error al enviar el correo'
    return {
      message: `Cliente y acceso creados, pero no se pudo enviar el correo de bienvenida (${detail}).`,
    }
  }

  revalidatePath('/admin/customers')
  return { message: 'ok' }
}

export async function updateCustomer(
  id: string,
  _prev: CustomerFormState,
  formData: FormData,
): Promise<CustomerFormState> {
  await requireRole('admin', 'engineer', 'technician')
  const raw = Object.fromEntries(formData)
  const parsed = CustomerSchema.safeParse(raw)

  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors }
  }

  const data = parsed.data
  const cleanNotes = data.notes?.trim() || ''
  const supabase = (await createClient()) as DB

  const { error } = await supabase
    .from('customers')
    .update({
      name: data.name,
      tax_id: data.tax_id,
      nit: data.tax_id,
      contact_name: data.contact_name,
      contact_phone: data.contact_phone,
      phone: data.contact_phone,
      contact_email: data.contact_email,
      email: data.contact_email,
      city: data.city,
      department: data.department,
      notes: cleanNotes,
    })
    .eq('id', id)

  if (error) {
    return { message: error.message }
  }

  const syncError = await syncClientRow(supabase, {
    id,
    ...data,
    notes: cleanNotes,
  })
  if (syncError) return { message: syncError }

  revalidatePath('/admin/customers')
  revalidatePath(`/admin/customers/${id}`)
  return { message: 'ok' }
}

export async function deleteCustomer(id: string) {
  await requireRole('admin', 'engineer', 'technician')
  const supabase = (await createClient()) as DB
  await supabase.from('customers').delete().eq('id', id)
  await supabase.from('clients').delete().eq('id', id)
  revalidatePath('/admin/customers')
}
 