import { PRIVACY_NOTICE_VERSION } from '@/lib/privacy'
import { parseContact, type VisitorChatView } from '@/lib/visitorChat'

/**
 * Chat para visitantes de dentro.mx (M14-B2). Da vida al HTML de `ChatWidget.tsx`.
 * Habla solo con la Edge Function `visitor-chat`. La conversación se reconoce por un token
 * guardado en este navegador: no usa cookies ni cuenta.
 */

export const CHAT_KEY = 'dentro.chat'
const TICK_MS = 20_000
const OFFLINE = 'No pudimos conectar. Revisa tu internet e inténtalo de nuevo.'

type Saved = { token: string; seen: number }
type Reply = { status: 'ok'; chat: VisitorChatView; token?: string } | { status: 'error'; code: string; message: string }

// Sin almacenamiento (modo privado estricto) el chat funciona, pero no se recuerda al volver.
let memory: Saved | null = null
function load(): Saved | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(CHAT_KEY) ?? 'null')
    if (raw && typeof raw === 'object' && 'token' in raw && typeof raw.token === 'string') {
      return { token: raw.token, seen: 'seen' in raw && typeof raw.seen === 'number' ? raw.seen : 0 }
    }
    return null
  } catch {
    return memory
  }
}
function save(value: Saved | null) {
  memory = value
  try {
    if (value) localStorage.setItem(CHAT_KEY, JSON.stringify(value))
    else localStorage.removeItem(CHAT_KEY)
  } catch {
    /* se queda en memoria */
  }
}

const WHEN = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })

/** Activa el chat y devuelve cómo apagarlo (lo usan las pruebas). */
export function initChat(url: string, root: ParentNode = document): () => void {
  const box = root.querySelector<HTMLElement>('[data-chat]')
  if (!box) return () => undefined
  const $ = <T extends HTMLElement>(sel: string) => box.querySelector<T>(sel)!
  const toggle = $<HTMLButtonElement>('[data-chat-toggle]')
  const unread = $('[data-chat-unread]')
  const panel = $('[data-chat-panel]')
  const startForm = $<HTMLFormElement>('[data-chat-start]')
  const talk = $('[data-chat-talk]')
  const list = $('[data-chat-messages]')
  const replyForm = $<HTMLFormElement>('[data-chat-reply]')
  const note = $('[data-chat-note]')
  const openers = [...root.querySelectorAll<HTMLElement>('[data-chat-open]')]

  let chat: VisitorChatView | null = null
  let calls = 0
  let ticks = 0
  let opener: HTMLElement = toggle

  const answers = () => chat?.messages.filter((m) => m.from_platform).length ?? 0

  function render() {
    const open = !panel.hidden
    const saved = load()
    const talking = chat !== null && saved !== null
    startForm.hidden = talking
    talk.hidden = !talking
    if (chat && saved) {
      if (list.childElementCount !== chat.messages.length) {
        list.replaceChildren(
          ...chat.messages.map((m) => {
            const item = document.createElement('li')
            item.className = m.from_platform ? 'chat-msg' : 'chat-msg chat-msg-mine'
            const who = document.createElement('span')
            who.className = 'chat-who'
            who.textContent = `${m.from_platform ? 'dentro' : 'Tú'} · ${WHEN.format(new Date(m.created_at)).replace(/\./g, '')}`
            const text = document.createElement('p')
            text.textContent = m.body
            item.append(who, text)
            return item
          }),
        )
        list.scrollTop = list.scrollHeight
      }
      note.textContent =
        chat.status === 'cerrado'
          ? 'Esta conversación está cerrada. Si escribes, se vuelve a abrir.'
          : answers() > 0
            ? 'Puedes seguir la conversación aquí.'
            : 'Recibimos tu mensaje. Vuelve a esta página en este navegador para ver la respuesta; también podemos buscarte en tu contacto.'
      if (open && saved.seen !== answers()) save({ ...saved, seen: answers() })
    } else {
      list.replaceChildren()
    }
    const pending = talking && !open ? Math.max(0, answers() - (load()?.seen ?? 0)) : 0
    unread.hidden = pending === 0
    unread.textContent = pending === 0 ? '' : pending === 1 ? '1 respuesta' : `${pending} respuestas`
    toggle.hidden = open
    toggle.setAttribute('aria-expanded', String(open))
  }

  async function ask(body: Record<string, string>): Promise<Reply> {
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      return (await res.json()) as Reply
    } catch {
      return { status: 'error', code: 'offline', message: OFFLINE }
    }
  }

  async function refresh() {
    const saved = load()
    if (!saved) return
    const call = ++calls
    const r = await ask({ action: 'read', token: saved.token })
    if (call !== calls) return // ya hubo un mensaje o una lectura más nueva
    if (r.status === 'ok') chat = r.chat
    else if (r.code === 'not_found') {
      save(null)
      chat = null
    }
    render()
  }

  function open(e: Event) {
    opener = e.currentTarget as HTMLElement
    panel.hidden = false
    render()
    ;(chat ? replyForm : startForm).querySelector<HTMLElement>('input, textarea')?.focus()
    list.scrollTop = list.scrollHeight
    void refresh()
  }
  function close() {
    panel.hidden = true
    render()
    opener.focus()
  }

  async function submit(form: HTMLFormElement, body: Record<string, string>) {
    const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!
    const error = form.querySelector<HTMLElement>('[data-chat-error]')!
    if (button.disabled) return
    button.disabled = true
    error.textContent = ''
    calls++
    const r = await ask(body)
    calls++ // una lectura pedida mientras tanto ya es vieja
    button.disabled = false
    if (r.status === 'ok') {
      chat = r.chat
      if (r.token) save({ token: r.token, seen: 0 })
      form.reset()
      render()
      if (!panel.hidden) replyForm.querySelector('textarea')!.focus()
    } else if (r.code === 'not_found') {
      save(null)
      chat = null
      render()
      startForm.querySelector<HTMLElement>('[data-chat-error]')!.textContent = 'Esa conversación ya no existe. Escríbenos de nuevo.'
    } else {
      error.textContent = r.message
    }
  }

  const value = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '').trim()
  function invalid(form: HTMLFormElement, name: string, text: string) {
    form.querySelector<HTMLElement>('[data-chat-error]')!.textContent = text
    form.querySelector<HTMLElement>(`[name="${name}"]`)!.focus()
  }

  const onStart = (e: Event) => {
    e.preventDefault()
    const name = value(startForm, 'name')
    const contact = parseContact(value(startForm, 'contact'))
    const message = value(startForm, 'message')
    if (name.length < 2) return invalid(startForm, 'name', 'Escribe tu nombre.')
    if (!contact) return invalid(startForm, 'contact', 'Escribe tu WhatsApp a 10 dígitos o tu correo.')
    if (!message) return invalid(startForm, 'message', 'Escribe tu mensaje.')
    void submit(startForm, { action: 'start', name, ...contact, message, privacy: PRIVACY_NOTICE_VERSION })
  }
  const onReply = (e: Event) => {
    e.preventDefault()
    const message = value(replyForm, 'message')
    const token = load()?.token
    if (!message) return invalid(replyForm, 'message', 'Escribe tu mensaje.')
    if (token) void submit(replyForm, { action: 'send', token, message })
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close()
  }

  const stop = new AbortController()
  const { signal } = stop
  toggle.addEventListener('click', open, { signal })
  $('[data-chat-close]').addEventListener('click', close, { signal })
  panel.addEventListener('keydown', onKey, { signal })
  startForm.addEventListener('submit', onStart, { signal })
  replyForm.addEventListener('submit', onReply, { signal })
  for (const b of openers) {
    b.hidden = false
    b.addEventListener('click', open, { signal })
  }
  // Con el chat abierto busca respuestas cada 20 s; cerrado, cada minuto. Nunca en segundo plano.
  const timer = window.setInterval(() => {
    ticks++
    if (document.visibilityState === 'visible' && (!panel.hidden || ticks % 3 === 0)) void refresh()
  }, TICK_MS)

  box.hidden = false
  render()
  void refresh()
  return () => {
    stop.abort()
    window.clearInterval(timer)
  }
}
