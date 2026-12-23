'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Eye, FileText, Loader2, RefreshCw, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  deleteMaterialReceipt,
  deleteWorkOrderPdf,
  getSignedDocUrl,
  updateWorkOrderFinancials,
  updateWorkOrderScheduleAndTechs,
  uploadMaterialReceiptsBatch,
  uploadWorkOrderPdfsBatch,
} from '@/lib/actions/work-orders-docs'

export type ReceiptItem = {
  id: string
  file_name: string
  storage_path: string
  amount: number
  notes: string | null
  created_at: string
}

export type OrderPdfItem = {
  id: string
  file_name: string
  storage_path: string
  notes: string | null
  created_at: string
}

export type TechnicianOption = {
  id: string
  full_name: string
  role?: string | null
}

export type WorkOrderDetailData = {
  id: string
  code: string
  title: string
  description: string
  start_date?: string | null
  end_date?: string | null
  technician_ids?: string[]
  technicians_catalog?: TechnicianOption[]
  order_pdf_path: string | null
  order_pdf_name: string | null
  order_pdfs?: OrderPdfItem[]
  billed_amount: number
  material_cost: number
  receipts: ReceiptItem[]
}

type CurrencyCode = 'COP' | 'USD' | 'EUR' | 'MXN'

const CURRENCIES: Record<CurrencyCode, { symbol: string; locale: string; label: string }> = {
  COP: { symbol: '$', locale: 'es-CO', label: 'COP (Peso colombiano)' },
  USD: { symbol: '$', locale: 'en-US', label: 'USD (Dólar)' },
  EUR: { symbol: '€', locale: 'es-ES', label: 'EUR (Euro)' },
  MXN: { symbol: '$', locale: 'es-MX', label: 'MXN (Peso mexicano)' },
}

const FALLBACK_COP_PER_UNIT: Record<CurrencyCode, number> = {
  COP: 1,
  USD: 4200,
  EUR: 4550,
  MXN: 230,
}

const MAX_ORDER_PDFS_PER_ORDER = 10
const MAX_RECEIPTS_PER_ORDER = 10
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024

function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  ratesCop: Record<CurrencyCode, number>,
) {
  if (from === to) return amount
  const inCop = amount * (ratesCop[from] || 1)
  return inCop / (ratesCop[to] || 1)
}

function round2(n: number) {
  return Math.round(n * 100) / 100
}

function formatMoney(amount: number, currency: CurrencyCode) {
  const cfg = CURRENCIES[currency]
  const formatted = new Intl.NumberFormat(cfg.locale, {
    minimumFractionDigits: currency === 'COP' ? 0 : 2,
    maximumFractionDigits: currency === 'COP' ? 0 : 2,
  }).format(Number.isFinite(amount) ? amount : 0)
  return `${cfg.symbol}${formatted} ${currency}`
}

function sanitizeAmountInput(raw: string, allowDecimals: boolean) {
  const cleaned = raw.replace(/[^\d.,]/g, '')
  if (!allowDecimals) return cleaned.replace(/[.,]/g, '')
  const sepIndex = cleaned.search(/[.,]/)
  if (sepIndex === -1) return cleaned
  const intPart = cleaned.slice(0, sepIndex).replace(/[.,]/g, '')
  const decPart = cleaned
    .slice(sepIndex + 1)
    .replace(/[.,]/g, '')
    .slice(0, 2)
  return `${intPart}.${decPart}`
}

function MoneyField({
  value,
  onChange,
  name,
  currency,
  placeholder = '0',
  disabled,
  required,
}: {
  value?: string
  onChange?: (next: string) => void
  name?: string
  currency: CurrencyCode
  placeholder?: string
  disabled?: boolean
  required?: boolean
}) {
  const [internal, setInternal] = useState('')
  const allowDecimals = currency !== 'COP'
  const raw = value !== undefined ? value : internal
  const normalized = sanitizeAmountInput(raw, allowDecimals)

  const [intPart, decPart] = normalized.split('.')
  const formattedInt = intPart
    ? new Intl.NumberFormat(CURRENCIES[currency].locale, { maximumFractionDigits: 0 }).format(
        Number(intPart),
      )
    : ''
  const displayValue =
    decPart !== undefined ? `${formattedInt || '0'}.${decPart}` : formattedInt

  function handleInput(e: React.ChangeEvent<HTMLInputElement>) {
    const next = sanitizeAmountInput(e.target.value, allowDecimals)
    if (onChange) onChange(next)
    else setInternal(next)
  }

  return (
    <div className="relative flex items-center">
      <span className="pointer-events-none absolute left-3 text-sm font-semibold text-muted-foreground">
        {CURRENCIES[currency].symbol}
      </span>
      <Input
        type="text"
        inputMode={allowDecimals ? 'decimal' : 'numeric'}
        value={displayValue}
        onChange={handleInput}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        className="pl-7 font-mono"
      />
      {name && <input type="hidden" name={name} value={normalized || '0'} />}
    </div>
  )
}

export function WorkOrderDetailPanel({ order }: { order: WorkOrderDetailData }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [currency, setCurrency] = useState<CurrencyCode>('COP')
  const [ratesCop, setRatesCop] = useState<Record<CurrencyCode, number>>(FALLBACK_COP_PER_UNIT)
  const [loadingRates, setLoadingRates] = useState(false)

  const [description, setDescription] = useState(order.description)
  const [billedAmount, setBilledAmount] = useState(
    String(Math.round(Number(order.billed_amount ?? 0))),
  )
  const [startDate, setStartDate] = useState(order.start_date ?? '')
  const [endDate, setEndDate] = useState(order.end_date ?? '')
  const [selectedTechIds, setSelectedTechIds] = useState<string[]>(order.technician_ids ?? [])

  const [feedback, setFeedback] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewTitle, setPreviewTitle] = useState<string>('')
  const [activePreviewPath, setActivePreviewPath] = useState<string | null>(null)
  const [previewingPath, setPreviewingPath] = useState<string | null>(null)

  async function fetchLiveRates() {
    setLoadingRates(true)
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/COP', {
        cache: 'no-store',
      })
      if (!res.ok) return
      const data = (await res.json()) as {
        result?: string
        rates?: { USD?: number; EUR?: number; MXN?: number }
      }
      const usdPerCop = data.rates?.USD
      const eurPerCop = data.rates?.EUR
      const mxnPerCop = data.rates?.MXN

      if (data.result === 'success' && usdPerCop && eurPerCop && mxnPerCop) {
        setRatesCop({
          COP: 1,
          USD: 1 / usdPerCop,
          EUR: 1 / eurPerCop,
          MXN: 1 / mxnPerCop,
        })
      }
    } catch {
      // Mantiene respaldo silencioso si no hay conexión
    } finally {
      setLoadingRates(false)
    }
  }

  useEffect(() => {
    fetchLiveRates()
  }, [])

  function handleCurrencyChange(nextCurrency: CurrencyCode) {
    const currentNumeric = Number(billedAmount || 0)
    const convertedInput = convertCurrency(currentNumeric, currency, nextCurrency, ratesCop)
    setCurrency(nextCurrency)
    setBilledAmount(
      nextCurrency === 'COP'
        ? String(Math.round(convertedInput))
        : String(round2(convertedInput)),
    )
  }

  function toggleTechnician(techId: string) {
    setSelectedTechIds((prev) =>
      prev.includes(techId) ? prev.filter((item) => item !== techId) : [...prev, techId],
    )
  }

  const orderPdfs: OrderPdfItem[] =
    order.order_pdfs && order.order_pdfs.length > 0
      ? order.order_pdfs
      : order.order_pdf_path
        ? [
            {
              id: 'legacy-order-pdf',
              file_name: order.order_pdf_name ?? 'PDF de orden',
              storage_path: order.order_pdf_path,
              notes: null,
              created_at: '',
            },
          ]
        : []

  const billedCop = Number(order.billed_amount || 0)
  const materialCop = Number(order.material_cost || 0)

  const billedDisplay = convertCurrency(billedCop, 'COP', currency, ratesCop)
  const materialDisplay = convertCurrency(materialCop, 'COP', currency, ratesCop)
  const profitDisplay = billedDisplay - materialDisplay

  const remainingOrderPdfSlots = Math.max(0, MAX_ORDER_PDFS_PER_ORDER - orderPdfs.length)
  const remainingReceiptSlots = Math.max(0, MAX_RECEIPTS_PER_ORDER - order.receipts.length)

  async function handlePreview(storagePath: string, label: string) {
    setFeedback(null)
    setPreviewingPath(storagePath)
    try {
      const res = await getSignedDocUrl(storagePath)
      if (res.error || !res.url) {
        setFeedback(res.error ?? 'No se pudo generar la vista previa.')
        return
      }
      setPreviewTitle(label)
      setPreviewUrl(res.url)
      setActivePreviewPath(storagePath)
      window.open(res.url, '_blank', 'noopener,noreferrer')
    } finally {
      setPreviewingPath(null)
    }
  }

  function handleSaveFinancials(e: React.FormEvent) {
    e.preventDefault()
    setFeedback(null)
    startTransition(async () => {
      const billedCopToSave = round2(
        convertCurrency(Number(billedAmount || 0), currency, 'COP', ratesCop),
      )
      const res = await updateWorkOrderFinancials(order.id, {
        description,
        billedAmount: billedCopToSave,
      })
      if (res.error) setFeedback(res.error)
      else {
        setFeedback('Descripción y valor cobrado guardados.')
        router.refresh()
      }
    })
  }

  function handleSaveScheduleAndTechs(e: React.FormEvent) {
    e.preventDefault()
    if (!startDate) {
      setFeedback('La fecha de inicio es obligatoria.')
      return
    }
    if (endDate && endDate < startDate) {
      setFeedback('La fecha de fin no puede ser anterior a la de inicio.')
      return
    }

    setFeedback(null)
    startTransition(async () => {
      const res = await updateWorkOrderScheduleAndTechs(order.id, {
        start_date: startDate,
        end_date: endDate || null,
        technician_ids: selectedTechIds,
      })
      if (res.error) setFeedback(res.error)
      else {
        setFeedback('Fechas y técnicos asignados guardados.')
        router.refresh()
      }
    })
  }

  function handleOrderPdfsUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const formData = new FormData(form)
    const files = formData
      .getAll('files')
      .filter((entry): entry is File => entry instanceof File && entry.size > 0)

    if (files.length === 0) return
    if (files.length > remainingOrderPdfSlots) {
      setFeedback(`Solo quedan ${remainingOrderPdfSlots} cupo(s) de ${MAX_ORDER_PDFS_PER_ORDER}.`)
      return
    }
    const totalBytes = files.reduce((acc, f) => acc + f.size, 0)
    if (totalBytes > MAX_UPLOAD_BYTES) {
      setFeedback('El lote de PDFs supera los 50 MB.')
      return
    }

    setFeedback(null)
    startTransition(async () => {
      const res = await uploadWorkOrderPdfsBatch(order.id, formData)
      if (res.error) setFeedback(res.error)
      else {
        form.reset()
        setFeedback('PDFs de la orden subidos.')
        router.refresh()
      }
    })
  }

  function handleDeleteOrderPdf(doc: OrderPdfItem) {
    if (doc.id === 'legacy-order-pdf') {
      setFeedback('Este PDF proviene del campo anterior y no se puede borrar desde aquí.')
      return
    }
    setFeedback(null)
    startTransition(async () => {
      const res = await deleteWorkOrderPdf(doc.id, order.id, doc.storage_path)
      if (res.error) setFeedback(res.error)
      else {
        if (activePreviewPath === doc.storage_path) {
          setPreviewUrl(null)
          setActivePreviewPath(null)
        }
        setFeedback('PDF de la orden eliminado.')
        router.refresh()
      }
    })
  }

  function handleReceiptsUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const formData = new FormData(form)
    const files = formData
      .getAll('files')
      .filter((entry): entry is File => entry instanceof File && entry.size > 0)

    if (files.length === 0) return
    if (files.length > remainingReceiptSlots) {
      setFeedback(`Solo quedan ${remainingReceiptSlots} cupo(s) de ${MAX_RECEIPTS_PER_ORDER}.`)
      return
    }
    const totalBytes = files.reduce((acc, f) => acc + f.size, 0)
    if (totalBytes > MAX_UPLOAD_BYTES) {
      setFeedback('El lote de PDFs supera los 50 MB.')
      return
    }

    const rawAmount = Number(formData.get('amount') ?? 0)
    const amountInCop = round2(convertCurrency(rawAmount, currency, 'COP', ratesCop))
    formData.set('amount', String(amountInCop))

    setFeedback(null)
    startTransition(async () => {
      const res = await uploadMaterialReceiptsBatch(order.id, formData)
      if (res.error) setFeedback(res.error)
      else {
        form.reset()
        setFeedback('Recibos subidos y gasto actualizado.')
        router.refresh()
      }
    })
  }

  function handleDeleteReceipt(receipt: ReceiptItem) {
    setFeedback(null)
    startTransition(async () => {
      const res = await deleteMaterialReceipt(receipt.id, order.id, receipt.storage_path)
      if (res.error) setFeedback(res.error)
      else {
        if (activePreviewPath === receipt.storage_path) {
          setPreviewUrl(null)
          setActivePreviewPath(null)
        }
        setFeedback('Recibo eliminado.')
        router.refresh()
      }
    })
  }

  return (
    <div className="space-y-6 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div>
          <h2 className="text-lg font-semibold">{order.title}</h2>
          <p className="text-xs text-muted-foreground">OT {order.code}</p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            Moneda:
            <select
              value={currency}
              onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
              className="h-8 rounded-md border bg-background px-2 text-xs font-medium text-foreground"
            >
              {(Object.keys(CURRENCIES) as CurrencyCode[]).map((code) => (
                <option key={code} value={code}>
                  {CURRENCIES[code].label}
                </option>
              ))}
            </select>
          </label>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={loadingRates}
            onClick={fetchLiveRates}
            title="Actualizar tasas en tiempo real"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingRates ? 'animate-spin' : ''}`} />
          </Button>
          <div>
            <span className="text-muted-foreground">Cobrado: </span>
            <span className="font-semibold">{formatMoney(billedDisplay, currency)}</span>
          </div>
          <div>
            <span className="text-muted-foreground">Materiales: </span>
            <span className="font-semibold">{formatMoney(materialDisplay, currency)}</span>
          </div>
          <div>
            <span className="text-muted-foreground">Ganancia: </span>
            <span
              className={`font-semibold ${profitDisplay >= 0 ? 'text-emerald-600' : 'text-red-600'}`}
            >
              {formatMoney(profitDisplay, currency)}
            </span>
          </div>
        </div>
      </div>

      {feedback && (
        <div className="rounded-md border bg-muted/60 px-3 py-2 text-sm">{feedback}</div>
      )}

      {/* Fechas y Técnicos */}
      <form onSubmit={handleSaveScheduleAndTechs} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">
              Fecha de inicio <span className="text-destructive">*</span>
            </label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">
              Fecha de fin (opcional)
            </label>
            <Input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">
              Técnicos que realizaron el trabajo ({selectedTechIds.length})
            </span>
            {selectedTechIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedTechIds([])}
                className="text-xs text-muted-foreground underline hover:text-foreground"
              >
                Limpiar selección
              </button>
            )}
          </div>

          <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2 md:grid-cols-3">
            {(order.technicians_catalog ?? []).map((tech) => {
              const checked = selectedTechIds.includes(tech.id)
              return (
                <label
                  key={tech.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors ${
                    checked ? 'border-primary bg-primary/5 font-medium' : 'hover:bg-muted/50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleTechnician(tech.id)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span className="truncate">{tech.full_name}</span>
                </label>
              )
            })}
            {!(order.technicians_catalog ?? []).length && (
              <p className="col-span-full text-xs text-muted-foreground">
                No hay técnicos registrados para asignar.
              </p>
            )}
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="submit" variant="secondary" disabled={isPending}>
            Guardar fechas y técnicos
          </Button>
        </div>
      </form>

      {/* Descripción y Finanzas */}
      <form onSubmit={handleSaveFinancials} className="space-y-3 border-t pt-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1 sm:col-span-2">
            <label className="text-xs font-medium text-muted-foreground">Descripción</label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Alcance, observaciones o detalle de la OT..."
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">
              Valor cobrado ({currency})
            </label>
            <MoneyField currency={currency} value={billedAmount} onChange={setBilledAmount} />
            <Button type="submit" disabled={isPending} className="mt-2 w-full">
              Guardar detalle
            </Button>
          </div>
        </div>
      </form>

      {/* PDFs de la orden */}
      <div className="space-y-3 border-t pt-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">PDFs de la orden</h3>
          <span className="text-xs text-muted-foreground">
            {orderPdfs.length} / {MAX_ORDER_PDFS_PER_ORDER} (máx. 50 MB por lote)
          </span>
        </div>

        <form onSubmit={handleOrderPdfsUpload} className="grid gap-2 sm:grid-cols-3">
          <Input
            type="file"
            name="files"
            accept="application/pdf,.pdf"
            multiple
            disabled={remainingOrderPdfSlots === 0 || isPending}
            required
          />
          <Input
            type="text"
            name="notes"
            placeholder="Nota (opcional)"
            disabled={remainingOrderPdfSlots === 0 || isPending}
          />
          <Button type="submit" disabled={remainingOrderPdfSlots === 0 || isPending}>
            <Upload className="mr-1.5 h-4 w-4" />
            Subir PDFs OT
          </Button>
        </form>

        <div className="divide-y rounded-md border">
          {orderPdfs.map((doc) => {
            const isActive = activePreviewPath === doc.storage_path
            const isLoading = previewingPath === doc.storage_path
            return (
              <div
                key={doc.id}
                className={`flex items-center justify-between gap-2 px-3 py-2 text-sm transition-colors ${
                  isActive ? 'bg-primary/5' : ''
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="truncate font-medium">{doc.file_name}</span>
                  {doc.notes && (
                    <span className="truncate text-xs text-muted-foreground">— {doc.notes}</span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => handlePreview(doc.storage_path, doc.file_name)}
                    title="Ver PDF de la orden"
                    className={`group inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all disabled:opacity-60 ${
                      isActive
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border/80 bg-muted/60 text-foreground hover:border-primary/40 hover:bg-primary/10 hover:text-primary'
                    }`}
                  >
                    {isLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Eye
                        className={`h-3.5 w-3.5 transition-transform group-hover:scale-110 ${
                          isActive ? '' : 'text-primary'
                        }`}
                      />
                    )}
                    <span>{isLoading ? 'Abriendo' : isActive ? 'Viendo PDF' : 'Ver PDF'}</span>
                  </button>
                  {doc.id !== 'legacy-order-pdf' && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={isPending}
                      onClick={() => handleDeleteOrderPdf(doc)}
                      title="Eliminar"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
          {!orderPdfs.length && (
            <p className="px-3 py-4 text-center text-xs text-muted-foreground">
              Sin PDFs de orden cargados.
            </p>
          )}
        </div>
      </div>

      {/* Recibos PDF de materiales */}
      <div className="space-y-3 border-t pt-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">Recibos PDF de materiales</h3>
          <span className="text-xs text-muted-foreground">
            {order.receipts.length} / {MAX_RECEIPTS_PER_ORDER} (máx. 50 MB por lote)
          </span>
        </div>

        <form onSubmit={handleReceiptsUpload} className="grid gap-2 sm:grid-cols-4">
          <Input
            type="file"
            name="files"
            accept="application/pdf,.pdf"
            multiple
            disabled={remainingReceiptSlots === 0 || isPending}
            required
          />
          <MoneyField
            name="amount"
            currency={currency}
            placeholder="Monto total"
            disabled={remainingReceiptSlots === 0 || isPending}
            required
          />
          <Input
            type="text"
            name="notes"
            placeholder="Nota (opcional)"
            disabled={remainingReceiptSlots === 0 || isPending}
          />
          <Button type="submit" disabled={remainingReceiptSlots === 0 || isPending}>
            Subir recibos
          </Button>
        </form>

        <div className="divide-y rounded-md border">
          {order.receipts.map((r) => {
            const isActive = activePreviewPath === r.storage_path
            const isLoading = previewingPath === r.storage_path
            const amountDisplay = convertCurrency(Number(r.amount || 0), 'COP', currency, ratesCop)
            return (
              <div
                key={r.id}
                className={`flex items-center justify-between gap-2 px-3 py-2 text-sm transition-colors ${
                  isActive ? 'bg-primary/5' : ''
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="truncate font-medium">{r.file_name}</span>
                  {r.notes && (
                    <span className="truncate text-xs text-muted-foreground">— {r.notes}</span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-medium">{formatMoney(amountDisplay, currency)}</span>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => handlePreview(r.storage_path, r.file_name)}
                    title="Ver PDF del recibo"
                    className={`group inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all disabled:opacity-60 ${
                      isActive
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border/80 bg-muted/60 text-foreground hover:border-primary/40 hover:bg-primary/10 hover:text-primary'
                    }`}
                  >
                    {isLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Eye
                        className={`h-3.5 w-3.5 transition-transform group-hover:scale-110 ${
                          isActive ? '' : 'text-primary'
                        }`}
                      />
                    )}
                    <span>{isLoading ? 'Abriendo' : isActive ? 'Viendo PDF' : 'Ver PDF'}</span>
                  </button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={isPending}
                    onClick={() => handleDeleteReceipt(r)}
                    title="Eliminar"
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              </div>
            )
          })}
          {!order.receipts.length && (
            <p className="px-3 py-4 text-center text-xs text-muted-foreground">
              Sin recibos PDF cargados.
            </p>
          )}
        </div>
      </div>

      {previewUrl && (
        <div className="space-y-2 border-t pt-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Vista previa: {previewTitle}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setPreviewUrl(null)
                setActivePreviewPath(null)
              }}
            >
              Cerrar visor
            </Button>
          </div>
          <iframe
            src={previewUrl}
            title={previewTitle}
            className="h-[520px] w-full rounded-md border"
          />
        </div>
      )}
    </div>
  )
}
