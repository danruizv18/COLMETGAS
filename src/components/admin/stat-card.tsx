import Link from 'next/link'
import type { ComponentType } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export function StatCard({
  title,
  value,
  hint,
  icon: Icon,
  tone = 'default',
  href,
}: {
  title: string
  value: number | string
  hint?: string
  icon: ComponentType<{ className?: string }>
  tone?: 'default' | 'warn' | 'danger'
  href?: string
}) {
  const toneText = tone === 'danger' ? 'text-destructive' : tone === 'warn' ? 'text-amber-600' : ''
  const body = (
    <Card className={cn(href && 'transition-colors hover:bg-muted/40')}>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <Icon className={cn('h-4 w-4 text-muted-foreground', toneText)} />
      </CardHeader>
      <CardContent>
        <p className={cn('text-3xl font-bold', toneText)}>{value}</p>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  )
  return href ? <Link href={href}>{body}</Link> : body
}
