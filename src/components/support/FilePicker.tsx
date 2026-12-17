import { useId, useRef } from 'react'
import { Button } from '@/components/ui/Button'
import { MAX_FILES } from '@/lib/support'

/** Capturas para un mensaje: PNG, JPG o WebP, hasta 3. La revisión de tamaño la hace `checkFiles`. */
export function FilePicker({ files, onChange, disabled }: { files: File[]; onChange: (files: File[]) => void; disabled?: boolean }) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={id} className="sr-only">
          Adjuntar capturas
        </label>
        <input
          ref={input}
          id={id}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          disabled={disabled || files.length >= MAX_FILES}
          className="sr-only"
          onChange={(e) => {
            const picked = [...(e.target.files ?? [])]
            onChange([...files, ...picked])
            e.target.value = ''
          }}
        />
        <Button variant="secondary" size="sm" disabled={disabled || files.length >= MAX_FILES} onClick={() => input.current?.click()}>
          Adjuntar captura
        </Button>
        <span className="text-caption text-ink-muted">PNG, JPG o WebP, hasta 5 MB. Máximo {MAX_FILES}.</span>
      </div>
      {files.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 text-caption">
              <span className="truncate">{f.name}</span>
              <button
                type="button"
                className="min-h-8 rounded-sm px-2 text-caption font-semibold text-violet hover:bg-lavender"
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                aria-label={`Quitar ${f.name}`}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
