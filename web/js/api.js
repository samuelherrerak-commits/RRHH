import { CONFIG } from '../config.js';

const CLAVE = 'rrhh:sesion';

export const sesion = {
  leer() { try { return JSON.parse(sessionStorage.getItem(CLAVE) || 'null'); } catch { return null; } },
  guardar(s) { try { sessionStorage.setItem(CLAVE, JSON.stringify(s)); } catch { /* modo privado */ } },
  borrar() { try { sessionStorage.removeItem(CLAVE); } catch { /* modo privado */ } },
};

const MENSAJES = {
  NETWORK: 'No hay conexión. Revisa tu internet e intenta de nuevo.',
  TIMEOUT: 'El servidor tardó demasiado. Intenta de nuevo.',
  SERVER: 'El servidor respondió algo inesperado. Intenta de nuevo en unos segundos.',
  OCUPADO: 'El sistema está atendiendo a muchas personas en este momento. Intenta de nuevo en unos segundos.',
};

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Google atiende hasta 30 peticiones a la vez; si se pasa responde una página de error (no JSON).
 * Las consultas se reintentan solas con una pausa; las que guardan no, para no enviar nada dos veces.
 */
export async function llamar(action, datos = {}) {
  const reintentos = LECTURAS_SET().has(action) || action === 'login' ? 2 : 0;
  for (let i = 0; ; i++) {
    const r = await llamarUnaVez(action, datos);
    if (r.code !== 'OCUPADO' || i >= reintentos) return r;
    await espera(1500 * (i + 1) + Math.random() * 1500);
  }
}

/** Consultas que en Google pueden tardar más (recorren a todo el personal): se les da más tiempo antes de rendirse. */
const LENTAS = { datosReporte: 90000, subirRecibos: 120000 };   // subir recibos: guardar cada PDF en Drive tarda

/** POST de texto plano al Web App (evita el preflight CORS). Siempre resuelve { ok, data } o { ok:false, code, message }. */
async function llamarUnaVez(action, datos) {
  if (!LECTURAS_SET().has(action)) memoria.clear();
  const s = sesion.leer();
  const cuerpo = { action, api_token: CONFIG.API_TOKEN, ...(s && !('token' in datos) ? { token: s.token } : {}), ...datos };
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), LENTAS[action] || CONFIG.TIMEOUT_MS);
  try {
    const r = await fetch(CONFIG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(cuerpo), signal: control.signal });
    let j;
    try { j = await r.json(); } catch { return { ok: false, code: 'OCUPADO', message: MENSAJES.OCUPADO }; }   // página de error de Google (saturado)
    if (!j || typeof j.ok !== 'boolean') return { ok: false, code: 'SERVER', message: MENSAJES.SERVER };
    if (!j.ok && j.code === 'SESION') sesion.borrar();
    return j;
  } catch (e) {
    return e.name === 'AbortError' ? { ok: false, code: 'TIMEOUT', message: MENSAJES.TIMEOUT } : { ok: false, code: 'NETWORK', message: MENSAJES.NETWORK };
  } finally {
    clearTimeout(reloj);
  }
}

/* ---------- Respuestas recientes en memoria ----------
 * Las consultas se guardan 3 minutos: al volver a una pantalla o al precargar no se espera otra vez al servidor.
 * Cualquier acción que cambia algo (solicitar, aprobar, cargar…) borra esta memoria.
 */
const LECTURAS = new Set(['estadoDeCuenta', 'datosAnticipo', 'listarAperturas', 'estadoAporte', 'prepararAporte', 'archivoAporte', 'candidatosCancelacion', 'listarCancelaciones', 'misConstancias', 'verificarConstancia', 'datosVacaciones', 'equipoVacaciones', 'bandejaAnticipos',
  'bandejaVacaciones', 'listarEmpleados', 'listarConstancias', 'listarUsuariosJefes', 'saldoVacacionesEmpleado',
  'misNotificaciones', 'miCelebracion', 'celebracionesDelMes', 'miPerfil', 'listarCampanasDatos', 'datosPersonal', 'datosCruceNomina', 'misRecibos', 'listarLotes', 'detalleLote', 'panelSaldosVacaciones', 'listarPlanificacionesVac', 'panelPlanificacionVac', 'miPlanificacion', 'equipoPlanificacion', 'datosReporte', 'listarPlantillasReporte',
  // pantallas de RRHH (quincena, Omega): también solo consultan; antes borraban la memoria al abrirse
  'omegaNuevosBeneficiarios', 'panelCampanaDatos', 'listarNominasEspeciales', 'quincenaListar', 'quincenaVer', 'previaDetalle', 'vacacionesQuincena',
  'omegaInicio', 'omegaTarjetas', 'omegaQuincena', 'omegaLote', 'omegaBeneficios', 'asignarRecibos', 'verReciboRRHH', 'varias']);
const memoria = new Map();
const VIGENCIA_MS = 180000;   // 3 min; cualquier cambio que hagas la borra al instante

export function olvidar() { memoria.clear(); }

/** Como `llamar`, pero reutiliza la respuesta (o la petición en curso) de los últimos 60 s. */
export function obtener(action, datos = {}) {
  const k = action + '|' + JSON.stringify(datos);
  const m = memoria.get(k);
  if (m && Date.now() - m.t < VIGENCIA_MS) return m.promesa;
  const promesa = llamar(action, datos).then((r) => { if (!r.ok) memoria.delete(k); return r; });
  memoria.set(k, { t: Date.now(), promesa });
  return promesa;
}

/** Pide algo en segundo plano para tenerlo listo cuando la persona lo abra. */
export function precargar(action, datos = {}) { obtener(action, datos).catch(() => {}); }

/**
 * Varias consultas en UNA sola llamada a Google (cada llamada tarda ~1 s solo en arrancar).
 * Cada respuesta queda en la memoria como si se hubiera pedido sola: la pantalla que la necesite la encuentra lista.
 * Si alguna ya está en memoria (o en camino) no se vuelve a pedir.
 */
export async function precargarVarios(acciones, datos = {}) {
  // cada acción puede ser 'nombre' (usa `datos`) o { action, datos } con sus propios datos
  const items = acciones.map((a) => (typeof a === 'string' ? { action: a, datos } : { action: a.action, datos: a.datos || {} }));
  const clave = (it) => it.action + '|' + JSON.stringify(it.datos);
  const faltan = items.filter((it) => { const m = memoria.get(clave(it)); return !(m && Date.now() - m.t < VIGENCIA_MS); });
  if (!faltan.length) return;
  const avisos = faltan.map((it) => { let listo; const promesa = new Promise((r) => { listo = r; }); memoria.set(clave(it), { t: Date.now(), promesa }); return listo; });
  const r = await llamar('varias', { pedidos: faltan.map((it) => ({ action: it.action, datos: it.datos })), ...('token' in datos ? { token: datos.token } : {}) });
  faltan.forEach((it, i) => {
    const res = r.ok && r.data && r.data[i] ? r.data[i] : r;   // si la llamada entera falló, cada una recibe ese error
    if (res.ok) return avisos[i](res);
    // si la precarga falló (Google lento u ocupado), la pantalla no se queda con el error: pide sus datos por su cuenta
    memoria.delete(clave(it));
    avisos[i](llamar(it.action, it.datos));
  });
}

export { LECTURAS };
function LECTURAS_SET() { return LECTURAS; }
