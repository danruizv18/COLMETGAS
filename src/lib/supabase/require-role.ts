import { getProfile, type UserRole } from './get-profile'

export async function requireRole(...roles: UserRole[]) {
  const allowed: UserRole[] = roles.length ? roles : ['admin', 'engineer', 'technician']
  const profile = await getProfile()
  if (!profile || !allowed.includes(profile.role)) throw new Error('No autorizado')
}
