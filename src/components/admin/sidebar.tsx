'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  CalendarDays,
  LayoutDashboard,
  Users,
  Package,
  ClipboardList,
  HardHat,
  Layers,
  ChevronRight,
  LogOut,
  Route,
  ShieldCheck,
  Wrench,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { signOut } from '@/lib/actions/auth'
import type { UserRole } from '@/lib/database.types'

type NavItem = {
  href: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  exact?: boolean
}

const ADMIN_NAV: NavItem[] = [
  { href: '/admin', label: 'Panel Admin', icon: LayoutDashboard, exact: true },
  { href: '/admin/calendar', label: 'Calendario', icon: CalendarDays },
  { href: '/admin/customers', label: 'Clientes', icon: Users },
  { href: '/admin/assets', label: 'Activos', icon: Package },
  { href: '/admin/work-orders', label: 'Órdenes de Trabajo', icon: ClipboardList },
  { href: '/admin/materials', label: 'Materiales', icon: Layers },
  { href: '/admin/traceability', label: 'Trazabilidad', icon: Route },
  { href: '/admin/personnel', label: 'Personal', icon: HardHat },
  { href: '/admin/users', label: 'Usuarios y roles', icon: ShieldCheck },
]

// El ingeniero entra por su propio portal y comparte los módulos operativos de /admin.
const ENGINEER_NAV: NavItem[] = [
  { href: '/engineer', label: 'Portal Ingeniería', icon: Wrench, exact: true },
  { href: '/admin/calendar', label: 'Calendario', icon: CalendarDays },
  { href: '/admin/assets', label: 'Activos', icon: Package },
  { href: '/admin/work-orders', label: 'Órdenes de Trabajo', icon: ClipboardList },
  { href: '/admin/materials', label: 'Materiales', icon: Layers },
  { href: '/admin/traceability', label: 'Trazabilidad', icon: Route },
  { href: '/admin/customers', label: 'Clientes', icon: Users },
  { href: '/admin/personnel', label: 'Personal', icon: HardHat },
]

const STAFF_NAV: NavItem[] = [
  { href: '/staff', label: 'Mi Portal', icon: LayoutDashboard, exact: true },
  { href: '/staff#work-orders', label: 'Mis OTs', icon: ClipboardList },
  { href: '/staff#documents', label: 'Paz y Salvos', icon: HardHat },
]

const PORTAL_NAV: NavItem[] = [
  { href: '/portal', label: 'Mis Órdenes', icon: ClipboardList, exact: true },
]

const roleLabel: Record<UserRole, string> = {
  engineer: 'Ingeniero',
  admin: 'Administrador',
  technician: 'Técnico / Personal',
  client: 'Cliente',
}

interface AdminSidebarProps {
  role: UserRole
  displayName?: string
}

export function AdminSidebar({ role, displayName }: AdminSidebarProps) {
  const pathname = usePathname()

  const items =
    role === 'technician'
      ? STAFF_NAV
      : role === 'client'
        ? PORTAL_NAV
        : role === 'engineer'
          ? ENGINEER_NAV
          : ADMIN_NAV

  return (
    <aside className="no-print flex h-full w-64 flex-col border-r bg-card">
      <div className="flex h-16 items-center border-b px-6">
        <span className="text-sm font-semibold leading-tight text-foreground">
          COLMETGAS
          <br />
          <span className="text-xs font-normal text-muted-foreground">INGENIERIA SAS</span>
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto p-3">
        <ul className="space-y-0.5">
          {items.map(({ href, label, icon: Icon, exact }) => {
            const baseHref = href.split('#')[0]
            const active = exact ? pathname === baseHref : pathname.startsWith(baseHref)
            return (
              <li key={href}>
                <Link
                  href={href}
                  className={cn(
                    'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="flex-1">{label}</span>
                  {active && <ChevronRight className="h-3 w-3" />}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      <div className="space-y-1 border-t p-3">
        {displayName && (
          <div className="px-3 py-1.5">
            <p className="truncate text-xs font-medium text-foreground">{displayName}</p>
            <p className="text-xs text-muted-foreground">{roleLabel[role]}</p>
          </div>
        )}
        <form action={signOut}>
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            Cerrar sesión
          </button>
        </form>
        <p className="px-3 text-xs text-muted-foreground">v1.0.0 · 2026</p>
      </div>
    </aside>
  )
}
