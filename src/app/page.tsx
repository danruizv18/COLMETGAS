import { redirect } from 'next/navigation'
import { getProfile } from '@/lib/supabase/get-profile'
import { homeFor } from '@/lib/auth/roles'

// Cada rol aterriza en su propio portal; sin sesión, al login.
export default async function RootPage() {
  const profile = await getProfile()
  redirect(profile ? homeFor(profile.role) : '/login')
}
