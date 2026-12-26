'use client'

import { useActionState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { InspectionFormState } from '@/lib/actions/inspections'

export type InspectorOption = { id: string; full_name: string | null }

interface Props {
  assetId: string
  inspectors: InspectorOption[]
  defaultInspectorId?: string
  action: (prev: InspectionFormState, data: FormData) => Promise<InspectionFormState>
}

const selectClass =
  'h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30'

export function InspectionForm({ assetId, inspectors, defaultInspectorId, action }: Props) {
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  const [state, formAction, pending] = useActionState(action, {})

  useEffect(() => {
    if (state.message === 'ok') {
      formRef.current?.reset()
      router.refresh()
    }
  }, [state.message, router])

  const err = (k: string) => state.errors?.[k]?.[0]
  const today = new Date().toISOString().split('T')[0]

  return (
    <form ref={formRef} action={formAction} className="grid gap-3 sm:grid-cols-3">
      <input type="hidden" name="asset_id" value={assetId} />

      <div className="grid gap-1.5">
        <Label htmlFor="inspection_date">Fecha *</Label>
        <Input id="inspection_date" name="inspection_date" type="date" defaultValue={today} required />
        {err('inspection_date') && <p className="text-xs text-destructive">{err('inspection_date')}</p>}
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="inspection_type">Tipo *</Label>
        <select id="inspection_type" name="inspection_type" defaultValue="visual" className={selectClass}>
          <option value="visual">Visual</option>
          <option value="ultrasound">Ultrasonido</option>
          <option value="hydrostatic">Hidrostática</option>
          <option value="full_maintenance">Mantenimiento completo</option>
        </select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="result">Resultado *</Label>
        <select id="result" name="result" defaultValue="pass" className={selectClass}>
          <option value="pass">Aprobado</option>
          <option value="conditional">Condicional</option>
          <option value="fail">Rechazado</option>
        </select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="inspector_id">Realizada por</Label>
        <select id="inspector_id" name="inspector_id" defaultValue={defaultInspectorId ?? ''} className={selectClass}>
          <option value="">Sin asignar</option>
          {inspectors.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name ?? 'Sin nombre'}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="next_due_date">Próxima inspección</Label>
        <Input id="next_due_date" name="next_due_date" type="date" />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="certificate_number">N.º de certificado</Label>
        <Input id="certificate_number" name="certificate_number" placeholder="Opcional" />
      </div>

      <div className="grid gap-1.5 sm:col-span-3">
        <Label htmlFor="notes">Observaciones</Label>
        <Textarea id="notes" name="notes" rows={2} />
      </div>

      <div className="flex items-center gap-3 sm:col-span-3">
        <Button type="submit" disabled={pending}>
          {pending ? 'Guardando…' : 'Registrar inspección'}
        </Button>
        {state.message && state.message !== 'ok' && (
          <p role="alert" className="text-sm text-destructive">{state.message}</p>
        )}
        {state.message === 'ok' && <p className="text-sm text-green-700">Inspección registrada.</p>}
      </div>
    </form>
  )
}
