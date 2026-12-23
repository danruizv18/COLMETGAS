'use client'

import { useActionState } from 'react'
import { updateOwnPassword } from './actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export default function CambiarContrasenaPage() {
  const [state, formAction, pending] = useActionState(updateOwnPassword, {})

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-md space-y-6 rounded-xl border bg-card p-6 shadow-sm">
        <div className="space-y-1 text-center">
          <h1 className="text-xl font-bold tracking-tight">Actualice su contraseña</h1>
          <p className="text-sm text-muted-foreground">
            Por seguridad, debe cambiar su contraseña temporal antes de ingresar al portal de COLMETGAS.
          </p>
        </div>

        <form action={formAction} className="space-y-4">
          {state.error && (
            <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {state.error}
            </p>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="password">Nueva contraseña *</Label>
            <Input
              id="password"
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Mínimo 8 caracteres"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="confirmPassword">Confirmar nueva contraseña *</Label>
            <Input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="Repita la contraseña"
            />
          </div>

          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? 'Guardando...' : 'Guardar y entrar al portal'}
          </Button>
        </form>
      </div>
    </div>
  )
}
