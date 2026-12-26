'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { CHANGE_PASSWORD_PATH, homeFor } from '@/lib/auth/roles'

export async function signIn(
  _prev: { error: string } | null,
  formData: FormData,
): Promise<{ error: string } | null> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const password = String(formData.get('password') ?? '')

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })

  if (error || !data.user) {
    return { error: 'Credenciales incorrectas. Verifique su correo y contraseña.' }
  }

  // Contraseña temporal → obligatorio cambiarla antes de entrar a cualquier portal.
  if (data.user.user_metadata?.must_change_password === true) {
    redirect(CHANGE_PASSWORD_PATH)
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', data.user.id)
    .maybeSingle()

  redirect(homeFor(profile?.role))
}

export async function signOut(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}
