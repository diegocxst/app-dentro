import type { ReactNode } from 'react'
import { BrandWord } from '@/brand/BrandWord'
import { cn } from '@/lib/cn'
import type { TenantKind } from '@/lib/db'
import { ANNUAL_PRICE, EXTRA_BRANCH_PRICE, EXTRA_DOCTOR_PRICE, LAUNCH_ANNUAL_PRICE, PLAN_LABEL, PLAN_PRICE, TRIAL_DAYS } from '@/lib/plans'
import { PRIVACY_PATH } from '@/lib/privacy'
import { ChatWidget } from './ChatWidget'

/** Precio sin centavos: $2,988. */
const pesos = (n: number) => `$${n.toLocaleString('en-US')}`

const WRAP = 'mx-auto w-full max-w-[1120px] px-5 sm:px-8'
const BUTTON = 'inline-flex min-h-12 items-center justify-center rounded-md px-6 text-body font-semibold no-underline'

const JOURNEY: { title: string; text: string; sample: ReactNode }[] = [
  {
    title: 'Alguien pregunta',
    text: 'Anotas su nombre, su teléfono y qué le interesa. Lo ves en tu lista hasta que agenda o te dice que no.',
    sample: <Sample title="Mariana Solís" detail="Le interesa: ortodoncia" tag="Contactado" tone="bg-info-soft text-info" />,
  },
  {
    title: 'Llega a su cita',
    text: 'La agenda muestra doctor, unidad y horario sin encimarse. Marcas si llegó y abres su historia clínica.',
    sample: <Sample title="Hoy · 10:30" detail="Valoración · Unidad 1" tag="Confirmada" tone="bg-success-soft text-success" />,
  },
  {
    title: 'Recibe su presupuesto',
    text: 'Lo armas con tu catálogo, con anticipo y mensualidades, y le mandas el PDF con tu logo por WhatsApp o correo.',
    sample: <Sample title="Ortodoncia" detail="$28,500 · anticipo $6,000" tag="En duda" tone="bg-warning-soft text-warning" />,
  },
  {
    title: 'No se te olvida',
    text: 'Si no responde, dentro te deja una tarea para escribirle. Cuando acepta, registras sus pagos y ves cuánto falta.',
    sample: <Sample title="Escribirle a Mariana" detail="Presupuesto sin respuesta" tag="Tarea de hoy" tone="bg-turquoise-soft text-ink" />,
  },
]

const TOOLS: { title: string; items: string[] }[] = [
  {
    title: 'Atiende',
    items: ['Agenda por doctor, semana, mes o unidad', 'Historia clínica y odontograma', 'Notas de evolución con firma en pantalla', 'Radiografías y documentos de cada paciente'],
  },
  {
    title: 'Da seguimiento',
    items: ['Leads por etapa, del primer mensaje a la cita', 'Presupuestos en PDF con tu logo', 'Tareas con recordatorio para tu equipo', 'Avisos de lo que está por vencer'],
  },
  {
    title: 'Cobra y decide',
    items: ['Pagos, abonos y saldos por paciente', 'Comprobantes por WhatsApp o correo', 'Comisiones calculadas sobre lo cobrado', 'Lo cobrado y lo que está por cerrar, en tu inicio'],
  },
]

const PLANS: { kind: TenantKind; param: string; who: string; items: string[] }[] = [
  {
    kind: 'independent',
    param: 'consultorio',
    who: 'Para quien atiende en su propio consultorio.',
    items: ['1 sucursal', '2 doctores, contándote a ti', '1 cuenta de recepción o administración', `Hasta 3 doctores extra, ${pesos(EXTRA_DOCTOR_PRICE)} al mes cada uno`],
  },
  {
    kind: 'clinic',
    param: 'clinica',
    who: 'Para clínicas con equipo, con una o varias sucursales.',
    items: [
      `1 sucursal; cada sucursal extra, ${pesos(EXTRA_BRANCH_PRICE)} al mes`,
      '5 doctores, contándote a ti si atiendes',
      'Recepción y administración sin límite',
      `Doctores extra sin tope, ${pesos(EXTRA_DOCTOR_PRICE)} al mes cada uno`,
      'Reportes por doctor y anuncios para tu equipo',
    ],
  },
]

const QUESTIONS: { q: string; a: string }[] = [
  {
    q: `¿Qué pasa cuando terminan los ${TRIAL_DAYS} días?`,
    a: 'Te avisamos desde una semana antes. Si no activas tu plan, tu clínica queda en solo lectura: puedes consultar todo, pero no registrar nada nuevo. No borramos tu información.',
  },
  {
    q: '¿Cómo activo mi plan?',
    a: 'Desde «Ayuda y soporte», dentro de la app, nos dices qué plan y qué forma de pago quieres. Durante la prueba no te pedimos tarjeta.',
  },
  {
    q: '¿Qué es el precio de lanzamiento?',
    a: `Es un descuento en tu primer año si lo pagas completo. Al cumplir el año se renueva al precio anual normal: ${pesos(ANNUAL_PRICE.independent)} en Consultorio o ${pesos(ANNUAL_PRICE.clinic)} en Clínica.`,
  },
  {
    q: '¿Quién puede ver a mis pacientes?',
    a: 'Solo tu equipo, según el rol que le des a cada quien. Cada doctor ve a sus pacientes, y los documentos se guardan en un espacio privado.',
  },
  {
    q: '¿Puedo cambiar de plan después?',
    a: 'Sí. Pídelo desde la app. Si bajas de plan no se borra nada; las cuentas que pasen del límite quedan sin acceso hasta que lo ajustes.',
  },
  {
    q: '¿Funciona en el celular?',
    a: 'Sí. Se abre en el navegador de tu celular, tableta o computadora, sin instalar nada.',
  },
]

/** Ejemplo de la app con datos ficticios. */
function Sample({ title, detail, tag, tone }: { title: string; detail: string; tag: string; tone: string }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border border-border bg-surface-raised p-4">
      <div className="min-w-0">
        <p className="m-0 text-ui font-semibold text-ink">{title}</p>
        <p className="m-0 text-caption text-ink-muted">{detail}</p>
      </div>
      <span className={cn('shrink-0 rounded-pill px-2.5 py-1 text-label font-semibold', tone)}>{tag}</span>
    </div>
  )
}

function Check() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-turquoise-logo" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  )
}

function DayRow({ time, name, what, tag, tone }: { time: string; name: string; what: string; tag: string; tone: string }) {
  return (
    <li className="flex items-center gap-3 border-t border-border py-3">
      <span className="tabular w-11 shrink-0 text-ui font-semibold text-ink">{time}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-ui font-medium text-ink">{name}</span>
        <span className="block truncate text-caption text-ink-muted">{what}</span>
      </span>
      <span className={cn('shrink-0 rounded-pill px-2.5 py-1 text-label font-semibold', tone)}>{tag}</span>
    </li>
  )
}

/** «Mi día» de una clínica ficticia. */
function DayCard() {
  return (
    <figure className="m-0 w-full max-w-[460px] justify-self-center lg:justify-self-end">
      <div className="rounded-xl bg-surface-raised p-5 text-ink shadow-popover sm:p-6">
        <p className="m-0 font-display text-subtitle font-semibold">Mi día</p>
        <dl className="m-0 mt-4 grid grid-cols-3 gap-2">
          {[['Citas', '8'], ['Por cerrar', '4'], ['Cobrado', '$12,400']].map(([label, value]) => (
            <div key={label} className="rounded-md bg-lavender px-3 py-2.5">
              <dt className="text-label text-ink-muted">{label}</dt>
              <dd className="tabular m-0 font-display text-body font-bold sm:text-subtitle">{value}</dd>
            </div>
          ))}
        </dl>
        <ul className="m-0 mt-4 list-none p-0">
          <DayRow time="10:30" name="Mariana Solís" what="Valoración · Unidad 1" tag="Confirmada" tone="bg-success-soft text-success" />
          <DayRow time="11:15" name="Jorge Peña" what="Limpieza · Unidad 2" tag="Llegó" tone="bg-info-soft text-info" />
          <DayRow time="12:00" name="Escribirle a Elisa Mora" what="Presupuesto de implante" tag="Tarea" tone="bg-turquoise-soft text-ink" />
        </ul>
      </div>
      <figcaption className="mt-3 text-center text-caption text-white">Ejemplo con datos ficticios</figcaption>
    </figure>
  )
}

function PlanCard({ plan, appUrl }: { plan: (typeof PLANS)[number]; appUrl: string }) {
  const { kind } = plan
  const name = PLAN_LABEL[kind]
  return (
    <article aria-labelledby={`plan-${plan.param}`} className="flex flex-col rounded-xl border border-border bg-surface-raised p-6 sm:p-8">
      <h3 id={`plan-${plan.param}`} className="m-0 text-title">{name}</h3>
      <p className="m-0 mt-1 text-ink-muted">{plan.who}</p>

      <p className="m-0 mt-6 text-ui font-semibold text-orange-text">Anual de lanzamiento</p>
      <p className="m-0 mt-1 flex items-baseline gap-2">
        <span className="tabular font-display text-[52px] leading-[56px] font-extrabold tracking-tight">{pesos(LAUNCH_ANNUAL_PRICE[kind] / 12)}</span>
        <span className="text-ink-muted">al mes</span>
      </p>
      <p className="m-0 mt-1 text-ui text-ink-muted">
        Pagas {pesos(LAUNCH_ANNUAL_PRICE[kind])} por tu primer año. Después se renueva a {pesos(ANNUAL_PRICE[kind])} al año.
      </p>

      <dl className="m-0 mt-5 text-ui">
        <div className="flex justify-between gap-4 border-t border-border py-3">
          <dt>Anual normal, 2 meses gratis</dt>
          <dd className="tabular m-0 shrink-0 font-semibold">{pesos(ANNUAL_PRICE[kind])} al año</dd>
        </div>
        <div className="flex justify-between gap-4 border-y border-border py-3">
          <dt>Mes a mes</dt>
          <dd className="tabular m-0 shrink-0 font-semibold">{pesos(PLAN_PRICE[kind])} al mes</dd>
        </div>
      </dl>

      <ul className="m-0 mt-5 mb-7 grid list-none gap-2.5 p-0">
        {plan.items.map((item) => (
          <li key={item} className="flex gap-2.5"><Check />{item}</li>
        ))}
      </ul>
      <a href={`${appUrl}/registro?plan=${plan.param}`} className={cn(BUTTON, 'mt-auto bg-violet text-on-violet hover:bg-night')}>
        Probar {name} gratis
      </a>
    </article>
  )
}

/** Página de inicio de `dentro.mx` (M14-B1). Se escribe como HTML estático: sin estado ni eventos (el chat lo activa `chat.ts`). */
export function LandingPage({ appUrl }: { appUrl: string }) {
  const signup = `${appUrl}/registro`
  return (
    <>
      <a href="#contenido" className="sr-only z-20 rounded-md bg-white px-4 py-3 text-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Ir al contenido</a>

      <header className="sticky top-0 z-10 border-b border-border bg-surface-raised">
        <div className={cn(WRAP, 'flex h-16 items-center gap-6')}>
          <a href="/" className="shrink-0"><img src="/brand/dentro-horizontal-color.svg" alt="dentro" width={120} height={36} className="block h-auto w-[120px]" /></a>
          <nav aria-label="Secciones" className="ml-4 hidden gap-6 text-ui font-medium md:flex">
            {[['#como-funciona', 'Cómo funciona'], ['#herramientas', 'Herramientas'], ['#precios', 'Precios'], ['#preguntas', 'Preguntas']].map(([href, label]) => (
              <a key={href} href={href} className="py-3 text-ink no-underline hover:text-violet">{label}</a>
            ))}
          </nav>
          <a href={`${appUrl}/ingresar`} className="ml-auto py-3 text-ui font-semibold text-violet no-underline hover:underline">Ingresar</a>
          <a href={signup} className="hidden min-h-11 items-center rounded-md bg-violet px-4 text-ui font-semibold text-on-violet no-underline hover:bg-night sm:inline-flex">Empieza gratis</a>
        </div>
      </header>

      <main id="contenido">
        {/* La sonrisa del logotipo cierra la portada. */}
        <section className="overflow-hidden bg-violet text-white">
          <div className={cn(WRAP, 'grid items-center gap-12 pt-14 pb-6 lg:grid-cols-[1.1fr_1fr] lg:pt-20')}>
            <div>
              <h1 className="m-0 text-[44px] leading-[1.08] font-extrabold tracking-tight text-balance sm:text-[64px]">
                Tu clínica, por <BrandWord onBrand />
              </h1>
              <p className="m-0 mt-6 max-w-[34em] text-[18px] leading-7 sm:text-subtitle sm:font-normal">
                Agenda, historia clínica, presupuestos y cobros en una sola app. Para que ningún presupuesto se pierda y ningún paciente se olvide.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <a href={signup} className={cn(BUTTON, 'bg-white text-night hover:bg-lavender')}>Empieza gratis</a>
                <a href="#precios" className={cn(BUTTON, 'border border-white text-white hover:bg-night')}>Ver precios</a>
              </div>
              <p className="m-0 mt-4 text-ui">{TRIAL_DAYS} días de prueba. Sin tarjeta.</p>
            </div>
            <DayCard />
          </div>
          <svg viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true" className="block h-16 w-full sm:h-28">
            <path d="M0 24 Q720 168 1440 24 V120 H0 Z" style={{ fill: 'var(--surface)' }} />
            <path d="M0 24 Q720 168 1440 24" fill="none" strokeWidth="10" vectorEffect="non-scaling-stroke" style={{ stroke: 'var(--turquoise)' }} />
          </svg>
        </section>

        <section id="como-funciona" className={cn(WRAP, 'py-16 sm:py-24')}>
          <h2 className="m-0 max-w-[18em] text-title text-balance sm:text-display">Del primer mensaje al último pago</h2>
          <p className="m-0 mt-3 max-w-[38em] text-ink-muted">Así acompaña dentro a una paciente, paso por paso.</p>
          <ol className="m-0 mt-10 grid list-none gap-x-12 gap-y-10 p-0 md:grid-cols-2">
            {JOURNEY.map((step, i) => (
              <li key={step.title} className="grid grid-cols-[40px_1fr] gap-4">
                <span aria-hidden="true" className="tabular flex size-10 items-center justify-center rounded-icon bg-lavender font-display font-bold text-violet">{i + 1}</span>
                <div>
                  <h3 className="m-0 pt-1.5 text-subtitle">{step.title}</h3>
                  <p className="m-0 mt-1 mb-4 text-ink-muted">{step.text}</p>
                  {step.sample}
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="herramientas" className="bg-night text-on-night">
          <div className={cn(WRAP, 'py-16 sm:py-24')}>
            <h2 className="m-0 max-w-[18em] text-title text-balance sm:text-display">Todo lo que usa tu equipo, en un solo lugar</h2>
            <div className="mt-10 grid gap-10 md:grid-cols-3">
              {TOOLS.map((group) => (
                <div key={group.title}>
                  <h3 className="m-0 text-subtitle text-on-night-growth">{group.title}</h3>
                  <ul className="m-0 mt-3 list-none p-0">
                    {group.items.map((item) => <li key={item} className="border-t border-night-border py-3">{item}</li>)}
                  </ul>
                </div>
              ))}
            </div>
            <p className="m-0 mt-10 max-w-[44em] text-on-night-muted">
              Cada quien ve lo que le toca: la recepción agenda y cobra, los doctores atienden a sus pacientes y tú ves la clínica completa. El dinero de tus pacientes llega directo a ti; dentro no lo toca.
            </p>
          </div>
        </section>

        <section id="precios" className={cn(WRAP, 'py-16 sm:py-24')}>
          <h2 className="m-0 text-title sm:text-display">Elige tu plan y pruébalo {TRIAL_DAYS} días</h2>
          <p className="m-0 mt-3 max-w-[40em] text-ink-muted">Los dos planes traen todas las herramientas para atender, dar seguimiento y cobrar. Los precios ya incluyen IVA.</p>
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {PLANS.map((plan) => <PlanCard key={plan.kind} plan={plan} appUrl={appUrl} />)}
          </div>
        </section>

        <section id="preguntas" className={cn(WRAP, 'grid gap-8 pb-16 sm:pb-24 lg:grid-cols-[1fr_2fr]')}>
          <h2 className="m-0 text-title sm:text-display">Preguntas</h2>
          <div className="border-b border-border">
            {QUESTIONS.map(({ q, a }) => (
              <details key={q} className="group border-t border-border">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold">
                  {q}
                  <svg viewBox="0 0 20 20" aria-hidden="true" className="size-5 shrink-0 text-violet group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 7.5 5 5 5-5" /></svg>
                </summary>
                <p className="m-0 max-w-[42em] pb-5 text-ink-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="bg-lavender">
          <div className={cn(WRAP, 'flex flex-col items-start justify-between gap-6 py-14 md:flex-row md:items-center')}>
            <h2 className="m-0 max-w-[20em] text-title text-balance">Registra tu clínica hoy y agenda tu primera cita</h2>
            <a href={signup} className={cn(BUTTON, 'shrink-0 bg-violet text-on-violet hover:bg-night')}>Empieza gratis</a>
          </div>
        </section>
      </main>

      <footer className={cn(WRAP, 'flex flex-wrap items-center gap-x-8 gap-y-3 pt-10 pb-28 text-ui')}>
        <img src="/brand/dentro-horizontal-color.svg" alt="dentro" width={120} height={36} className="block h-auto w-[120px]" />
        <span className="text-ink-muted">Hecho en México para clínicas dentales.</span>
        <a href={`${appUrl}${PRIVACY_PATH}`} className="py-2 text-ink sm:ml-auto">Aviso de privacidad</a>
        <a href={`${appUrl}/ingresar`} className="py-2 text-ink">Ingresar</a>
        <button type="button" data-chat-open hidden className="min-h-10 py-2 text-ink underline">Escríbenos</button>
      </footer>

      <ChatWidget privacyUrl={`${appUrl}${PRIVACY_PATH}`} />
    </>
  )
}
