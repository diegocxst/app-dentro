// Página del perfil público de una clínica (E6-A · M13): HTML completo, sin dependencias.
// La usan la Edge Function `public-profile` (dentro.mx/<clínica>) y la vista previa de
// Configuración, así lo que ve la gerencia es lo que verá el visitante.
// Todo dato de la clínica pasa por `esc`.

export type ProfileView = {
  slug: string
  name: string
  kind: 'clinic' | 'independent'
  city: string
  brand_color: string
  has_logo: boolean
  about: string
  whatsapp: string | null
  /** Desde 0063. Solo enlaces https de cada red. */
  social?: Partial<Record<SocialNetwork, string>>
  /** Sucursal que sale debajo del nombre (0063). */
  header_branch?: { name: string; address: string } | null
  doctors: { name: string; specialty: string; license: string | null }[]
  treatments: { id: string; name: string; category: string; price: number | null }[]
  branches: { name: string; address: string; hours: unknown }[]
}

/** Redes que admite el perfil: las mismas que `private.valid_social`. Trazos de 24×24. */
export const SOCIAL_NETWORKS = {
  instagram: { label: 'Instagram', icon: 'M4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM9 12a3 3 0 1 0 6 0a3 3 0 0 0-6 0M16.5 7.5v.01' },
  facebook: { label: 'Facebook', icon: 'M7 10v4h3v7h4v-7h3l1-4h-4V8a1 1 0 0 1 1-1h3V3h-3a5 5 0 0 0-5 5v2z' },
  tiktok: { label: 'TikTok', icon: 'M21 7.9v4a9.9 9.9 0 0 1-5-1.9v4.5a6.5 6.5 0 1 1-8-6.3v4.3a2.5 2.5 0 1 0 4 2V3h4.1A6 6 0 0 0 21 7.9z' },
  youtube: { label: 'YouTube', icon: 'M2 8a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4zM10 9l5 3l-5 3z' },
  linkedin: { label: 'LinkedIn', icon: 'M8 11v5M8 8v.01M12 16v-5M16 16v-3a2 2 0 1 0-4 0M3 7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z' },
  x: { label: 'X', icon: 'M4 4l11.7 16H20L8.3 4zM4 20l6.8-6.8M13.2 10.8L20 4' },
  sitio: { label: 'Sitio web', icon: 'M3 12a9 9 0 1 0 18 0a9 9 0 0 0-18 0M3.6 9h16.8M3.6 15h16.8M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18' },
} as const
export type SocialNetwork = keyof typeof SOCIAL_NETWORKS

/** Al abrir su propio perfil desde dentro, la clínica no cuenta como visita en ese navegador. */
export const TEAM_HASH = '#equipo'

export type PageOptions = {
  logoUrl: string | null
  /** Dirección a la que se mandan los datos. `null` = vista previa: el formulario no envía. */
  submitUrl: string | null
}

/** Versión del aviso que acepta el visitante. ⚠️ Borrador: el definitivo lo revisa un abogado (P5). */
export const PROFILE_NOTICE_VERSION = 'perfil-borrador-2026-12-30'
export const PROFILE_SITE = 'https://dentro.mx'

export const WHEN_OPTIONS = [
  { value: 'cualquiera', label: 'A cualquier hora' },
  { value: 'manana', label: 'Por la mañana' },
  { value: 'tarde', label: 'Por la tarde' },
  { value: 'sabado', label: 'En sábado' },
] as const

const CATEGORIES: Record<string, string> = {
  preventiva: 'Preventiva', restauracion: 'Restauración', ortodoncia: 'Ortodoncia', implantes: 'Implantes', estetica: 'Estética', otros: 'Otros',
}
const CATEGORY_ORDER = Object.keys(CATEGORIES)
const DAYS = [['mon', 'Lun'], ['tue', 'Mar'], ['wed', 'Mié'], ['thu', 'Jue'], ['fri', 'Vie'], ['sat', 'Sáb'], ['sun', 'Dom']] as const

export function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

const MXN = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 0, maximumFractionDigits: 2 })

/** «Lun a Vie 09:00–18:00», un renglón por grupo de días seguidos con el mismo horario. */
export function hoursLines(hours: unknown): string[] {
  const source = hours && typeof hours === 'object' ? (hours as Record<string, unknown>) : {}
  const key = (day: string) => {
    const ranges = source[day]
    return Array.isArray(ranges) ? ranges.filter((r): r is [string, string] => Array.isArray(r) && r.length === 2).map((r) => `${r[0]}–${r[1]}`).join(', ') : ''
  }
  const out: string[] = []
  for (let i = 0; i < DAYS.length; i++) {
    const text = key(DAYS[i]![0])
    let j = i
    while (j + 1 < DAYS.length && key(DAYS[j + 1]![0]) === text) j++
    if (text) out.push(`${DAYS[i]![1]}${j > i ? ` a ${DAYS[j]![1]}` : ''} ${text}`)
    i = j
  }
  return out
}

function initials(name: string): string {
  const words = name.replace(/^(dra?\.)\s+/i, '').split(/\s+/).filter((w) => /^[\p{L}\d]/u.test(w))
  return [words[0], words[1]].map((w) => w?.[0] ?? '').join('').toUpperCase()
}

const CSS = `
*{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0;background:#FBFAFD;color:#1C1726;font:400 16px/24px Inter,system-ui,sans-serif}
h1,h2,h3,p,ul{margin:0;padding:0}
ul{list-style:none}
a{color:#6A35F0}
h1,h2{font-family:"Plus Jakarta Sans",system-ui,sans-serif;text-wrap:balance}
h1{font-size:clamp(28px,6vw,44px);line-height:1.15;font-weight:800;overflow-wrap:anywhere}
h2{font-size:24px;line-height:32px;font-weight:700}
h3{font-size:16px;line-height:24px;font-weight:600}
.wrap{max-width:1040px;margin:0 auto;padding:0 20px}
.hero{color:#fff;padding:40px 0 44px}
.hero .wrap{display:flex;flex-wrap:wrap;align-items:center;gap:24px}
.logo{width:96px;height:96px;border-radius:20px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;font:800 32px/1 "Plus Jakarta Sans",system-ui,sans-serif;flex:none}
.logo img{width:100%;height:100%;object-fit:cover}
.hero-text{flex:1 1 320px;min-width:0;display:flex;flex-direction:column;gap:6px}
.where{font-size:15px;line-height:22px;overflow-wrap:anywhere}
.where a{color:#fff}
.social{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 0 -10px}
.social a{display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:12px;color:#fff}
.social a:hover{background:rgba(255,255,255,.14)}
svg{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
button.btn-line{background:transparent;gap:8px}
.actions{display:flex;flex-wrap:wrap;gap:12px;flex:1 1 100%}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:12px;border:0;font:600 16px/24px Inter,system-ui,sans-serif;text-decoration:none;cursor:pointer}
.btn-light{background:#fff;color:#1E1240}
.btn-line{color:#fff;border:1.5px solid rgba(255,255,255,.75)}
.btn-main{background:#6A35F0;color:#fff;width:100%}
.btn-main:hover{background:#5A29D6}
.btn[disabled]{opacity:.6;cursor:default}
:focus-visible{outline:3px solid #7C4DFF;outline-offset:2px}
.hero :focus-visible{outline-color:#fff}
.places,section{scroll-margin-top:20px}
.cols{display:grid;gap:40px;padding-top:40px;padding-bottom:56px}
.solo{max-width:520px}
.cols>div{display:flex;flex-direction:column;gap:40px;min-width:0}
section{display:flex;flex-direction:column;gap:16px}
.about{white-space:pre-line;max-width:65ch;overflow-wrap:anywhere}
.muted{color:#5E5869;font-size:14px;line-height:20px}
.rows li{display:flex;justify-content:space-between;gap:16px;padding:12px 0;border-bottom:1px solid #E6E2EC;overflow-wrap:anywhere}
.rows span:last-child{white-space:nowrap}
.people{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(230px,1fr))}
.people li{display:flex;gap:12px;align-items:center;min-width:0}
.people div{min-width:0;overflow-wrap:anywhere}
.face{width:48px;height:48px;border-radius:50%;background:#F0EBFF;color:#6A35F0;display:flex;align-items:center;justify-content:center;font-weight:600;flex:none}
.places{display:grid;gap:20px}
.card{background:#fff;border:1px solid #E6E2EC;border-radius:16px;padding:24px 20px;display:flex;flex-direction:column;gap:16px}
form{display:flex;flex-direction:column;gap:16px}
label{display:flex;flex-direction:column;gap:6px;font-weight:500;font-size:14px;line-height:20px}
input,select{width:100%;min-height:48px;border:1px solid #8C859A;border-radius:10px;background:#fff;color:#1C1726;padding:0 12px;font:400 16px/24px Inter,system-ui,sans-serif}
label.check{flex-direction:row;align-items:flex-start;gap:10px;font-weight:400}
label.check input{width:20px;height:20px;min-height:0;flex:none;margin:0;accent-color:#6A35F0}
.trap{position:absolute;left:-9999px}
[hidden]{display:none!important}
.error{color:#C2334A;font-size:14px;line-height:20px}
.done{background:#E3F4EC;color:#12553A;border-radius:12px;padding:16px}
details{font-size:14px;line-height:20px;color:#5E5869}
summary{cursor:pointer;color:#6A35F0;font-weight:500;min-height:24px}
details p+p,details p{margin-top:8px}
.notice{border-top:1px solid #E6E2EC;padding:24px 0;font-size:14px;line-height:20px;color:#5E5869;overflow-wrap:anywhere}
.notice .wrap{display:flex;flex-direction:column;gap:12px}
.notice h2,.notice h3{color:#1C1726}
.notice h2{font-size:18px;line-height:24px}
.notice h3{font-size:14px;line-height:20px;margin-bottom:4px}
footer{border-top:1px solid #E6E2EC;padding:20px 0 28px;font-size:14px;color:#5E5869}
@media(min-width:900px){.cols:not(.solo){grid-template-columns:minmax(0,1fr) 380px;gap:56px}.side .card{position:sticky;top:24px}.actions{flex:0 0 auto}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
`

// Único JavaScript de la página: mide sin datos personales, comparte y manda el formulario.
// De quien visita solo usa un número al azar que guarda su navegador, para no contar doble.
const SCRIPT = `
(function(){
var root=document.querySelector('[data-api]');if(!root)return;
var api=root.dataset.api,slug=root.dataset.slug,link=root.dataset.link;
function keep(k,v){try{if(v!==undefined)localStorage.setItem(k,v);return localStorage.getItem(k)}catch(_){return null}}
if(location.hash==='${TEAM_HASH}'){keep('dentro.equipo','1');history.replaceState(null,'',location.pathname+location.search)}
function id(){if(window.crypto&&crypto.randomUUID)return crypto.randomUUID();return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g,function(){return (Math.random()*16|0).toString(16)})}
var who=keep('dentro.visitante')||id();keep('dentro.visitante',who);
function origin(){
var m=/[?&]de=(whatsapp|facebook|instagram)(&|$)/.exec(location.search),u=navigator.userAgent,h='';if(m)return m[1];
if(/Instagram/.test(u))return 'instagram';if(/FBAN|FBAV/.test(u))return 'facebook';
try{h=document.referrer?new URL(document.referrer).hostname:''}catch(_){}
if(!h||h===location.hostname)return 'directo';
if(/(^|\\.)instagram\\.com$/.test(h))return 'instagram';if(/(^|\\.)(facebook|fb)\\.com$/.test(h))return 'facebook';
if(/(^|\\.)(whatsapp\\.com|wa\\.me)$/.test(h))return 'whatsapp';if(/(^|\\.)google\\.[a-z.]+$/.test(h))return 'google';return 'otro'}
var from=origin();
function track(kind,network){if(keep('dentro.equipo')==='1')return;
try{fetch(api,{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({event:kind,slug:slug,source:from,network:network||'',visitor:who})}).catch(function(){})}catch(_){}}
track('visit');
document.addEventListener('click',function(ev){var a=ev.target.closest&&ev.target.closest('[data-ev]');if(a)track(a.dataset.ev,a.dataset.network)});
var s=document.querySelector('[data-share]');
if(s)s.addEventListener('click',function(){
var label=s.querySelector('span'),say=function(t){label.textContent=t;setTimeout(function(){label.textContent='Compartir'},2500)};
if(navigator.share){navigator.share({title:document.title,url:link}).then(function(){track('share')},function(){});return}
(navigator.clipboard?navigator.clipboard.writeText(link):Promise.reject()).then(function(){track('share');say('Enlace copiado')},function(){window.prompt('Copia el enlace',link)})});
var f=document.querySelector('form'),e=f.querySelector('[data-error]'),b=f.querySelector('button'),d=document.querySelector('[data-done]');
f.addEventListener('submit',function(ev){
ev.preventDefault();e.hidden=true;b.disabled=true;
var v=new FormData(f);
fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slug:slug,name:v.get('name'),contact:v.get('contact'),treatment:v.get('treatment')||'',when:v.get('when'),website:v.get('website'),accepted:v.get('accepted')==='si',notice:f.dataset.notice})})
.then(function(r){return r.json()})
.then(function(r){if(r.status==='ok'){f.hidden=true;d.hidden=false;d.focus()}else{throw {text:r.message}}})
.catch(function(x){e.textContent=x&&x.text||'No pudimos conectar. Revisa tu internet e inténtalo de nuevo.';e.hidden=false;b.disabled=false});
});
})();
`

const icon = (path: string, size = 22) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${path}"/></svg>`
const mapUrl = (name: string, address: string) => `https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(`${name}, ${address}`)}`

function shell(head: string, body: string): string {
  return `<!doctype html>
<html lang="es-MX">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
${head}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Plus+Jakarta+Sans:wght@700;800&display=swap">
<style>${CSS}</style>
</head>
<body>
${body}
</body>
</html>`
}

const footer = `<footer><div class="wrap">Página hecha con <a href="${PROFILE_SITE}/">dentro</a></div></footer>`

/** Domicilio de la clínica para el aviso: el que sale debajo del nombre o el primero que haya. */
export function noticeAddress(p: ProfileView): string {
  return p.header_branch?.address.trim() || p.branches.map((b) => b.address.trim()).find(Boolean) || ''
}
/** Sin medio de contacto propio (Diego, 2026-12-30): las solicitudes se piden en la clínica. */
const whereToAsk = (p: ProfileView) => (noticeAddress(p) ? `en ${esc(noticeAddress(p))}` : 'directamente en la clínica')
const NOTICE_ID = 'aviso-de-privacidad'

// Los dos avisos dicen lo que hace el sistema: si cambia qué se guarda, cambian aquí junto con
// PROFILE_NOTICE_VERSION. El simplificado lleva las fracciones I a IV del artículo 15 de la LFPDPPP
// y dice dónde está el integral (artículo 16).
function shortNotice(p: ProfileView): string {
  const address = noticeAddress(p)
  const asks = p.treatments.length > 0
  return `<p>${esc(p.name)}${address ? `, con domicilio en ${esc(address)},` : ''} es responsable de tus datos: nombre, WhatsApp o correo${asks ? ', horario que te acomoda y, si lo eliges, el tratamiento que te interesa' : ' y horario que te acomoda'}. Los usa solo para responderte y agendar tu valoración, y para eso necesita tu consentimiento.</p>${asks
    ? '<p>El tratamiento que te interesa puede decir algo de tu salud, así que se trata como dato sensible. No es obligatorio: puedes dejarlo en «Aún no lo sé».</p>'
    : ''}<p>Para limitar el uso de tus datos o retirar tu consentimiento, pídelo ${whereToAsk(p)}. Lee el <a href="#${NOTICE_ID}">aviso completo</a> al final de esta página.</p>`
}

function fullNotice(p: ProfileView): string {
  const address = noticeAddress(p)
  const asks = p.treatments.length > 0
  const parts: [string, string][] = [
    ['Quién es responsable', `${esc(p.name)}${address ? `, con domicilio en ${esc(address)}` : ''}.`],
    ['Qué datos pide', `Tu nombre, tu WhatsApp o correo y el horario que te acomoda.${asks ? ' Si lo eliges, también el tratamiento que te interesa: puede decir algo de tu salud y se trata como dato sensible. No es obligatorio.' : ''}`],
    ['Para qué los usa', 'Para responderte y agendar tu valoración. Necesita tu consentimiento, que das al marcar la casilla del formulario. Para usarlos en algo distinto tendría que pedírtelo otra vez.'],
    ['Dónde se guardan', 'En dentro, el sistema de gestión de la clínica, que los guarda por cuenta de ella.'],
    ['Tus derechos', `Puedes pedir ver tus datos, corregirlos, eliminarlos u oponerte a su uso, y también limitar su uso o retirar tu consentimiento. Pídelo ${whereToAsk(p)}, con tu nombre, un medio para responderte, una identificación y lo que solicitas. No tiene costo, salvo copias o envío. La clínica te responde en un máximo de 20 días y, si procede, lo cumple en los 15 días siguientes; la ley permite ampliar cada plazo una vez.`],
    ['Tu conexión y tus visitas', 'Al enviar el formulario se guarda una huella de tu conexión, no tu dirección IP, para frenar envíos abusivos. Se usa durante un día y después se borra. Las visitas y los toques en los botones se cuentan con un número al azar que guarda tu navegador, sin tu nombre ni tu contacto. La tipografía de esta página se carga de Google, que recibe la dirección IP de tu conexión.'],
    ['Cambios a este aviso', 'Se publican en esta misma página, con otra versión.'],
  ]
  return `<section class="notice" id="${NOTICE_ID}" aria-labelledby="aviso-titulo"><div class="wrap"><h2 id="aviso-titulo">Aviso de privacidad completo</h2>${parts
    .map(([title, text]) => `<div><h3>${title}</h3><p>${text}</p></div>`)
    .join('')}<p>Aviso en preparación (versión ${PROFILE_NOTICE_VERSION}).</p></div></section>`
}

export function renderProfile(p: ProfileView, { logoUrl, submitUrl }: PageOptions): string {
  const url = `${PROFILE_SITE}/${p.slug}`
  const color = /^#[0-9A-Fa-f]{6}$/.test(p.brand_color) ? p.brand_color : '#1E1240'
  const lead = p.about.split('\n').find((l) => l.trim())?.trim() ?? ''
  const summary = (lead || `${p.kind === 'clinic' ? 'Clínica' : 'Consultorio'} dental${p.city ? ` en ${p.city}` : ''}. Agenda tu valoración.`).slice(0, 180)
  const title = `${p.name}${p.city ? ` · ${p.city}` : ''}`
  const wa = p.whatsapp && /^\+[1-9]\d{7,14}$/.test(p.whatsapp)
    ? `https://wa.me/${p.whatsapp.slice(1)}?text=${encodeURIComponent('Hola, vi su página y quiero agendar una valoración.')}`
    : null

  const head = `<title>${esc(title)}</title>
<meta name="description" content="${esc(summary)}">
<meta name="theme-color" content="${color}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="es_MX">
<meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(summary)}">
${logoUrl ? `<meta property="og:image" content="${esc(logoUrl)}">\n<link rel="icon" href="${esc(logoUrl)}">` : ''}`

  const groups = CATEGORY_ORDER.map((id) => ({ id, items: p.treatments.filter((t) => (CATEGORIES[t.category] ? t.category : 'otros') === id) })).filter((g) => g.items.length > 0)
  const treatments = groups.length
    ? `<section aria-labelledby="tratamientos"><h2 id="tratamientos">Tratamientos</h2>${groups
        .map((g) => `<div><h3>${CATEGORIES[g.id]}</h3><ul class="rows">${g.items
          .map((t) => `<li><span>${esc(t.name)}</span>${t.price !== null ? `<span class="muted">desde ${esc(MXN.format(t.price))}</span>` : ''}</li>`)
          .join('')}</ul></div>`)
        .join('')}</section>`
    : ''
  const doctors = p.doctors.length
    ? `<section aria-labelledby="doctores"><h2 id="doctores">Quién te atiende</h2><ul class="people">${p.doctors
        .map((d) => `<li><span class="face" aria-hidden="true">${esc(initials(d.name))}</span><div><h3>${esc(d.name)}</h3>${d.specialty ? `<p class="muted">${esc(d.specialty)}</p>` : ''}${d.license ? `<p class="muted">Cédula ${esc(d.license)}</p>` : ''}</div></li>`)
        .join('')}</ul></section>`
    : ''
  const places = p.branches
    .map((b) => ({ ...b, lines: hoursLines(b.hours) }))
    .filter((b) => b.address.trim() || b.lines.length)
    .map((b) => `<li><h3>${esc(b.name)}</h3>${b.address.trim()
      ? `<p>${esc(b.address)}</p><p><a href="${mapUrl(p.name, b.address)}" data-ev="map" target="_blank" rel="noopener">Cómo llegar</a></p>`
      : ''}${b.lines.map((l) => `<p class="muted">${esc(l)}</p>`).join('')}</li>`)
  const branches = places.length ? `<section aria-labelledby="ubicacion"><h2 id="ubicacion">Dónde y cuándo</h2><ul class="places">${places.join('')}</ul></section>` : ''
  const about = p.about.trim() ? `<section aria-labelledby="nosotros"><h2 id="nosotros">Sobre ${p.kind === 'clinic' ? 'la clínica' : 'el consultorio'}</h2><p class="about">${esc(p.about.trim())}</p></section>` : ''

  const info = `${about}${treatments}${doctors}${branches}`

  const form = `<div class="card" id="agenda">
<h2>Agenda tu valoración</h2>
<p class="muted">Déjanos tus datos y te escribimos para acordar día y hora.</p>
<form data-notice="${PROFILE_NOTICE_VERSION}">
<label>Tu nombre<input name="name" required minlength="2" maxlength="120" autocomplete="name"></label>
<label>Tu WhatsApp o correo<input name="contact" required maxlength="254" autocapitalize="none"></label>
${p.treatments.length ? `<label>Qué te interesa<select name="treatment"><option value="">Aún no lo sé</option>${p.treatments.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></label>` : ''}
<label>Cuándo te acomoda<select name="when">${WHEN_OPTIONS.map((w) => `<option value="${w.value}">${w.label}</option>`).join('')}</select></label>
<label class="trap" aria-hidden="true">No llenes este campo<input name="website" tabindex="-1" autocomplete="off"></label>
<label class="check"><input type="checkbox" name="accepted" value="si" required><span>Leí el aviso de privacidad. Acepto que me contacten y que usen los datos que dejo aquí.</span></label>
<details><summary>Aviso de privacidad</summary>${shortNotice(p)}</details>
<p class="error" data-error role="alert" hidden></p>
<button class="btn btn-main"${submitUrl ? '' : ' type="button"'}>Enviar mis datos</button>
</form>
<div class="done" data-done role="status" tabindex="-1" hidden><strong>Listo, recibimos tus datos.</strong><p>Te escribiremos pronto para acordar tu valoración.</p></div>
</div>`

  const where = p.header_branch?.address.trim() ?? ''
  const city = p.city && !where.toLocaleLowerCase('es-MX').includes(p.city.toLocaleLowerCase('es-MX')) ? p.city : ''
  const place = `${where ? `<p class="where"><a href="${mapUrl(p.name, where)}" data-ev="map" target="_blank" rel="noopener">${esc(where)}</a>${city ? ` · ${esc(city)}` : ''}</p>` : city ? `<p>${esc(city)}</p>` : ''}${where && places.length > 1 ? `<p class="where"><a href="#ubicacion">Ver las ${places.length} sucursales</a></p>` : ''}`
  const networks = (Object.keys(SOCIAL_NETWORKS) as SocialNetwork[]).filter((n) => /^https:\/\/[^\s<>"'\\]+$/.test(p.social?.[n] ?? ''))
  const social = networks.length
    ? `<ul class="social">${networks.map((n) => `<li><a href="${esc(p.social![n]!)}" data-ev="social" data-network="${n}" target="_blank" rel="noopener" aria-label="${SOCIAL_NETWORKS[n].label}">${icon(SOCIAL_NETWORKS[n].icon)}</a></li>`).join('')}</ul>`
    : ''

  return shell(head, `<header class="hero" style="background:${color}"${submitUrl ? ` data-api="${esc(submitUrl)}"` : ''} data-slug="${esc(p.slug)}" data-link="${esc(url)}"><div class="wrap">
<div class="logo" style="color:${color}">${logoUrl ? `<img src="${esc(logoUrl)}" alt="" width="96" height="96">` : esc(initials(p.name))}</div>
<div class="hero-text"><h1>${esc(p.name)}</h1>${place}${social}</div>
<div class="actions"><a class="btn btn-light" href="#agenda">Agenda tu valoración</a>${wa ? `<a class="btn btn-line" href="${esc(wa)}" data-ev="whatsapp" target="_blank" rel="noopener">Escríbenos por WhatsApp</a>` : ''}<button class="btn btn-line" type="button" data-share>${icon('M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2', 20)}<span aria-live="polite">Compartir</span></button></div>
</div></header>
<main class="wrap cols${info ? '' : ' solo'}">${info ? `<div>${info}</div>` : ''}<div class="side">${form}</div></main>
${fullNotice(p)}
${footer}${submitUrl ? `<script>${SCRIPT}</script>` : ''}`)
}

/** Dirección sin perfil a la vista. No distingue uno apagado de uno que no existe. */
export function renderMissingProfile(): string {
  return shell('<title>Página no disponible · dentro</title>', `<main class="wrap" style="padding-top:64px;padding-bottom:64px"><section><h1>Esta página no está disponible</h1><p>Revisa que la dirección esté bien escrita o pide el enlace a tu clínica.</p></section></main>
${footer}`)
}
