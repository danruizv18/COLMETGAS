import { redirect } from 'next/navigation'
import { requireRole } from '@/lib/supabase/require-role'

export const dynamic = 'force-dynamic'

export default async function EngineerPortalPage() {
  await requireRole('engineer', 'admin')
  redirect('/admin')
}
