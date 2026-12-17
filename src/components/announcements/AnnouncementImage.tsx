import { cn } from '@/lib/cn'

/**
 * Portada de un anuncio (M15-B3). `banner` arriba del detalle; `thumb`, miniatura en la lista.
 * Sin enlace todavía, un recuadro del mismo tamaño (no mueve la página al cargar).
 */
export function AnnouncementImage({ url, alt, variant }: { url: string | undefined; alt: string; variant: 'banner' | 'thumb' }) {
  const box = variant === 'banner' ? 'aspect-[16/9] w-full rounded-lg' : 'size-16 shrink-0 rounded-md'
  return url ? (
    <img src={url} alt={alt} loading="lazy" decoding="async" className={cn(box, 'bg-lavender object-cover')} />
  ) : (
    <div aria-hidden="true" className={cn(box, 'bg-lavender')} />
  )
}
