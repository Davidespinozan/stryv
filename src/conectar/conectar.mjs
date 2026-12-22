// STRYV · Conectar WhatsApp (https://stryvstudio.com/conectar/whatsapp/).
// Una sola página de STRYV abre el registro insertado de Meta (Embedded Signup) y devuelve el resultado al sistema que la abrió
// (STRYV Restaurant, SALA, Nuven…). Así la app de Meta solo necesita este dominio en su lista del SDK de JavaScript, no el de cada cliente.
//
// Query: config (config_id, dígitos) · origen (origen https del sistema que abrió esta ventana) · estado (nonce opaco del sistema)
//        · producto (opcional, de una lista corta; solo cambia el título).
// Al terminar: window.opener.postMessage({ tipo:'stryv-wa', estado, code, wabaId, phoneNumberId } | { tipo:'stryv-wa', estado, error },
// origen) con targetOrigin = el origen EXACTO (nunca '*'). El code solo sirve con el secreto de la app, que vive en el servidor del cliente.
// Sin dependencias. Las funciones puras se prueban con node --test (conectar.test.mjs); lo de la página corre solo en el navegador.

export const APP_ID = '1217337247462030';
export const GRAPH_VERSION = 'v27.0';
const PRODUCTOS = { restaurant: 'STRYV Restaurant', sala: 'SALA', nuven: 'Nuven' };
const ESTADO = /^[A-Za-z0-9_-]{16,128}$/;
const CONFIG = /^\d{1,25}$/;
const ID = /^\d{1,25}$/;
const ETIQUETA = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const ORIGEN = new RegExp(`^https://(${ETIQUETA}(?:\\.${ETIQUETA})+)(?::(\\d{1,5}))?$`);

/** Origen https estricto (sin ruta, query, fragmento, usuario ni espacios; host con punto; no IP ni localhost). null = inválido. */
export function validarOrigen(v) {
  if (typeof v !== 'string' || v.length > 300) return null;
  const m = ORIGEN.exec(v);
  if (!m) return null;
  const host = m[1], puerto = m[2];
  const ultima = host.slice(host.lastIndexOf('.') + 1);
  if (!/[a-z]/.test(ultima)) return null;                       // IPv4 u otro host numérico
  if (/(^|\.)localhost$/.test(host)) return null;
  if (puerto !== undefined && (Number(puerto) < 1 || Number(puerto) > 65535)) return null;
  return v;
}

/** La query de la página. { ok:true, configId, origen, estado, producto } o { ok:false, error }. */
export function leerQuery(search) {
  const p = new URLSearchParams(search);
  for (const k of ['config', 'origen', 'estado', 'producto']) if (p.getAll(k).length > 1) return { ok: false, error: 'El enlace trae datos repetidos.' };
  const configId = p.get('config') ?? '', origen = validarOrigen(p.get('origen')), estado = p.get('estado') ?? '';
  if (!CONFIG.test(configId)) return { ok: false, error: 'Al enlace le falta la configuración de Meta.' };
  if (!origen) return { ok: false, error: 'El enlace no dice desde qué sistema se abrió (debe ser una dirección https).' };
  if (!ESTADO.test(estado)) return { ok: false, error: 'Al enlace le falta el código de seguridad del sistema.' };
  const producto = Object.prototype.hasOwnProperty.call(PRODUCTOS, p.get('producto') ?? '') ? PRODUCTOS[p.get('producto')] : 'STRYV';
  return { ok: true, configId, origen, estado, producto };
}

/** ¿El mensaje viene de Facebook (https, facebook.com o un subdominio, sin puerto)? */
export function origenDeMeta(origin) {
  if (typeof origin !== 'string') return false;
  const m = /^https:\/\/([a-z0-9.-]+)$/.exec(origin);
  if (!m) return false;
  return m[1] === 'facebook.com' || m[1].endsWith('.facebook.com');
}

/** El mensaje WA_EMBEDDED_SIGNUP de Meta → { evento:'fin', wabaId, phoneNumberId } | { evento:'cancelado', paso } | { evento:'error', detalle } | null. */
export function leerMensajeMeta(data) {
  let d;
  try { d = typeof data === 'string' ? JSON.parse(data) : data; } catch { return null; }
  if (!d || typeof d !== 'object' || d.type !== 'WA_EMBEDDED_SIGNUP') return null;
  const x = d.data && typeof d.data === 'object' ? d.data : {};
  const txt = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, 200) : '');
  if (d.event === 'FINISH' || d.event === 'FINISH_ONLY_WABA' || d.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING') {
    const wabaId = txt(x.waba_id), phoneNumberId = txt(x.phone_number_id);
    if (!ID.test(wabaId) || (phoneNumberId && !ID.test(phoneNumberId))) return null;
    return { evento: 'fin', wabaId, phoneNumberId };
  }
  if (d.event === 'CANCEL') return { evento: 'cancelado', paso: txt(x.current_step) };
  if (d.event === 'ERROR') return { evento: 'error', detalle: txt(x.error_message) };
  return null;
}

export const mensajeExito = (estado, code, datos) => ({ tipo: 'stryv-wa', estado, code, wabaId: datos.wabaId, phoneNumberId: datos.phoneNumberId });
export const mensajeError = (estado, error, detalle) => (detalle ? { tipo: 'stryv-wa', estado, error, detalle: String(detalle).slice(0, 200) } : { tipo: 'stryv-wa', estado, error });

// ── Página (solo en el navegador) ──
function iniciar() {
  const $ = (id) => document.getElementById(id);
  const estadoEl = $('estado'), boton = $('continuar');
  const decir = (texto, tono = '') => { estadoEl.textContent = texto; estadoEl.dataset.tono = tono; };
  const q = leerQuery(location.search);
  // El estado y el origen ya se leyeron: se quitan de la barra de direcciones (y de cualquier copia del enlace).
  try { history.replaceState(null, '', location.pathname); } catch { /* sin historial */ }
  if (!q.ok) { decir(q.error + ' Vuelve al sistema y toca otra vez «Conectar con Facebook».', 'error'); return; }

  $('titulo').textContent = `Conectar WhatsApp a ${q.producto}`;
  document.title = `Conectar WhatsApp a ${q.producto} · STRYV Studio`;
  $('sistema').textContent = q.origen.slice('https://'.length);
  $('pedido').hidden = false;

  const opener = () => { try { return window.opener && !window.opener.closed ? window.opener : null; } catch { return null; } };
  if (!opener()) { decir('Esta página se abre desde tu sistema, en «Conectar WhatsApp». Ciérrala y vuelve a empezar desde ahí.', 'error'); return; }

  let terminado = false, code = null, datos = null, espera = null;
  const terminar = (msg, texto, tono) => {
    if (terminado) return;
    terminado = true; clearTimeout(espera); window.removeEventListener('message', escuchar); boton.hidden = true;
    const w = opener();
    if (!w) { decir(msg.code ? 'Meta terminó, pero la ventana de tu sistema ya no está abierta. Vuelve al sistema y conecta otra vez.' : texto, 'error'); return; }
    w.postMessage(msg, q.origen);
    decir(texto, tono);
    setTimeout(() => window.close(), 600);
  };
  const listo = () => { if (code && datos) terminar(mensajeExito(q.estado, code, datos), 'Listo. Regresa a tu sistema para terminar; esta ventana se cierra sola.', 'ok'); };
  const escuchar = (ev) => {
    if (!origenDeMeta(ev.origin)) return;
    const m = leerMensajeMeta(ev.data);
    if (!m) return;
    if (m.evento === 'fin') { datos = { wabaId: m.wabaId, phoneNumberId: m.phoneNumberId }; listo(); }
    else if (m.evento === 'cancelado') terminar(mensajeError(q.estado, 'cancelado'), 'Cerraste la ventana de Meta antes de terminar. Puedes volver a intentarlo desde tu sistema.', 'error');
    else terminar(mensajeError(q.estado, 'error', m.detalle), 'Meta avisó un error' + (m.detalle ? `: ${m.detalle}` : '') + '. Vuelve a intentarlo desde tu sistema.', 'error');
  };
  window.addEventListener('message', escuchar);

  decir('Cargando Facebook…');
  window.fbAsyncInit = () => {
    window.FB.init({ appId: APP_ID, autoLogAppEvents: true, xfbml: false, version: GRAPH_VERSION });
    boton.disabled = false; decir('');
  };
  const s = document.createElement('script');
  s.async = true; s.defer = true; s.crossOrigin = 'anonymous'; s.src = 'https://connect.facebook.net/es_LA/sdk.js';
  s.onerror = () => decir('No se pudo abrir Facebook. Revisa tu internet y recarga desde tu sistema.', 'error');
  document.head.appendChild(s);

  boton.addEventListener('click', () => {
    if (terminado || !window.FB) return;
    boton.disabled = true; decir('Sigue los pasos en la ventana de Meta…');
    // FB.login va directo en el clic: si no, el navegador bloquea la ventana de Meta.
    window.FB.login((r) => {
      code = r && r.authResponse && typeof r.authResponse.code === 'string' ? r.authResponse.code : null;
      if (!code) { if (!datos) terminar(mensajeError(q.estado, 'cancelado'), 'No se completó la conexión con Meta. Puedes volver a intentarlo desde tu sistema.', 'error'); return; }
      // Algunos navegadores entregan el número después del código: se espera un momento.
      espera = setTimeout(() => terminar(mensajeError(q.estado, 'sin-numero'), 'Meta no entregó el número elegido. Vuelve a intentarlo desde tu sistema.', 'error'), 15000);
      listo();
    }, { config_id: q.configId, response_type: 'code', override_default_response_type: true, extras: { setup: {}, featureType: '', sessionInfoVersion: '3' } });
  });
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
}
