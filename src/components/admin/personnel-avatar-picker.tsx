'use client'

import { useRef, useState, useTransition } from 'react'
import { Camera, HardHat, Loader2 } from 'lucide-react'
import { uploadAvatarAction } from '@/lib/actions/personnel'
import { cn } from '@/lib/utils'

interface PersonnelAvatarPickerProps {
  profileId: string
  fullName?: string | null
  avatarUrl?: string | null
  size?: 'md' | 'lg'
}

export function PersonnelAvatarPicker({
  profileId,
  fullName,
  avatarUrl,
  size = 'lg',
}: PersonnelAvatarPickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(avatarUrl ?? null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  const activeUrl = previewUrl ?? avatarUrl ?? null
  const dimensions = size === 'lg' ? 'h-16 w-16' : 'h-14 w-14'

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setErrorMsg(null)
    const objectUrl = URL.createObjectURL(file)
    setPreviewUrl(objectUrl)

    const formData = new FormData()
    formData.set('profile_id', profileId)
    formData.set('avatar', file)

    startTransition(async () => {
      const res = await uploadAvatarAction(formData)
      if (res?.error) {
        setErrorMsg(res.error)
        setPreviewUrl(avatarUrl ?? null)
      }
      if (inputRef.current) {
        inputRef.current.value = ''
      }
    })
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isPending}
        title="Haz clic para cambiar la foto"
        className={cn(
          'group relative overflow-hidden rounded-full border bg-muted transition focus:outline-none focus:ring-2 focus:ring-primary',
          dimensions,
        )}
      >
        {activeUrl ? (
          <img
            src={activeUrl}
            alt={fullName ?? 'Foto empleado'}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
            <HardHat className={size === 'lg' ? 'h-7 w-7' : 'h-5 w-5'} />
          </div>
        )}

        <div
          className={cn(
            'absolute inset-0 flex items-center justify-center bg-black/55 text-white transition-opacity',
            isPending ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
          )}
        >
          {isPending ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Camera className="h-5 w-5" />
          )}
        </div>
      </button>

      <input
        ref={inputRef}
        type="file"
        name="avatar"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {errorMsg && <span className="text-[11px] text-destructive">{errorMsg}</span>}
    </div>
  )
}
