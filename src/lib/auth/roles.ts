// Fuente única de verdad para los cuatro portales de COLMETGAS.
//   admin      → /admin     (gestión de la empresa)
//   engineer   → /engineer  (mando técnico-operativo; también entra a /admin)
//   technician → /staff     (portal del personal)
//   client     → /portal    (espectador: solo consulta sus trabajos)

export type AppRole = 'admin' | 'engineer' | 'technician' | 'client'

export const ROLE_HOME: Record<AppRole, string> = {
  admin: '/admin',
  engineer: '/engineer',
  technician: '/staff',
  client: '/portal',
}

export function homeFor(role: string | null | undefined): string {
  return ROLE_HOME[(role as AppRole) ?? 'client'] ?? '/portal'
}

/** Roles que pueden entrar a cada zona de la aplicación. */
export const ZONE_ROLES: Record<string, AppRole[]> = {
  '/admin': ['admin', 'engineer'],
  '/engineer': ['admin', 'engineer'],
  '/staff': ['admin', 'engineer', 'technician'],
  '/portal': ['client'],
}

export const CHANGE_PASSWORD_PATH = '/cambiar-contrasena'
