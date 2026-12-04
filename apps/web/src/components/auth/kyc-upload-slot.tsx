'use client'

import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Camera, RefreshCw, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/format'
import { cn } from '@/lib/cn'

/** Compress photos for KYC upload — keeps quality readable, cuts mobile upload time. */
export async function compressImageForUpload(
  file: File,
  maxEdge = 1600,
  quality = 0.78,
): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file
  // Already small enough — skip work on weak devices.
  if (file.size <= 450_000 && (file.type === 'image/jpeg' || file.type === 'image/webp')) {
    return file
  }
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
    const w = Math.round(bitmap.width * scale)
    const h = Math.round(bitmap.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return file
    }
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    )
    if (!blob) return file
    // Keep original if compression somehow grew the file.
    if (blob.size >= file.size && (file.type === 'image/jpeg' || file.type === 'image/webp')) {
      return file
    }
    const base = file.name.replace(/\.\w+$/, '') || 'kyc'
    return new File([blob], `${base}.jpg`, { type: 'image/jpeg', lastModified: Date.now() })
  } catch {
    return file
  }
}

/**
 * KYC document slot — gallery + optional camera (separate inputs so browse never
 * forces the camera app, which was killing the SPA on some Android/iOS devices).
 */
export function KycUploadSlot({
  label,
  icon: Icon,
  file,
  onChange,
  required,
  capture,
  className,
}: {
  label: string
  icon: LucideIcon
  file: File | null
  onChange: (file: File | null) => void
  required?: boolean
  capture?: boolean
  className?: string
}) {
  const galleryRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)

  useEffect(() => {
    let url: string | null = null
    let cancelled = false
    async function prep() {
      if (!file) {
        setPreview(null)
        return
      }
      if (!file.type.startsWith('image/')) {
        setPreview(null)
        return
      }
      try {
        url = URL.createObjectURL(file)
        if (!cancelled) setPreview(url)
      } catch {
        if (!cancelled) setPreview(null)
      }
    }
    void prep()
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [file])

  async function acceptFile(candidate: File) {
    const ok =
      candidate.type.startsWith('image/') ||
      candidate.type === 'application/pdf' ||
      // Some Android cameras omit MIME — still treat as image by extension.
      /\.(jpe?g|png|webp|heic|heif)$/i.test(candidate.name)
    if (!ok) {
      setError('Use JPG, PNG, WebP or PDF.')
      return
    }
    if (candidate.size > 12 * 1024 * 1024) {
      setError('Max file size is 12 MB before compression.')
      return
    }
    setError(null)
    setPreparing(true)
    try {
      let next = candidate
      if (candidate.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(candidate.name)) {
        next = await compressImageForUpload(candidate)
      }
      if (next.size > 8 * 1024 * 1024) {
        setError('File is still over 8 MB after compression. Try a clearer, smaller photo.')
        return
      }
      onChange(next)
    } catch {
      setError('Could not prepare that photo. Try again or pick from gallery.')
    } finally {
      setPreparing(false)
    }
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f) void acceptFile(f)
    e.target.value = ''
  }

  if (file) {
    return (
      <div className={cn('overflow-hidden rounded-xl border border-line bg-inset', className)}>
        <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
          <p className="text-caption font-medium text-fg">
            {label}
            {required ? <span className="text-danger"> *</span> : null}
          </p>
          <div className="flex gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => galleryRef.current?.click()}
              aria-label="Retake"
            >
              <RefreshCw className="size-3.5" />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => onChange(null)} aria-label="Remove">
              <X className="size-3.5" />
            </Button>
          </div>
        </div>
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt={`${label} preview`} className="max-h-48 w-full object-contain bg-black/30" />
        ) : (
          <div className="px-3 py-4 text-caption text-fg-muted">
            {file.name} · {formatBytes(file.size)}
          </div>
        )}
        <input
          ref={galleryRef}
          type="file"
          accept="image/*,application/pdf"
          className="sr-only"
          onChange={onPick}
        />
        {capture ? (
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="user"
            className="sr-only"
            onChange={onPick}
          />
        ) : null}
      </div>
    )
  }

  return (
    <div className={cn('space-y-1.5', className)}>
      <p className="text-caption font-medium text-fg">
        {label}
        {required ? <span className="text-danger"> *</span> : null}
      </p>
      <div
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') galleryRef.current?.click()
        }}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          const f = e.dataTransfer.files?.[0]
          if (f) void acceptFile(f)
        }}
        onClick={() => galleryRef.current?.click()}
        className={cn(
          'flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition-colors',
          dragging ? 'border-accent bg-accent/10' : 'border-line bg-inset/60 hover:border-accent/50',
          preparing && 'pointer-events-none opacity-70',
        )}
      >
        <Icon className="size-5 text-accent-300" aria-hidden />
        <p className="text-body-sm text-fg">{preparing ? 'Preparing photo…' : 'Drag & drop or browse gallery'}</p>
        <p className="text-caption text-fg-subtle">JPG, PNG, WebP, PDF · max 8 MB</p>
        {capture ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="mt-1"
            disabled={preparing}
            onClick={(e) => {
              e.stopPropagation()
              cameraRef.current?.click()
            }}
          >
            <Camera className="size-3.5" aria-hidden />
            Take selfie
          </Button>
        ) : null}
      </div>
      {error ? <p className="text-caption text-danger">{error}</p> : null}
      <input
        ref={galleryRef}
        type="file"
        accept="image/*,application/pdf"
        className="sr-only"
        onChange={onPick}
      />
      {capture ? (
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="user"
          className="sr-only"
          onChange={onPick}
        />
      ) : null}
    </div>
  )
}
