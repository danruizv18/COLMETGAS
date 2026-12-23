'use server'

import crypto from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { createServiceClient } from '@/lib/supabase/server'
import { requireRole } from '@/lib/supabase/require-role'

const MAX_AVATAR_BYTES = 5 * 1024 * 1024
const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp']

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

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'http://localhost:3000'

  const { data: inviteData, error: inviteError } = await db.auth.admin.inviteUserByEmail(email, {
    data: {
      full_name: fullName,
      role: 'technician',
      must_change_password: true,
    },
    redirectTo: `${siteUrl}/cambiar-contrasena`,
  })

  if (inviteError || !inviteData?.user?.id) {
    return { error: inviteError?.message ?? 'No se pudo enviar la invitación al correo.' }
  }

  const userId = inviteData.user.id

  const { error: profileError } = await db.from('profiles').upsert(
    {
      id: userId,
      full_name: fullName,
      role: 'technician',
    },
    { onConflict: 'id' },
  )

  if (profileError) {
    return { error: `Usuario invitado, pero falló profiles: ${profileError.message}` }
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
    return { error: `Perfil creado, pero falló employee_records: ${empError.message}` }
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
