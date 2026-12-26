'use client'

import { useState, useTransition } from 'react'
import { UserPlus, X } from 'lucide-react'
import { inviteEmployeeAction } from '@/lib/actions/personnel'
import { CityDepartmentFields } from '@/components/customers/city-department-fields'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

function Field({
  label,
  className = '',
  children,
}: {
  label: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <label className={`space-y-1 text-xs font-medium text-foreground ${className}`}>
      <span>{label}</span>
      {children}
    </label>
  )
}

export function InviteEmployeeModal() {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)
  const [isPending, startTransition] = useTransition()

  function onSubmit(formData: FormData) {
    setMessage(null)
    startTransition(async () => {
      const res = await inviteEmployeeAction(formData)
      if (res?.error) {
        setMessage({ type: 'error', text: res.error })
        return
      }
      setMessage({
        type: 'ok',
        text: 'Empleado registrado. Se envió un correo de bienvenida con su usuario y contraseña temporal.',
      })
      setOpen(false)
    })
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => setOpen(true)} className="gap-2">
          <UserPlus className="h-4 w-4" />
          Agregar personal
        </Button>

        {message && (
          <p
            className={
              message.type === 'ok'
                ? 'text-xs font-medium text-emerald-600'
                : 'text-xs font-medium text-destructive'
            }
          >
            {message.text}
          </p>
        )}
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Agregar personal"
        >
          <Card className="max-h-[90vh] w-full max-w-3xl overflow-y-auto shadow-xl">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className="text-base">
                Ficha inicial y envío de acceso (ingresa como Técnico)
              </CardTitle>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setOpen(false)}
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>

            <CardContent>
              <form action={onSubmit} className="grid gap-3 sm:grid-cols-3">
                <Field label="Nombre completo *">
                  <Input name="full_name" placeholder="Ej. Carlos Pérez" required />
                </Field>
                <Field label="Correo electrónico *">
                  <Input name="email" type="email" placeholder="correo@empresa.com" required />
                  <p className="mt-1 text-xs text-muted-foreground">
                    Debe ser un correo real: es su usuario y allí recibe la bienvenida con una contraseña temporal que deberá cambiar al primer ingreso.
                  </p>
                </Field>
                <Field label="Cargo laboral *">
                  <Input name="position_title" placeholder="Ej. Técnico soldador" required />
                </Field>

                <Field label="Cédula / Documento *">
                  <Input name="document_number" placeholder="Número de documento" required />
                </Field>
                <Field label="Teléfono *">
                  <Input name="phone" placeholder="Ej. 300 000 0000" required />
                </Field>
                <Field label="Fecha de ingreso *">
                  <Input name="hire_date" type="date" required />
                </Field>

                <div className="sm:col-span-2">
                  <CityDepartmentFields />
                </div>
                <Field label="Barrio *">
                  <Input name="neighborhood" placeholder="Ej. Centro" required />
                </Field>

                <Field label="Dirección (opcional)" className="sm:col-span-2">
                  <Input name="address" placeholder="Calle / Carrera / Apto" />
                </Field>
                <Field label="Tipo de sangre / RH (opcional)">
                  <Input name="blood_type" placeholder="Ej. O+" />
                </Field>

                <Field label="Contacto de emergencia (opcional)">
                  <Input
                    name="emergency_contact_name"
                    placeholder="Nombre del familiar o contacto"
                  />
                </Field>
                <Field label="Teléfono de emergencia (opcional)">
                  <Input name="emergency_contact_phone" placeholder="Ej. 310 000 0000" />
                </Field>
                <div className="flex items-end justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={isPending}>
                    {isPending ? 'Registrando y enviando correo…' : 'Registrar y dar la bienvenida'}
                  </Button>
                </div>

                <Field
                  label="Certificaciones, observaciones y tallas (opcional)"
                  className="sm:col-span-3"
                >
                  <Textarea
                    name="bio_notes"
                    rows={2}
                    placeholder="Certificaciones, observaciones, tallas de dotación..."
                  />
                </Field>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
