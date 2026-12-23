import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const ROLE_HOME: Record<string, string> = {
  engineer: '/engineer',
  admin: '/admin',
  technician: '/staff',
  client: '/portal',
}

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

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
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl
  const isProtected =
    pathname.startsWith('/admin') ||
    pathname.startsWith('/engineer') ||
    pathname.startsWith('/staff') ||
    pathname.startsWith('/portal')

  if (!user && isProtected) {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('redirectTo', pathname)
    return NextResponse.redirect(loginUrl)
  }

  if (!user) return supabaseResponse

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  const role = profile?.role ?? 'client'
  const home = ROLE_HOME[role] ?? '/portal'

  if (pathname === '/login') {
    return NextResponse.redirect(new URL(home, request.url))
  }

  // engineer tiene mando total sobre rutas internas; admin entra a /admin y /engineer;
  // technician solo a /staff; client solo a /portal.
  if (pathname.startsWith('/admin') && !['admin', 'engineer'].includes(role)) {
    return NextResponse.redirect(new URL(home, request.url))
  }

  if (pathname.startsWith('/engineer') && !['admin', 'engineer'].includes(role)) {
    return NextResponse.redirect(new URL(home, request.url))
  }

  if (pathname.startsWith('/staff') && !['admin', 'engineer', 'technician'].includes(role)) {
    return NextResponse.redirect(new URL(home, request.url))
  }

  if (pathname.startsWith('/portal') && role !== 'client') {
    return NextResponse.redirect(new URL(home, request.url))
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
