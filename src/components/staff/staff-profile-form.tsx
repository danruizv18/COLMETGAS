'use client'

import { useState, useTransition } from 'react'
import { Loader2, Save } from 'lucide-react'
import { updateMyStaffProfile } from '@/lib/actions/staff-profile'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface StaffProfileFormProps {
  initialValues: {
    phone?: string | null
    attire_size?: string | null
    emergency_contact_name?: string | null
    emergency_contact_phone?: string | null
  }
}

export function StaffProfileForm({ initialValues }: StaffProfileFormProps) {
  const [isPending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)

  function handleSubmit(formData: FormData) {
    setMessage(null)
    startTransition(async () => {
      const res = await updateMyStaffProfile(formData)
      if (res?.error) {
        setMessage({ type: 'error', text: res.error })
      } else {
        setMessage({ type: 'ok', text: 'Datos de contacto y dotación actualizados.' })
      }
    })
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="staff-phone">Teléfono</Label>
          <Input
            id="staff-phone"
            name="phone"
            defaultValue={initialValues.phone ?? ''}
            placeholder="Ej. 3001234567"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="staff-attire">Talla / dotación</Label>
          <Input
            id="staff-attire"
            name="attire_size"
            defaultValue={initialValues.attire_size ?? ''}
            placeholder="Ej. M, L, XL / Bota 41"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="staff-emergency-name">Contacto de emergencia</Label>
          <Input
            id="staff-emergency-name"
            name="emergency_contact_name"
            defaultValue={initialValues.emergency_contact_name ?? ''}
            placeholder="Nombre completo"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="staff-emergency-phone">Teléfono de emergencia</Label>
          <Input
            id="staff-emergency-phone"
            name="emergency_contact_phone"
            defaultValue={initialValues.emergency_contact_phone ?? ''}
            placeholder="Ej. 3109876543"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[11px] text-muted-foreground">
          Cargo, documento, fecha de ingreso, estado laboral y salarios solo se modifican desde administración o BD.
        </p>
        <Button type="submit" size="sm" disabled={isPending} className="gap-1.5">
          {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          {isPending ? 'Guardando...' : 'Guardar ficha'}
        </Button>
      </div>

      {message && (
        <p className={message.type === 'error' ? 'text-xs text-destructive' : 'text-xs text-emerald-600'}>
          {message.text}
        </p>
      )}
    </form>
  )
}
