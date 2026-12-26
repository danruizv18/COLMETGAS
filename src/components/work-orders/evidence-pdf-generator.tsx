'use client'

import { useState } from 'react'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { FileDown, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

type ImageItem = {
  name: string
  url: string
}

export function EvidencePdfGenerator({
  woNumber,
  images,
}: {
  woNumber: string
  images: ImageItem[]
}) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleGenerate() {
    if (!images.length) return
    setLoading(true)
    setError(null)

    try {
      const pdfDoc = await PDFDocument.create()
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica)

      for (const img of images) {
        const res = await fetch(img.url)
        if (!res.ok) continue
        const bytes = new Uint8Array(await res.arrayBuffer())
        const isPng =
          img.url.toLowerCase().includes('.png') ||
          res.headers.get('content-type')?.includes('png')

        const embedded = isPng
          ? await pdfDoc.embedPng(bytes)
          : await pdfDoc.embedJpg(bytes)

        const page = pdfDoc.addPage([595.28, 841.89]) // A4
        const margin = 36
        const maxW = page.getWidth() - margin * 2
        const maxH = page.getHeight() - margin * 2 - 36

        page.drawText(`COLMETGAS · OT ${woNumber} · ${img.name}`, {
          x: margin,
          y: page.getHeight() - 26,
          size: 9,
          font,
          color: rgb(0.25, 0.25, 0.25),
        })

        const scale = Math.min(maxW / embedded.width, maxH / embedded.height)
        const drawW = embedded.width * scale
        const drawH = embedded.height * scale

        page.drawImage(embedded, {
          x: (page.getWidth() - drawW) / 2,
          y: margin + (maxH - drawH) / 2,
          width: drawW,
          height: drawH,
        })
      }

      const pdfBytes = await pdfDoc.save()
      const safeBytes = new Uint8Array(pdfBytes)
      const blob = new Blob([safeBytes], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `evidencias-${woNumber}.pdf`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      setError('No se pudo armar el PDF con las imágenes.')
    } finally {
      setLoading(false)
    }
  }

  if (!images.length) return null

  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={loading}
        onClick={handleGenerate}
        className="gap-1.5"
      >
        {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
        {loading ? 'Generando PDF...' : `PDF evidencias (${images.length})`}
      </Button>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}
