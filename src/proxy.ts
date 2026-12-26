import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { CHANGE_PASSWORD_PATH, ZONE_ROLES, homeFor } from '@/lib/auth/roles'

// El proxy refresca la sesión de Supabase y hace el enrutamiento por rol (capa de UX).
// La frontera de seguridad real son: requireRole() en cada acción y las políticas RLS.

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  // getUser() valida el token contra Supabase (getSession() no lo hace).
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl
  const zone = Object.keys(ZONE_ROLES).find((z) => pathname === z || pathname.startsWith(z + '/'))

  // Sin sesión: las zonas privadas y el cambio de contraseña exigen login.
  if (!user) {
    if (zone || pathname === CHANGE_PASSWORD_PATH) {
      const loginUrl = new URL('/login', request.url)
      if (zone) loginUrl.searchParams.set('redirectTo', pathname)
      return NextResponse.redirect(loginUrl)
    }
    return response
  }

  // Contraseña temporal: nadie avanza hasta cambiarla.
  const mustChange = user.user_metadata?.must_change_password === true
  if (mustChange && pathname !== CHANGE_PASSWORD_PATH) {
    return NextResponse.redirect(new URL(CHANGE_PASSWORD_PATH, request.url))
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()

  const role = profile?.role ?? 'client'
  const home = homeFor(role)

  if (pathname === '/login' || pathname === '/') {
    return NextResponse.redirect(new URL(home, request.url))
  }

  if (!mustChange && pathname === CHANGE_PASSWORD_PATH) {
    return NextResponse.redirect(new URL(home, request.url))
  }

  if (zone && !ZONE_ROLES[zone].includes(role)) {
    return NextResponse.redirect(new URL(home, request.url))
  }

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
