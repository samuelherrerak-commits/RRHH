// Base falsa en memoria con la misma interfaz que usa el servicio.
const crypto = require('node:crypto');
const E = require('../core/empleados.js');

function crearRepo(empleadosFilas) {
  let empleados = E.fusionarDetalle([], empleadosFilas).empleados;
  const st = { aportes: [], anticipos: {}, aperturas: {}, cancelaciones: {}, constancias: {}, vacPeriodos: [], vacSolicitudes: {}, cierres: {},
    feriados: ['2026-01-01', '2026-02-16', '2026-02-17', '2026-04-02', '2026-04-03', '2026-04-19', '2026-05-01', '2026-06-24', '2026-07-05', '2026-07-24', '2026-10-12', '2026-12-24', '2026-12-25', '2026-12-31', '2027-01-01'], usuarios: {}, fallos: {}, logs: [], seq: 0,
    notificaciones: [], lecturas: {}, pushes: [], lotes: {}, recibos: {}, archivos: {},
    parametros: { porcentajeAnticipoMax: 0.75 },
    empresas: { PCA: { fideicomiso: 5847, tipoTAporte: 1, tipoTAnticipo: 5, forma: 'A' }, AIV: { fideicomiso: 6000, tipoTAporte: 1, tipoTAnticipo: 5, forma: 'A' } } };
  const clave = (c) => c;
  return {
    st,
    parametros: () => st.parametros,
    feriados: () => st.feriados.slice(),
    vacPeriodosDe: (c) => st.vacPeriodos.filter((p) => p.clave === c).map((p) => ({ ...p })),
    vacClavesConPeriodos: () => [...new Set(st.vacPeriodos.map((p) => p.clave))],
    guardarVacPeriodos: (filas) => { st.vacPeriodos = filas.map((f) => ({ ...f })); },
    vacSolicitudesDe: (c) => Object.values(st.vacSolicitudes).filter((x) => x.clave === c).map((x) => ({ ...x })),
    vacSolicitudesPorJefe: (c) => Object.values(st.vacSolicitudes).filter((x) => x.jefe === c).map((x) => ({ ...x })),
    vacSolicitudesPorEstado: (e) => Object.values(st.vacSolicitudes).filter((x) => x.estado === e).map((x) => ({ ...x })),
    vacSolicitudPorId: (id) => (st.vacSolicitudes[id] ? { ...st.vacSolicitudes[id] } : null),
    guardarVacSolicitud: (x) => { st.vacSolicitudes[x.id] = { ...x }; },
    nuevoIdVac: () => 'VAC' + (++st.seq),
    constanciasDe: (c) => Object.values(st.constancias).filter((x) => x.clave === c).map((x) => ({ ...x })),
    constanciaPorId: (id) => st.constancias[id] || null,
    todasConstancias: () => Object.values(st.constancias).map((x) => ({ ...x })),
    guardarConstancia: (c) => { st.constancias[c.id] = c; },
    nuevoIdConstancia: () => ('CT' + (++st.seq) + 'ABCDEFGHJK').slice(0, 14),
    todosEmpleados: () => empleados.map((e) => ({ ...e })),
    guardarEmpleados: (lista) => { empleados = lista.map((e) => ({ ...e })); },
    empleadoPorClave: (c) => empleados.find((e) => E.claveCedula(e) === clave(c)) || null,
    aportesDe: (c) => st.aportes.filter((a) => a.clave === c).map((a) => {
      const ci = st.cierres[`${a.anio}-${a.trimestre}-${a.empresa}`];
      return { ...a, estadoCierre: ci ? ci.estado : 'ABIERTO' };
    }),
    anticiposDe: (c) => Object.values(st.anticipos).filter((a) => a.clave === c),
    anticipoPorId: (id) => st.anticipos[id] || null,
    todosAnticipos: () => Object.values(st.anticipos),
    aportesPeriodo: (y, t, e) => st.aportes.filter((a) => a.anio === y && a.trimestre === t && a.empresa === e).map((a) => ({ ...a })),
    reemplazarAportes: (y, t, e, filas) => { st.aportes = st.aportes.filter((a) => !(a.anio === y && a.trimestre === t && a.empresa === e)).concat(filas.map((f) => ({ ...f }))); },
    todosAportes: () => st.aportes.map((a) => ({ ...a })),
    cancelaciones: () => Object.values(st.cancelaciones).map((c) => ({ ...c })),
    guardarCancelacion: (c) => { st.cancelaciones[c.id] = { ...c }; },
    nuevoIdCancelacion: () => 'CAN' + (++st.seq),
    aperturasAnticipo: () => Object.values(st.aperturas).map((c) => ({ ...c })),
    guardarAperturaAnticipo: (c) => { st.aperturas[c.id] = { ...c }; },
    eliminarAperturaAnticipo: (id) => { delete st.aperturas[id]; },
    nuevoIdApertura: () => 'AP' + (++st.seq),
    anticiposPorEstado: (estado) => Object.values(st.anticipos).filter((a) => a.estado === estado),
    guardarAnticipo: (a) => { st.anticipos[a.id] = a; },
    cierre: (y, t, e) => st.cierres[`${y}-${t}-${e}`] || null,
    guardarCierre: (c) => { st.cierres[`${c.anio}-${c.trimestre}-${c.empresa}`] = c; },
    empresaConfig: (e) => st.empresas[e] || null,
    usuario: (c) => st.usuarios[c] || null,
    todosUsuarios: () => Object.entries(st.usuarios).map(([cedula, u]) => ({ cedula, nombre: u.nombre || '', rol: u.rol })),
    fallos: (k) => st.fallos[k] || 0,
    registrarFallo: (k) => { st.fallos[k] = (st.fallos[k] || 0) + 1; },
    nuevoId: () => 'A' + (++st.seq),
    log: (accion, actor, detalle) => st.logs.push({ accion, actor, detalle }),
    agregarNotificaciones: (lista) => { st.notificaciones.push(...lista.map((n) => ({ ...n }))); },
    nuevoIdNotificacion: () => 'N' + (++st.seq),
    notificacionesRecientes: () => st.notificaciones.map((n) => ({ ...n })),
    notificacionesLeidasHasta: (d) => st.lecturas[d] || 0,
    marcarNotificacionesLeidas: (d, t) => { st.lecturas[d] = t; },
    enviarPush: (destinos, titulo, texto, ruta) => { st.pushes.push({ destinos, titulo, texto, ruta }); return { estado: 'ENVIADO', id: 'P' + st.pushes.length }; },
    registrarSuscripcionPush: (id, d) => { st.dispositivos = (st.dispositivos || []).concat([{ id, ...d }]); return { estado: 'REGISTRADO', tipo: /apple/.test(d.endpoint) ? 'SafariPush' : 'ChromePush' }; },
    vacCiclos: () => Object.values(st.ciclos || {}).map((c) => ({ ...c })),
    guardarVacCiclo: (c) => { st.ciclos = st.ciclos || {}; st.ciclos[c.id] = { ...c }; },
    nuevoIdCiclo: () => 'CIC' + (++st.seq),
    vacPlanes: (ciclo) => Object.values(st.planes || {}).filter((p) => p.ciclo === ciclo).map((p) => JSON.parse(JSON.stringify(p))),
    vacPlan: (ciclo, clave) => { const p = Object.values(st.planes || {}).find((x) => x.ciclo === ciclo && x.clave === clave); return p ? JSON.parse(JSON.stringify(p)) : null; },
    vacPlanPorId: (id) => (st.planes && st.planes[id] ? JSON.parse(JSON.stringify(st.planes[id])) : null),
    guardarVacPlan: (p) => { st.planes = st.planes || {}; st.planes[p.id] = JSON.parse(JSON.stringify(p)); },
    nuevoIdPlan: () => 'PLN' + (++st.seq),
    nuevoIdLote: () => 'LOT' + (++st.seq),
    nuevoIdRecibo: () => 'REC' + (++st.seq),
    guardarLote: (l) => { st.lotes[l.id] = { ...l }; },
    lotePorId: (id) => (st.lotes[id] ? { ...st.lotes[id] } : null),
    lotes: () => Object.values(st.lotes).map((l) => ({ ...l })),
    recibosDeLote: (id) => Object.values(st.recibos).filter((r) => r.lote === id).map((r) => ({ ...r })),
    recibosDe: (c) => Object.values(st.recibos).filter((r) => r.clave === c).map((r) => ({ ...r })),
    todosRecibos: () => Object.values(st.recibos).map((r) => ({ ...r })),
    reciboPorId: (id) => (st.recibos[id] ? { ...st.recibos[id] } : null),
    agregarRecibos: (lista) => {
      const ya = new Set(Object.values(st.recibos).map((r) => r.lote + '|' + r.pagina));
      const nuevos = lista.filter((r) => { const k = r.lote + '|' + r.pagina; if (ya.has(k)) return false; ya.add(k); return true; });
      nuevos.forEach((r) => { st.recibos[r.id] = { ...r }; });
      return nuevos.length;
    },
    quitarRecibosRepetidos: (lote) => {
      const vistos = new Set(); let n = 0;
      Object.values(st.recibos).filter((r) => r.lote === lote).sort((a, b) => (b.conforme || 0) - (a.conforme || 0) || (b.visto || 0) - (a.visto || 0))
        .forEach((r) => { if (vistos.has(r.pagina)) { delete st.recibos[r.id]; n++; } else vistos.add(r.pagina); });
      return n;
    },
    guardarRecibo: (r) => { st.recibos[r.id] = { ...r }; },
    guardarArchivoRecibo: (nombre, b64) => { const id = 'F' + (++st.seq); st.archivos[id] = { nombre, b64 }; return id; },
    leerArchivoRecibo: (id) => (st.archivos[id] ? st.archivos[id].b64 : ''),
    eliminarLote: (lote, recibos) => { recibos.forEach((r) => { delete st.archivos[r.archivo]; delete st.recibos[r.id]; }); delete st.lotes[lote.id]; },
    omegaBeneficios: () => Object.values(st.omegaBenef || {}).map((b) => ({ ...b })),
    reemplazarOmegaBeneficios: (lista) => { st.omegaBenef = {}; lista.forEach((b) => { st.omegaBenef[b.clave] = { ...b }; }); },
    guardarOmegaBeneficio: (b) => { st.omegaBenef = st.omegaBenef || {}; st.omegaBenef[b.clave] = { ...b }; },
    nominasEspeciales: () => Object.values(st.nominasEsp || {}).map((n) => JSON.parse(JSON.stringify(n))),
    nominaEspecialPorId: (id) => (st.nominasEsp && st.nominasEsp[id] ? JSON.parse(JSON.stringify(st.nominasEsp[id])) : null),
    guardarNominaEspecial: (n) => { st.nominasEsp = st.nominasEsp || {}; st.nominasEsp[n.id] = JSON.parse(JSON.stringify(n)); },
    aliasComisiones: () => ({ ...(st.aliasCom || {}) }),
    guardarAliasComisiones: (m) => { st.aliasCom = { ...(st.aliasCom || {}), ...m }; },
    nuevoIdNominaEsp: () => 'NE' + (++st.seq),
    omegaSinTarjeta: () => ({ ...(st.omegaSin || {}) }),
    marcarOmegaSinTarjeta: (clave, nombre, sin, por, cuando) => { st.omegaSin = st.omegaSin || {}; if (sin) st.omegaSin[clave] = { nombre, por, desde: cuando }; else delete st.omegaSin[clave]; },
    omegaConfig: () => ({ ...(st.omegaCfg || {}) }),
    guardarOmegaConfig: (c) => { st.omegaCfg = { ...(st.omegaCfg || {}), ...c }; },
    omegaQuincenas: () => Object.values(st.omegaQ || {}).map((q) => JSON.parse(JSON.stringify(q))),
    omegaQuincena: (id) => (st.omegaQ && st.omegaQ[id] ? JSON.parse(JSON.stringify(st.omegaQ[id])) : null),
    guardarOmegaQuincena: (q) => { st.omegaQ = st.omegaQ || {}; st.omegaQ[q.id] = JSON.parse(JSON.stringify(q)); },
    eliminarOmegaQuincena: (id) => { delete st.omegaQ[id]; },
    omegaPagos: (q, lote) => (st.omegaPagos || []).filter((x) => x.quincena === q && x.lote === lote).map((x) => JSON.parse(JSON.stringify(x))),
    agregarOmegaPagos: (lista) => { st.omegaPagos = (st.omegaPagos || []).concat(lista.map((x) => JSON.parse(JSON.stringify(x)))); },
    plantillasReporte: () => (st.reportes || []).map((x) => JSON.parse(JSON.stringify(x))),
    guardarPlantillaReporte: (pl) => { st.reportes = (st.reportes || []).filter((x) => x.id !== pl.id).concat([JSON.parse(JSON.stringify(pl))]); },
    perfil: (c) => (st.perfiles && st.perfiles[c] ? JSON.parse(JSON.stringify(st.perfiles[c])) : null),
    perfiles: () => Object.values(st.perfiles || {}).map((p) => JSON.parse(JSON.stringify(p))),
    guardarPerfil: (p) => { st.perfiles = st.perfiles || {}; st.perfiles[p.clave] = JSON.parse(JSON.stringify(p)); },
    cambiosPerfil: () => (st.cambiosPerfil || []).map((c) => ({ ...c })),
    agregarCambiosPerfil: (lista) => { st.cambiosPerfil = (st.cambiosPerfil || []).concat(lista.map((c) => ({ ...c }))); },
    campanasDatos: () => Object.values(st.campanas || {}).map((c) => JSON.parse(JSON.stringify(c))),
    guardarCampanaDatos: (c) => { st.campanas = st.campanas || {}; st.campanas[c.id] = JSON.parse(JSON.stringify(c)); },
    nuevoIdCampana: () => 'CAM' + (++st.seq),
    quitarOmegaPagos: (q, lote) => { st.omegaPagos = (st.omegaPagos || []).filter((x) => !(x.quincena === q && x.lote === lote)); },
  };
}

function crearCtx(t0 = 1_700_000_000_000) {
  const reloj = { t: t0 };
  const sec = 'secreto-de-prueba';
  return {
    reloj,
    ahora: () => reloj.t,
    firmar: (s) => crypto.createHmac('sha256', sec).update(s).digest('hex'),
    base64: (s) => Buffer.from(s, 'utf8').toString('base64url'),
    desbase64: (s) => Buffer.from(s, 'base64url').toString('utf8'),
    hash: (clave, sal) => crypto.createHash('sha256').update(sal + clave).digest('hex'),
  };
}

module.exports = { crearRepo, crearCtx };
