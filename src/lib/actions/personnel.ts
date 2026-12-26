'use server'

import crypto from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { createServiceClient } from '@/lib/supabase/server'
import { requireRole } from '@/lib/supabase/require-role'
import { sendEmail } from '@/lib/notifications/gmail'

const MAX_AVATAR_BYTES = 5 * 1024 * 1024
const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp']

function generateTempPassword(): string {
  // Cumple la política de Supabase (mayúscula, minúscula, número y símbolo).
  return `Colm#${crypto.randomBytes(9).toString('base64url').slice(0, 10)}1a`
}

function sanitizeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

export async function uploadAvatarAction(formData: FormData) {
  await requireRole('admin', 'engineer')

  const profileId = String(formData.get('profile_id') ?? '').trim()
  const file = formData.get('avatar') as File | null

  if (!profileId || !file || file.size === 0) {
    return { error: 'Selecciona una imagen válida.' }
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return { error: 'La imagen supera los 5 MB.' }
  }
  if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
    return { error: 'Usa una imagen JPG, PNG o WEBP.' }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const storagePath = `employees/${profileId}/avatar-${crypto.randomUUID()}-${sanitizeFileName(file.name)}`
  const buffer = Buffer.from(await file.arrayBuffer())

  const { error: upErr } = await db.storage
    .from('work-order-docs')
    .upload(storagePath, buffer, { contentType: file.type, upsert: false })

  if (upErr) {
    return { error: `Error al subir la foto: ${upErr.message}` }
  }

  const { data: existing } = await db
    .from('employee_records')
    .select('id')
    .eq('profile_id', profileId)
    .maybeSingle()

  const { error: dbErr } = existing
    ? await db
        .from('employee_records')
        .update({ avatar_path: storagePath })
        .eq('profile_id', profileId)
    : await db
        .from('employee_records')
        .insert({ profile_id: profileId, avatar_path: storagePath })

  if (dbErr) {
    await db.storage.from('work-order-docs').remove([storagePath])
    return { error: `Error al guardar la foto: ${dbErr.message}` }
  }

  revalidatePath('/admin/personnel')
  revalidatePath(`/admin/personnel/${profileId}`)
  return { ok: true }
}

export async function inviteEmployeeAction(formData: FormData) {
  await requireRole('engineer', 'admin')

  const fullName = String(formData.get('full_name') ?? '').trim()
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const positionTitle = String(formData.get('position_title') ?? '').trim()
  const documentNumber = String(formData.get('document_number') ?? '').trim()
  const hireDate = String(formData.get('hire_date') ?? '').trim()
  const phone = String(formData.get('phone') ?? '').trim()
  const department = String(formData.get('department') ?? '').trim()
  const city = String(formData.get('city') ?? '').trim()
  const neighborhood = String(formData.get('neighborhood') ?? '').trim()
  const address = String(formData.get('address') ?? '').trim() || null
  const bloodType = String(formData.get('blood_type') ?? '').trim() || null
  const emergencyContactName = String(formData.get('emergency_contact_name') ?? '').trim() || null
  const emergencyContactPhone = String(formData.get('emergency_contact_phone') ?? '').trim() || null
  const bioNotes = String(formData.get('bio_notes') ?? '').trim() || null

  if (
    !fullName ||
    !email ||
    !positionTitle ||
    !documentNumber ||
    !hireDate ||
    !phone ||
    !department ||
    !city ||
    !neighborhood
  ) {
    return {
      error:
        'Completa los campos obligatorios (nombre, correo, cargo, cédula, fecha de ingreso, teléfono, departamento, ciudad y barrio).',
    }
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { error: 'Escribe un correo electrónico válido: allí llegará la bienvenida y será su usuario.' }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  // Duplicados: la cédula y el correo identifican a una sola persona.
  const { data: dupDoc } = await db
    .from('employee_records')
    .select('id')
    .eq('document_number', documentNumber)
    .maybeSingle()
  if (dupDoc) return { error: 'Ya existe una persona registrada con esa cédula.' }

  const { data: dupEmail } = await db
    .from('profiles')
    .select('id')
    .ilike('email', email)
    .maybeSingle()
  if (dupEmail) return { error: 'Ya existe un usuario con ese correo.' }

  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  const tempPassword = generateTempPassword()

  // El correo es el usuario; la contraseña es temporal y debe cambiarse en el primer ingreso.
  const { data: created, error: createError } = await db.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { full_name: fullName, role: 'technician', must_change_password: true },
  })

  if (createError || !created?.user?.id) {
    return { error: createError?.message ?? 'No se pudo crear el usuario.' }
  }

  const userId = created.user.id

  // Si algo falla de aquí en adelante se elimina el usuario (cascada: perfil y ficha) para no dejar datos a medias.
  const rollback = async () => {
    await db.auth.admin.deleteUser(userId)
  }

  const { error: profileError } = await db.from('profiles').upsert(
    { id: userId, full_name: fullName, email, phone, role: 'technician' },
    { onConflict: 'id' },
  )
  if (profileError) {
    await rollback()
    return { error: `No se pudo crear el perfil: ${profileError.message}` }
  }

  const { error: empError } = await db.from('employee_records').upsert(
    {
      profile_id: userId,
      position_title: positionTitle,
      document_number: documentNumber,
      hire_date: hireDate,
      phone,
      email,
      department,
      city,
      neighborhood,
      address,
      blood_type: bloodType,
      emergency_contact_name: emergencyContactName,
      emergency_contact_phone: emergencyContactPhone,
      bio_notes: bioNotes,
      employment_status: 'active',
      clearance_status: 'pending',
    },
    { onConflict: 'profile_id' },
  )
  if (empError) {
    await rollback()
    return { error: `No se pudo guardar la ficha del empleado: ${empError.message}` }
  }

  // Correo de bienvenida: si no se puede entregar, se deshace el alta (el correo debe ser real).
  try {
    await sendEmail({
      to: email,
      subject: '¡Bienvenido(a) a COLMETGAS INGENIERÍA SAS!',
      body: [
        `Hola ${fullName},`,
        '',
        `Es un gusto darte la bienvenida a COLMETGAS INGENIERÍA SAS. Te vinculamos como ${positionTitle}.`,
        'Desde hoy haces parte de nuestro equipo y tienes acceso al portal del personal, donde',
        'podrás consultar tus órdenes de trabajo asignadas y tus documentos.',
        '',
        'TUS DATOS DE ACCESO',
        `  Enlace:              ${siteUrl}/login`,
        `  Usuario (correo):    ${email}`,
        `  Contraseña temporal: ${tempPassword}`,
        '',
        'IMPORTANTE: al ingresar por primera vez el sistema te pedirá crear una contraseña nueva',
        'y personal antes de continuar. No compartas esta contraseña temporal.',
        '',
        'Bienvenido(a) al equipo.',
        'COLMETGAS INGENIERÍA SAS',
      ].join('\n'),
    })
  } catch (mailErr) {
    await rollback()
    const detail = mailErr instanceof Error ? mailErr.message : 'error desconocido'
    return {
      error: `No se pudo enviar el correo de bienvenida a ${email} (${detail}). Verifica que el correo exista y vuelve a intentarlo; el empleado NO fue creado.`,
    }
  }

  revalidatePath('/admin/personnel')
  return { ok: true, id: userId }
}

export async function terminateEmployeeAction(formData: FormData) {
  await requireRole('engineer', 'admin')

  const profileId = String(formData.get('profile_id') ?? '').trim()
  const terminationDate = String(formData.get('termination_date') ?? '').trim()
  const terminationReason = String(formData.get('termination_reason') ?? '').trim() || null
  const employmentStatus = String(formData.get('employment_status') ?? 'retired').trim()

  if (!profileId || !terminationDate) {
    return { error: 'La fecha de fin de contrato es obligatoria.' }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const { error } = await db
    .from('employee_records')
    .upsert(
      {
        profile_id: profileId,
        employment_status: employmentStatus,
        termination_date: terminationDate,
        termination_reason: terminationReason,
      },
      { onConflict: 'profile_id' },
    )

  if (error) return { error: error.message }

  revalidatePath('/admin/personnel')
  revalidatePath(`/admin/personnel/${profileId}`)
  revalidatePath('/staff')
  return { ok: true }
}

export async function reactivateEmployeeAction(formData: FormData) {
  await requireRole('engineer', 'admin')

  const profileId = String(formData.get('profile_id') ?? '').trim()
  if (!profileId) return { error: 'ID inválido.' }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const { error } = await db
    .from('employee_records')
    .update({
      employment_status: 'active',
      termination_date: null,
      termination_reason: null,
    })
    .eq('profile_id', profileId)

  if (error) return { error: error.message }

  revalidatePath('/admin/personnel')
  revalidatePath(`/admin/personnel/${profileId}`)
  revalidatePath('/staff')
  return { ok: true }
}

export async function updateEmployeeAccessRoleAction(formData: FormData) {
  await requireRole('engineer')

  const profileId = String(formData.get('profile_id') ?? '').trim()
  const nextRole = String(formData.get('role') ?? 'technician').trim()

  if (!profileId || !['technician', 'admin', 'engineer'].includes(nextRole)) {
    return { error: 'Rol inválido.' }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const { error } = await db
    .from('profiles')
    .update({ role: nextRole })
    .eq('id', profileId)

  if (error) return { error: error.message }

  await db.auth.admin.updateUserById(profileId, {
    app_metadata: { role: nextRole },
  })

  revalidatePath('/admin/personnel')
  revalidatePath(`/admin/personnel/${profileId}`)
  return { ok: true }
}
