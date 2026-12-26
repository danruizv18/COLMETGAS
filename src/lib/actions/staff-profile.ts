'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient, createServiceClient } from '@/lib/supabase/server'

const StaffEditableSchema = z.object({
  phone: z.string().trim().max(40).optional().or(z.literal('')),
  attire_size: z.string().trim().max(30).optional().or(z.literal('')),
  emergency_contact_name: z.string().trim().max(120).optional().or(z.literal('')),
  emergency_contact_phone: z.string().trim().max(40).optional().or(z.literal('')),
})

export async function updateMyStaffProfile(formData: FormData) {
  const authClient = await createClient()
  const {
    data: { user },
  } = await authClient.auth.getUser()

  if (!user) {
    return { error: 'Sesión no válida.' }
  }

  const parsed = StaffEditableSchema.safeParse({
    phone: formData.get('phone') ?? '',
    attire_size: formData.get('attire_size') ?? '',
    emergency_contact_name: formData.get('emergency_contact_name') ?? '',
    emergency_contact_phone: formData.get('emergency_contact_phone') ?? '',
  })

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Revisa los campos ingresados.' }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (await createServiceClient()) as any

  const { data: emp, error: lookupError } = await db
    .from('employee_records')
    .select('id')
    .eq('profile_id', user.id)
    .maybeSingle()

  if (lookupError) return { error: lookupError.message }
  if (!emp?.id) {
    return { error: 'No se encontró tu ficha de empleado vinculada.' }
  }

  const { error: updateError } = await db
    .from('employee_records')
    .update({
      phone: parsed.data.phone || null,
      attire_size: parsed.data.attire_size || null,
      emergency_contact_name: parsed.data.emergency_contact_name || null,
      emergency_contact_phone: parsed.data.emergency_contact_phone || null,
    })
    .eq('id', emp.id)
    .eq('profile_id', user.id)

  if (updateError) return { error: updateError.message }

  revalidatePath('/staff')
  return { ok: true }
}
