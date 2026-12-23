'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { AlertCircle, ChevronRight, ClipboardList, HardHat, Users } from 'lucide-react'
import { PersonnelAvatarPicker } from '@/components/admin/personnel-avatar-picker'
import { InviteEmployeeModal } from '@/components/admin/invite-employee-modal'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

const ROLE_LABEL: Record<string, string> = {
  technician: 'Técnico',
  engineer: 'Ingeniero',
  admin: 'Administrador',
}

const CLEARANCE_LABELS: Record<string, string> = {
  pending: 'Pendiente',
  in_review: 'En revisión',
  cleared: 'Paz y salvo aprobado',
  blocked: 'Bloqueado por deuda',
}

const STATUS_LABELS: Record<string, string> = {
  active: 'Activo',
  inactive: 'Inactivo',
  retired: 'Fin de contrato',
}

const cop = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

export type PersonnelCardItem = {
  profile: {
    id: string
    full_name: string | null
    role: string
  }
  emp?: {
    position_title: string | null
    hire_date: string | null
    termination_date: string | null
    employment_status: string | null
    clearance_status: string | null
    pending_debt_cop: number | string | null
  }
  avatarUrl: string | null
  woCount: number
}

export function PersonnelDirectoryView({ cards }: { cards: PersonnelCardItem[] }) {
  const [section, setSection] = useState<'registered' | 'status'>('registered')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'retired'>('all')

  const filteredCards = useMemo(() => {
    if (section === 'registered' || statusFilter === 'all') return cards
    return cards.filter((c) => (c.emp?.employment_status ?? 'active') === statusFilter)
  }, [cards, section, statusFilter])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={section === 'registered' ? 'default' : 'outline'}
            size="sm"
            className="gap-1.5"
            onClick={() => {
              setSection('registered')
              setStatusFilter('all')
            }}
          >
            <Users className="h-4 w-4" />
            Personal registrado ({cards.length})
          </Button>

          <Button
            type="button"
            variant={section === 'status' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setSection('status')}
          >
            Por estado
          </Button>
        </div>

        <InviteEmployeeModal />
      </div>

      {section === 'status' && (
        <div className="flex flex-wrap gap-2">
          {(['all', 'active', 'retired'] as const).map((key) => (
            <Button
              key={key}
              type="button"
              size="sm"
              variant={statusFilter === key ? 'secondary' : 'ghost'}
              onClick={() => setStatusFilter(key)}
            >
              {key === 'all' ? 'Todos' : key === 'active' ? 'Activos' : 'Fin de contrato'}
            </Button>
          ))}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filteredCards.map(({ profile: p, emp, avatarUrl, woCount }) => {
          const clearance = emp?.clearance_status ?? 'pending'
          const debt = Number(emp?.pending_debt_cop ?? 0)
          const empStatus = emp?.employment_status ?? 'active'

          return (
            <Card key={p.id} className="transition-colors hover:border-primary/40">
              <CardContent className="space-y-4 pt-5">
                <div className="flex items-start gap-3">
                  <PersonnelAvatarPicker
                    profileId={p.id}
                    fullName={p.full_name}
                    avatarUrl={avatarUrl}
                    size="md"
                  />

                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="truncate font-semibold">{p.full_name || 'Sin nombre'}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline">
                        {emp?.position_title || ROLE_LABEL[p.role] || 'Técnico'}
                      </Badge>
                      <Badge variant={empStatus === 'active' ? 'secondary' : 'destructive'}>
                        {STATUS_LABELS[empStatus] ?? empStatus}
                      </Badge>
                      <Badge variant={clearance === 'cleared' ? 'secondary' : 'outline'}>
                        {CLEARANCE_LABELS[clearance] ?? clearance}
                      </Badge>
                    </div>
                  </div>
                </div>

                <div className="space-y-1 text-xs text-muted-foreground">
                  <p>Ingreso: {emp?.hire_date ?? 'Sin registrar'}</p>
                  {emp?.termination_date && (
                    <p className="text-destructive">Fin de contrato: {emp.termination_date}</p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-md bg-muted/40 p-2.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <ClipboardList className="h-3.5 w-3.5 text-muted-foreground" />
                    <span>
                      <strong>{woCount}</strong> {woCount === 1 ? 'orden' : 'órdenes'}
                    </span>
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    {debt > 0 && <AlertCircle className="h-3.5 w-3.5 text-destructive" />}
                    <span
                      className={
                        debt > 0
                          ? 'font-mono font-semibold text-destructive'
                          : 'text-muted-foreground'
                      }
                    >
                      {debt > 0 ? cop.format(debt) : 'Sin deudas'}
                    </span>
                  </div>
                </div>

                <Link
                  href={`/admin/personnel/${p.id}`}
                  className={buttonVariants({
                    variant: 'outline',
                    size: 'sm',
                    className: 'w-full justify-between',
                  })}
                >
                  Ver ficha técnica
                  <ChevronRight className="h-4 w-4" />
                </Link>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {filteredCards.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            <HardHat className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
            No hay empleados registrados en esta vista.
          </CardContent>
        </Card>
      )}
    </div>
  )
}
