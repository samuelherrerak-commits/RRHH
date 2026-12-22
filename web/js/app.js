import { llamar, sesion, obtener, precargar, precargarVarios, olvidar } from './api.js';
import { CONFIG } from '../config.js';
import { bs, esc, chip, fechaHora, fechaHoraMin, leerMonto, fechaCaracas, chipConstancia } from './formato.js';
import { descargarConstanciaPdf, descargarConstanciaVacacionesPdf } from './constancia-pdf.js';
import { descargarForma14100 } from './forma14100-pdf.js';
import { descargarAriPdf } from './ari-pdf.js';
import { iniciarInstalacion, sugerirInstalacion } from './instalar.js';
import { dibujarTarjeta, descargarTarjeta } from './tarjeta.js';
import { vincular, desvincular, estadoPush, activarPush, esIphone, registrarServiceWorker, suscritoEnOneSignal } from './push.js';

const URL_BASE = location.origin + location.pathname;

const app = document.getElementById('app');
const btnSalir = document.getElementById('btn-salir');
const dlg = document.getElementById('dlg');
const toastEl = document.getElementById('toast');
let toastReloj;

function toast(msg) {
  toastEl.textContent = msg; toastEl.hidden = false;
  clearTimeout(toastReloj); toastReloj = setTimeout(() => { toastEl.hidden = true; }, 3500);
}

/** Deshabilita el botón mientras corre la llamada; evita doble envío. */
async function conBoton(btn, fn) {
  btn.disabled = true;
  try { return await fn(); } finally { btn.disabled = false; }
}

function errorEn(caja, msg) { caja.textContent = msg; caja.hidden = !msg; }

/* ---------- Arranque y rutas ---------- */

async function arrancar() {
  const verificar = /^#v=([A-Za-z0-9]+)/.exec(location.hash);   // enlace del QR: página pública, sin entrar
  if (verificar) { campana.hidden = true; return vistaVerificar(verificar[1]); }
  const s = sesion.leer();
  btnSalir.hidden = !s;
  campana.hidden = !s;
  if (s) { setTimeout(actualizarCampana, primeraVez ? 5000 : 0); primeraVez = false; if (!vinculado) { vinculado = true; vincular(s.pushId, registrarDispositivo); } }
  document.body.classList.toggle('en-entrada', !s);
  document.getElementById('usuario').textContent = s && s.nombre ? primerNombre(s.nombre) + (s.rol !== 'TRABAJADOR' ? ' · Gestión Humana' : '') : '';
  if (s) setTimeout(sugerirInstalacion, 1200);   // después de entrar, sin tapar lo primero que se ve
  if (s && s.rol !== 'TRABAJADOR') return vistaRRHH();
  if (s) { precargarTrabajador(); return vistaCuenta(app, '', seccionDesdeHash()); }
  return vistaLogin();
}
btnSalir.addEventListener('click', () => { desvincular(); vinculado = false; cerrarAvisos(); sesion.borrar(); olvidar(); campanaPedida = 0; history.replaceState(null, '', location.pathname); arrancar(); });
let vinculado = false;
/** El servidor registra en OneSignal la suscripción de avisos de este dispositivo. */
const registrarDispositivo = (d) => llamar('registrarDispositivo', { token: (sesion.leer() || {}).token, ...d });
let primeraVez = true;   // al entrar, la campanita espera a que termine la precarga (menos peticiones a la vez)   // este dispositivo ya quedó asociado a la persona para los avisos al celular
window.addEventListener('hashchange', () => arrancar());

/* ---------- Trabajador: entrada ---------- */

function vistaLogin() {
  app.innerHTML = `
    <div class="entrada">
      <section class="entrada-marca">
        <div>
          <div class="sigla">CAC</div>
          <p class="nombre">Centro de Atención al Colaborador</p>
        </div>
        <div class="acrostico" role="img" aria-label="CAC: Centro de Atención al Colaborador">
          <p><b>C</b>entro<span class="de">de</span></p><p><b>A</b>tención<span class="de">al</span></p><p><b>C</b>olaborador</p>
        </div>
        <p class="empresas">Prosein · Austral · Mil Cerámicas — Gestión Humana</p>
      </section>
      <div class="entrada-form">
    <form class="tarjeta login" id="f" novalidate>
      <div><h2>Bienvenido</h2><p class="suave">Escribe tu cédula para hacer tus solicitudes: constancia de trabajo, vacaciones y más.</p></div>
      <label>Cédula <input name="cedula" inputmode="numeric" autocomplete="username" placeholder="Solo números" maxlength="14" required></label>
      <label id="lbl-clave" hidden>Clave <input name="clave" type="password" autocomplete="current-password"></label>
      <div id="caja-pin" class="caja-pin" hidden>
        <p class="suave" id="pin-ayuda"></p>
        <label><span id="pin-titulo">PIN</span> <input name="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" class="pin"></label>
        <label id="lbl-pin2" hidden>Repite tu PIN <input name="pin2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" class="pin"></label>
        <p class="aviso" id="pin-olvido" hidden><b>¿Olvidaste tu PIN?</b> Los PIN olvidados se restablecen solo el primer día hábil de cada mes, sin excepción. Escríbelo con cuidado.</p>
      </div>
      <div class="error-msg" id="err" hidden></div>
      <button class="btn" type="submit">Entrar</button>
      <button class="btn btn-sec" type="button" id="otra" hidden>Usar otra cédula</button>
    </form>
      </div>
    </div>`;
  const f = app.querySelector('#f'), err = app.querySelector('#err'), lblClave = app.querySelector('#lbl-clave'), otra = app.querySelector('#otra');
  const cajaPin = app.querySelector('#caja-pin');
  let pideClave = false, pidePin = '';   // pidePin: '' | 'entrar' | 'crear'
  const soloNumeros = (el) => el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, '').slice(0, 4); });
  soloNumeros(f.pin); soloNumeros(f.pin2);
  const entro = (d) => { sesion.guardar({ token: d.token, rol: 'TRABAJADOR', nombre: d.nombre, genero: d.genero || '', pushId: d.pushId || '' }); precargarTrabajador(); arrancar(); };
  f.cedula.focus();
  otra.addEventListener('click', () => vistaLogin());
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); errorEn(err, '');
    await conBoton(f.querySelector('button[type=submit]'), async () => {
      if (pideClave) {
        const r = await llamar('loginAdmin', { cedula: f.cedula.value, clave: f.clave.value, token: '' });
        if (!r.ok) return errorEn(err, r.message);
        sesion.guardar({ token: r.data.token, rol: r.data.rol, nombre: r.data.nombre, genero: r.data.genero || '', tokenTrabajador: r.data.tokenTrabajador || '', esJefe: !!r.data.esJefe, pushId: r.data.pushId || '' });
        precargar('bandejaVacaciones', { estado: estadoVacRRHH });
        if (r.data.tokenTrabajador) precargarTrabajador({ token: r.data.tokenTrabajador });
        if (r.data.esJefe && !r.data.tokenTrabajador) precargar('equipoVacaciones');   // si es empleado, su equipo va en «Mi cuenta» (ya precargado)
        return arrancar();
      }
      if (pidePin === 'crear') {
        if (!/^\d{4}$/.test(f.pin.value)) return errorEn(err, 'El PIN debe tener 4 números.');
        const r = await llamar('crearPin', { cedula: f.cedula.value, pin: f.pin.value, confirmacion: f.pin2.value, token: '' });
        if (!r.ok) { f.pin.value = ''; f.pin2.value = ''; f.pin.focus(); return errorEn(err, r.message); }
        return entro(r.data);
      }
      if (pidePin === 'entrar' && !/^\d{4}$/.test(f.pin.value)) return errorEn(err, 'Escribe tu PIN de 4 números.');
      const r = await llamar('login', { cedula: f.cedula.value, pin: pidePin ? f.pin.value : '', token: '' });
      if (!r.ok) { if (pidePin) { f.pin.value = ''; f.pin.focus(); } return errorEn(err, r.message); }
      if (r.data.requierePin) {              // colaborador: PIN de 4 números (la primera vez lo crea)
        pidePin = r.data.crearPin ? 'crear' : 'entrar';
        f.cedula.readOnly = true; cajaPin.hidden = false; otra.hidden = false;
        app.querySelector('#pin-titulo').textContent = r.data.crearPin ? 'Crea tu PIN de 4 números' : 'PIN';
        app.querySelector('#lbl-pin2').hidden = !r.data.crearPin;
        app.querySelector('#pin-olvido').hidden = r.data.crearPin;
        app.querySelector('#pin-ayuda').textContent = r.data.crearPin
          ? 'Es tu primera vez: crea un PIN de 4 números. Lo usarás cada vez que entres y no lo compartas con nadie. No lo olvides: Los PIN olvidados se restablecen solo el primer día hábil de cada mes, sin excepción.'
          : 'Escribe tu PIN de 4 números.';
        f.querySelector('button[type=submit]').textContent = r.data.crearPin ? 'Crear PIN y entrar' : 'Entrar';
        f.pin.focus();
        return;
      }
      if (r.data.requiereClave) {            // la cédula es de Recursos Humanos: pide la clave
        pideClave = true; f.cedula.readOnly = true; lblClave.hidden = false; otra.hidden = false; f.clave.required = true; f.clave.focus();
        return;
      }
      sesion.guardar({ token: r.data.token, rol: 'TRABAJADOR', nombre: r.data.nombre, genero: r.data.genero || '', pushId: r.data.pushId || '' });
      precargarTrabajador();
      arrancar();
    });
  });
}

/* ---------- Trabajador: estado de cuenta ---------- */

// `cont` y `token` permiten mostrarla dentro del panel de RRHH con la sesión de empleado de esa persona.
// En el sitio del trabajador cada sección tiene su dirección (#/constancia, #/vacaciones, #/fideicomiso),
// así funcionan los botones Atrás/Adelante del navegador y del celular.
let cuenta = { cont: app, token: '', seccion: 'inicio' };
const conToken = () => (cuenta.token ? { token: cuenta.token } : {});
const SECCIONES = ['inicio', 'constancia', 'vacaciones', 'fideicomiso', 'recibos', 'perfil', 'celebracion', 'ari', 'equipo'];
// Fideicomiso queda en «Próximamente» para los trabajadores hasta que esté la pantalla de aportes (cambiar a true para abrirlo).
const FIDEICOMISO_ACTIVO = true;
const seccionDesdeHash = () => { const m = /^#\/(\w+)$/.exec(location.hash); return m && SECCIONES.includes(m[1]) ? m[1] : 'inicio'; };

function navegar(seccion) {
  if (cuenta.cont === app) {
    const destino = seccion === 'inicio' ? '#/' : `#/${seccion}`;
    if (location.hash !== destino) { location.hash = destino; return; }   // el cambio de dirección vuelve a dibujar
  }
  vistaCuenta(cuenta.cont, cuenta.token, seccion);
}

const capitalizar = (t) => t.toLocaleLowerCase('es').replace(/(^|\s)\p{L}/gu, (l) => l.toLocaleUpperCase('es'));
const primerNombre = (nombre) => capitalizar(String(nombre || '').trim().split(/\s+/)[0] || '');
function saludo(genero) {
  const g = String(genero || '').trim().toUpperCase();
  return g.startsWith('F') ? 'Bienvenida' : g.startsWith('M') ? 'Bienvenido' : 'Bienvenido(a)';
}

const ICONOS = {
  constancia: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h8"/><path d="M8 17h5"/>',
  vacaciones: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/><path d="m9 16 2 2 4-4"/>',
  fideicomiso: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  equipo: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  inicio: '<path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9"/><path d="M10 20v-6h4v6"/>',
  recibos: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
  perfil: '<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/>',
  campana: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  volver: '<path d="m15 18-6-6 6-6"/>',
  ir: '<path d="m9 18 6-6-6-6"/>',
};
const icono = (n, clase = 'icono') => `<svg class="${clase}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS[n]}</svg>`;
const volver = () => `<button class="volver" type="button" data-ir="inicio">${icono('volver')} Volver al inicio</button>`;

const MENU_TRABAJADOR = [['inicio', 'Inicio', 'inicio'], ['constancia', 'Constancia de trabajo', 'constancia'], ['vacaciones', 'Vacaciones', 'vacaciones'], ['fideicomiso', 'Fideicomiso', 'fideicomiso'], ['recibos', 'Recibos de pago', 'recibos'], ['perfil', 'Mi perfil', 'perfil']];

/** Sitio del trabajador: en computadora, menú lateral fijo; en el celular, el inicio con tarjetas y «Volver». */
function marcoTrabajador() {
  let destino = app.querySelector('#contenido');
  if (!destino) {
    app.innerHTML = `<div class="layout"><nav class="lateral" aria-label="Secciones">
        <p class="lateral-titulo">Mis solicitudes</p>
        ${MENU_TRABAJADOR.map(([id, t, ic]) => `<button type="button" data-ir="${id}">${icono(ic)} ${t}</button>`).join('')}
      </nav><div class="contenido" id="contenido"></div></div>`;
    app.querySelectorAll('.lateral [data-ir]').forEach((b) => b.addEventListener('click', () => navegar(b.dataset.ir)));
    destino = app.querySelector('#contenido');
    obtener('equipoVacaciones').then((r) => {      // los jefes ven además «Mi equipo»
      const nav = app.querySelector('.lateral');
      if (!r.ok || !r.data.esJefe || !nav || nav.querySelector('[data-ir=equipo]')) return;
      const n = r.data.pendientes.length;
      nav.insertAdjacentHTML('beforeend', `<button type="button" data-ir="equipo">${icono('equipo')} Mi equipo${n ? ` <span class="chip chip-espera">${n}</span>` : ''}</button>`);
      nav.querySelector('[data-ir=equipo]').addEventListener('click', () => navegar('equipo'));
      marcarMenu(cuenta.seccion);
    });
  }
  return destino;
}

function marcarMenu(seccion) {
  app.querySelectorAll('.lateral [data-ir]').forEach((b) => (b.dataset.ir === seccion ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
}

async function vistaCuenta(cont = app, token = '', seccion = 'inicio') {
  cuenta = { cont, token, seccion };
  btnSalir.hidden = false;
  window.scrollTo(0, 0);
  const destino = cont === app ? marcoTrabajador() : cont;
  if (cont === app) marcarMenu(seccion);
  if (seccion === 'constancia') await seccionConstancia(destino);
  else if (seccion === 'vacaciones') await seccionVacaciones(destino);
  else if (seccion === 'equipo') await seccionEquipo(destino);
  else if (seccion === 'recibos') await seccionRecibos(destino);
  else if (seccion === 'perfil') await seccionPerfil(destino);
  else if (seccion === 'celebracion') await seccionCelebracion(destino);
  else if (seccion === 'ari') await seccionAri(destino);
  else if (seccion === 'fideicomiso') await seccionFideicomiso(destino);
  else seccionInicio(destino);
  if (cont !== app && !token) destino.querySelectorAll('.volver').forEach((b) => b.remove());   // «Mi equipo» del panel de RRHH
  destino.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => navegar(b.dataset.ir)));
}

/** Mientras la persona ve su inicio, se piden en segundo plano los datos de cada tarjeta. */
async function precargarTrabajador(tk = {}) {
  // Todo en una sola llamada: un solo cupo de Google (el límite es 30 simultáneas) y ~1 s en vez de ~1 s por cada una.
  await precargarVarios(['miCelebracion', 'equipoVacaciones', 'misRecibos', 'miPerfil', 'datosVacaciones', 'misConstancias', 'datosAnticipo', 'miAri', 'miPlanificacion'], tk).catch(() => {});
}

/** Bloques grises animados mientras llega la respuesta (se nota menos la espera que con un texto). */
const esqueleto = (n = 2) => `<div class="esqueleto" aria-busy="true" aria-label="Cargando">${'<div class="esq-tarjeta"><span></span><span></span><span></span></div>'.repeat(n)}</div>`;

/* ---------- Inicio: saludo y tres tarjetas ---------- */

function seccionInicio(cont) {
  const s = sesion.leer() || {};
  const tarjeta = (id, titulo, texto, tono, extra = '') => `
    <button class="acceso acceso-${tono}" type="button" data-ir="${id}">
      <span class="acceso-icono">${icono(id)}</span>
      <span class="acceso-texto"><b>${titulo}</b><span>${texto}</span>${extra}</span>
      ${icono('ir', 'icono acceso-ir')}
    </button>`;
  cont.innerHTML = `
    <section class="bienvenida">
      <h1>${saludo(s.genero)}, ${esc(primerNombre(s.nombre))}</h1>
      <p>al Centro de Atención al Colaborador de Gestión Humana.</p>
    </section>
    <nav class="accesos" aria-label="Solicitudes">
      ${tarjeta('constancia', 'Constancia de trabajo', 'Descárgala al instante en PDF, con código QR de verificación.', 'rojo')}
      ${tarjeta('vacaciones', 'Vacaciones', 'Consulta tus días pendientes y solicita tus vacaciones; tu jefe directo las aprueba.', 'azul')}
      ${tarjeta('fideicomiso', 'Fideicomiso', 'Solicita un anticipo de tus prestaciones sociales.', 'carbon', FIDEICOMISO_ACTIVO ? '' : '<span class="chip chip-neutro">Próximamente</span>')}
      ${tarjeta('recibos', 'Recibos de pago', 'Consulta tus recibos y confirma «Recibí conforme».', 'oro')}
      ${tarjeta('perfil', 'Mi perfil', 'Tus datos principales y las actualizaciones de datos que pida Gestión Humana.', 'azul')}
    </nav>
    <div id="aviso-push"></div>`;
  // después de «Mi equipo» (en ese orden los precarga el inicio): así no se piden a la vez
  const tras = () => obtener('misRecibos', conToken());
  obtener('equipoVacaciones', conToken()).then(tras, tras).then((r) => {
    const n = r.ok ? r.data.filter((x) => !x.conforme).length : 0;
    const t = cont.querySelector('[data-ir=recibos] .acceso-texto');
    if (n && t) t.insertAdjacentHTML('beforeend', `<span class="chip chip-espera">${n} por confirmar</span>`);
  }).then(() => obtener('miPerfil', conToken())).then((r) => {
    const t = cont.querySelector('[data-ir=perfil] .acceso-texto');
    if (!r || !r.ok || !t) return;
    const c = r.data.campanas[0];
    if (c) {
      t.insertAdjacentHTML('beforeend', '<span class="chip chip-espera">Actualiza tus datos</span>');
      cont.querySelector('.bienvenida').insertAdjacentHTML('afterend', `<button type="button" class="aviso-campana aviso-inicio" data-ir="perfil">${icono('perfil')}
        <span><b>${esc(c.titulo)}</b><span>Gestión Humana te pide actualizar tus datos antes del ${esc(V().corta(c.hasta))}.</span></span>${icono('ir')}</button>`);
      cont.querySelector('.aviso-inicio').addEventListener('click', () => navegar('perfil'));
    }
  }).catch(() => {});
  // ¿Tiene la AR-I pendiente?
  obtener('miAri', conToken()).then((r) => {
    const b = cont.querySelector('.bienvenida'), p = r.ok && r.data.pendiente;
    if (!p || !b || cont.querySelector('.aviso-ari')) return;
    b.insertAdjacentHTML('afterend', `<button type="button" class="aviso-campana aviso-inicio aviso-ari" data-ir="ari">${icono('recibos')}
      <span><b>${p.tipo === 'VARIACION' ? 'Actualiza tu planilla AR-I' : `Llena tu planilla AR-I ${p.periodo.anio}`}</b><span>${p.tipo === 'VARIACION' ? esc(p.motivo || 'Variación de tu estimación del año') : `Para calcular la retención del ISLR. Tienes hasta el ${esc(V().corta(p.periodo.hasta))}.`}</span></span>${icono('ir')}</button>`);
    cont.querySelector('.aviso-ari').addEventListener('click', () => navegar('ari'));
  }).catch(() => {});
  // ¿Celebra algo hoy? Su tarjeta, arriba de todo
  obtener('miCelebracion', conToken()).then((r) => {
    const b = cont.querySelector('.bienvenida');
    if (!r.ok || !b || (!r.data.cumpleanos && !r.data.aniversario) || cont.querySelector('.aviso-celebracion')) return;
    const a = r.data.aniversario, txt = r.data.cumpleanos && a ? `¡Feliz cumpleaños y feliz aniversario! Hoy cumples ${a === 1 ? 'tu primer año' : a + ' años'} con nosotros.`
      : r.data.cumpleanos ? '¡Feliz cumpleaños! Todo el Grupo Prosein celebra contigo.' : `¡Feliz aniversario! Hoy cumples ${a === 1 ? 'tu primer año' : a + ' años'} con nosotros.`;
    b.insertAdjacentHTML('afterend', `<button type="button" class="aviso-celebracion" data-ir="celebracion"><span class="emoji" aria-hidden="true">${r.data.cumpleanos ? '🎂' : '🎉'}</span>
      <span><b>${esc(txt)}</b><span>Mira tu tarjeta de felicitación</span></span>${icono('ir')}</button>`);
    cont.querySelector('.aviso-celebracion').addEventListener('click', () => navegar('celebracion'));
  }).catch(() => {});
  if (!cuenta.token) pintarAvisoPush(cont.querySelector('#aviso-push'));
  // Si es jefe de alguien, aparece «Mi equipo» con las solicitudes por aprobar
  obtener('equipoVacaciones', conToken()).then((r) => {
    if (!r.ok || !r.data.esJefe || !cont.querySelector('.accesos')) return;
    const n = r.data.pendientes.length;
    cont.querySelector('.accesos').insertAdjacentHTML('afterbegin', tarjeta('equipo', 'Mi equipo',
      n ? `Tienes ${n} solicitud${n === 1 ? '' : 'es'} de vacaciones por aprobar.` : 'Revisa las solicitudes de vacaciones de tu equipo.', 'oro',
      n ? `<span class="chip chip-espera">${n} por aprobar</span>` : ''));
    cont.querySelector('[data-ir=equipo]').addEventListener('click', () => navegar('equipo'));
  });
}

/* ---------- Constancia de trabajo ---------- */

async function seccionConstancia(cont) {
  cont.innerHTML = `${volver()}${esqueleto(2)}`;
  const rc = await obtener('misConstancias', conToken());
  if (!rc.ok && rc.code === 'SESION') { toast(rc.message); return arrancar(); }
  const constancias = rc.ok ? rc.data : [];
  const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  const vigenteDe = (dest) => constancias.find((c) => c.estado === 'VIGENTE' && norm(c.destinatario) === norm(dest));
  const para = (c) => (c.destinatario ? `Dirigida a ${esc(c.destinatario)}` : 'A quien pueda interesar');
  cont.innerHTML = `${volver()}<div class="dos-col"><div class="col">
    <section class="tarjeta">
      <h2>Constancia de trabajo</h2>
      <p class="suave">Se genera al instante en PDF, con el membrete de tu empresa, tu sueldo mensual y un código QR para verificarla. Tiene una vigencia de 30 días.</p>
      <form id="fconst" class="form-vac" novalidate>
        <fieldset class="destino"><legend>¿A quién va dirigida?</legend>
          <label class="opcion-radio"><input type="radio" name="tipo" value="general" checked> <span><b>A quien pueda interesar</b><small>La constancia general, sirve para cualquier trámite.</small></span></label>
          <label class="opcion-radio"><input type="radio" name="tipo" value="institucion"> <span><b>A una institución</b><small>Por ejemplo, un banco, una embajada o una universidad.</small></span></label>
        </fieldset>
        <label id="caja-inst" hidden>Nombre de la institución <input name="institucion" maxlength="120" placeholder="Ej.: Banco Nacional de Crédito" autocomplete="off"></label>
        <p class="aviso" id="ya-vigente" hidden></p>
        <div class="error-msg" id="err-const" hidden></div>
        <div><button class="btn" type="submit" id="btn-constancia">Generar constancia de trabajo</button></div>
      </form>
    </section>
    </div><div class="col">
    ${constancias.length ? `<section class="tarjeta"><h2>Mis constancias</h2><div class="lista">${constancias.map((c, k) => `
      <div class="item"><div class="item-cab"><div><b>${para(c)}</b><p class="suave">Emitida el ${fechaCaracas(c.emision)} · vence el ${fechaCaracas(c.vence)}</p></div>${chipConstancia(c.estado)}</div>
        ${c.estado === 'VIGENTE' ? `<div><button class="btn btn-sec btn-chico" type="button" data-bajar-const="${k}">Descargar</button></div>` : ''}
      </div>`).join('')}</div></section>` : ''}</div></div>`;

  const f = cont.querySelector('#fconst'), errConst = cont.querySelector('#err-const'), cajaInst = cont.querySelector('#caja-inst'), ya = cont.querySelector('#ya-vigente'), btn = cont.querySelector('#btn-constancia');
  const bajarPdf = async (c) => { try { await descargarConstanciaPdf(c, URL_BASE); } catch (e) { errorEn(errConst, e.message || 'No se pudo generar el PDF.'); } };
  const destino = () => (f.tipo.value === 'institucion' ? f.institucion.value.trim() : '');
  const revisar = () => {
    errorEn(errConst, '');
    cajaInst.hidden = f.tipo.value !== 'institucion';
    const v = f.tipo.value === 'institucion' && !destino() ? null : vigenteDe(destino());
    ya.hidden = !v;
    if (v) ya.innerHTML = `Ya tienes una constancia vigente ${v.destinatario ? `dirigida a <b>${esc(v.destinatario)}</b>` : '«A quien pueda interesar»'} hasta el <b>${fechaCaracas(v.vence)}</b>. Puedes descargarla las veces que necesites.`;
    btn.textContent = v ? 'Descargar mi constancia vigente' : 'Generar constancia de trabajo';
  };
  f.querySelectorAll('[name=tipo]').forEach((r) => r.addEventListener('change', () => { revisar(); if (f.tipo.value === 'institucion') f.institucion.focus(); }));
  f.institucion.addEventListener('input', revisar);
  revisar();
  cont.querySelectorAll('[data-bajar-const]').forEach((b) => b.addEventListener('click', () => conBoton(b, () => bajarPdf(constancias[Number(b.dataset.bajarConst)]))));
  f.addEventListener('submit', (e) => { e.preventDefault(); conBoton(btn, async () => {
    errorEn(errConst, '');
    if (f.tipo.value === 'institucion' && destino().length < 3) return errorEn(errConst, 'Escribe el nombre de la institución a la que va dirigida.');
    const v = vigenteDe(destino());
    if (v) return bajarPdf(v);
    const x = await llamar('emitirConstancia', { destinatario: destino(), ...conToken() });
    if (!x.ok) return errorEn(errConst, x.message);
    await bajarPdf(x.data); toast('Constancia generada.'); vistaCuenta(cuenta.cont, cuenta.token, 'constancia');
  }); });
}

/* ---------- Vacaciones ---------- */

const V = () => window.Vacaciones;
const DIAS_SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const fechaVac = (txt) => (txt ? `${DIAS_SEMANA[new Date(txt + 'T12:00:00Z').getUTCDay()]} ${V().corta(txt)}` : '');
const ESTADOS_VAC = {
  PENDIENTE_JEFE: ['Con tu jefe', 'espera'], APROBADA_JEFE: ['Aprobada · en Gestión Humana', 'austral'], REGISTRADA: ['Registrada', 'ok'],
  RECHAZADA: ['Rechazada', 'error'], CANCELADA: ['Cancelada', 'neutro'],
};
const chipVac = (e, textos = ESTADOS_VAC) => { const [t, tono] = textos[e] || [e, 'neutro']; return `<span class="chip chip-${tono}">${esc(t)}</span>`; };
const detallePago = (s) => s.imputacion.filter((i) => i.pagaPeriodo).map((i) => `se paga el período ${i.periodo} completo (${i.diasDelPeriodo} días)`).join(' y ');
const resumenFechas = (s) => `${s.dias} día${s.dias === 1 ? '' : 's'} hábil${s.dias === 1 ? '' : 'es'} · del ${fechaVac(s.inicio)} al ${fechaVac(s.culminacion)} · reintegro ${fechaVac(s.reintegro)}`;

async function seccionVacaciones(cont) {
  cont.innerHTML = `${volver()}${esqueleto(3)}`;
  const r = await obtener('datosVacaciones', conToken());
  if (!r.ok) { if (r.code === 'SESION') { toast(r.message); return arrancar(); } cont.innerHTML = `${volver()}<p class="error-msg">${esc(r.message)}</p>`; return; }
  const d = r.data, s = d.saldo, ant = s.anticipo, maxDias = s.total + (ant ? ant.disponibles : 0);
  const desde = V().sumarDiasTxt(d.hoy, d.reglas.anticipacionMin), hasta = V().sumarDiasTxt(d.hoy, d.reglas.anticipacionMax);

  cont.innerHTML = `${volver()}<div id="mi-plan"></div><div class="dos-col"><div class="col">
    <section class="tarjeta heroe">
      <h2>Días de vacaciones pendientes</h2>
      <div class="gran">${s.total} día${s.total === 1 ? '' : 's'}</div>
      <p class="suave" style="color:#cfd1d4">Días hábiles por disfrutar, sin contar las solicitudes en trámite.</p>
      ${ant && ant.disponibles > 0 ? `<p class="suave" style="color:#cfd1d4">Además puedes pedir <b>hasta ${ant.disponibles} día${ant.disponibles === 1 ? '' : 's'} anticipado${ant.disponibles === 1 ? '' : 's'}</b> del período ${esc(ant.periodo)}, que cumples el ${V().corta(ant.aniversario)}.</p>` : ''}
    </section>
    <section class="tarjeta">
      <h2>Solicitar vacaciones</h2>
      ${!d.jefe ? '<p class="error-msg">No tienes jefe directo asignado. Comunícate con Gestión Humana para que lo registren y puedas solicitar.</p>'
        : maxDias < 1 ? '<p class="aviso">No tienes días pendientes por disfrutar en este momento.</p>' : `
      <p class="suave">Debes pedirlas con ${d.reglas.anticipacionMin} a ${d.reglas.anticipacionMax} días de anticipación: la fecha de inicio puede ser entre el <b>${V().corta(desde)}</b> y el <b>${V().corta(hasta)}</b>. Se cuentan días hábiles (sin fines de semana ni feriados).</p>
      <form id="fv" class="form-vac" novalidate>
        <div class="fila">
          <label class="grow">Fecha de inicio <input type="date" name="inicio" min="${desde}" max="${hasta}" required></label>
          <label class="grow">Días hábiles <input type="number" name="dias" min="1" max="${maxDias}" step="1" inputmode="numeric" placeholder="1 a ${maxDias}" required></label>
        </div>
        <div id="previa-vac" class="previa-vac" hidden></div>
        <label class="check-anticipo" id="ok-anticipo" hidden><input type="checkbox" name="aceptaAnticipo"> <span></span></label>
        <div class="error-msg" id="err-vac" hidden></div>
        <div><button class="btn" type="submit">Enviar a mi jefe: ${esc(primerNombre(d.jefe.nombre))}</button></div>
      </form>`}
    </section>
    </div><div class="col">
    <section class="tarjeta">
      <h2>Mis días por período</h2>
      ${s.porPeriodo.length ? `<div class="tabla-caja tabla-compacta"><table>
        <thead><tr><th>Período</th><th class="num">Corresp.</th><th class="num">Disfrut.</th><th class="num">Pend.</th></tr></thead>
        <tbody>${s.porPeriodo.slice().reverse().map((p) => `<tr><td>${esc(p.periodo)}</td><td class="num">${p.correspondientes}</td><td class="num">${p.disfrutadosPrevios + p.enSistema}</td><td class="num"><b>${p.pendientes}</b></td></tr>`).join('')}</tbody>
      </table></div>` : '<p class="vacio">Todavía no tienes períodos de vacaciones cumplidos.</p>'}
    </section>
    <section class="tarjeta">
      <h2>Mis solicitudes</h2>
      ${d.solicitudes.length ? `<div class="lista">${d.solicitudes.map((x) => `
        <div class="item">
          <div class="item-cab"><b>${esc(resumenFechas(x).split(' · ')[0])}</b>${chipVac(x.estado)}</div>
          <p class="suave">${esc(resumenFechas(x).split(' · ').slice(1).join(' · '))}</p>
          <p class="suave">${esc(x.condicion)}${x.estado === 'PENDIENTE_JEFE' && x.jefeNombre ? ` · esperando a ${esc(primerNombre(x.jefeNombre))}` : ''}${chipPlanificada(x)}${chipAnticipada(x)}</p>
          ${x.estado === 'RECHAZADA' && x.motivoRechazo ? `<p class="error-msg">Motivo: ${esc(x.motivoRechazo)}</p>` : ''}
          ${x.estado === 'PENDIENTE_JEFE' ? `<div><button class="btn btn-sec btn-chico" data-cancelar-vac="${esc(x.id)}">Cancelar solicitud</button></div>` : ''}
          ${['APROBADA_JEFE', 'REGISTRADA'].includes(x.estado) && x.numeroConstancia ? `<div><button class="btn btn-azul btn-chico" data-pdf-vac="${esc(x.id)}">Descargar constancia de aprobación</button></div>` : ''}
        </div>`).join('')}</div>` : '<p class="vacio">Todavía no has hecho solicitudes en el sistema.</p>'}
    </section></div></div>`;

  const f = cont.querySelector('#fv');
  if (f) {
    const previa = cont.querySelector('#previa-vac'), err = cont.querySelector('#err-vac'), okAnt = cont.querySelector('#ok-anticipo');
    const calcular = () => {
      errorEn(err, ''); okAnt.hidden = true;
      const v = V().validarSolicitud({ inicio: f.inicio.value, dias: Number(f.dias.value) },
        { hoy: d.hoy, feriados: d.feriados, saldo: s, solicitudes: d.solicitudes, tieneJefe: !!d.jefe, reglas: d.reglas });
      if (!f.inicio.value || !f.dias.value) { previa.hidden = true; return v; }
      if (!v.ok) { previa.hidden = true; errorEn(err, v.errores[0]); return v; }
      const c = v.calculo, pago = detallePago({ imputacion: c.imputacion });
      previa.innerHTML = `<div><span>Sales</span><b>${fechaVac(f.inicio.value)}</b></div><div><span>Último día</span><b>${fechaVac(c.culminacion)}</b></div>
        <div><span>Te reintegras</span><b>${fechaVac(c.reintegro)}</b></div>
        <p>${esc(c.condicion)}${pago ? `: ${esc(pago)}.` : ' (sin pago: ese período ya se pagó).'}</p>
        ${c.anticipados ? `<p class="aviso"><b>${c.anticipados} día${c.anticipados === 1 ? '' : 's'} anticipado${c.anticipados === 1 ? '' : 's'}</b> del período ${esc(c.anticipo.periodo)}. Se descontarán de ese período cuando lo cumplas, el ${V().corta(c.anticipo.aniversario)}.</p>` : ''}`;
      previa.hidden = false;
      okAnt.hidden = !c.anticipados;
      if (c.anticipados) okAnt.querySelector('span').textContent = `Acepto adelantar ${c.anticipados} día${c.anticipados === 1 ? '' : 's'} de mi período ${c.anticipo.periodo}.`;
      return v;
    };
    f.inicio.addEventListener('change', calcular); f.dias.addEventListener('input', calcular);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = calcular();
      if (!f.inicio.value || !f.dias.value) return errorEn(err, 'Elige la fecha de inicio y cuántos días.');
      if (!v.ok) return;
      if (v.calculo.anticipados && !f.aceptaAnticipo.checked) return errorEn(err, 'Marca la casilla para aceptar los días anticipados.');
      await conBoton(f.querySelector('button[type=submit]'), async () => {
        const x = await llamar('solicitarVacaciones', { inicio: f.inicio.value, dias: Number(f.dias.value), aceptaAnticipo: !!v.calculo.anticipados, ...conToken() });
        if (!x.ok) return errorEn(err, x.message);
        toast(`Solicitud enviada a ${primerNombre(d.jefe.nombre)}.`); vistaCuenta(cuenta.cont, cuenta.token, 'vacaciones');
      });
    });
  }
  activarPdfVac(cont, d.solicitudes);
  pintarMiPlanificacion(cont.querySelector('#mi-plan'));
  cont.querySelectorAll('[data-cancelar-vac]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    if (!confirm('¿Cancelar esta solicitud de vacaciones?')) return;
    const x = await llamar('cancelarVacaciones', { id: b.dataset.cancelarVac, ...conToken() });
    toast(x.ok ? 'Solicitud cancelada.' : x.message); vistaCuenta(cuenta.cont, cuenta.token, 'vacaciones');
  })));
}

/** Botones «Descargar constancia de aprobación» de una lista de solicitudes. */
function activarPdfVac(cont, lista) {
  cont.querySelectorAll('[data-pdf-vac]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    try { await descargarConstanciaVacacionesPdf(lista.find((x) => x.id === b.dataset.pdfVac)); }
    catch (e) { toast(e.message || 'No se pudo generar el PDF.'); }
  })));
}

/* ---------- Mi equipo: el jefe aprueba o rechaza ---------- */

const ESTADOS_VAC_JEFE = { ...ESTADOS_VAC, PENDIENTE_JEFE: ['Por aprobar', 'espera'], APROBADA_JEFE: ['Aprobada · en Gestión Humana', 'austral'] };

async function seccionEquipo(cont) {
  cont.innerHTML = `${volver()}${esqueleto(2)}`;
  const r = await obtener('equipoVacaciones', conToken());
  if (!r.ok) { toast(r.message); return arrancar(); }
  const { pendientes, recientes, equipo } = r.data;
  const item = (x, acciones = '') => `<div class="item">
      <div class="item-cab"><div><b>${esc(x.nombre)}</b><p class="suave">${esc(resumenFechas(x))}${chipPlanificada(x)}${chipAnticipada(x)}</p></div>${chipVac(x.estado, ESTADOS_VAC_JEFE)}</div>
      ${x.estado === 'RECHAZADA' && x.motivoRechazo ? `<p class="suave">Motivo: ${esc(x.motivoRechazo)}</p>` : ''}${acciones}</div>`;
  cont.innerHTML = `${volver()}<div class="dos-col"><div class="col">
    <section class="tarjeta"><h2>Vacaciones por aprobar (${pendientes.length})</h2>
      <p class="suave">Tu equipo: ${equipo} persona${equipo === 1 ? '' : 's'}. Al aprobar, la solicitud pasa a Gestión Humana para registrarla.</p>
      ${pendientes.length ? `<div class="lista">${pendientes.map((x) => item(x, `<div class="fila"><button class="btn btn-chico" data-ap-vac="${esc(x.id)}">Aprobar</button><button class="btn btn-sec btn-chico" data-re-vac="${esc(x.id)}">Rechazar</button></div>`)).join('')}</div>`
        : '<p class="vacio">No hay solicitudes pendientes.</p>'}
    </section>
    <div id="planes-equipo"></div>
    </div><div class="col">
    ${recientes.length ? `<section class="tarjeta"><h2>Revisadas recientemente</h2><div class="lista">${recientes.map((x) => item(x)).join('')}</div></section>` : ''}</div></div>`;
  pintarPlanesEquipo(cont.querySelector('#planes-equipo'));
  cont.querySelectorAll('[data-ap-vac]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const x = await llamar('decidirVacacionesJefe', { id: b.dataset.apVac, aprobar: true, ...conToken() });
    toast(x.ok ? 'Aprobada. Pasa a Gestión Humana.' : x.message); vistaCuenta(cuenta.cont, cuenta.token, 'equipo');
  })));
  cont.querySelectorAll('[data-re-vac]').forEach((b) => b.addEventListener('click', () => pedirMotivo('Rechazar vacaciones', async (motivo) => {
    const x = await llamar('decidirVacacionesJefe', { id: b.dataset.reVac, aprobar: false, motivo, ...conToken() });
    if (x.ok) { toast('Rechazada.'); vistaCuenta(cuenta.cont, cuenta.token, 'equipo'); }
    return x;
  })));
}

/** Diálogo genérico para pedir un motivo. `enviar(motivo)` devuelve la respuesta de la API. */
function pedirMotivo(titulo, enviar) {
  dlg.innerHTML = `<form id="fm" novalidate><h2>${esc(titulo)}</h2>
    <label>Motivo (lo verá el trabajador) <textarea name="motivo" maxlength="200" required></textarea></label>
    <div class="error-msg" id="err" hidden></div>
    <div class="fila"><button class="btn grow" type="submit">Rechazar</button><button class="btn btn-sec" type="button" id="no">Cerrar</button></div></form>`;
  const f = dlg.querySelector('#fm'), err = dlg.querySelector('#err');
  dlg.querySelector('#no').addEventListener('click', () => dlg.close());
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!f.motivo.value.trim()) return errorEn(err, 'Escribe el motivo.');
    await conBoton(f.querySelector('button[type=submit]'), async () => {
      const x = await enviar(f.motivo.value.trim());
      if (!x.ok) return errorEn(err, x.message);
      dlg.close();
    });
  });
  dlg.showModal(); f.motivo.focus();
}

/* ---------- Fideicomiso: estado de cuenta y anticipos ---------- */

async function seccionFideicomiso(cont) {
  cont.innerHTML = `${volver()}${esqueleto(2)}`;
  const r = await obtener('datosAnticipo', conToken());
  if (!r.ok) { toast(r.message); return arrancar(); }
  const { activa, proxima: prox, motivos, puedeSolicitar, actual, anticipos } = r.data;
  const rango = (a) => `del <b>${V().corta(a.inicio)}</b> al <b>${V().corta(a.fin)}</b>`;
  const luego = prox ? `La próxima apertura es ${rango(prox)} (${esc(prox.etiqueta)}).` : 'Gestión Humana anunciará la próxima apertura.';
  const historial = anticipos.length ? `<div class="lista">${anticipos.map((a) => `
      <div class="item">
        <div class="item-cab"><b>${bs(a.monto)}</b>${chip(a.estado)}</div>
        <p class="suave">${esc(a.motivo)}${a.ventanaEtiqueta ? ` · ${esc(a.ventanaEtiqueta)}` : ''} · ${fechaHora(a.creada)}</p>
        ${a.estado === 'RECHAZADA' && a.motivoRechazo ? `<p class="error-msg">Motivo: ${esc(a.motivoRechazo)}</p>` : ''}
        ${a.estado === 'PENDIENTE' ? `<div><button class="btn btn-sec btn-chico" data-cancelar="${esc(a.id)}">Cancelar solicitud</button></div>` : ''}
      </div>`).join('')}</div>` : '<p class="vacio">Todavía no has hecho solicitudes.</p>';

  cont.innerHTML = `${volver()}<div class="dos-col"><div class="col">
    <section class="tarjeta">
      <div><h2>Anticipo de prestaciones sociales</h2>${activa ? `<p class="suave">Solicitud del ${esc(activa.etiqueta)} · abierta ${rango(activa)}</p>` : ''}</div>
      ${!activa ? `<p class="aviso">La solicitud de anticipos <b>no está abierta</b> en este momento. ${luego}</p>` : puedeSolicitar ? `
      <ol class="pasos">
        <li>Ingresa a la página de <b>tu banco</b> y revisa tu <b>monto disponible</b> del fideicomiso.</li>
        <li>Escribe aquí el monto que quieres anticipar y el motivo.</li>
      </ol>
      <p class="advertencia">Envías el monto <b>bajo tu responsabilidad</b>. Si es <b>mayor a tu disponible</b>, el banco rechazará la solicitud y podrás hacer una nueva en la próxima apertura${prox ? ` (${rango(prox)})` : ''}. Solo se acepta una solicitud por apertura.</p>
      <form id="fant" class="form-vac" novalidate>
        <label>Monto a solicitar (Bs.) <input name="monto" inputmode="decimal" placeholder="0,00" autocomplete="off"></label>
        <label>Motivo <select name="motivo"><option value="">Elige el motivo</option>${motivos.filter((m) => m !== 'Otro').map((m) => `<option>${esc(m)}</option>`).join('')}</select></label>
        <label class="acepto"><input type="checkbox" name="acepta"> <span>Revisé mi disponible en el banco y envío este monto bajo mi responsabilidad. Si supera mi disponible, el banco rechazará la solicitud.</span></label>
        <div class="error-msg" id="err-ant" hidden></div>
        <div><button class="btn" type="submit">Enviar solicitud</button></div>
      </form>` : `
      <div class="item">
        <div class="item-cab"><b>${bs(actual.monto)}</b>${chip(actual.estado)}</div>
        <p class="suave">${esc(actual.motivo)} · enviada el ${fechaHora(actual.creada)}</p>
        ${actual.estado === 'RECHAZADA' && actual.motivoRechazo ? `<p class="error-msg">Motivo: ${esc(actual.motivoRechazo)}</p>` : ''}
      </div>
      <p class="aviso">Ya enviaste tu solicitud del ${esc(activa.etiqueta)}. ${luego}</p>`}
    </section>
    </div><div class="col">
    <section class="tarjeta"><h2>Mis solicitudes</h2>${historial}</section>
    </div></div>`;

  const f = cont.querySelector('#fant');
  if (f) {
    const err = cont.querySelector('#err-ant');
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); errorEn(err, '');
      const monto = leerMonto(f.monto.value);
      if (!(monto > 0)) return errorEn(err, 'Escribe el monto que quieres solicitar.');
      if (!f.motivo.value) return errorEn(err, 'Elige el motivo.');
      if (!f.acepta.checked) return errorEn(err, 'Marca la casilla para confirmar que revisaste tu disponible en el banco.');
      if (!confirm(`¿Enviar la solicitud de anticipo por ${bs(monto)}? Solo puedes enviar una por apertura.`)) return;
      await conBoton(f.querySelector('button[type=submit]'), async () => {
        const x = await llamar('solicitarAnticipo', { monto, motivo: f.motivo.value, acepta: true, ...conToken() });
        if (!x.ok) return errorEn(err, x.message);
        toast('Solicitud enviada. Gestión Humana la enviará al banco.'); vistaCuenta(cuenta.cont, cuenta.token, 'fideicomiso');
      });
    });
  }
  cont.querySelectorAll('[data-cancelar]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    if (!confirm('¿Cancelar esta solicitud? Podrás enviar otra mientras la solicitud siga abierta.')) return;
    const x = await llamar('cancelarAnticipo', { id: b.dataset.cancelar, ...conToken() });
    toast(x.ok ? 'Solicitud cancelada.' : x.message);
    vistaCuenta(cuenta.cont, cuenta.token, 'fideicomiso');
  })));
}

/* ---------- RRHH: panel ---------- */

let pestana = 'vacaciones';
let seccionMiCuenta = 'inicio';   // al abrir un aviso desde la campanita
let abrirSinJefe = false;   // al venir desde Vacaciones → Empleados con el filtro «solo sin jefe»

async function vistaRRHH() {
  btnSalir.hidden = false;
  const miCuenta = !!(sesion.leer() || {}).tokenTrabajador;
  const miEquipo = !!(sesion.leer() || {}).esJefe && !miCuenta;   // si es empleado, su equipo está en «Mi cuenta»
  if (['solicitudes', 'banco', 'anticipos', 'cierres'].includes(pestana)) { subFide = pestana === 'cierres' ? 'aportes' : 'anticipos'; pestana = 'fideicomiso'; }
  if ((pestana === 'micuenta' && !miCuenta) || (pestana === 'miequipo' && !miEquipo)) pestana = 'vacaciones';
  // Pestañas que se pueden dejar solo en el sitio de pruebas (por ahora ninguna)
  const soloPruebas = CONFIG.PRUEBAS ? [] : [];
  if (soloPruebas.includes(pestana)) pestana = 'vacaciones';
  app.innerHTML = `<div class="layout">
    <div class="pestanas" role="tablist" aria-orientation="vertical"><p class="lateral-titulo">Gestión Humana</p>
      ${[['vacaciones', 'Vacaciones'], ['empleados', 'Empleados'], ['constancias', 'Constancias'], ['fideicomiso', 'Fideicomiso'], ['recibos', 'Recibos de pago'], ['omega', 'Quincena'], ['nominas', 'Nóminas especiales'], ['datos', 'Datos del personal'], ['reportes', 'Reportes'], ...(miCuenta ? [['micuenta', 'Mi cuenta']] : []), ...(miEquipo ? [['miequipo', 'Mi equipo']] : [])].filter(([k]) => !soloPruebas.includes(k)).map(([k, t]) =>
        `<button class="pestana" role="tab" data-p="${k}" aria-selected="${k === pestana}">${t}</button>`).join('')}
    </div>
    <div id="panel" class="contenido"></div></div>`;
  app.querySelectorAll('.pestana').forEach((b) => b.addEventListener('click', () => { pestana = b.dataset.p; vistaRRHH(); }));
  const panel = app.querySelector('#panel');
  if (pestana === 'fideicomiso') return panelFideicomiso(panel);
  if (pestana === 'recibos') return panelRecibos(panel);
  if (pestana === 'omega') return panelOmega(panel);
  if (pestana === 'nominas') return panelNominas(panel);
  if (pestana === 'datos') return panelDatosPersonal(panel);
  if (pestana === 'reportes') return panelReportes(panel);
  if (pestana === 'empleados') return panelEmpleados(panel);
  if (pestana === 'constancias') return panelConstancias(panel);
  if (pestana === 'vacaciones') return panelVacaciones(panel);
  if (pestana === 'miequipo') return vistaCuenta(panel, '', 'equipo');
  if (pestana === 'micuenta') { const sec = seccionMiCuenta; seccionMiCuenta = 'inicio'; return vistaCuenta(panel, sesion.leer().tokenTrabajador, sec); }
  return panelVacaciones(panel);
}

const tarjetaAnticipo = (a, acciones = '') => `
  <div class="item">
    <div class="item-cab"><div><b>${esc(a.nombre)}</b><p class="suave">${esc(a.clave)} · ${esc(a.empresa)}</p></div>${chip(a.estado)}</div>
    <div class="fila"><b>${bs(a.monto)}</b><span class="suave">${esc(a.motivo)}${a.ventanaEtiqueta ? ` · ${esc(a.ventanaEtiqueta)}` : ''} · ${fechaHora(a.creada)}</span></div>
    ${a.detalle ? `<p class="suave">“${esc(a.detalle)}”</p>` : ''}${acciones}
  </div>`;

function descargar(nombre, texto) {
  const url = URL.createObjectURL(new Blob(['﻿' + texto], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- RRHH: Fideicomiso (Aportes · Anticipos · Cancelaciones) ---------- */

let subFide = 'aportes';
const SUBMODULOS = [['aportes', 'Aportes'], ['anticipos', 'Anticipos'], ['cancelaciones', 'Cancelaciones']];

function panelFideicomiso(panel) {
  panel.innerHTML = `<div class="submodulos" role="tablist">${SUBMODULOS.map(([k, t]) => `<button class="submodulo" role="tab" data-sub="${k}" aria-selected="${k === subFide}">${t}</button>`).join('')}</div><div id="sub"></div>`;
  panel.querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => { subFide = b.dataset.sub; panelFideicomiso(panel); }));
  const sub = panel.querySelector('#sub');
  if (subFide === 'anticipos') return panelAnticipos(sub);
  if (subFide === 'cancelaciones') return panelCancelaciones(sub);
  return panelAportes(sub);
}

/* ---- Aportes trimestrales ---- */

const ESTADO_APORTE = { '': ['Sin aporte', 'neutro'], ABIERTO: ['Reabierto', 'espera'], CERRADO: ['Cerrado', 'austral'], ACREDITADO: ['Acreditado por el banco', 'ok'] };
// Por defecto, el trimestre que acaba de terminar (en enero: el 4.º del año anterior)
const periodoAporte = (() => { const h = new Date(), q = Math.ceil((h.getMonth() + 1) / 3); return q === 1 ? { anio: h.getFullYear() - 1, trimestre: 4, empresa: 'PCA' } : { anio: h.getFullYear(), trimestre: q - 1, empresa: 'PCA' }; })();
let borradorAporte = null;   // { filas, forzados, vista } mientras se revisa la vista previa

/** Lee el Excel del aporte: columnas «nombre» y «monto» (por título o, si no hay, las dos primeras). */
async function leerExcelAporte(archivo) {
  const XLSX = await cargarXlsx();
  const libro = await leerLibro(archivo);
  const m = XLSX.utils.sheet_to_json(libro.Sheets[libro.SheetNames[0]], { header: 1, raw: true, defval: '' });
  const norm = (x) => window.Empleados.normalizarNombre(x);
  let fila0 = m.findIndex((r) => r.some((c) => /NOMBRE|EMPLEADO|TRABAJADOR/.test(norm(c))) && r.some((c) => /MONTO|TOTAL|DEVENGADO|GANADO|SALARIO/.test(norm(c))));
  let iN = 0, iM = 1;
  if (fila0 !== -1) { iN = m[fila0].findIndex((c) => /NOMBRE|EMPLEADO|TRABAJADOR/.test(norm(c))); iM = m[fila0].findIndex((c) => /MONTO|TOTAL|DEVENGADO|GANADO|SALARIO/.test(norm(c))); }
  return m.slice(fila0 + 1).map((r) => ({ nombre: String(r[iN] ?? '').trim(), monto: typeof r[iM] === 'number' ? r[iM] : leerMonto(r[iM]) }))
    .filter((f) => f.nombre && !/^TOTAL/i.test(f.nombre) && Number.isFinite(f.monto));
}

async function panelAportes(panel) {
  const P = periodoAporte;
  panel.innerHTML = `<section class="tarjeta">
      <div class="fila">
        <label class="grow">Año <input id="ap-anio" type="number" min="2020" max="2100" value="${P.anio}"></label>
        <label class="grow">Trimestre <select id="ap-trim">${[1, 2, 3, 4].map((q) => `<option value="${q}" ${q === P.trimestre ? 'selected' : ''}>${['', '1.er', '2.º', '3.er', '4.º'][q]} trimestre</option>`).join('')}</select></label>
        <label class="grow">Empresa <select id="ap-emp"><option value="PCA">Prosein (PCA)</option><option value="AIV" ${P.empresa === 'AIV' ? 'selected' : ''}>Austral (AIV)</option></select></label>
      </div></section><div id="ap-cuerpo">${esqueleto(2)}</div>`;
  const cambiar = () => { P.anio = Number(panel.querySelector('#ap-anio').value); P.trimestre = Number(panel.querySelector('#ap-trim').value); P.empresa = panel.querySelector('#ap-emp').value; borradorAporte = null; panelAportes(panel); };
  ['#ap-anio', '#ap-trim', '#ap-emp'].forEach((q) => panel.querySelector(q).addEventListener('change', cambiar));
  const cuerpo = panel.querySelector('#ap-cuerpo');
  if (borradorAporte && borradorAporte.clavePeriodo === JSON.stringify(P)) return pintarVistaAporte(cuerpo, panel);
  const r = await obtener('estadoAporte', { ...P });
  if (!r.ok) { cuerpo.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
  const d = r.data, [et, tono] = ESTADO_APORTE[d.estado] || ESTADO_APORTE[''];
  const etiqueta = `${['', '1.er', '2.º', '3.er', '4.º'][P.trimestre]} trimestre de ${P.anio} · ${P.empresa}`;
  const cerrado = d.estado === 'CERRADO' || d.estado === 'ACREDITADO';
  cuerpo.innerHTML = `<div class="dos-col der-angosta"><div class="col">
    <section class="tarjeta">
      <div class="item-cab"><div><h2>Aporte del ${etiqueta}</h2>${d.actualizado ? `<p class="suave">Actualizado el ${fechaHora(d.actualizado)}</p>` : ''}</div><span class="chip chip-${tono}">${et}</span></div>
      ${cerrado ? `<div class="cifras"><div class="cifra"><b>${d.totales.personas}</b><span>Personas</span></div><div class="cifra"><b>${bs(d.totales.total)}</b><span>Total del aporte</span></div><div class="cifra"><b>${d.totales.nuevos}</b><span>Nuevos ingresos</span></div></div>
        <div class="fila"><button class="btn" data-arch="NOMINA">Descargar NOMINA APORTES</button><button class="btn btn-sec" data-arch="NUEVOS" ${d.totales.nuevos ? '' : 'disabled'}>Descargar nuevos ingresos</button></div>
        ${d.estado === 'CERRADO' ? `<p class="suave">Cuando el banco procese el aporte, márcalo como acreditado: desde ese momento cada colaborador lo verá en su estado de cuenta.</p>
        <div class="fila"><button class="btn btn-sec" id="ap-acreditar">Marcar acreditado por el banco</button><button class="btn btn-sec" id="ap-reabrir">Reabrir y reemplazar</button></div>` : ''}`
      : `<p class="suave">Sube el Excel del trimestre con dos columnas: <b>nombre</b> del empleado y <b>monto</b> ganado en el trimestre. Verás el cálculo de cada persona antes de cerrarlo.${d.primeraCarga ? ' Es el primer aporte de esta empresa en el sistema: solo se marcarán como nuevos quienes ingresaron en el trimestre.' : ''}</p>
        <label>Excel del trimestre <input type="file" id="ap-arch" accept=".xlsx,.xls,.csv"></label><div class="error-msg" id="ap-err" hidden></div>`}
    </section>
    </div><div class="col">
    <section class="tarjeta"><h2>Cómo se calcula</h2>
      <p class="suave">Salario diario = monto ÷ (30 × meses) · Alícuota de utilidades = diario × 120 ÷ 360 · Alícuota de vacaciones = diario × días de vacaciones ÷ 360 · Días = 5 por mes + adicionales (en el trimestre del aniversario: 2 × (años − 1), hasta 30).</p>
      <p class="suave">Total = (diario + alícuotas) × (días de antigüedad + adicionales). Los parámetros (año base, días mínimos del mes, días de utilidades) están en la hoja PARAMETROS.</p>
    </section></div></div>
    ${cerrado && d.lineas.length ? `<section class="tarjeta"><h2>Detalle por empleado (${d.lineas.length})</h2>${tablaAporte(d.lineas.slice().sort((a, b) => (a.nombre < b.nombre ? -1 : 1)), false)}<p class="suave">* Días adicionales forzados a mano.</p></section>` : ''}`;

  cuerpo.querySelectorAll('[data-arch]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const x = await llamar('archivoAporte', { ...P, tipo: b.dataset.arch });
    if (!x.ok) return toast(x.message);
    descargar(`${b.dataset.arch === 'NUEVOS' ? 'NUEVOS_INGRESOS' : 'NOMINA_APORTES'}_${P.empresa}_${P.anio}_T${P.trimestre}.csv`, x.data.csv);
  })));
  cuerpo.querySelector('#ap-acreditar')?.addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
    if (!confirm('¿El banco ya procesó este aporte? Los colaboradores lo verán en su estado de cuenta y ya no se podrá cambiar.')) return;
    const x = await llamar('estadoCierre', { ...P, estado: 'ACREDITADO' });
    toast(x.ok ? 'Aporte acreditado.' : x.message); panelAportes(panel);
  }));
  cuerpo.querySelector('#ap-reabrir')?.addEventListener('click', () => {
    if (!confirm('¿Reabrir este aporte? Subirás un Excel nuevo y su cálculo reemplazará al actual.')) return;
    borradorAporte = { clavePeriodo: JSON.stringify(P), reemplazar: true, filas: null };
    pintarVistaAporte(cuerpo, panel);
  });
  cuerpo.querySelector('#ap-arch')?.addEventListener('change', (e) => cargarExcelAporte(e.target.files[0], cuerpo, panel, false));
}

async function cargarExcelAporte(archivo, cuerpo, panel, reemplazar) {
  if (!archivo) return;
  const err = cuerpo.querySelector('#ap-err');
  try {
    const filas = await leerExcelAporte(archivo);
    if (!filas.length) return errorEn(err, 'No encontré filas con nombre y monto en el Excel.');
    borradorAporte = { clavePeriodo: JSON.stringify(periodoAporte), reemplazar, filas, forzados: {} };
    await recalcularAporte(cuerpo, panel);
  } catch (x) { errorEn(err, x.message || 'No se pudo leer el Excel.'); }
}

async function recalcularAporte(cuerpo, panel) {
  cuerpo.innerHTML = esqueleto(2);
  const r = await llamar('prepararAporte', { ...periodoAporte, filas: borradorAporte.filas, forzados: borradorAporte.forzados });
  if (!r.ok) { borradorAporte = null; toast(r.message); return panelAportes(panel); }
  borradorAporte.vista = r.data;
  pintarVistaAporte(cuerpo, panel);
}

function tablaAporte(lineas, editable) {
  return `<div class="tabla-caja"><table class="tabla-aporte"><thead><tr><th>Empleado</th><th>Ingreso</th><th class="num">Meses</th><th class="num">Monto</th><th class="num">Diario</th><th class="num">Días</th><th class="num">Adic.</th><th class="num">Total</th></tr></thead><tbody>
    ${lineas.map((l) => `<tr><td>${esc(l.nombre)} ${l.nuevo ? '<span class="chip chip-austral">Nuevo</span>' : ''}</td><td>${esc(l.fechaIngreso || '—')}</td><td class="num">${l.meses}</td><td class="num">${bs(l.monto)}</td>
      <td class="num">${bs(l.salarioDiario)}</td><td class="num">${l.diasAntiguedad}</td>
      <td class="num">${editable ? `<input class="adic" type="number" min="0" max="30" step="1" data-forzar="${esc(l.clave)}" value="${l.diasAdicionales}" title="Días adicionales (cámbialo para forzarlo)">` : `${l.diasAdicionales}${l.adicionalesForzados ? '*' : ''}`}</td>
      <td class="num"><b>${bs(l.total)}</b></td></tr>`).join('')}</tbody></table></div>`;
}

const GRUPOS_ALERTA = [['EXCEL_SIN_EMPLEADO', 'Nombres del Excel sin empleado (no se incluyen)'], ['SIN_MONTO', 'Activos de la empresa sin monto en el Excel'],
  ['MONTO_NO_POSITIVO', 'Montos en cero o negativos'], ['SIN_FECHA_INGRESO', 'Sin fecha de ingreso'], ['SIN_MESES', 'Ingresaron después del trimestre'], ['DUPLICADA', 'Filas repetidas']];
function alertasAgrupadas(alertas) {
  return GRUPOS_ALERTA.map(([tipo, titulo]) => {
    const g = alertas.filter((a) => a.tipo === tipo);
    return g.length ? `<details class="grupo-alerta" ${g.length <= 5 ? 'open' : ''}><summary><b>${g.length}</b> ${titulo}</summary><ul class="lista-simple">${g.map((a) => `<li>${esc(a.texto)}</li>`).join('')}</ul></details>` : '';
  }).join('');
}

function pintarVistaAporte(cuerpo, panel) {
  const B = borradorAporte, P = periodoAporte;
  if (!B.filas) {          // reabriendo: falta el Excel nuevo
    cuerpo.innerHTML = `<section class="tarjeta"><h2>Reemplazar el aporte</h2><p class="suave">Sube el Excel corregido del trimestre. El cálculo nuevo reemplazará al actual (no se duplica).</p>
      <label>Excel del trimestre <input type="file" id="ap-arch" accept=".xlsx,.xls,.csv"></label><div class="error-msg" id="ap-err" hidden></div>
      <div><button class="btn btn-sec" id="ap-volver">Cancelar</button></div></section>`;
    cuerpo.querySelector('#ap-arch').addEventListener('change', (e) => cargarExcelAporte(e.target.files[0], cuerpo, panel, true));
    cuerpo.querySelector('#ap-volver').addEventListener('click', () => { borradorAporte = null; panelAportes(panel); });
    return;
  }
  const v = B.vista, t = v.totales;
  cuerpo.innerHTML = `<div class="dos-col der-angosta"><div class="col">
    <section class="tarjeta"><div class="item-cab"><h2>Vista previa · ${['', '1.er', '2.º', '3.er', '4.º'][P.trimestre]} trimestre de ${P.anio} · ${P.empresa}</h2><span class="chip chip-espera">Sin guardar</span></div>
      <div class="cifras"><div class="cifra"><b>${t.personas}</b><span>Personas</span></div><div class="cifra"><b>${bs(t.total)}</b><span>Total del aporte</span></div>
        <div class="cifra"><b>${t.nuevos}</b><span>Nuevos · ${bs(t.totalNuevos)}</span></div><div class="cifra"><b>${t.retirados}</b><span>Retirados</span></div></div>
      ${v.primeraCarga ? '<p class="aviso">Primer aporte de esta empresa en el sistema: no hay trimestre anterior para comparar. Solo son «nuevos» quienes ingresaron en el trimestre y no se detectan retirados.</p>' : ''}
      ${v.sugeridas.length ? `<div class="advertencia"><b>Confirma ${v.sugeridas.length} nombre${v.sugeridas.length === 1 ? '' : 's'} del Excel</b> que no coinciden exacto:
        <div class="lista" style="margin-top:8px">${v.sugeridas.map((x) => `<label>«${esc(x.nombre)}» (${bs(x.monto)}) <select data-resolver="${x.fila}"><option value="">Elige al empleado…</option>${x.candidatos.map((c) => `<option value="${esc(c.clave)}">${esc(c.nombre)} (${c.puntaje} %)</option>`).join('')}<option value="-">No es ninguno: no incluir</option></select></label>`).join('')}</div></div>` : ''}
      <div class="fila"><button class="btn btn-sec" id="ap-recalcular">Recalcular</button><button class="btn" id="ap-cerrar" ${v.listo ? '' : 'disabled'}>${B.reemplazar ? 'Reemplazar aporte' : 'Cerrar aporte'}</button><button class="btn btn-sec" id="ap-descartar">Descartar</button></div>
      <div class="error-msg" id="ap-err" hidden></div>
    </section>
    </div><div class="col">
    ${v.alertas.length ? `<section class="tarjeta"><h2>Alertas</h2>${alertasAgrupadas(v.alertas)}</section>` : '<section class="tarjeta"><h2>Alertas</h2><p class="vacio">Sin alertas.</p></section>'}
    ${v.retirados.length ? `<section class="tarjeta"><h2>Retirados (${v.retirados.length})</h2><p class="suave">Estaban en el aporte anterior y ya no están activos. Registra su cancelación en «Cancelaciones».</p>
      <ul class="lista-simple">${v.retirados.map((x) => `<li>${esc(x.nombre || x.clave)}${x.fechaIngreso ? ` · ingreso ${esc(x.fechaIngreso)}` : ''}</li>`).join('')}</ul></section>` : ''}
    </div></div>
    <section class="tarjeta"><h2>Detalle por empleado (${v.lineas.length})</h2><p class="suave">Puedes forzar los días adicionales de una persona; luego toca «Recalcular».</p>${tablaAporte(v.lineas, true)}</section>`;
  const leer = () => {
    cuerpo.querySelectorAll('[data-resolver]').forEach((s) => { if (s.value) { const f = B.filas[Number(s.dataset.resolver)]; if (s.value === '-') f.excluir = true; else f.clave = s.value; } });
    B.filas = B.filas.filter((f) => !f.excluir);
    cuerpo.querySelectorAll('[data-forzar]').forEach((i) => { const l = v.lineas.find((x) => x.clave === i.dataset.forzar); if (Number(i.value) !== l.diasAdicionales || l.adicionalesForzados) B.forzados[i.dataset.forzar] = Number(i.value); });
  };
  cuerpo.querySelector('#ap-recalcular').addEventListener('click', () => { leer(); recalcularAporte(cuerpo, panel); });
  cuerpo.querySelector('#ap-descartar').addEventListener('click', () => { borradorAporte = null; panelAportes(panel); });
  cuerpo.querySelectorAll('[data-resolver]').forEach((s) => s.addEventListener('change', () => { leer(); recalcularAporte(cuerpo, panel); }));
  cuerpo.querySelector('#ap-cerrar').addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
    leer();
    if (!confirm(`¿${B.reemplazar ? 'Reemplazar' : 'Cerrar'} el aporte de ${P.empresa} por ${bs(t.total)} (${t.personas} personas)?`)) return;
    const x = await llamar('cerrarAporte', { ...P, filas: B.filas, forzados: B.forzados, reemplazar: !!B.reemplazar });
    if (!x.ok) return errorEn(cuerpo.querySelector('#ap-err'), x.message);
    borradorAporte = null; toast('Aporte cerrado. Ya puedes descargar los archivos del banco.'); panelAportes(panel);
  }));
}

/* ---- Cancelaciones (empleados retirados) ---- */

const ESTADO_CANC = { PENDIENTE: ['Por enviar', 'espera'], EN_ARCHIVO: ['En el banco', 'austral'], PROCESADA: ['Procesada', 'ok'], ANULADA: ['Anulada', 'neutro'] };

async function panelCancelaciones(panel) {
  panel.innerHTML = esqueleto(2);
  const [rc, rl] = await Promise.all([obtener('candidatosCancelacion'), obtener('listarCancelaciones')]);
  if (!rc.ok || !rl.ok) { toast((rc.ok ? rl : rc).message); return; }
  const cand = rc.data, lista = rl.data;
  const por = (e) => lista.filter((c) => c.estado === e);
  const pend = por('PENDIENTE'), enBanco = por('EN_ARCHIVO');
  const item = (c, acciones = '') => `<div class="item"><div class="item-cab"><div><b>${esc(c.nombre)}</b><p class="suave">${esc(c.clave)} · ${esc(c.empresa)} · ingreso ${esc(c.fechaIngreso || '—')}${c.fechaEgreso ? ` · egreso ${esc(c.fechaEgreso)}` : ''}</p></div>${c.estado ? `<span class="chip chip-${ESTADO_CANC[c.estado][1]}">${ESTADO_CANC[c.estado][0]}</span>` : ''}</div>
    ${c.monto !== undefined && c.monto !== '' ? `<p class="suave">Monto a cancelar: <b>${bs(c.monto)}</b></p>` : c.totalAportado != null ? `<p class="suave">Total aportado en el sistema: ${bs(c.totalAportado)}</p>` : ''}${acciones}</div>`;
  panel.innerHTML = `<div class="dos-col"><div class="col">
    <section class="tarjeta"><h2>Retirados por cancelar (${cand.length})</h2>
      <p class="suave">Empleados inactivos que tienen aportes en el sistema. Registra su fecha de egreso y, si lo defines, el monto a cancelar.</p>
      ${cand.length ? `<div class="lista">${cand.map((c) => item(c, `<div><button class="btn btn-chico" data-registrar-canc="${esc(c.clave)}">Registrar cancelación</button></div>`)).join('')}</div>` : '<p class="vacio">No hay retirados pendientes.</p>'}
    </section></div><div class="col">
    <section class="tarjeta"><h2>1 · Por enviar al banco (${pend.length})</h2>
      <div class="fila">${['PCA', 'AIV'].map((e) => { const n = pend.filter((c) => c.empresa === e).length; return `<button class="btn" data-arch-canc="${e}" ${n ? '' : 'disabled'}>Descargar archivo ${e} (${n})</button>`; }).join('')}</div>
      <p class="suave">Columnas: cédula, nombre, fecha de ingreso, fecha de egreso y monto a cancelar.</p>
      ${pend.length ? `<div class="lista">${pend.map((c) => item(c, `<div><button class="btn btn-sec btn-chico" data-anular-canc="${esc(c.id)}">Anular</button></div>`)).join('')}</div>` : ''}
    </section>
    <section class="tarjeta"><h2>2 · En el banco (${enBanco.length})</h2>
      ${enBanco.length ? `<div class="lista">${enBanco.map((c) => item(c)).join('')}</div><div><button class="btn" id="canc-procesadas">Marcar como procesadas</button></div>` : '<p class="vacio">Nada en el banco.</p>'}
    </section>
    ${por('PROCESADA').length ? `<section class="tarjeta"><h2>Procesadas (${por('PROCESADA').length})</h2><div class="lista">${por('PROCESADA').slice(0, 20).map((c) => item(c)).join('')}</div></section>` : ''}
    </div></div>`;
  panel.querySelectorAll('[data-registrar-canc]').forEach((b) => b.addEventListener('click', () => {
    const c = cand.find((x) => x.clave === b.dataset.registrarCanc);
    dlg.innerHTML = `<form id="fcan" novalidate><h2>Cancelación de ${esc(c.nombre)}</h2>
      <p class="suave">${esc(c.empresa)} · ingreso ${esc(c.fechaIngreso || '—')} · aportado en el sistema ${bs(c.totalAportado)}</p>
      <label>Fecha de egreso <input type="date" name="egreso" required></label>
      <label>Monto a cancelar (opcional) <input name="monto" inputmode="decimal" placeholder="0,00"></label>
      <div class="error-msg" id="err" hidden></div>
      <div class="fila"><button class="btn grow" type="submit">Registrar</button><button class="btn btn-sec" type="button" id="no">Cerrar</button></div></form>`;
    const f = dlg.querySelector('#fcan');
    dlg.querySelector('#no').addEventListener('click', () => dlg.close());
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      await conBoton(f.querySelector('button[type=submit]'), async () => {
        const monto = f.monto.value.trim() ? leerMonto(f.monto.value) : '';
        const x = await llamar('registrarCancelacion', { clave: c.clave, fechaEgreso: f.egreso.value, monto });
        if (!x.ok) return errorEn(dlg.querySelector('#err'), x.message);
        dlg.close(); toast('Cancelación registrada.'); panelCancelaciones(panel);
      });
    });
    dlg.showModal();
  }));
  panel.querySelectorAll('[data-arch-canc]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const x = await llamar('archivoCancelaciones', { empresa: b.dataset.archCanc });
    if (!x.ok) return toast(x.message);
    descargar(`CANCELACIONES_${b.dataset.archCanc}_${new Date().toISOString().slice(0, 10)}.csv`, x.data.csv);
    toast(`Archivo con ${x.data.cantidad} cancelaciones.`); panelCancelaciones(panel);
  })));
  panel.querySelectorAll('[data-anular-canc]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    if (!confirm('¿Anular esta cancelación?')) return;
    const x = await llamar('marcarCancelaciones', { ids: [b.dataset.anularCanc], estado: 'ANULADA' });
    toast(x.ok ? 'Anulada.' : x.message); panelCancelaciones(panel);
  })));
  panel.querySelector('#canc-procesadas')?.addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
    const x = await llamar('marcarCancelaciones', { ids: enBanco.map((c) => c.id), estado: 'PROCESADA' });
    toast(x.ok ? `${x.data.cambiados} procesadas.` : x.message); panelCancelaciones(panel);
  }));
}

const TRIMESTRES = [['T1', '1.er trimestre'], ['T2', '2.º trimestre'], ['T3', '3.er trimestre'], ['T4', '4.º trimestre']];
const ESTADO_APERTURA = { ABIERTA: ['Abierta', 'ok'], PROXIMA: ['Programada', 'austral'], CERRADA: ['Cerrada', 'neutro'] };
const csvCampo = (v) => { const t = String(v ?? ''); return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

/** Anticipos: RRHH abre la solicitud (fechas), descarga el archivo del banco y reporta los rechazos; el resto, pagadas. */
async function panelAnticipos(panel) {
  panel.innerHTML = esqueleto(3);
  const [ra, rp, rap, ren, rre] = await Promise.all([obtener('listarAperturas'), obtener('bandejaAnticipos', { estado: 'PENDIENTE' }),
    obtener('bandejaAnticipos', { estado: 'APROBADA' }), obtener('bandejaAnticipos', { estado: 'EN_ARCHIVO' }), obtener('bandejaAnticipos', { estado: 'RECHAZADA' })]);
  const falla = [ra, rp, rap, ren, rre].find((x) => !x.ok);
  if (falla) { toast(falla.message); return arrancar(); }
  const aperturas = ra.data, recibidas = rp.data.concat(rap.data), enBanco = ren.data;
  const rechazadas = rre.data.sort((a, b) => b.creada - a.creada);
  const cuenta = (e) => recibidas.filter((a) => a.empresa === e).length;
  const anio = new Date().getFullYear();

  panel.innerHTML = `<div class="dos-col der-angosta"><div class="col">
    <section class="tarjeta">
      <h2>Abrir la solicitud de anticipos</h2>
      <p class="suave">Los colaboradores solo pueden solicitar entre la fecha de inicio y la fecha final, una vez por apertura.</p>
      <form id="fap" class="form-vac" novalidate><input type="hidden" name="id">
        <div class="fila"><label class="grow">Trimestre <select name="trim">${TRIMESTRES.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
          <label class="grow">Año <input name="anio" type="number" min="2020" max="2100" value="${anio}"></label></div>
        <div class="fila"><label class="grow">Fecha de inicio <input name="inicio" type="date"></label><label class="grow">Fecha final <input name="fin" type="date"></label></div>
        <div class="error-msg" id="err-ap" hidden></div>
        <div class="fila"><button class="btn" type="submit" id="btn-ap">Abrir solicitudes</button><button class="btn btn-sec" type="button" id="ap-cancelar" hidden>Cancelar cambio</button></div>
      </form>
      ${aperturas.length ? `<div class="lista">${aperturas.map((c) => { const [t, tono] = ESTADO_APERTURA[c.estado]; return `<div class="item">
        <div class="item-cab"><div><b>${esc(c.etiqueta)}</b><p class="suave">Del ${V().corta(c.inicio)} al ${V().corta(c.fin)} · ${c.solicitudes} solicitud${c.solicitudes === 1 ? '' : 'es'}</p></div><span class="chip chip-${tono}">${t}</span></div>
        <div class="fila"><button class="btn btn-sec btn-chico" data-ap-editar="${esc(c.id)}">Cambiar fechas</button>${c.solicitudes ? '' : `<button class="btn btn-sec btn-chico" data-ap-borrar="${esc(c.id)}">Eliminar</button>`}</div></div>`; }).join('')}</div>` : '<p class="vacio">Todavía no has abierto ninguna solicitud.</p>'}
    </section>
    <section class="tarjeta"><h2>1 · Solicitudes recibidas (${recibidas.length})</h2>
      <p class="suave">Descarga el archivo del banco de cada empresa (TIPO T = 5). Al descargarlo, sus solicitudes pasan a «Enviada al banco».</p>
      <div class="fila">${['PCA', 'AIV'].map((e) => `<button class="btn" data-gen="${e}" ${cuenta(e) ? '' : 'disabled'}>Descargar archivo ${e} (${cuenta(e)})</button>`).join('')}</div>
      ${recibidas.length ? `<div class="lista">${recibidas.map((a) => tarjetaAnticipo(a)).join('')}</div>` : '<p class="vacio">No hay solicitudes por enviar al banco.</p>'}
    </section>
    <section class="tarjeta"><h2>2 · Respuesta del banco (${enBanco.length})</h2>
      <p class="suave">Reporta las que el banco <b>rechazó</b> (por ejemplo, el monto superaba el disponible) y luego marca <b>las demás como pagadas</b>.</p>
      ${enBanco.length ? `<div class="fila">${['PCA', 'AIV'].filter((e) => enBanco.some((a) => a.empresa === e)).map((e) => `<button class="btn btn-sec btn-chico" data-gen-otra="${e}">Descargar de nuevo el archivo ${e} (${enBanco.filter((a) => a.empresa === e).length})</button>`).join('')}</div>
      <div class="lista">${enBanco.map((a) => tarjetaAnticipo(a, `<div><button class="btn btn-sec btn-chico" data-rech-banco="${esc(a.id)}">Rechazada por el banco</button></div>`)).join('')}</div>
      <div><button class="btn" id="pagar">Marcar las ${enBanco.length} como pagadas</button></div>` : '<p class="vacio">No hay anticipos esperando respuesta del banco.</p>'}
    </section>
    </div><div class="col">
    <section class="tarjeta"><h2>Rechazadas por el banco (${rechazadas.length})</h2>
      <p class="suave">El colaborador ve el motivo y puede volver a solicitar en la próxima apertura.</p>
      ${rechazadas.length ? `<div><button class="btn btn-sec btn-chico" id="reporte-rech">Descargar reporte (CSV)</button></div>
      <div class="lista">${rechazadas.slice(0, 30).map((a) => tarjetaAnticipo(a, a.motivoRechazo ? `<p class="suave">Motivo: ${esc(a.motivoRechazo)}</p>` : '')).join('')}</div>` : '<p class="vacio">Sin rechazos.</p>'}
    </section></div></div>`;

  // aperturas: abrir, cambiar fechas, eliminar
  const f = panel.querySelector('#fap'), errAp = panel.querySelector('#err-ap');
  const limpiar = () => { f.reset(); f.id.value = ''; f.anio.value = anio; panel.querySelector('#btn-ap').textContent = 'Abrir solicitudes'; panel.querySelector('#ap-cancelar').hidden = true; };
  panel.querySelector('#ap-cancelar').addEventListener('click', limpiar);
  panel.querySelectorAll('[data-ap-editar]').forEach((b) => b.addEventListener('click', () => {
    const c = aperturas.find((x) => x.id === b.dataset.apEditar);
    f.id.value = c.id; f.trim.value = c.clave.slice(5); f.anio.value = c.clave.slice(0, 4); f.inicio.value = c.inicio; f.fin.value = c.fin;
    panel.querySelector('#btn-ap').textContent = 'Guardar fechas'; panel.querySelector('#ap-cancelar').hidden = false; f.inicio.focus();
  }));
  panel.querySelectorAll('[data-ap-borrar]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    if (!confirm('¿Eliminar esta apertura?')) return;
    const x = await llamar('eliminarApertura', { id: b.dataset.apBorrar });
    toast(x.ok ? 'Apertura eliminada.' : x.message); panelAnticipos(panel);
  })));
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); errorEn(errAp, '');
    await conBoton(panel.querySelector('#btn-ap'), async () => {
      const x = await llamar('guardarApertura', { id: f.id.value, clave: `${f.anio.value}-${f.trim.value}`, inicio: f.inicio.value, fin: f.fin.value });
      if (!x.ok) return errorEn(errAp, x.message);
      toast(`${x.data.etiqueta}: solicitudes del ${V().corta(x.data.inicio)} al ${V().corta(x.data.fin)}.`); panelAnticipos(panel);
    });
  });

  // archivo del banco, rechazos y pagadas
  panel.querySelectorAll('[data-gen]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const r = await llamar('archivoAnticipos', { empresa: b.dataset.gen });
    if (!r.ok) return toast(r.message);
    descargar(`ANTICIPOS_${b.dataset.gen}_${new Date().toISOString().slice(0, 10)}.csv`, r.data.csv);
    toast(`Archivo con ${r.data.cantidad} anticipos. Pasan a «Enviada al banco».`); panelAnticipos(panel);
  })));
  panel.querySelectorAll('[data-gen-otra]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const r = await llamar('archivoAnticipos', { empresa: b.dataset.genOtra, repetir: true });
    if (!r.ok) return toast(r.message);
    descargar(`ANTICIPOS_${b.dataset.genOtra}_${new Date().toISOString().slice(0, 10)}.csv`, r.data.csv);
    toast(`Archivo descargado de nuevo: ${r.data.cantidad} anticipos (siguen en «Enviada al banco»).`);
  })));
  panel.querySelectorAll('[data-rech-banco]').forEach((b) => b.addEventListener('click', () => pedirMotivo('Rechazada por el banco', async (motivo) => {
    const r = await llamar('rechazarAnticipoBanco', { id: b.dataset.rechBanco, motivo });
    if (r.ok) { toast('Rechazo reportado.'); panelAnticipos(panel); }
    return r;
  })));
  panel.querySelector('#pagar')?.addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
    if (!confirm(`¿Marcar ${enBanco.length} anticipos como pagados? Hazlo después de reportar los rechazos del banco.`)) return;
    const r = await llamar('pagarAnticipos', { ids: enBanco.map((a) => a.id) });
    toast(r.ok ? `${r.data.cambiados} anticipos pagados.` : r.message); panelAnticipos(panel);
  }));
  panel.querySelector('#reporte-rech')?.addEventListener('click', () => {
    const filas = [['Cédula', 'Nombre', 'Empresa', 'Trimestre', 'Monto', 'Motivo del rechazo', 'Fecha de la solicitud']]
      .concat(rechazadas.map((a) => [a.clave, a.nombre, a.empresa, a.ventanaEtiqueta, a.monto.toFixed(2), a.motivoRechazo, fechaHora(a.creada)]));
    descargar(`RECHAZOS_ANTICIPOS_${new Date().toISOString().slice(0, 10)}.csv`, filas.map((f) => f.map(csvCampo).join(';')).join('\r\n'));
  });
}

/* ---------- RRHH: vacaciones ---------- */

const ESTADOS_VAC_RRHH = { PENDIENTE_JEFE: ['Con el jefe', 'espera'], APROBADA_JEFE: ['Por registrar', 'austral'], REGISTRADA: ['Registrada', 'ok'], RECHAZADA: ['Rechazada', 'error'], CANCELADA: ['Cancelada', 'neutro'] };
let estadoVacRRHH = 'APROBADA_JEFE';

async function panelVacSolicitudes(panel) {
  panel.innerHTML = esqueleto(2);
  const r = await obtener('bandejaVacaciones', { estado: estadoVacRRHH });
  if (!r.ok) { toast(r.message); return arrancar(); }
  const { solicitudes, sinJefe, conCierre } = r.data;
  panel.innerHTML = `<div class="dos-col der-angosta"><div class="col">
    ${sinJefe ? `<section class="tarjeta"><p class="error-msg"><b>${sinJefe} empleado${sinJefe === 1 ? '' : 's'} activo${sinJefe === 1 ? '' : 's'} sin jefe directo.</b> No pueden solicitar vacaciones hasta que se lo asignes.</p>
      <div><button class="btn btn-sec btn-chico" id="ver-sin-jefe">Asignar jefes</button></div></section>` : ''}
    <section class="tarjeta">
      <div class="item-cab"><h2>Solicitudes de vacaciones</h2>
        <label>Mostrar <select id="estado-vac">${Object.entries(ESTADOS_VAC_RRHH).map(([k, [t]]) => `<option value="${k}" ${k === estadoVacRRHH ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      ${solicitudes.length ? `<div class="lista">${solicitudes.map((x) => {
        const pago = detallePago(x);
        return `<div class="item">
          <div class="item-cab"><div><b>${esc(x.nombre || x.clave)}</b><p class="suave">${esc(x.clave)} · jefe: ${esc(x.jefeNombre || '—')}</p></div>${chipVac(x.estado, ESTADOS_VAC_RRHH)}</div>
          <p>${esc(resumenFechas(x))}${chipPlanificada(x)}${chipAnticipada(x)}</p>
          <p class="suave"><b>${esc(x.condicion)}</b>${pago ? ` — ${esc(pago)}` : ''} · ${x.imputacion.map((i) => `${i.dias} del ${i.periodo}${i.anticipado ? ' (anticipados)' : ''}`).join(', ')}</p>
          ${x.nomina ? `<p class="suave">Nómina: ${esc(x.nomina)}</p>` : ''}${x.motivoRechazo ? `<p class="suave">Motivo: ${esc(x.motivoRechazo)}</p>` : ''}
          ${['APROBADA_JEFE', 'REGISTRADA'].includes(x.estado) && x.numeroConstancia ? `<div><button class="btn btn-azul btn-chico" data-pdf-vac="${esc(x.id)}">Constancia de aprobación</button></div>` : ''}
          ${x.estado === 'APROBADA_JEFE' ? `
            ${pago ? `<label>Código de nómina del pago <input placeholder="Ej. NV-80" data-nomina="${esc(x.id)}" autocomplete="off"></label>` : ''}
            <div class="fila"><button class="btn btn-chico" data-registrar="${esc(x.id)}">Registrar</button><button class="btn btn-sec btn-chico" data-rechazar-vac="${esc(x.id)}">Rechazar</button></div>` : ''}
        </div>`; }).join('')}</div>` : '<p class="vacio">No hay solicitudes en este estado.</p>'}
    </section>
    </div><div class="col">
    <section class="tarjeta">
      <h2>Importar el cierre de vacaciones</h2>
      <p class="suave">Sube tu Excel «Solicitud Digital de Disfrute de Vacaciones» (hoja CIERRE DE VACACIONES). Reemplaza los saldos por período de cada persona; los ingresos nuevos sin cierre usan la regla de la ley (15 + 1 por año, hasta 30). ${conCierre ? `Hoy hay saldos de <b>${conCierre}</b> personas.` : '<b>Todavía no se ha importado.</b>'}</p>
      <label>Archivo <input type="file" id="arch-vac" accept=".xlsx,.xls"></label>
      <div class="error-msg" id="err-vac" hidden></div>
      <div id="previa-cierre"></div>
    </section></div></div>`;

  panel.querySelector('#estado-vac').addEventListener('change', (e) => { estadoVacRRHH = e.target.value; panelVacSolicitudes(panel); });
  activarPdfVac(panel, solicitudes);
  panel.querySelector('#ver-sin-jefe')?.addEventListener('click', () => { abrirSinJefe = true; pestana = 'empleados'; vistaRRHH(); });
  panel.querySelectorAll('[data-registrar]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const nomina = panel.querySelector(`[data-nomina="${b.dataset.registrar}"]`)?.value || '';
    const x = await llamar('registrarVacaciones', { id: b.dataset.registrar, nomina });
    toast(x.ok ? 'Registrada.' : x.message); panelVacSolicitudes(panel);
  })));
  panel.querySelectorAll('[data-rechazar-vac]').forEach((b) => b.addEventListener('click', () => pedirMotivo('Rechazar vacaciones', async (motivo) => {
    const x = await llamar('rechazarVacacionesRRHH', { id: b.dataset.rechazarVac, motivo });
    if (x.ok) { toast('Rechazada.'); panelVacSolicitudes(panel); }
    return x;
  })));

  const err = panel.querySelector('#err-vac'), previa = panel.querySelector('#previa-cierre');
  panel.querySelector('#arch-vac').addEventListener('change', async (e) => {
    errorEn(err, ''); previa.innerHTML = '';
    const archivo = e.target.files[0]; if (!archivo) return;
    try {
      const XLSX = await cargarXlsx();
      const libro = XLSX.read(await archivo.arrayBuffer(), { type: 'array' });
      const nombre = libro.SheetNames.find((n) => /CIERRE/i.test(n)) || libro.SheetNames[0];
      const matriz = XLSX.utils.sheet_to_json(libro.Sheets[nombre], { header: 1, raw: true, defval: '' });
      const m = window.Vacaciones.mapearCierre(matriz);
      previa.innerHTML = `<div class="aviso">Hoja «${esc(nombre)}»: <b>${m.personas.length}</b> personas, períodos ${m.periodos.map(esc).join(', ')}.</div>
        <div><button class="btn" id="importar-cierre">Importar saldos</button></div>`;
      previa.querySelector('#importar-cierre').addEventListener('click', (ev) => conBoton(ev.currentTarget, async () => {
        const x = await llamar('importarCierreVacaciones', { personas: m.personas });
        if (!x.ok) return errorEn(err, x.message);
        const y = x.data;
        previa.innerHTML = `<div class="aviso">Importadas <b>${y.personas}</b> personas (${y.periodos} períodos). ${y.noActivos} no están activas (egresos: se ignoran). ${y.activosSinCierre} empleados activos sin cierre usarán la regla de la ley.${y.porNombre ? ` Sin cédula en el cierre, reconocidas por su nombre: ${y.porNombre.map(esc).join(', ')}.` : ''}</div>
          ${y.sinIdentificar ? `<div class="error-msg">Filas sin cédula que no se pudieron identificar: ${y.sinIdentificar.map(esc).join(', ')}. Agrégales la cédula en el Excel o crea al empleado (fuera de nómina) con el mismo nombre.</div>` : ''}`;
        toast('Cierre de vacaciones importado.');
      }));
    } catch (x) { errorEn(err, x.message || 'No se pudo leer el archivo.'); }
  });
}

/* ---------- RRHH: Vacaciones (Solicitudes · Días pendientes · Planificación) ---------- */

let subVac = 'solicitudes';
const SUB_VAC = [['solicitudes', 'Solicitudes'], ['pendientes', 'Días pendientes'], ['planificacion', 'Planificación']];

function panelVacaciones(panel) {
  panel.innerHTML = `<div class="submodulos" role="tablist">${SUB_VAC.map(([k, t]) => `<button class="submodulo" role="tab" data-sub="${k}" aria-selected="${k === subVac}">${t}</button>`).join('')}</div><div id="sub"></div>`;
  panel.querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => { subVac = b.dataset.sub; panelVacaciones(panel); }));
  const sub = panel.querySelector('#sub');
  if (subVac === 'pendientes') return panelSaldosVac(sub);
  if (subVac === 'planificacion') return panelPlanVac(sub);
  return panelVacSolicitudes(sub);
}

/** Filtros por empresa, departamento y localidad (y búsqueda) sobre filas que traen esos campos. */
let filtrosVac = { empresa: '', departamento: '', localidad: '', buscar: '' };
function filtrosHtml(filas) {
  const unicos = (k) => [...new Set(filas.map((f) => f[k]))].sort();
  const sel = (k, t, valores, nombre = (v) => v) => `<label>${t} <select data-filtro="${k}"><option value="">Todas</option>${valores.map((v) => `<option value="${esc(v)}"${filtrosVac[k] === v ? ' selected' : ''}>${esc(nombre(v))}</option>`).join('')}</select></label>`;
  return `<div class="filtros">
    ${sel('empresa', 'Empresa', unicos('empresa'), (v) => ({ PCA: 'Prosein', AIV: 'Austral' }[v] || v))}
    ${sel('departamento', 'Departamento', unicos('departamento'))}
    ${sel('localidad', 'Localidad', unicos('localidad'), capitalizar)}
    <label>Buscar <input data-filtro="buscar" value="${esc(filtrosVac.buscar)}" placeholder="Nombre o cédula" autocomplete="off"></label>
  </div>`;
}
const filtrar = (filas) => filas.filter((f) => (!filtrosVac.empresa || f.empresa === filtrosVac.empresa) && (!filtrosVac.departamento || f.departamento === filtrosVac.departamento)
  && (!filtrosVac.localidad || f.localidad === filtrosVac.localidad)
  && (!filtrosVac.buscar || window.Empleados.normalizarNombre(f.nombre + ' ' + f.clave).includes(window.Empleados.normalizarNombre(filtrosVac.buscar))));
function activarFiltros(caja, repintar) {
  caja.querySelectorAll('[data-filtro]').forEach((el) => el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => {
    filtrosVac[el.dataset.filtro] = el.value;
    if (el.tagName === 'INPUT') { clearTimeout(activarFiltros.reloj); activarFiltros.reloj = setTimeout(repintar, 250); } else repintar();
  }));
}
const nombreEmpresaVac = (k) => ({ PCA: 'Prosein', AIV: 'Austral' }[k] || k);
const tile = (valor, texto, nota = '') => `<div class="tile"><b>${valor}</b><span>${texto}</span>${nota ? `<small>${nota}</small>` : ''}</div>`;
const csvDe = (filas) => filas.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');

/* ---- Días pendientes por período ---- */

let agruparSaldos = 'departamento';
async function panelSaldosVac(sub) {
  sub.innerHTML = esqueleto(2);
  const r = await obtener('panelSaldosVacaciones');
  if (!r.ok) { sub.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
  const pintar = () => {
    const filas = filtrar(r.data.filas), periodos = r.data.periodos.filter((p) => filas.some((f) => f.porPeriodo.some((x) => x.periodo === p)));
    const total = filas.reduce((t, f) => t + f.total, 0), mas30 = filas.filter((f) => f.total > 30).length;
    const grupos = {};
    filas.forEach((f) => { const g = grupos[f[agruparSaldos]] ||= { personas: 0, dias: 0 }; g.personas++; g.dias += f.total; });
    const listaG = Object.entries(grupos).sort((a, b) => b[1].dias - a[1].dias), maxG = Math.max(1, ...listaG.map(([, g]) => g.dias));
    const nombreG = (k) => (agruparSaldos === 'empresa' ? nombreEmpresaVac(k) : agruparSaldos === 'localidad' ? capitalizar(k) : k);
    const pend = (f, p) => (f.porPeriodo.find((x) => x.periodo === p) || {}).pendientes || '';
    sub.innerHTML = `<section class="tarjeta">
      <div><h2>Días de vacaciones pendientes</h2><p class="suave">Días hábiles por disfrutar de cada colaborador activo, por período (descontadas las solicitudes en trámite). Al ${V().corta(r.data.hoy)}.</p></div>
      ${filtrosHtml(r.data.filas)}
      <div class="tiles">${tile(filas.length, 'personas')}${tile(total.toLocaleString('es-VE'), 'días pendientes')}${tile(filas.length ? (total / filas.length).toFixed(1).replace('.', ',') : '0', 'promedio por persona')}${tile(mas30, 'con más de 30 días', 'acumulan más de un período')}</div>
    </section>
    <section class="tarjeta">
      <div class="item-cab"><h2>Por ${agruparSaldos === 'empresa' ? 'empresa' : agruparSaldos}</h2>
        <label>Agrupar por <select id="agrupar">${[['departamento', 'Departamento'], ['localidad', 'Localidad'], ['empresa', 'Empresa']].map(([k, t]) => `<option value="${k}"${k === agruparSaldos ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <div class="barras-h">${listaG.map(([k, g]) => `<div class="barra-h" title="${esc(nombreG(k))}: ${g.dias} días · ${g.personas} personas">
        <span class="bh-nombre">${esc(nombreG(k))}</span><span class="bh-barra"><span style="width:${Math.round((g.dias / maxG) * 100)}%"></span></span><span class="bh-valor"><b>${g.dias}</b> días · ${g.personas} pers.</span></div>`).join('') || '<p class="vacio">Sin datos con estos filtros.</p>'}</div>
    </section>
    <section class="tarjeta">
      <div class="item-cab"><h2>Por persona y período</h2><button class="btn btn-sec btn-chico" id="csv-saldos">Descargar Excel (CSV)</button></div>
      <div class="tabla-caja"><table class="tabla-saldos"><thead><tr><th>Colaborador</th>${periodos.map((p) => `<th class="num">${esc(p)}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
        ${filas.map((f) => `<tr><td><b>${esc(f.nombre)}</b><br><span class="suave">${esc(nombreEmpresaVac(f.empresa))} · ${esc(f.departamento)} · ${esc(capitalizar(f.localidad))}${f.sinFechaIngreso ? ' · <span class="chip chip-error">sin fecha de ingreso</span>' : ''}</span></td>
          ${periodos.map((p) => `<td class="num">${pend(f, p)}</td>`).join('')}<td class="num"><b>${f.total}</b></td></tr>`).join('') || `<tr><td colspan="${periodos.length + 2}" class="vacio">Nadie con estos filtros.</td></tr>`}
      </tbody></table></div>
    </section>`;
    activarFiltros(sub, pintar);
    sub.querySelector('#agrupar').addEventListener('change', (e) => { agruparSaldos = e.target.value; pintar(); });
    sub.querySelector('#csv-saldos').addEventListener('click', () => descargar('Dias pendientes de vacaciones.csv', csvDe([
      ['Colaborador', 'Cédula', 'Empresa', 'Departamento', 'Localidad', ...periodos, 'Total'],
      ...filas.map((f) => [f.nombre, f.clave, nombreEmpresaVac(f.empresa), f.departamento, f.localidad, ...periodos.map((p) => pend(f, p)), f.total])])));
  };
  pintar();
}

/* ---- Planificación anual (RRHH) ---- */

const ESTADO_PLAN = { SIN_CARGAR: ['Sin cargar', 'neutro'], BORRADOR: ['En borrador', 'espera'], ENVIADA: ['Con el jefe', 'austral'], APROBADA: ['Aprobada', 'ok'], RECHAZADA: ['Por corregir', 'error'] };
const chipPlan = (e) => `<span class="chip chip-${(ESTADO_PLAN[e] || [e, 'neutro'])[1]}">${esc((ESTADO_PLAN[e] || [e])[0])}</span>`;
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const nombreMes = (m) => `${MESES_CORTOS[+m.slice(5, 7) - 1]} ${m.slice(2, 4)}`;
let cicloVac = '';

async function panelPlanVac(sub) {
  sub.innerHTML = esqueleto(2);
  const [rc, rp] = await Promise.all([obtener('listarPlanificacionesVac'), obtener('panelPlanificacionVac', cicloVac ? { ciclo: cicloVac } : {})]);
  if (!rc.ok || !rp.ok) { sub.innerHTML = `<p class="error-msg">${esc((rc.ok ? rp : rc).message)}</p>`; return; }
  const ciclos = rc.data, d = rp.data;
  const formCiclo = (c = {}) => `<form id="fciclo" class="form-vac" novalidate>
      <label>Nombre <input name="nombre" value="${esc(c.nombre || 'Vacaciones 2027')}" maxlength="60"></label>
      <div class="dos-campos"><label>Planificar desde <input type="date" name="desde" value="${c.desde || '2027-01-01'}"></label><label>Hasta <input type="date" name="hasta" value="${c.hasta || '2028-01-31'}"></label></div>
      <div class="dos-campos"><label>Se abre para cargar el <input type="date" name="abre" value="${c.abre || '2027-01-04'}"></label><label>Cierra el <input type="date" name="cierra" value="${c.cierra || '2027-01-31'}"></label></div>
      <div class="error-msg" id="err-ciclo" hidden></div>
      <div class="fila"><button class="btn" type="submit">${c.id ? 'Guardar cambios' : 'Abrir planificación'}</button>${c.id ? '<button class="btn btn-sec" type="button" id="cancelar-ciclo">Cancelar</button>' : ''}</div>
    </form>`;
  if (!d.ciclo) {
    sub.innerHTML = `<section class="tarjeta"><div><h2>Abrir la planificación de vacaciones</h2>
      <p class="suave">Cada colaborador carga en qué fechas tomará sus vacaciones (sus días pendientes más los que genere en el período) y su jefe directo la aprueba. Al abrirla, a todos les llega el aviso.</p></div>${formCiclo()}</section>`;
    return activarFormCiclo(sub, null);
  }
  const pintar = () => {
    const filas = filtrar(d.filas), c = d.ciclo;
    const cuenta = (e) => filas.filter((f) => f.estado === e).length;
    const suma = (k) => filas.reduce((t, f) => t + (f.cumplimiento[k] || 0), 0);
    const aLaFecha = suma('aLaFecha'), coinc = filas.reduce((t, f) => t + Math.min(f.cumplimiento.coinciden, f.cumplimiento.aLaFecha), 0);
    const meses = d.meses.map((m) => ({ m, p: filas.reduce((t, f) => t + f.cumplimiento.porMes[m].planificados, 0), r: filas.reduce((t, f) => t + f.cumplimiento.porMes[m].disfrutados, 0) }));
    const tope = Math.max(1, ...meses.map((x) => Math.max(x.p, x.r)));
    sub.innerHTML = `<section class="tarjeta">
      <div class="item-cab"><div><h2>${esc(c.nombre)}</h2><p class="suave">Planifican del ${V().corta(c.desde)} al ${V().corta(c.hasta)} · carga del ${V().corta(c.abre)} al ${V().corta(c.cierra)}</p></div>
        <div class="fila">${c.abierta ? '<span class="chip chip-ok">Abierta para cargar</span>' : '<span class="chip chip-neutro">Carga cerrada</span>'}
        ${ciclos.length > 1 ? `<select id="ciclo-sel">${ciclos.map((x) => `<option value="${x.id}"${x.id === c.id ? ' selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select>` : ''}</div></div>
      <div class="fila"><button class="btn btn-sec btn-chico" id="actualizar-plan">Actualizar</button><button class="btn btn-sec btn-chico" id="editar-ciclo">Cambiar fechas</button><button class="btn btn-sec btn-chico" id="nuevo-ciclo">Nueva planificación</button></div>
      <div id="caja-ciclo"></div>
      ${filtrosHtml(d.filas)}
      <div class="tiles">
        ${tile(`${cuenta('APROBADA')}/${filas.length}`, 'planes aprobados')}${tile(cuenta('ENVIADA'), 'con el jefe')}${tile(cuenta('SIN_CARGAR') + cuenta('BORRADOR') + cuenta('RECHAZADA'), 'sin enviar o por corregir')}
        ${tile(aLaFecha ? `${Math.round((coinc / aLaFecha) * 100)} %` : '—', 'cumplimiento a la fecha', aLaFecha ? `${coinc} de ${aLaFecha} días que tocaban` : 'aún no toca ningún día planificado')}
        ${tile(suma('fueraDePlan'), 'días fuera de lo planificado')}
      </div>
      <div><button class="btn btn-chico" id="recordar">Avisar a quienes no han enviado</button></div>
    </section>
    <section class="tarjeta">
      <div><h2>Planificado contra disfrutado, por mes</h2><p class="suave">Días hábiles. Planificado: según los planes aprobados. Disfrutado: solicitudes aprobadas por el jefe o registradas.</p></div>
      <div class="leyenda"><span><i class="lp"></i>Planificado</span><span><i class="lr"></i>Disfrutado</span></div>
      <div class="graf-mes" role="img" aria-label="Días planificados y disfrutados por mes">${meses.map((x) => `
        <div class="gm-col" tabindex="0" title="${nombreMes(x.m)}: ${x.p} planificados · ${x.r} disfrutados">
          <div class="gm-barras"><span class="gm-p" style="height:${(x.p / tope) * 100}%"></span><span class="gm-r" style="height:${(x.r / tope) * 100}%"></span></div>
          <span class="gm-mes">${nombreMes(x.m)}</span></div>`).join('')}</div>
      <details><summary>Ver en tabla</summary><div class="tabla-caja"><table><thead><tr><th>Mes</th><th class="num">Planificado</th><th class="num">Disfrutado</th></tr></thead>
        <tbody>${meses.map((x) => `<tr><td>${nombreMes(x.m)}</td><td class="num">${x.p}</td><td class="num">${x.r}</td></tr>`).join('')}</tbody></table></div></details>
    </section>
    <section class="tarjeta">
      <div class="item-cab"><h2>Por colaborador</h2><button class="btn btn-sec btn-chico" id="csv-plan">Descargar Excel (CSV)</button></div>
      <div class="tabla-caja"><table><thead><tr><th>Colaborador</th><th>Plan</th><th class="num">Planif.</th><th class="num">Disfrut.</th><th class="num">Cumpl.</th><th class="num">Fuera</th></tr></thead><tbody>
        ${filas.map((f) => { const k = f.cumplimiento; return `<tr><td><b>${esc(f.nombre)}</b><br><span class="suave">${esc(f.departamento)} · ${esc(capitalizar(f.localidad))} · jefe: ${esc(f.jefeNombre || '—')}</span></td>
          <td>${chipPlan(f.estado)}</td><td class="num">${k.planificados || '—'}</td><td class="num">${k.disfrutados}</td><td class="num">${k.porcentaje == null ? '—' : k.porcentaje + ' %'}</td><td class="num">${k.fueraDePlan || ''}</td></tr>`; }).join('')
          || '<tr><td colspan="6" class="vacio">Nadie con estos filtros.</td></tr>'}
      </tbody></table></div>
    </section>`;
    activarFiltros(sub, pintar);
    sub.querySelector('#ciclo-sel')?.addEventListener('change', (e) => { cicloVac = e.target.value; panelPlanVac(sub); });
    sub.querySelector('#actualizar-plan').addEventListener('click', () => { olvidar(); panelPlanVac(sub); });
    sub.querySelector('#editar-ciclo').addEventListener('click', () => { sub.querySelector('#caja-ciclo').innerHTML = formCiclo(c); activarFormCiclo(sub, c); });
    sub.querySelector('#nuevo-ciclo').addEventListener('click', () => { sub.querySelector('#caja-ciclo').innerHTML = formCiclo({ nombre: '', desde: '', hasta: '', abre: '', cierra: '', id: '' }); activarFormCiclo(sub, null); });
    sub.querySelector('#recordar').addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
      if (!confirm('¿Enviar un aviso a todos los que aún no han enviado su planificación?')) return;
      const x = await llamar('recordarPlanificacionVac', { ciclo: c.id });
      toast(x.ok ? `Aviso enviado a ${x.data.avisados} persona${x.data.avisados === 1 ? '' : 's'}.` : x.message);
    }));
    sub.querySelector('#csv-plan').addEventListener('click', () => descargar(`Planificacion ${c.nombre}.csv`, csvDe([
      ['Colaborador', 'Cédula', 'Empresa', 'Departamento', 'Localidad', 'Jefe', 'Estado del plan', 'Planificados', 'A la fecha', 'Disfrutados', 'Dentro del plan', 'Fuera del plan', 'Cumplimiento %'],
      ...filas.map((f) => { const k = f.cumplimiento; return [f.nombre, f.clave, nombreEmpresaVac(f.empresa), f.departamento, f.localidad, f.jefeNombre, (ESTADO_PLAN[f.estado] || [f.estado])[0], k.planificados, k.aLaFecha, k.disfrutados, k.coinciden, k.fueraDePlan, k.porcentaje ?? '']; })])));
  };
  pintar();
}

function activarFormCiclo(sub, ciclo) {
  const f = sub.querySelector('#fciclo'), err = sub.querySelector('#err-ciclo');
  sub.querySelector('#cancelar-ciclo')?.addEventListener('click', () => { sub.querySelector('#caja-ciclo').innerHTML = ''; });
  f.addEventListener('submit', (e) => { e.preventDefault(); conBoton(f.querySelector('button[type=submit]'), async () => {
    const datos = Object.fromEntries(new FormData(f).entries());
    if (!ciclo && !confirm(`¿Abrir «${datos.nombre}»? A todos los colaboradores les llegará el aviso para cargar su planificación.`)) return;
    const x = await llamar('guardarPlanificacionVac', { ...datos, id: ciclo ? ciclo.id : '' });
    if (!x.ok) return errorEn(err, x.message);
    cicloVac = x.data.id; toast(ciclo ? 'Planificación actualizada.' : 'Planificación abierta: ya les llegó el aviso.'); panelPlanVac(sub);
  }); });
}

/* ---------- Colaborador: su planificación ---------- */

async function pintarMiPlanificacion(caja) {
  const r = await obtener('miPlanificacion', conToken());
  if (!r.ok || !r.data.ciclo || !caja.isConnected) { caja.innerHTML = ''; return; }
  const d = r.data, c = d.ciclo, fer = d.feriados;
  let bloques = (d.plan && d.plan.bloques.length ? d.plan.bloques : []).map((b) => ({ inicio: b.inicio, dias: b.dias }));
  const pintar = () => {
    const calc = window.Planificacion.calcularBloques(bloques.filter((b) => b.inicio && b.dias > 0), fer);
    const total = bloques.reduce((t, b) => t + (Number(b.dias) > 0 ? Number(b.dias) : 0), 0), falta = d.requeridos - total;
    const estado = d.plan ? d.plan.estado : 'SIN_CARGAR';
    caja.innerHTML = `<section class="tarjeta">
      <div class="item-cab"><div><h2>Planificación · ${esc(c.nombre)}</h2><p class="suave">Del ${V().corta(c.desde)} al ${V().corta(c.hasta)}${c.abierta ? ` · envíala antes del ${V().corta(c.cierra)}` : ''}</p></div>${chipPlan(estado)}</div>
      ${d.plan && d.plan.estado === 'RECHAZADA' ? `<p class="error-msg">Tu jefe pidió corregirla: ${esc(d.plan.motivo)}</p>` : ''}
      ${d.editable ? `
        <p class="suave">Debes planificar <b>${d.requeridos} días hábiles</b>: ${d.pendientes} que tienes pendientes${d.nuevos.map((n) => ` + ${n.dias} del período ${esc(n.periodo)} (desde el ${V().corta(n.desde)})`).join('')}. No puedes usar días antes de tenerlos.</p>
        <div class="bloques">${bloques.map((b, i) => { const k = calc.find((x) => x.inicio === b.inicio && x.dias === Number(b.dias)); return `
          <div class="bloque"><span class="bloque-n">${i + 1}</span>
            <label>Desde <input type="date" data-b="${i}" data-k="inicio" value="${esc(b.inicio)}" min="${c.desde}" max="${c.hasta}"></label>
            <label>Días hábiles <input type="number" data-b="${i}" data-k="dias" value="${esc(b.dias)}" min="1" step="1" inputmode="numeric"></label>
            <span class="suave bloque-fin">${k && k.culminacion ? `hasta el ${fechaVac(k.culminacion)} · vuelves el ${fechaVac(k.reintegro)}` : ''}</span>
            <button type="button" class="btn-link" data-quitar="${i}">Quitar</button></div>`; }).join('')}</div>
        <div><button type="button" class="btn btn-sec btn-chico" id="agregar-bloque">+ Agregar bloque</button></div>
        <div class="progreso"><span style="width:${Math.min(100, Math.round((total / Math.max(1, d.requeridos)) * 100))}%"></span></div>
        <p class="${falta === 0 ? '' : 'suave'}">${total} de ${d.requeridos} días planificados${falta > 0 ? ` · te faltan <b>${falta}</b>` : falta < 0 ? ` · <b>sobran ${-falta}</b>` : ' · ¡completa!'}</p>
        <div class="error-msg" id="err-plan" hidden></div>
        <div class="fila"><button class="btn" id="enviar-plan"${d.tieneJefe ? '' : ' disabled'}>Enviar a mi jefe</button><button class="btn btn-sec" id="guardar-plan">Guardar borrador</button></div>
        ${d.tieneJefe ? '' : '<p class="error-msg">No tienes jefe directo asignado: comunícate con Gestión Humana.</p>'}`
      : `${d.plan ? `<div class="lista">${d.plan.bloques.map((b) => `<div class="item"><b>${fechaVac(b.inicio)} → ${fechaVac(b.culminacion)}</b><span class="suave">${b.dias} días hábiles · vuelves el ${fechaVac(b.reintegro)}</span></div>`).join('')}</div>
          <p class="suave">${d.plan.planificados} días planificados${d.plan.estado === 'ENVIADA' ? ' · esperando la aprobación de tu jefe' : ''}.</p>
          ${d.cumplimiento ? `<p class="suave">Disfrutado hasta hoy: <b>${d.cumplimiento.disfrutados}</b> días · dentro de lo planificado: <b>${d.cumplimiento.coinciden}</b>${d.cumplimiento.fueraDePlan ? ` · fuera de lo planificado: <b>${d.cumplimiento.fueraDePlan}</b>` : ''}.</p>` : ''}`
        : '<p class="suave">La carga de la planificación ya cerró. Comunícate con Gestión Humana.</p>'}`}
    </section>`;
    if (!d.editable) return;
    // se redibuja un instante después: si no, el campo que se está editando desaparece mientras el navegador aún lo usa
    const luego = () => setTimeout(pintar, 0);
    caja.querySelectorAll('[data-b]').forEach((el) => el.addEventListener('change', () => { bloques[+el.dataset.b][el.dataset.k] = el.dataset.k === 'dias' ? Number(el.value) : el.value; luego(); }));
    caja.querySelectorAll('[data-quitar]').forEach((el) => el.addEventListener('click', () => { bloques.splice(+el.dataset.quitar, 1); luego(); }));
    caja.querySelector('#agregar-bloque').addEventListener('click', () => { bloques.push({ inicio: '', dias: '' }); luego(); });
    const guardar = (enviar) => (ev) => conBoton(ev.currentTarget, async () => {
      if (enviar && !confirm(`¿Enviar tu planificación (${total} días) a tu jefe? Después no podrás cambiarla, salvo que te pida corregirla.`)) return;
      const x = await llamar('guardarMiPlanificacion', { bloques: bloques.filter((b) => b.inicio || b.dias), enviar, ...conToken() });
      if (!x.ok) return errorEn(caja.querySelector('#err-plan'), x.message);
      toast(enviar ? 'Planificación enviada a tu jefe.' : 'Borrador guardado.'); pintarMiPlanificacion(caja);
    });
    caja.querySelector('#enviar-plan').addEventListener('click', guardar(true));
    caja.querySelector('#guardar-plan').addEventListener('click', guardar(false));
  };
  if (!bloques.length && d.editable) bloques = [{ inicio: '', dias: '' }];
  pintar();
}

/* ---------- Jefe: planificaciones de su equipo ---------- */

async function pintarPlanesEquipo(caja) {
  const r = await obtener('equipoPlanificacion', conToken());
  if (!r.ok || !r.data.ciclo || !caja.isConnected || !r.data.equipo.length) { caja.innerHTML = ''; return; }
  const { ciclo, pendientes, equipo } = r.data;
  caja.innerHTML = `<section class="tarjeta"><h2>Planificación · ${esc(ciclo.nombre)}</h2>
    <p class="suave">${equipo.filter((x) => x.estado === 'APROBADA').length} de ${equipo.length} aprobadas.</p>
    ${pendientes.length ? `<div class="lista">${pendientes.map((x) => `<div class="item">
      <div class="item-cab"><b>${esc(x.nombre)}</b>${chipPlan(x.estado)}</div>
      ${x.plan.bloques.map((b) => `<p class="suave">${fechaVac(b.inicio)} → ${fechaVac(b.culminacion)} · ${b.dias} días</p>`).join('')}
      <p class="suave">${x.plan.planificados} días planificados</p>
      <div class="fila"><button class="btn btn-chico" data-ap-plan="${esc(x.plan.id)}">Aprobar</button><button class="btn btn-sec btn-chico" data-re-plan="${esc(x.plan.id)}">Pedir corrección</button></div></div>`).join('')}</div>`
      : '<p class="vacio">No hay planificaciones por aprobar.</p>'}
    <details><summary>Estado de tu equipo</summary><div class="lista">${equipo.map((x) => `<div class="item-cab"><span>${esc(x.nombre)}</span>${chipPlan(x.estado)}</div>`).join('')}</div></details>
  </section>`;
  caja.querySelectorAll('[data-ap-plan]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const x = await llamar('decidirPlanificacion', { id: b.dataset.apPlan, aprobar: true, ...conToken() });
    toast(x.ok ? 'Planificación aprobada.' : x.message); pintarPlanesEquipo(caja);
  })));
  caja.querySelectorAll('[data-re-plan]').forEach((b) => b.addEventListener('click', () => pedirMotivo('Pedir corrección de la planificación', async (motivo) => {
    const x = await llamar('decidirPlanificacion', { id: b.dataset.rePlan, aprobar: false, motivo, ...conToken() });
    if (x.ok) { toast('Le pediste corregirla.'); pintarPlanesEquipo(caja); }
    return x;
  })));
}

const chipAnticipada = (x) => (x.anticipados ? ` <span class="chip chip-austral" title="Días adelantados de un período que aún no cumple">Anticipada · ${x.anticipados} día${x.anticipados === 1 ? '' : 's'}</span>` : '');
const chipPlanificada = (x) => (x.planificada === 'NO' ? ' <span class="chip chip-espera">Fuera de lo planificado</span>' : x.planificada === 'SI' ? ' <span class="chip chip-ok">Planificada</span>' : '');

/* ---------- RRHH: constancias emitidas ---------- */

async function panelConstancias(panel) {
  panel.innerHTML = esqueleto(2);
  const r = await obtener('listarConstancias');
  if (!r.ok) { toast(r.message); return arrancar(); }
  panel.innerHTML = `<section class="tarjeta"><h2>Constancias emitidas (${r.data.length})</h2>
    <p class="suave">Si anulas una, al escanear su código aparecerá como anulada.</p>
    ${r.data.length ? `<div class="lista lista-grid">${r.data.map((c) => `<div class="item">
      <div class="item-cab"><div><b>${esc(c.nombre)}</b><p class="suave">${esc(c.cedula)} · ${esc(c.empresa)} · ${bs(c.salario)}</p></div>${chipConstancia(c.estado)}</div>
      <p class="suave">Emitida el ${fechaCaracas(c.emision)} · vence el ${fechaCaracas(c.vence)} · código ${esc(c.id)}</p>
      ${c.estado !== 'ANULADA' ? `<div><button class="btn btn-sec btn-chico" data-anular="${esc(c.id)}">Anular</button></div>` : ''}</div>`).join('')}</div>` : '<p class="vacio">Todavía no se han emitido constancias.</p>'}</section>`;
  panel.querySelectorAll('[data-anular]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    if (!confirm('¿Anular esta constancia? Dejará de ser válida al escanear su código.')) return;
    const x = await llamar('anularConstancia', { id: b.dataset.anular });
    toast(x.ok ? 'Constancia anulada.' : x.message); panelConstancias(panel);
  })));
}

/* ---------- Verificación pública (abre el QR) ---------- */

async function vistaVerificar(id) {
  btnSalir.hidden = true;
  app.innerHTML = '<p class="vacio">Verificando la constancia…</p>';
  const r = await llamar('verificarConstancia', { id, token: '' });
  if (!r.ok) {
    app.innerHTML = `<section class="tarjeta login"><div class="banner banner-error"><b>No se pudo verificar</b><span>${esc(r.message)}</span></div>
      <p class="suave">Si recibiste este documento de un tercero, no lo des por válido.</p></section>`;
    return;
  }
  const c = r.data, vigente = c.estado === 'VIGENTE';
  const titulo = vigente ? 'Constancia válida y vigente' : c.estado === 'VENCIDA' ? 'Constancia auténtica, pero vencida' : 'Constancia anulada';
  const tono = vigente ? 'ok' : c.estado === 'VENCIDA' ? 'espera' : 'error';
  app.innerHTML = `<section class="tarjeta login">
    <div class="banner banner-${tono}"><b>${titulo}</b>
      <span>${c.estado === 'ANULADA' ? 'Recursos Humanos anuló este documento. No tiene validez.' : `Se confirma que <b>${esc(c.nombre)}</b> trabaja o trabajó en <b>${esc(c.empresaNombre)}</b>.`}</span></div>
    <div class="tabla-caja tabla-datos"><table><tbody>
      <tr><th>Nombre y apellido</th><td>${esc(c.nombre)}</td></tr>
      <tr><th>Cédula</th><td>${esc(c.cedula)}</td></tr>
      <tr><th>Empresa</th><td>${esc(c.empresaNombre)}</td></tr>
      <tr><th>Cargo</th><td>${esc(c.cargo)}</td></tr>
      <tr><th>Dirigida a</th><td>${esc(c.destinatario || 'A quien pueda interesar')}</td></tr>
      <tr><th>Fecha de ingreso</th><td>${esc(c.fechaIngreso)}</td></tr>
      <tr><th>Salario mensual</th><td>${bs(c.salario)}</td></tr>
      <tr><th>Fecha de emisión</th><td>${fechaCaracas(c.emision)}</td></tr>
      <tr><th>Fecha de vencimiento</th><td>${fechaCaracas(c.vence)}</td></tr>
      <tr><th>Código</th><td>${esc(c.id)}</td></tr>
    </tbody></table></div>
    <p class="suave">Datos tomados de los registros de Recursos Humanos al momento de emitir la constancia (vigencia de 30 días).</p></section>`;
}

/* ---------- RRHH: empleados ---------- */

const URL_XLSX = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
function cargarXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((ok, no) => {
    const sc = Object.assign(document.createElement('script'), { src: URL_XLSX, onload: () => ok(window.XLSX), onerror: () => no(new Error('No se pudo cargar el lector de Excel.')) });
    document.head.appendChild(sc);
  });
}

/** Lee el primer libro/hoja del archivo y devuelve las filas como objetos con los encabezados del Excel. */
/** Abre un .xlsx/.xls o .csv. Los CSV se leen como texto (UTF-8, o Windows-1252 si trae caracteres rotos) y sin adivinar fechas. */
async function leerLibro(archivo) {
  const XLSX = await cargarXlsx();
  const bytes = await archivo.arrayBuffer();
  if (/\.csv$/i.test(archivo.name)) {
    let texto = new TextDecoder('utf-8').decode(bytes).replace(/^\ufeff/, '');
    if (texto.includes('\ufffd')) texto = new TextDecoder('windows-1252').decode(bytes);
    return XLSX.read(texto, { type: 'string', raw: true });
  }
  return XLSX.read(bytes, { type: 'array' });
}

async function leerArchivoExcel(archivo) {
  const XLSX = await cargarXlsx();
  const libro = await leerLibro(archivo);
  const hoja = libro.Sheets[libro.SheetNames[0]];
  // raw: las fechas de Excel llegan como número de serie y se convierten exactamente en core/empleados.js (fechaDeExcel)
  return XLSX.utils.sheet_to_json(hoja, { defval: '', raw: true });
}

const COL_NOMBRES = { cedula: 'Cédula', nombre: 'Nombre', organizacion: 'Organización', departamento: 'Departamento', puesto: 'Puesto', estado: 'Estado', fechaInicio: 'Fecha Inicio', jefeNombre: 'Jefe directo', genero: 'Género', salarioMensual: 'Salario M.', fechaNacimiento: 'Cumpleaños' };

async function panelEmpleados(panel) {
  panel.innerHTML = `<div class="dos-col izq-angosta"><div class="col">
    <section class="tarjeta">
      <h2>Cargar «Detalle de Empleado»</h2>
      <p class="suave">Sube el Excel (.xlsx o .csv) con las columnas Organización, Departamento, Puesto, Cédula, Nombre, Estado y Fecha Inicio. Actualiza a los que ya existen, agrega los nuevos y respeta tus correcciones manuales.</p>
      <label>Archivo <input type="file" id="arch" accept=".xlsx,.xls,.csv"></label>
      <div class="error-msg" id="err" hidden></div>
      <div id="previa"></div>
    </section>
    <section class="tarjeta">
      <h2>Empleados fuera de nómina</h2>
      <p class="suave">Personas activas que no vienen en el Detalle de Empleado (por ejemplo, directivos). No se desactivan al recargar el detalle y pueden solicitar vacaciones con su saldo del cierre.</p>
      <div><button class="btn btn-sec" id="agregar-fn">Agregar empleado fuera de nómina</button></div>
    </section>
    <section class="tarjeta">
      <h2>Jefe directo por departamento</h2>
      <p class="suave">Asigna de una vez el mismo jefe a todo un departamento. Después puedes ajustar casos individuales en la lista.</p>
      <label>Departamento <select id="dep"><option value="">Elige un departamento</option></select></label>
      <div><button class="btn btn-sec" id="dep-jefe" disabled>Elegir jefe del departamento</button></div>
    </section>
    </div><div class="col">
    <section class="tarjeta">
      <h2>Empleados</h2>
      <label>Buscar por nombre o cédula <input id="q" placeholder="Escribe para buscar" autocomplete="off"></label>
      <div class="fila"><label class="grow">Departamento <select id="f-dep"><option value="">Todos</option></select></label>
        <label style="grid-auto-flow:column;align-items:center;gap:8px"><input type="checkbox" id="f-sinjefe" style="width:20px;min-height:20px" ${abrirSinJefe ? 'checked' : ''}> Solo sin jefe</label></div>
      <div id="lista">${esqueleto(1)}</div>
    </section></div></div>`;
  const err = panel.querySelector('#err'), previa = panel.querySelector('#previa');

  panel.querySelector('#arch').addEventListener('change', async (e) => {
    errorEn(err, ''); previa.innerHTML = '';
    const archivo = e.target.files[0]; if (!archivo) return;
    try {
      const crudas = await leerArchivoExcel(archivo);
      const m = window.Empleados.mapearDetalle(crudas);
      if (!m.filas.length) return errorEn(err, 'No encontré empleados en el archivo.');
      if (m.faltantes.includes('cedula') || m.faltantes.includes('nombre')) {
        return errorEn(err, `Faltan columnas obligatorias: ${m.faltantes.filter((c) => ['cedula', 'nombre'].includes(c)).map((c) => COL_NOMBRES[c]).join(', ')}.`);
      }
      const conJefe = m.filas.filter((f) => f.jefeNombre).length, conNac = m.filas.filter((f) => f.fechaNacimiento).length;
      previa.innerHTML = `<div class="aviso">Listo para cargar <b>${m.filas.length}</b> empleados${m.omitidas ? ` (${m.omitidas} filas vacías omitidas)` : ''}.${conJefe ? ` Trae <b>jefe directo</b> para ${conJefe}.` : ''}${conNac ? ` Trae <b>fecha de nacimiento</b> (Cumpleaños) para ${conNac}.` : ''}${m.faltantes.length ? ` Columnas no encontradas: ${m.faltantes.map((c) => COL_NOMBRES[c]).join(', ')}.` : ''}</div>
        <div><button class="btn" id="subir">Cargar empleados</button></div>`;
      previa.querySelector('#subir').addEventListener('click', (ev) => conBoton(ev.currentTarget, async () => {
        const r = await llamar('cargarEmpleados', { filas: m.filas });
        if (!r.ok) return errorEn(err, r.message);
        const { resumen: x, revisar, sinFecha, total, jefes, sinCedula = [] } = r.data;
        const nf = (jefes && jefes.noEncontrados) || [];
        const nac = r.data.conNacimiento == null ? '<div class="error-msg">El Apps Script de esta hoja no está actualizado: no guardó las fechas de nacimiento. Pega la versión nueva de RRHH.gs y vuelve a cargar el Detalle.</div>'
          : conNac && !r.data.conNacimiento ? '<div class="error-msg">No se guardó ninguna fecha de nacimiento. Revisa que el Apps Script esté actualizado.</div>'
          : `<div class="aviso">Fecha de nacimiento (cumpleaños): <b>${r.data.conNacimiento}</b> de ${r.data.activos} empleados activos.</div>`;
        previa.innerHTML = `<div class="aviso"><b>${x.agregados}</b> agregados · <b>${x.actualizados}</b> actualizados · <b>${x.inactivados}</b> pasaron a inactivos · ${total} en total.</div>
          ${x.parcial ? `<div class="aviso">El archivo trae solo una parte del personal, así que <b>no se inactivó a nadie</b> (${x.noVinieron} activos no venían en el archivo y siguen activos). Para registrar egresos, carga el detalle completo.</div>` : ''}${nac}
          ${sinCedula.length ? `<div class="error-msg"><b>${sinCedula.length} fila${sinCedula.length === 1 ? '' : 's'} sin cédula válida no se importaron:</b> ${sinCedula.map(esc).join(', ')}. Si es un directivo que no es empleado (como la CEO), no hace falta que esté en el detalle: créale su usuario de RRHH en la hoja.</div>` : ''}
          ${jefes && jefes.traeColumna ? `<div class="aviso">Jefe directo asignado a <b>${jefes.asignados}</b> empleados.${jefes.sinJefeEnArchivo ? ` ${jefes.sinJefeEnArchivo} vienen sin jefe en el archivo.` : ''}</div>` : ''}
          ${nf.length ? `<div class="error-msg"><b>Jefes que no se encontraron entre los empleados</b> (esas personas conservan el jefe que tenían; asígnalo abajo):
            <ul class="lista-simple">${nf.map((j) => `<li>«${esc(j.jefe)}» — ${j.personas} persona${j.personas === 1 ? '' : 's'}${j.tipo === 'ambiguo' ? ' (hay varios empleados con ese nombre)' : j.tipo === 'ciclo' ? ' (sería su propio jefe)' : ' (no está en el detalle)'}</li>`).join('')}</ul></div>` : ''}
          ${sinFecha ? `<div class="error-msg">${sinFecha} empleados activos sin fecha de ingreso.</div>` : ''}
          ${revisar.length ? `<div><h3>Cédulas por revisar (${revisar.length})</h3><p class="suave">Revisa que la cédula esté bien en el sistema de nómina.</p>
            <div class="lista">${revisar.slice(0, 30).map((v) => `<div class="item"><b>${esc(v.nombre)}</b><span class="suave">${esc(v.clave)} · ${esc(v.motivo)}</span></div>`).join('')}</div></div>` : ''}`;
        toast('Empleados cargados.'); listar('');
      }));
    } catch (x) { errorEn(err, x.message || 'No se pudo leer el archivo.'); }
  });

  let temporizador;
  const q = panel.querySelector('#q'), fDep = panel.querySelector('#f-dep'), fSin = panel.querySelector('#f-sinjefe'), dep = panel.querySelector('#dep'), depJefe = panel.querySelector('#dep-jefe');
  const refrescar = () => listar(q.value);
  q.addEventListener('input', () => { clearTimeout(temporizador); temporizador = setTimeout(refrescar, 300); });
  fDep.addEventListener('change', refrescar); fSin.addEventListener('change', refrescar);
  dep.addEventListener('change', () => { depJefe.disabled = !dep.value; });
  panel.querySelector('#agregar-fn').addEventListener('click', () => formularioFueraNomina(null, refrescar));
  depJefe.addEventListener('click', () => elegirJefe(`Jefe de ${dep.value}`, async (jefe) => {
    const r = await llamar('asignarJefeDepartamento', { departamento: dep.value, jefe });
    if (!r.ok) return r;
    toast(`${r.data.cambiados} empleados actualizados.`); refrescar(); return r;
  }));
  let departamentosCargados = false;
  abrirSinJefe = false;

  async function listar(texto) {
    const caja = panel.querySelector('#lista');
    const r = await obtener('listarEmpleados', { buscar: texto, departamento: fDep.value, sinJefe: fSin.checked });
    if (!r.ok) { caja.innerHTML = `<div class="error-msg">${esc(r.message)}</div>`; return; }
    if (!departamentosCargados && r.data.departamentos.length) {
      departamentosCargados = true;
      const opciones = r.data.departamentos.map((d) => `<option>${esc(d)}</option>`).join('');
      dep.insertAdjacentHTML('beforeend', opciones); fDep.insertAdjacentHTML('beforeend', opciones);
    }
    const { empleados, total } = r.data;
    if (!empleados.length) { caja.innerHTML = '<p class="vacio">No hay empleados. Sube el Detalle de Empleado arriba.</p>'; return; }
    caja.innerHTML = `<p class="suave">${total} empleados${total > empleados.length ? ` · mostrando ${empleados.length}` : ''}</p>
      <div class="lista">${empleados.map((e) => `<div class="item">
        <div class="item-cab"><div><b>${esc(e.nombre)}</b><p class="suave">${esc(e.clave)} · ${esc(e.puesto)} · ingreso ${esc(e.fechaIngreso || 'sin fecha')}</p>
          <p class="suave">Jefe directo: <b>${e.jefeNombre ? esc(e.jefeNombre) : 'sin asignar'}</b></p></div>
          ${e.estado === 'Inactivo' ? '<span class="chip chip-neutro">Inactivo</span>' : e.fueraNomina ? '<span class="chip chip-austral">Fuera de nómina</span>' : e.revisarCedula ? '<span class="chip chip-espera">Revisar cédula</span>' : ''}</div>
        <div class="fila"><button class="btn btn-sec btn-chico" data-jefe="${esc(e.clave)}" data-nombre="${esc(e.nombre)}">${e.jefe ? 'Cambiar jefe' : 'Asignar jefe'}</button>
          ${e.fueraNomina && e.estado !== 'Inactivo' ? `<button class="btn btn-sec btn-chico" data-editar-fn="${esc(e.clave)}">Editar</button><button class="btn btn-sec btn-chico" data-desactivar-fn="${esc(e.clave)}">Desactivar</button>` : ''}
          ${e.estado !== 'Inactivo' ? `<button class="btn btn-sec btn-chico" data-pin="${esc(e.clave)}" data-nombre="${esc(e.nombre)}">Restablecer PIN</button>` : ''}</div>
        <label>Empresa del fideicomiso
          <select data-emp="${esc(e.clave)}"><option value="" ${e.empresaFideicomiso ? '' : 'selected'}>Automática (${esc(e.empresaDetalle)})</option>
            <option value="PCA" ${e.empresaFideicomiso === 'PCA' ? 'selected' : ''}>PCA</option><option value="AIV" ${e.empresaFideicomiso === 'AIV' ? 'selected' : ''}>AIV</option></select></label>
      </div>`).join('')}</div>`;
    caja.querySelectorAll('[data-jefe]').forEach((b) => b.addEventListener('click', () => elegirJefe(`Jefe de ${b.dataset.nombre}`, async (jefe) => {
      const r = await llamar('asignarJefe', { claves: [b.dataset.jefe], jefe });
      if (!r.ok) return r;
      if (r.data.omitidos.length) return { ok: false, message: 'Esa persona no puede ser jefe de este empleado (sería su propio jefe).' };
      toast(jefe ? 'Jefe asignado.' : 'Jefe quitado.'); refrescar(); return r;
    })));
    caja.querySelectorAll('[data-pin]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
      if (!confirm(`¿Restablecer el PIN de ${b.dataset.nombre}? La próxima vez que entre creará uno nuevo.\n\nRecuerda: los PIN olvidados se restablecen el primer día hábil de cada mes.`)) return;
      const x = await llamar('restablecerPin', { clave: b.dataset.pin });
      toast(x.ok ? `Listo: ${b.dataset.nombre} creará un PIN nuevo al entrar.` : x.message);
    })));
    caja.querySelectorAll('[data-editar-fn]').forEach((b) => b.addEventListener('click', () => formularioFueraNomina(empleados.find((x) => x.clave === b.dataset.editarFn), refrescar)));
    caja.querySelectorAll('[data-desactivar-fn]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
      if (!confirm('¿Desactivar a esta persona? Ya no podrá entrar al sistema.')) return;
      const x = await llamar('desactivarEmpleadoFueraNomina', { clave: b.dataset.desactivarFn });
      toast(x.ok ? 'Desactivado.' : x.message); refrescar();
    })));
    caja.querySelectorAll('[data-emp]').forEach((sel) => sel.addEventListener('change', async () => {
      const x = await llamar('fijarEmpresa', { clave: sel.dataset.emp, empresa: sel.value });
      toast(x.ok ? `Empresa del fideicomiso: ${x.data.empresa}` : x.message);
    }));
  }
  listar('');
}

let cacheUsuariosJefes = null;
async function usuariosJefes() {
  if (!cacheUsuariosJefes) { const r = await llamar('listarUsuariosJefes'); cacheUsuariosJefes = r.ok ? r.data : []; }
  return cacheUsuariosJefes;
}

/** Alta o edición de un empleado fuera de nómina. `e` = empleado de la lista (para editar) o null. */
function formularioFueraNomina(e, despues) {
  const fecha = e && e.fechaIngreso ? e.fechaIngreso.split('/').reverse().map((x) => x.padStart(2, '0')).join('-') : '';
  dlg.innerHTML = `<form id="ffn" novalidate><h2>${e ? 'Editar' : 'Agregar'} empleado fuera de nómina</h2>
    <label>Cédula <input name="cedula" inputmode="numeric" value="${esc(e ? e.clave : '')}" ${e ? 'readonly' : ''} placeholder="V12345678"></label>
    <label>Nombre y apellido <input name="nombre" value="${esc(e ? e.nombre : '')}"></label>
    <div class="fila"><label class="grow">Empresa <select name="empresa"><option value="PCA">Prosein (PCA)</option><option value="AIV" ${e && e.empresa === 'AIV' ? 'selected' : ''}>Austral (AIV)</option></select></label>
      <label class="grow">Género <select name="genero"><option value="">—</option><option ${e && e.genero === 'Femenino' ? 'selected' : ''}>Femenino</option><option ${e && e.genero === 'Masculino' ? 'selected' : ''}>Masculino</option></select></label></div>
    <label>Fecha de ingreso <input type="date" name="fechaIngreso" value="${fecha}"></label>
    <div class="fila"><label class="grow">Departamento <input name="departamento" value="${esc(e ? e.departamento : '')}"></label><label class="grow">Cargo <input name="puesto" value="${esc(e ? e.puesto : '')}"></label></div>
    <label>Salario mensual (opcional, para la constancia de trabajo) <input name="salarioMensual" inputmode="decimal" value="${e && e.salarioMensual != null ? esc(e.salarioMensual) : ''}"></label>
    <div class="error-msg" id="err" hidden></div>
    <div class="fila"><button class="btn grow" type="submit">Guardar</button><button class="btn btn-sec" type="button" id="no">Cerrar</button></div></form>`;
  const f = dlg.querySelector('#ffn'), err = dlg.querySelector('#err');
  dlg.querySelector('#no').addEventListener('click', () => dlg.close());
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    await conBoton(f.querySelector('button[type=submit]'), async () => {
      const datos = Object.fromEntries(new FormData(f).entries());
      const x = await llamar('guardarEmpleadoFueraNomina', datos);
      if (!x.ok) return errorEn(err, x.message);
      dlg.close(); toast(`${x.data.nombre}: guardado.`); despues();
    });
  });
  dlg.showModal(); f[e ? 'nombre' : 'cedula'].focus();
}

/** Diálogo para buscar y elegir un jefe. `aplicar(claveJefe | '')` devuelve la respuesta de la API. */
function elegirJefe(titulo, aplicar) {
  dlg.innerHTML = `<form id="fj" novalidate onsubmit="return false"><h2>${esc(titulo)}</h2>
    <label>Buscar a la persona <input id="qj" placeholder="Nombre o cédula" autocomplete="off"></label>
    <div id="res" class="lista"><p class="vacio">Escribe al menos 2 letras.</p></div>
    <div class="error-msg" id="err" hidden></div>
    <div class="fila"><button class="btn btn-sec grow" type="button" id="quitar">Quitar jefe</button><button class="btn btn-sec" type="button" id="no">Cerrar</button></div></form>`;
  const res = dlg.querySelector('#res'), err = dlg.querySelector('#err'); let t;
  const aplicarYCerrar = async (jefe) => {
    errorEn(err, '');
    const r = await aplicar(jefe);
    if (r && !r.ok) return errorEn(err, r.message);
    dlg.close();
  };
  dlg.querySelector('#no').addEventListener('click', () => dlg.close());
  dlg.querySelector('#quitar').addEventListener('click', (e) => conBoton(e.currentTarget, () => aplicarYCerrar('')));
  dlg.querySelector('#qj').addEventListener('input', (e) => {
    clearTimeout(t); const texto = e.target.value.trim();
    if (texto.length < 2) { res.innerHTML = '<p class="vacio">Escribe al menos 2 letras.</p>'; return; }
    t = setTimeout(async () => {
      const [r, u] = await Promise.all([llamar('listarEmpleados', { buscar: texto }), usuariosJefes()]);
      if (!r.ok) return errorEn(err, r.message);
      const q = window.Empleados.normalizarNombre(texto);
      const usuarios = u.filter((x) => window.Empleados.normalizarNombre(x.nombre).includes(q)).map((x) => ({ ...x, puesto: 'Usuario de Gestión Humana', departamento: 'no es empleado' }));
      const activos = usuarios.concat(r.data.empleados.filter((x) => x.estado !== 'Inactivo')).slice(0, 8);
      res.innerHTML = activos.length ? activos.map((x) => `<button type="button" class="item" data-j="${esc(x.clave)}" style="text-align:left;cursor:pointer"><b>${esc(x.nombre)}</b><span class="suave">${esc(x.puesto)} · ${esc(x.departamento)}</span></button>`).join('') : '<p class="vacio">Sin resultados.</p>';
      res.querySelectorAll('[data-j]').forEach((b) => b.addEventListener('click', () => conBoton(b, () => aplicarYCerrar(b.dataset.j))));
    }, 250);
  });
  dlg.showModal(); dlg.querySelector('#qj').focus();
}


/* ---------- Campanita de notificaciones ---------- */

const campana = document.getElementById('campana');
const avisosEl = document.getElementById('avisos');
let avisos = { items: [], noLeidas: 0 };
let relojCampana = null;

let campanaPedida = 0;
/** Al cambiar de pantalla no se vuelve a preguntar si se preguntó hace menos de 1 minuto (cada pregunta tarda ~1 s en Google). */
async function actualizarCampana(forzar = false) {
  const s = sesion.leer();
  if (!s) return;
  if (!relojCampana) relojCampana = setInterval(() => { if (sesion.leer()) actualizarCampana(true); }, 3 * 60 * 1000);
  if (forzar !== true && Date.now() - campanaPedida < 60000) return;
  campanaPedida = Date.now();
  const r = await llamar('misNotificaciones', { token: s.token });
  if (!r.ok) campanaPedida = 0;
  if (!r.ok) return;
  avisos = r.data;
  const n = campana.querySelector('.campana-n');
  n.textContent = avisos.noLeidas > 9 ? '9+' : String(avisos.noLeidas);
  n.hidden = !avisos.noLeidas;
  campana.setAttribute('aria-label', avisos.noLeidas ? `Notificaciones: ${avisos.noLeidas} sin leer` : 'Notificaciones');
}

const ICONO_AVISO = { RECIBO: 'recibos', VACACIONES_APROBADAS: 'vacaciones', VACACIONES_RECHAZADAS: 'vacaciones', VACACIONES_REGISTRADAS: 'vacaciones',
  VACACIONES_POR_APROBAR: 'equipo', ANTICIPO_APERTURA: 'fideicomiso', ANTICIPO_PAGADO: 'fideicomiso', ANTICIPO_RECHAZADO: 'fideicomiso', CONSTANCIA_VENCIDA: 'constancia' };

function hace(ms) {
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  if (min < 24 * 60) return `hace ${Math.round(min / 60)} h`;
  return fechaCaracas(ms);
}

function pintarAvisos() {
  const s = sesion.leer() || {};
  avisosEl.innerHTML = `<div class="avisos-cab"><b>Notificaciones</b><button type="button" class="avisos-x" aria-label="Cerrar">×</button></div>
    ${avisos.items.length ? `<div class="avisos-lista">${avisos.items.map((n) => `
      <button type="button" class="aviso${n.nueva ? ' aviso-nuevo' : ''}" data-ruta="${esc(n.ruta)}">
        <span class="aviso-icono">${icono(ICONO_AVISO[n.tipo] || 'campana')}</span>
        <span class="aviso-texto"><b>${esc(n.titulo)}</b>${n.texto ? `<span>${esc(n.texto)}</span>` : ''}<small>${hace(n.creada)}</small></span>
      </button>`).join('')}</div>` : '<p class="vacio">No tienes notificaciones.</p>'}
    <div class="avisos-pie" id="pie-push"></div>`;
  avisosEl.querySelector('.avisos-x').addEventListener('click', cerrarAvisos);
  avisosEl.querySelectorAll('[data-ruta]').forEach((b) => b.addEventListener('click', () => irAviso(b.dataset.ruta)));
  pintarEstadoPush(avisosEl.querySelector('#pie-push'), s.pushId, true);
}

function abrirAvisos() {
  pintarAvisos();
  avisosEl.hidden = false; campana.setAttribute('aria-expanded', 'true');
  if (avisos.noLeidas) {
    llamar('marcarNotificacionesLeidas', { token: (sesion.leer() || {}).token }).then((r) => {
      if (!r.ok) return;
      avisos.noLeidas = 0; campana.querySelector('.campana-n').hidden = true; campana.setAttribute('aria-label', 'Notificaciones');
    });
  }
}
function cerrarAvisos() {
  avisosEl.hidden = true; campana.setAttribute('aria-expanded', 'false');
  avisos.items.forEach((n) => { n.nueva = false; });
}
campana.addEventListener('click', (e) => { e.stopPropagation(); avisosEl.hidden ? abrirAvisos() : cerrarAvisos(); });
document.addEventListener('click', (e) => { if (!avisosEl.hidden && !avisosEl.contains(e.target)) cerrarAvisos(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !avisosEl.hidden) { cerrarAvisos(); campana.focus(); } });

/** Abre la sección del aviso: en el sitio del colaborador o, en el panel de RRHH, dentro de «Mi cuenta» / «Mi equipo». */
function irAviso(ruta) {
  cerrarAvisos();
  const s = sesion.leer() || {};
  const destino = SECCIONES.includes(ruta) ? ruta : 'inicio';
  if (s.rol !== 'TRABAJADOR' && ruta === 'nominas') { pestana = 'nominas'; subNom = 'pendientes'; return vistaRRHH(); }
  if (s.rol === 'TRABAJADOR') return navegar(destino);
  if (destino === 'equipo' && s.esJefe && !s.tokenTrabajador) pestana = 'miequipo';
  else if (s.tokenTrabajador) { pestana = 'micuenta'; seccionMiCuenta = destino; }
  vistaRRHH();
}

/* ---------- Avisos al celular (OneSignal) ---------- */

const POSPUESTO_PUSH = 'cac:push-pospuesto';

/** Estado de los avisos al celular en este dispositivo, con el botón para activarlos. */
function pintarEstadoPush(caja, pushId, compacto = false) {
  if (!caja) return;
  const e = estadoPush();
  if (e === 'no') { caja.innerHTML = ''; return; }
  if (e === 'ios-viejo') { caja.innerHTML = '<p class="suave">Para recibir avisos, tu iPhone necesita <b>iOS 16.4 o superior</b> (Ajustes → General → Actualización de software).</p>'; return; }
  if (e === 'activo') {
    if (!compacto) { caja.innerHTML = ''; return; }
    caja.innerHTML = '<p class="suave">✓ Avisos activos en este dispositivo.</p><div class="fila"><button type="button" class="btn-link" id="btn-prueba">Enviar un aviso de prueba</button></div>';
    suscritoEnOneSignal(pushId).then((si) => {   // permiso dado pero sin registro en OneSignal: ofrecer terminar
      if (si || !caja.isConnected) return;
      caja.querySelector('p').textContent = 'Diste permiso, pero falta terminar de registrar este dispositivo.';
      caja.querySelector('p').insertAdjacentHTML('afterend', '<div class="fila"><button type="button" class="btn btn-chico" id="btn-push">Terminar de activar avisos</button></div>');
      caja.querySelector('#btn-push').addEventListener('click', (ev) => {
        const pedido = activarPush(pushId, registrarDispositivo);
        conBoton(ev.currentTarget, async () => {
          try { await pedido; toast('Listo: este dispositivo quedó registrado.'); } catch (ex) { toast(`No se pudo activar los avisos: ${ex && ex.message ? ex.message : ex}`); }
          pintarEstadoPush(caja, pushId, compacto);
        });
      });
    });
    caja.querySelector('#btn-prueba').addEventListener('click', (ev) => conBoton(ev.currentTarget, async () => {
      const r = await llamar('avisoDePrueba', { token: (sesion.leer() || {}).token });
      if (!r.ok) return toast(r.message);
      const p = r.data.push || {};
      toast({
        ENVIADO: 'Aviso de prueba enviado: debe llegarte en unos segundos.',
        SIN_DESTINATARIOS: 'OneSignal no tiene este dispositivo registrado. Cierra el CAC, ábrelo de nuevo y toca «Terminar de activar avisos».',
        SIN_CONFIGURAR: p.detalle || 'Falta configurar OneSignal en la hoja (menú RRHH → «3 · Notificaciones al celular»).',
      }[p.estado] || `OneSignal respondió con un error: ${p.detalle || 'desconocido'}`);
      actualizarCampana(true);
    }));
    return;
  }
  if (e === 'bloqueado') {
    caja.innerHTML = compacto ? (esIphone()
      ? '<p class="suave">Los avisos están bloqueados. Actívalos en <b>Ajustes → Notificaciones → CAC</b>.</p>'
      : '<p class="suave">Los avisos están bloqueados en este navegador. Actívalos en la configuración del sitio (candado junto a la dirección).</p>') : '';
    return;
  }
  if (e === 'instalar') { caja.innerHTML = '<p class="suave">En iPhone, para recibir avisos primero instala el CAC: toca <b>Compartir</b> y luego <b>«Agregar a pantalla de inicio»</b>, y ábrelo desde ese ícono.</p>'; return; }
  caja.innerHTML = `<div class="fila"><button type="button" class="btn btn-chico" id="btn-push">${icono('campana')} Activar avisos en este dispositivo</button></div>`;
  caja.querySelector('#btn-push').addEventListener('click', (ev) => {
    const pedido = activarPush(pushId, registrarDispositivo);   // primero, en el mismo toque (requisito del iPhone)
    conBoton(ev.currentTarget, async () => {
    try {
      const r = await pedido;
      toast(r === 'activo' ? 'Listo: te avisaremos en este dispositivo.' : r === 'bloqueado' ? 'No diste permiso: los avisos quedan solo en la campanita.' : 'No se activaron los avisos.');
    } catch (ex) { toast(`No se pudo activar los avisos: ${ex && ex.message ? ex.message : ex}`); }
    pintarEstadoPush(caja, pushId, compacto);
    const tarjeta = document.getElementById('aviso-push');
    if (tarjeta && tarjeta !== caja) pintarAvisoPush(tarjeta);
    });
  });
}

/** Tarjeta en el inicio del colaborador para activar los avisos (se puede posponer). */
function pintarAvisoPush(caja) {
  if (!caja) return;
  const e = estadoPush();
  let pospuesto = false;
  try { pospuesto = Number(localStorage.getItem(POSPUESTO_PUSH)) > Date.now(); } catch { /* sin almacenamiento */ }
  if (pospuesto || !['pendiente', 'instalar'].includes(e)) { caja.innerHTML = ''; return; }
  caja.innerHTML = `<section class="tarjeta tarjeta-push"><div class="fila"><span class="acceso-icono">${icono('campana')}</span>
      <div class="grow"><b>Recibe avisos en tu celular</b><p class="suave">Te avisamos cuando tengas un recibo nuevo, cuando aprueben tus vacaciones o se abra la solicitud de anticipos.</p></div></div>
      <div id="push-accion"></div><div><button type="button" class="btn-link" id="push-luego">Ahora no</button></div></section>`;
  pintarEstadoPush(caja.querySelector('#push-accion'), (sesion.leer() || {}).pushId);
  caja.querySelector('#push-luego').addEventListener('click', () => {
    try { localStorage.setItem(POSPUESTO_PUSH, String(Date.now() + 14 * 86400000)); } catch { /* nada */ }
    caja.innerHTML = '';
  });
}

/* ---------- Recibos de pago (colaborador) ---------- */

function bytesDeBase64(b64) {
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function base64DeBytes(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function descargarPdf(b64, nombre) {
  const url = URL.createObjectURL(new Blob([bytesDeBase64(b64)], { type: 'application/pdf' }));
  // sin tildes: algunos navegadores descartan el nombre si lleva caracteres especiales
  const limpio = nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w .()-]/g, '-');
  const a = Object.assign(document.createElement('a'), { href: url, download: limpio });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const chipRecibo = (x) => (x.conforme ? '<span class="chip chip-ok">Recibido conforme</span>' : x.visto ? '<span class="chip chip-austral">Visto</span>' : '<span class="chip chip-espera">Nuevo</span>');

async function seccionRecibos(cont) {
  cont.innerHTML = `${volver()}${esqueleto(2)}`;
  const r = await obtener('misRecibos', conToken());
  if (!r.ok && r.code === 'SESION') { toast(r.message); return arrancar(); }
  const lista = r.ok ? r.data : [];
  cont.innerHTML = `${volver()}<section class="tarjeta">
    <div><h2>Recibos de pago</h2><p class="suave">Abre tu recibo, revísalo y confirma con <b>«Recibí conforme»</b>. Gestión Humana verá la fecha y hora de tu confirmación.</p></div>
    ${!r.ok ? `<p class="error-msg">${esc(r.message)}</p>` : lista.length ? `<div class="lista">${lista.map((x) => `
      <div class="item">
        <div class="item-cab"><div><b>${esc(x.concepto)}</b><p class="suave">Publicado el ${fechaCaracas(x.publicado)}</p></div>${chipRecibo(x)}</div>
        ${x.conforme ? `<p class="suave">Confirmaste «Recibí conforme» el ${fechaHoraMin(x.conforme)}</p>` : x.visto ? '' : '<p class="suave">Ábrelo para poder confirmar que lo recibiste.</p>'}
        <div class="fila"><button class="btn btn-chico${x.visto ? ' btn-sec' : ''}" data-ver="${esc(x.id)}">Ver recibo</button>
          ${x.conforme ? '' : `<button class="btn btn-chico" data-conforme="${esc(x.id)}" data-concepto="${esc(x.concepto)}"${x.visto ? '' : ' disabled'}>Recibí conforme</button>`}</div>
      </div>`).join('')}</div>` : '<p class="vacio">Todavía no tienes recibos de pago publicados.</p>'}
  </section>`;
  cont.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => navegar(b.dataset.ir)));
  cont.querySelectorAll('[data-ver]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const x = await llamar('verRecibo', { id: b.dataset.ver, ...conToken() });
    if (!x.ok) return toast(x.message);
    descargarPdf(x.data.pdf, x.data.archivo);
    seccionRecibos(cont);
  })));
  cont.querySelectorAll('[data-conforme]').forEach((b) => b.addEventListener('click', () => {
    dlg.innerHTML = `<form id="fconf" novalidate><h2>Recibí conforme</h2>
      <p>Confirmo que recibí mi recibo de pago <b>${esc(b.dataset.concepto)}</b>.</p>
      <p class="suave">Quedará registrada la fecha y hora de tu confirmación.</p>
      <div class="error-msg" id="err" hidden></div>
      <div class="fila"><button class="btn" type="submit">Confirmar</button><button class="btn btn-sec" type="button" id="no">Cancelar</button></div></form>`;
    dlg.querySelector('#no').addEventListener('click', () => dlg.close());
    dlg.querySelector('#fconf').addEventListener('submit', (e) => { e.preventDefault(); conBoton(e.submitter || dlg.querySelector('button[type=submit]'), async () => {
      const x = await llamar('confirmarRecibo', { id: b.dataset.conforme, ...conToken() });
      if (!x.ok) return errorEn(dlg.querySelector('#err'), x.message);
      dlg.close(); toast('Listo: quedó registrado tu «Recibí conforme».'); seccionRecibos(cont);
    }); });
    dlg.showModal();
  }));
}

/* ---------- RRHH: Recibos de pago ---------- */

const URL_PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const URL_PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
const URL_PDFLIB = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js';
function cargarScript(url, global) {
  if (window[global]) return Promise.resolve(window[global]);
  return new Promise((ok, no) => {
    const sc = Object.assign(document.createElement('script'), { src: url, onload: () => ok(window[global]), onerror: () => no(new Error('No se pudo cargar una librería. Revisa tu conexión.')) });
    document.head.appendChild(sc);
  });
}
async function cargarPdfJs() {
  const lib = await cargarScript(URL_PDFJS, 'pdfjsLib');
  lib.GlobalWorkerOptions.workerSrc = URL_PDFJS_WORKER;
  return lib;
}

const EMPRESAS_RECIBO = [['PCA', 'Prosein'], ['AIV', 'Austral'], ['MIL', 'Mil Cerámicas']];
const empresaDeTexto = (t) => (/AUSTRAL/i.test(t) ? 'AIV' : /MIL\s+CER/i.test(t) ? 'MIL' : 'PCA');
const nombreEmpresa = (k) => (EMPRESAS_RECIBO.find(([c]) => c === k) || [k, k])[1];
let cargaRecibos = null;   // { bytes, hojas, empleados, concepto, empresa } mientras se revisa la vista previa
let loteAbierto = '';

/** Lee el texto de cada hoja del PDF (en el navegador: el archivo no se envía entero). */
async function leerPdfRecibos(archivo, progreso) {
  const pdfjs = await cargarPdfJs();
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const hojas = [];
  let primera = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    const texto = tc.items.map((it) => it.str).join(' ');
    if (i === 1) primera = texto;
    hojas.push({ pagina: i, cedula: window.Recibos.cedulaDeTexto(texto), nombre: window.Recibos.nombreDeTexto(texto) });
    progreso(i, doc.numPages);
  }
  return { bytes, hojas, concepto: window.Recibos.conceptoSugerido(primera), empresa: empresaDeTexto(primera) };
}

async function panelRecibos(panel) {
  panel.innerHTML = `
    <section class="tarjeta">
      <div><h2>Cargar recibos de pago</h2><p class="suave">Sube el PDF de la nómina de una empresa (una hoja por colaborador). El sistema separa las hojas y asigna cada recibo por la cédula impresa; los que no identifique los asignas tú. Nada lo ven los colaboradores hasta que toques <b>Publicar</b>.</p></div>
      <form id="frec" class="form-vac" novalidate>
        <label>PDF de recibos <input type="file" name="pdf" accept="application/pdf,.pdf"></label>
        <div class="error-msg" id="err-rec" hidden></div>
        <div><button class="btn" type="submit">Leer PDF</button></div>
      </form>
    </section>
    <div id="previa-rec"></div>
    <section class="tarjeta"><h2>Cargas de recibos</h2><div id="lotes">${esqueleto(1)}</div></section>`;
  const f = panel.querySelector('#frec'), err = panel.querySelector('#err-rec');
  f.addEventListener('submit', (e) => { e.preventDefault(); errorEn(err, ''); conBoton(f.querySelector('button'), async () => {
    const archivo = f.pdf.files[0];
    if (!archivo) return errorEn(err, 'Elige el PDF de los recibos.');
    const boton = f.querySelector('button');
    try {
      const leido = await leerPdfRecibos(archivo, (i, n) => { boton.textContent = `Leyendo hoja ${i} de ${n}…`; });
      boton.textContent = 'Asignando…';
      const r = await llamar('asignarRecibos', { hojas: leido.hojas });
      if (!r.ok) return errorEn(err, r.message);
      cargaRecibos = { ...leido, hojas: r.data.hojas, empleados: r.data.empleados };
      pintarPreviaRecibos(panel);
    } catch (ex) { errorEn(err, ex.message || 'No se pudo leer el PDF.'); }
    finally { boton.textContent = 'Leer PDF'; }
  }); });
  pintarLotes(panel);
}

function pintarPreviaRecibos(panel) {
  const c = cargaRecibos, caja = panel.querySelector('#previa-rec');
  if (!c) { caja.innerHTML = ''; return; }
  const porCedula = c.hojas.filter((h) => h.como === 'cedula').length, porNombre = c.hojas.filter((h) => h.como === 'nombre').length;
  const sin = c.hojas.filter((h) => !h.clave).length, repetidas = c.hojas.filter((h) => h.repetida).length;
  const opciones = (sel) => `<option value="">— No subir esta hoja —</option>${c.empleados.map((e) => `<option value="${esc(e.clave)}"${e.clave === sel ? ' selected' : ''}>${esc(e.nombre)}${e.inactivo ? ' (inactivo)' : ''}</option>`).join('')}`;
  const estado = (h) => (!h.clave ? '<span class="chip chip-error">Sin identificar</span>' : h.repetida ? '<span class="chip chip-espera">Repetida</span>'
    : h.inactivo ? '<span class="chip chip-espera">Inactivo</span>' : h.como === 'nombre' ? '<span class="chip chip-austral">Por nombre</span>' : '<span class="chip chip-ok">Por cédula</span>');
  const revisar = (h) => !h.clave || h.repetida || h.inactivo || h.como === 'nombre' || h.editada;
  caja.innerHTML = `<section class="tarjeta">
    <div><h2>Revisa antes de subir</h2><p class="suave">${c.hojas.length} hojas leídas.</p></div>
    <div class="fila">
      <span class="chip chip-ok">${porCedula} por cédula</span>${porNombre ? `<span class="chip chip-austral">${porNombre} por nombre</span>` : ''}
      ${sin ? `<span class="chip chip-error">${sin} sin identificar</span>` : ''}${repetidas ? `<span class="chip chip-espera">${repetidas} repetidas</span>` : ''}
    </div>
    <div class="dos-campos">
      <label>Concepto (lo verá el colaborador) <input id="rec-concepto" maxlength="80" value="${esc(c.concepto)}" placeholder="Ej.: Nómina 1Q noviembre 2026"></label>
      <label>Empresa <select id="rec-empresa">${EMPRESAS_RECIBO.map(([k, t]) => `<option value="${k}"${k === c.empresa ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
    </div>
    ${sin || repetidas ? '<p class="advertencia">Asigna las hojas marcadas o déjalas en «No subir esta hoja». Las que no se suban no las verá nadie.</p>' : ''}
    <label class="acepto"><input type="checkbox" id="rec-todas"> <span>Mostrar también las hojas asignadas por cédula</span></label>
    <div class="tabla-caja"><table class="tabla-recibos"><thead><tr><th>Hoja</th><th>En el recibo</th><th>Asignado a</th><th>Estado</th></tr></thead><tbody>
      ${c.hojas.map((h, i) => `<tr data-i="${i}"${revisar(h) ? '' : ' class="ok-oculta" hidden'}><td>${h.pagina}</td><td><b>${esc(h.nombre || '—')}</b><br><span class="suave">${esc(h.cedula || 'sin cédula')}</span></td>
        <td><select data-asig="${i}">${opciones(h.clave)}</select></td><td>${estado(h)}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="error-msg" id="err-subir" hidden></div>
    <div class="progreso" id="prog-rec" hidden><span></span></div>
    <div class="fila"><button class="btn" id="btn-subir">Subir ${c.hojas.filter((h) => h.clave).length} recibos</button><button class="btn btn-sec" id="btn-descartar">Descartar</button></div>
  </section>`;
  caja.querySelector('#rec-todas').addEventListener('change', (e) => caja.querySelectorAll('tr.ok-oculta').forEach((tr) => { tr.hidden = !e.target.checked; }));
  caja.querySelectorAll('[data-asig]').forEach((sel) => sel.addEventListener('change', () => {
    const h = c.hojas[+sel.dataset.asig], emp = c.empleados.find((e) => e.clave === sel.value);
    Object.assign(h, { clave: sel.value, nombreEmpleado: emp ? emp.nombre : '', inactivo: !!(emp && emp.inactivo), como: sel.value ? 'manual' : '', editada: true });
    const usadas = {};
    c.hojas.forEach((x) => { x.repetida = !!(x.clave && usadas[x.clave]); if (x.clave) usadas[x.clave] = true; });
    caja.querySelector('#btn-subir').textContent = `Subir ${c.hojas.filter((x) => x.clave).length} recibos`;
    sel.closest('tr').lastElementChild.innerHTML = !h.clave ? '<span class="chip chip-neutro">No se sube</span>' : h.repetida ? '<span class="chip chip-espera">Repetida</span>' : '<span class="chip chip-austral">Asignada a mano</span>';
  }));
  caja.querySelector('#btn-descartar').addEventListener('click', () => { cargaRecibos = null; pintarPreviaRecibos(panel); panel.querySelector('#frec').reset(); });
  caja.querySelector('#btn-subir').addEventListener('click', (e) => conBoton(e.currentTarget, () => subirRecibos(panel, caja)));
}

/** Separa cada hoja en su propio PDF y la sube por grupos (si se corta, «Subir» continúa donde quedó). */
async function subirRecibos(panel, caja) {
  const c = cargaRecibos, err = caja.querySelector('#err-subir'), prog = caja.querySelector('#prog-rec');
  errorEn(err, '');
  const concepto = caja.querySelector('#rec-concepto').value.trim(), empresa = caja.querySelector('#rec-empresa').value;
  const hojas = c.hojas.filter((h) => h.clave);
  if (!concepto) return errorEn(err, 'Escribe el concepto (por ejemplo, «Nómina 1Q noviembre 2026»).');
  if (!hojas.length) return errorEn(err, 'No hay hojas asignadas para subir.');
  const repetidas = hojas.filter((h) => h.repetida).length, fuera = c.hojas.length - hojas.length;
  if (repetidas && !confirm(`${repetidas} persona(s) tienen más de una hoja asignada. ¿Subir de todas formas?`)) return;
  if (fuera && !confirm(`${fuera} hoja(s) no se subirán porque no tienen colaborador asignado. ¿Continuar?`)) return;
  if (!c.lote) {
    const l = await llamar('crearLoteRecibos', { concepto, empresa, total: hojas.length });
    if (!l.ok) return errorEn(err, l.message);
    c.lote = l.data.id;
  }
  const PDFLib = await cargarScript(URL_PDFLIB, 'PDFLib');
  const origen = await PDFLib.PDFDocument.load(c.bytes);
  prog.hidden = false;
  const GRUPO = 15;   // cada hoja pesa pocos KB; Drive tarda ~0,3 s por archivo
  for (let i = 0; i < hojas.length; i += GRUPO) {
    const items = [];
    for (const h of hojas.slice(i, i + GRUPO)) {
      if (h.subida) continue;
      const doc = await PDFLib.PDFDocument.create();
      const [pag] = await doc.copyPages(origen, [h.pagina - 1]);
      doc.addPage(pag);
      items.push({ pagina: h.pagina, clave: h.clave, pdf: base64DeBytes(await doc.save()) });
    }
    if (items.length) {
      let r;
      for (let intento = 0; intento < 3; intento++) { r = await llamar('subirRecibos', { lote: c.lote, items }); if (r.ok || r.code === 'VALIDACION') break; }
      if (!r.ok) return errorEn(err, `${r.message} Toca «Subir» otra vez para continuar donde quedó.`);
      items.forEach((it) => { hojas.find((h) => h.pagina === it.pagina).subida = true; });
    }
    const hechas = hojas.filter((h) => h.subida).length;
    prog.firstElementChild.style.width = `${Math.round((hechas / hojas.length) * 100)}%`;
    caja.querySelector('#btn-subir').textContent = `Subiendo ${hechas} de ${hojas.length}…`;
  }
  loteAbierto = c.lote;
  cargaRecibos = null;
  toast(`${hojas.length} recibos subidos. Revísalos y toca «Publicar».`);
  pintarPreviaRecibos(panel); panel.querySelector('#frec').reset();
  await pintarLotes(panel);
  panel.querySelector('#lotes').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function pintarLotes(panel) {
  const caja = panel.querySelector('#lotes');
  const r = await obtener('listarLotes');
  if (!r.ok) { caja.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
  if (!r.data.length) { caja.innerHTML = '<p class="vacio">Todavía no has cargado recibos.</p>'; return; }
  const barra = (n, t) => `<span class="barra"><span style="width:${t ? Math.round((n / t) * 100) : 0}%"></span></span>`;
  caja.innerHTML = `<div class="lista">${r.data.map((l) => `
    <div class="item" data-lote="${esc(l.id)}">
      <div class="item-cab"><div><b>${esc(l.concepto)}</b><p class="suave">${esc(nombreEmpresa(l.empresa))} · ${l.cargados} recibos · ${l.estado === 'PUBLICADO' ? `publicado el ${fechaCaracas(l.publicado)}` : `subido el ${fechaCaracas(l.creado)}`}</p></div>
        ${l.estado === 'PUBLICADO' ? '<span class="chip chip-ok">Publicado</span>' : '<span class="chip chip-espera">Borrador · no visible</span>'}</div>
      ${l.estado === 'PUBLICADO' ? `<div class="avance"><span>Vistos ${l.vistos} de ${l.cargados}</span>${barra(l.vistos, l.cargados)}<span>Recibí conforme ${l.conformes} de ${l.cargados}</span>${barra(l.conformes, l.cargados)}</div>` : ''}
      <div class="fila">
        ${l.estado === 'BORRADOR' ? `<button class="btn btn-chico" data-publicar="${esc(l.id)}" data-n="${l.cargados}">Publicar a los colaboradores</button>` : ''}
        <button class="btn btn-sec btn-chico" data-detalle="${esc(l.id)}">${loteAbierto === l.id ? 'Ocultar detalle' : 'Ver detalle'}</button>
        ${l.conformes ? '' : `<button class="btn btn-sec btn-chico" data-eliminar="${esc(l.id)}">Eliminar</button>`}
      </div>
      <div class="detalle-lote"></div>
    </div>`).join('')}</div>`;
  caja.querySelectorAll('[data-publicar]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    if (!confirm(`¿Publicar ${b.dataset.n} recibos? Cada colaborador recibirá un aviso y podrá verlo.`)) return;
    const x = await llamar('publicarLote', { id: b.dataset.publicar });
    if (!x.ok) return toast(x.message);
    toast('Recibos publicados. Ya les llegó el aviso.'); pintarLotes(panel);
  })));
  caja.querySelectorAll('[data-eliminar]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    if (!confirm('¿Eliminar esta carga y sus recibos? Si ya estaba publicada, los colaboradores dejarán de verla.')) return;
    const x = await llamar('eliminarLote', { id: b.dataset.eliminar });
    if (!x.ok) return toast(x.message);
    toast('Carga eliminada.'); pintarLotes(panel);
  })));
  caja.querySelectorAll('[data-detalle]').forEach((b) => b.addEventListener('click', () => {
    loteAbierto = loteAbierto === b.dataset.detalle ? '' : b.dataset.detalle;
    pintarLotes(panel);
  }));
  if (loteAbierto) {
    const item = caja.querySelector(`[data-lote="${CSS.escape(loteAbierto)}"]`);
    if (item) pintarDetalleLote(item.querySelector('.detalle-lote'), loteAbierto);
  }
}

async function pintarDetalleLote(caja, id, filtro = 'todos') {
  caja.innerHTML = esqueleto(1);
  const r = await obtener('detalleLote', { id });
  if (!r.ok) { caja.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
  const { lote, recibos } = r.data;
  const lista = recibos.filter((x) => filtro === 'todos' || (filtro === 'sinabrir' ? !x.visto : !x.conforme));
  caja.innerHTML = `<div class="fila">
      <label>Mostrar <select id="filtro-lote"><option value="todos">Todos (${recibos.length})</option><option value="sinabrir">Sin abrir (${recibos.filter((x) => !x.visto).length})</option><option value="sinconf">Sin «Recibí conforme» (${recibos.filter((x) => !x.conforme).length})</option></select></label>
      <button class="btn btn-sec btn-chico" id="csv-lote">Descargar Excel (CSV)</button></div>
    <div class="tabla-caja"><table><thead><tr><th>Colaborador</th><th>Visto</th><th>Recibí conforme</th><th></th></tr></thead><tbody>
      ${lista.map((x) => `<tr><td><b>${esc(x.nombre)}</b><br><span class="suave">${esc(x.clave)} · hoja ${x.pagina}</span></td>
        <td>${x.visto ? fechaHoraMin(x.visto) : '<span class="chip chip-neutro">No</span>'}</td>
        <td>${x.conforme ? `<span class="chip chip-ok">✓</span> ${fechaHoraMin(x.conforme)}` : '<span class="chip chip-neutro">Pendiente</span>'}</td>
        <td><button class="btn btn-sec btn-chico" data-pdf="${esc(x.id)}">PDF</button></td></tr>`).join('') || '<tr><td colspan="4" class="vacio">Nadie en este filtro.</td></tr>'}
    </tbody></table></div>`;
  const sel = caja.querySelector('#filtro-lote');
  sel.value = filtro;
  sel.addEventListener('change', () => pintarDetalleLote(caja, id, sel.value));
  caja.querySelector('#csv-lote').addEventListener('click', () => {
    const f = (ms) => (ms ? new Date(ms).toLocaleString('es-VE') : '');
    const filas = [['Colaborador', 'Cédula', 'Hoja', 'Visto', 'Recibí conforme'], ...recibos.map((x) => [x.nombre, x.clave, x.pagina, f(x.visto), f(x.conforme)])];
    descargar(`Recibos ${lote.concepto}.csv`, filas.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n'));
  });
  caja.querySelectorAll('[data-pdf]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const x = await llamar('verReciboRRHH', { id: b.dataset.pdf });
    if (!x.ok) return toast(x.message);
    descargarPdf(x.data.pdf, x.data.archivo);
  })));
}


// En el sitio de pruebas, una franja fija recuerda que no son los datos reales.
if (CONFIG.PRUEBAS) document.body.insertAdjacentHTML('afterbegin', `<div class="franja-pruebas">Sitio de PRUEBAS${CONFIG.API_URL ? '' : ' · falta la URL del Apps Script de pruebas en config.js'}</div>`);
iniciarInstalacion(registrarServiceWorker);
arrancar();

/* ---------- RRHH: Omega Capital (cestaticket y Omega Transferencia por quincena, en 4 lotes) ---------- */

const usd = (n) => '$' + (Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (x) => (Number(x) * 100).toLocaleString('es-VE', { maximumFractionDigits: 2 }) + ' %';
const NOMBRE_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const etiquetaMes = (m) => `${NOMBRE_MES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
/** Nombre legible para los archivos de Omega: «Cestaticket 2Q diciembre 2026 PCA.txt». */
const nombreArchivoOmega = (concepto, quincena, mes, empresa, ext = 'txt') => `${concepto} ${quincena}Q ${etiquetaMes(mes)} ${empresa}.${ext}`;
const etiquetaQ = (q) => `${q.quincena}.ª quincena de ${etiquetaMes(q.mes)}`;
const numVe = (v) => (String(v).trim() === '' ? '' : Number(String(v).replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')));
let omegaUI = { vista: 'inicio', id: '', lote: '', buscar: '', filtro: '' };
const irOmega = (panel, cambios) => { Object.assign(omegaUI, cambios); panelOmega(panel); };

async function panelOmega(panel) {
  panel.innerHTML = `<section class="tarjeta"><h2>Omega Capital</h2>${esqueleto(2)}</section>`;
  try {
    if (omegaUI.vista === 'quincena') return await vistaProcesoQuincena(panel);
    if (omegaUI.vista === 'lote') return await vistaLoteOmega(panel);
    if (omegaUI.vista === 'tarjetas') return await vistaTarjetasOmega(panel);
    if (omegaUI.vista === 'beneficios') return await vistaBeneficiosOmega(panel);
    if (omegaUI.vista === 'empresas') return await vistaEmpresasOmega(panel);
    if (omegaUI.vista === 'nuevos') return await vistaNuevosBeneficiarios(panel);
    return await vistaInicioQuincena(panel);
  } catch (ex) { panel.innerHTML = `<p class="error-msg">${esc(ex.message || 'Error')}</p>`; }
}
function respuestaOmega(panel, r) {
  if (r.ok) return r.data;
  if (r.code === 'SESION') { toast(r.message); arrancar(); return null; }
  panel.innerHTML = `<p class="error-msg">${esc(r.message)}</p><div><button class="btn btn-sec btn-chico" id="om-volver">Volver</button></div>`;
  panel.querySelector('#om-volver').addEventListener('click', () => irOmega(panel, { vista: 'inicio' }));
  return null;
}
const volverOmega = (texto = 'Quincenas') => `<button class="btn btn-sec btn-chico" data-om-volver>‹ ${esc(texto)}</button>`;

async function vistaInicioOmega(panel) {
  const d = respuestaOmega(panel, await llamar('omegaInicio', {}));
  if (!d) return;
  const h = new Date(Date.now() - 4 * 3600e3), mesHoy = h.toISOString().slice(0, 7), qHoy = h.getUTCDate() <= 15 ? 1 : 2;
  const faltaRif = Object.entries(d.config.empresas).filter(([, e]) => !e.rif).map(([k]) => k);
  panel.innerHTML = `
    <section class="tarjeta">
      <div><h2>Omega Capital</h2><p class="suave">Cestaticket ($${d.config.parametros.cestaticket} al mes, a la tarjeta de alimentación) y Omega Transferencia (complemento de alimentación y otros beneficios en $). Cada quincena tiene 4 lotes: Cestaticket y Transferencia de PCA y de AIV. Los egresados no cobran: se les paga en la liquidación.</p></div>
      <form id="fq" class="form-vac" novalidate>
        <div class="fila">
          <label class="grow">Mes <input type="month" name="mes" value="${mesHoy}"></label>
          <label class="grow">Quincena <select name="quincena"><option value="1"${qHoy === 1 ? ' selected' : ''}>1.ª quincena (anticipo del 50 %)</option><option value="2"${qHoy === 2 ? ' selected' : ''}>2.ª quincena (resto del mes)</option></select></label>
          <label class="grow">Tasa estimada (Bs. por $) <input name="tasa" inputmode="decimal" placeholder="0,00"></label>
        </div>
        <div class="error-msg" id="err-q" hidden></div>
        <div><button class="btn" type="submit">Abrir quincena</button></div>
      </form>
    </section>
    <section class="tarjeta"><h2>Antes de empezar</h2>
      <div class="accesos">
        <button class="acceso acceso-azul" type="button" data-om-ir="tarjetas"><span class="acceso-texto"><b>Tarjetas de alimentación</b><span>${d.sinTarjeta} persona${d.sinTarjeta === 1 ? '' : 's'} sin tarjeta: su cestaticket va por Transferencia. Márcalas aquí.</span></span></button>
        <button class="acceso acceso-rojo" type="button" data-om-ir="beneficios"><span class="acceso-texto"><b>Beneficios de Omega Transferencia</b><span>${d.beneficiosCargados} persona${d.beneficiosCargados === 1 ? '' : 's'} con complemento, vehículo, bono o comisiones en $.</span></span></button>
        <button class="acceso acceso-oro" type="button" data-om-ir="nuevos"><span class="acceso-texto"><b>Nuevos beneficiarios</b><span>Archivo TXT para registrar en Omega a quienes ingresaron a la empresa.</span></span></button>
        <button class="acceso acceso-carbon" type="button" data-om-ir="empresas"><span class="acceso-texto"><b>Empresas y porcentajes</b><span>Razón social y RIF de cada empresa para el archivo de Omega; comisión, IVA y retención.</span>${faltaRif.length ? `<span class="chip chip-error">Falta el RIF de ${faltaRif.join(' y ')}</span>` : ''}</span></button>
      </div>
    </section>
    <section class="tarjeta"><h2>Quincenas</h2>
      ${d.quincenas.length ? `<div class="lista">${d.quincenas.map((q) => `<div class="item"><div class="item-cab"><div><b>${esc(etiquetaQ(q))}</b><p class="suave">Tasa Bs. ${q.tasa.toLocaleString('es-VE')} · ${q.validados} de 4 lotes validados</p></div>
        ${q.validados === 4 ? '<span class="chip chip-ok">Completa</span>' : '<span class="chip chip-espera">En proceso</span>'}</div>
        <div><button class="btn btn-chico" data-om-q="${esc(q.id)}">Abrir</button></div></div>`).join('')}</div>` : '<p class="vacio">Todavía no has abierto ninguna quincena.</p>'}
    </section>`;
  panel.querySelectorAll('[data-om-ir]').forEach((b) => b.addEventListener('click', () => irOmega(panel, { vista: b.dataset.omIr, buscar: '', filtro: '' })));
  panel.querySelectorAll('[data-om-q]').forEach((b) => b.addEventListener('click', () => irOmega(panel, { vista: 'quincena', id: b.dataset.omQ })));
  const f = panel.querySelector('#fq'), err = panel.querySelector('#err-q');
  f.addEventListener('submit', (e) => { e.preventDefault(); errorEn(err, ''); conBoton(f.querySelector('button'), async () => {
    const x = await llamar('omegaAbrirQuincena', { mes: f.mes.value, quincena: Number(f.quincena.value), tasa: numVe(f.tasa.value) });
    if (!x.ok) {
      if (x.code === 'DUPLICADO') return irOmega(panel, { vista: 'quincena', id: `${f.mes.value}-${f.quincena.value}` });
      return errorEn(err, x.message);
    }
    irOmega(panel, { vista: 'quincena', id: x.data.id });
  }); });
}

async function vistaQuincenaOmega(panel) {
  const q = respuestaOmega(panel, await llamar('omegaQuincena', { id: omegaUI.id }));
  if (!q) return;
  const hayValidados = q.lotes.some((l) => l.estado === 'VALIDADO');
  const total = q.lotes.reduce((t, l) => t + l.totales.subtotal, 0), totalOmega = q.lotes.reduce((t, l) => t + l.totales.totalPagar, 0);
  panel.innerHTML = `
    <div>${volverOmega()}</div>
    <section class="tarjeta">
      <div><h2>${esc(etiquetaQ(q))}</h2><p class="suave">${q.quincena === 1 ? 'Anticipo: 50 % del monto del mes en $ a la tasa estimada.' : '100 % del mes a la tasa estimada, menos lo pagado en la 1.ª quincena del mismo lote.'}</p></div>

      <form id="ft" class="fila" novalidate>
        <label class="grow">Tasa estimada (Bs. por $) <input name="tasa" inputmode="decimal" value="${q.tasa.toLocaleString('es-VE')}" ${hayValidados ? 'disabled' : ''}></label>
        ${hayValidados ? '<p class="suave">Para cambiar la tasa, reabre los lotes validados.</p>' : '<div><button class="btn btn-sec" type="submit">Cambiar tasa</button></div>'}
      </form>
      <div class="tiles">
        <div class="tile"><b>${bs(total)}</b><span>a los colaboradores</span></div>
        <div class="tile"><b>${bs(totalOmega)}</b><span>total a pagar a Omega</span><small>con comisión, IVA y retención</small></div>
        <div class="tile"><b>${q.lotes.filter((l) => l.estado === 'VALIDADO').length} de 4</b><span>lotes validados</span></div>
      </div>
    </section>
    <div class="lotes-omega">${q.lotes.map((l) => `
      <section class="tarjeta lote-omega">
        <div class="item-cab"><h3>${esc(l.nombre)}</h3>${l.estado === 'VALIDADO' ? '<span class="chip chip-ok">Validado</span>' : '<span class="chip chip-espera">Por validar</span>'}</div>
        <div class="cifras-lote"><div><b>${l.personas}</b><span>personas</span></div><div><b>${bs(l.totales.subtotal)}</b><span>monto del lote</span></div><div><b>${bs(l.totales.totalPagar)}</b><span>a pagar a Omega</span></div></div>
        ${l.excluidas ? `<p class="suave">${l.excluidas} excluida${l.excluidas === 1 ? '' : 's'} a mano.</p>` : ''}
        ${l.errores ? `<p class="error-msg">${l.errores} con cédula no válida.</p>` : l.avisos ? `<p class="suave">${l.avisos} aviso${l.avisos === 1 ? '' : 's'} para revisar.</p>` : ''}
        ${l.falta1Q ? '<p class="aviso">Primero valida este lote en la 1.ª quincena.</p>' : ''}
        <div><button class="btn btn-chico" data-om-lote="${l.id}">Entrar</button></div>
      </section>`).join('')}</div>
    ${hayValidados ? '' : '<div><button class="btn btn-sec btn-chico" id="om-elim">Eliminar esta quincena</button></div>'}`;
  panel.querySelector('[data-om-volver]').addEventListener('click', () => irOmega(panel, { vista: 'inicio' }));
  panel.querySelectorAll('[data-om-lote]').forEach((b) => b.addEventListener('click', () => irOmega(panel, { vista: 'lote', lote: b.dataset.omLote, buscar: '', filtro: '' })));
  const ft =   panel.querySelector('#ft');
  ft.addEventListener('submit', (e) => { e.preventDefault(); conBoton(ft.querySelector('button'), async () => {
    const x = await llamar('omegaCambiarTasa', { id: q.id, tasa: numVe(ft.tasa.value) });
    if (!x.ok) return toast(x.message);
    toast('Tasa cambiada.'); panelOmega(panel);
  }); });
  panel.querySelector('#om-elim')?.addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
    if (!confirm(`¿Eliminar la ${etiquetaQ(q)}?`)) return;
    const x = await llamar('omegaEliminarQuincena', { id: q.id });
    if (!x.ok) return toast(x.message);
    irOmega(panel, { vista: 'inicio' });
  }));
}

async function vistaLoteOmega(panel) {
  const d = respuestaOmega(panel, await llamar('omegaLote', { id: omegaUI.id, lote: omegaUI.lote }));
  if (!d) return;
  pintarLoteOmega(panel, d);
}

function pintarLoteOmega(panel, d) {
  const q = d.quincena, l = d.lote, validado = d.estado === 'VALIDADO', r = d.resumen, p = d.parametros;
  const norm = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const busq = norm(omegaUI.buscar || '');
  const lineas = d.lineas.filter((x) => (!busq || norm(x.nombre).includes(busq) || String(x.cedula).includes(busq))
    && (omegaUI.filtro !== 'avisos' || x.avisos.length) && (omegaUI.filtro !== 'excluidas' || x.excluida) && (omegaUI.filtro !== 'ajustadas' || x.ajustado));
  const detalle = (x) => Object.entries(x.detalle || {}).filter(([, v]) => v > 0).map(([k, v]) => `${{ cestaticket: 'Cestaticket', complemento: 'Complemento', vehiculo: 'Vehículo', bono: 'Bono', comisiones: 'Comisiones' }[k] || k} ${usd(v)}`).join(' · ');
  const notas = (x) => [x.sinTarjeta && l.tipo === 'TRANSFERENCIA' && x.detalle && x.detalle.cestaticket ? 'sin tarjeta' : '', x.ingresoMes ? `ingresó en el mes (${x.dias} días)` : '', x.sinAnticipo ? 'sin anticipo: ingresó tras el 15' : '', x.ajustado ? `calculado ${bs(x.calculado)}` : ''].filter(Boolean);
  panel.innerHTML = `
    <div>${volverOmega(etiquetaQ(q))}</div>
    <section class="tarjeta">
      <div class="item-cab"><div><h2>${esc(l.nombre)}</h2><p class="suave">${esc(etiquetaQ(q))} · tasa Bs. ${q.tasa.toLocaleString('es-VE')} · ${esc(d.empresa.razonSocial)} · RIF ${esc(d.empresa.rif || 'sin definir')}</p></div>
        ${validado ? `<span class="chip chip-ok">Validado ${esc(fechaHora(d.validado))}</span>` : '<span class="chip chip-espera">Por validar</span>'}</div>
      <div class="tiles">
        <div class="tile"><b>${r.personas}</b><span>personas en el archivo</span>${r.excluidas ? `<small>${r.excluidas} excluida${r.excluidas === 1 ? '' : 's'}</small>` : ''}</div>
        <div class="tile"><b>${usd(r.usd)}</b><span>monto del mes en $</span></div>
        <div class="tile"><b>${bs(r.totales.subtotal)}</b><span>monto del lote</span></div>
        <div class="tile"><b>${bs(r.totales.totalPagar)}</b><span>a pagar a Omega</span><small>comisión ${bs(r.totales.comision)} · IVA ${bs(r.totales.iva)} · retención −${bs(r.totales.retencion)}</small></div>
      </div>
      ${r.errores ? `<p class="error-msg">${r.errores} persona(s) con cédula no válida: corrígela en Empleados o exclúyela.</p>` : ''}
      <div class="fila">
        ${validado ? '<button class="btn" id="om-txt">Generar archivo TXT</button><button class="btn btn-sec" id="om-reabrir">Reabrir lote</button>' : '<button class="btn" id="om-validar">Validar lote</button>'}
        <button class="btn btn-sec" id="om-xls">Descargar Excel</button>
      </div>
      ${validado ? '' : `<p class="suave">Revisa personas y montos. Puedes excluir a alguien o cambiar su monto en Bs.${q.quincena === 2 ? ' En «Anticipo 1Q» puedes poner a mano lo que cobró en la 1.ª quincena (si lo borras, vuelve al calculado).' : ''} Al validar, el lote queda fijo y se puede generar el TXT para Omega.</p>`}
    </section>
    <section class="tarjeta">
      <div class="fila">
        <label class="grow">Buscar <input id="q-om" value="${esc(omegaUI.buscar)}" placeholder="Nombre o cédula"></label>
        <label>Ver <select id="f-om"><option value="">Todas (${d.lineas.length})</option><option value="avisos"${omegaUI.filtro === 'avisos' ? ' selected' : ''}>Con avisos</option><option value="ajustadas"${omegaUI.filtro === 'ajustadas' ? ' selected' : ''}>Monto cambiado</option><option value="excluidas"${omegaUI.filtro === 'excluidas' ? ' selected' : ''}>Excluidas</option></select></label>
      </div>
      <div class="tabla-caja"><table class="tabla-omega"><thead><tr><th>Colaborador</th><th class="num">Cédula</th><th class="num">Mes en $</th>${q.quincena === 2 ? '<th class="num">Anticipo 1Q</th>' : ''}<th class="num">Monto Bs.</th>${l.tipo === 'TRANSFERENCIA' ? '<th class="num">Adicional Bs.</th>' : ''}${validado ? '' : '<th>Incluir</th>'}</tr></thead>
      <tbody>${lineas.map((x) => `<tr class="${x.excluida ? 'inactivo' : ''}">
        <td><b>${esc(x.nombre)}</b><br><span class="suave">${esc(detalle(x))}${notas(x).length ? ' · ' + notas(x).map(esc).join(' · ') : ''}</span>
          ${x.avisos.map((a) => `<span class="chip chip-${a.tipo === 'error' ? 'error' : 'espera'}">${esc(a.texto)}</span>`).join(' ')}</td>
        <td class="num">${esc(x.cedula)}</td><td class="num">${usd(x.usd)}</td>${q.quincena === 2 ? `<td class="num">${validado || x.excluida || x.agregada ? bs(x.anticipoBs) : `<input class="monto-om${x.anticipoOrigen === 'manual' ? ' ajustado' : ''}" data-anticipo="${esc(x.clave)}" value="${(x.anticipoBs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })}" inputmode="decimal" aria-label="Anticipo de la 1.ª quincena en Bs.">`}${x.anticipoOrigen && !validado ? `<br><span class="suave">${{ manual: 'a mano', tasa1Q: 'con tasa de la 1Q', '1Q': 'pagado en la 1Q' }[x.anticipoOrigen] || ''}</span>` : ''}</td>` : ''}
        <td class="num">${validado || x.excluida || x.agregada ? `<b>${bs(x.montoBs - (validado ? 0 : x.adicional || 0))}</b>` : `<input class="monto-om${x.ajustado ? ' ajustado' : ''}" data-monto="${esc(x.clave)}" value="${(x.montoBs - (x.adicional || 0)).toLocaleString('es-VE', { minimumFractionDigits: 2 })}" inputmode="decimal" aria-label="Monto en Bs.">`}</td>
        ${l.tipo === 'TRANSFERENCIA' ? `<td class="num">${validado ? (x.detalle && x.detalle.adicionalBs ? `${bs(x.detalle.adicionalBs)}<br><span class="suave">${esc(x.detalle.notaAdicional || '')}</span>` : '') : `<input class="monto-om${x.adicional ? ' ajustado' : ''}" data-adic="${esc(x.clave)}" value="${x.adicional ? x.adicional.toLocaleString('es-VE', { minimumFractionDigits: 2 }) : ''}" placeholder="0,00" inputmode="decimal" aria-label="Monto adicional">${x.notaAdicional ? `<br><span class="suave">${esc(x.notaAdicional)}</span>` : ''}`}</td>` : ''}
        ${validado ? '' : `<td><input type="checkbox" data-incluir="${esc(x.clave)}"${x.excluida ? '' : ' checked'} aria-label="Incluir en el lote"></td>`}</tr>`).join('') || '<tr><td colspan="7" class="vacio">Nadie coincide.</td></tr>'}</tbody></table></div>
      ${l.tipo === 'TRANSFERENCIA' && !validado ? `<label class="buscador-nom">Agregar a alguien con un monto adicional en esta quincena <input id="busca-adic" placeholder="Nombre o cédula" autocomplete="off"><div id="res-adic" class="resultados-nom" hidden></div></label>` : ''}
    </section>`;
  panel.querySelector('[data-om-volver]').addEventListener('click', () => irOmega(panel, { vista: 'quincena' }));
  panel.querySelectorAll('[data-adic]').forEach((i) => i.addEventListener('change', () => {
    const v = numVe(i.value); if (v !== '' && !isFinite(v)) { toast('Monto no válido.'); return; }
    const nota = v ? (prompt('¿Por qué es este monto adicional? (opcional)', (d.lineas.find((x) => x.clave === i.dataset.adic) || {}).notaAdicional || '') || '') : '';
    ajustar(i.dataset.adic, { adicional: v === '' ? 0 : v, nota });
  }));
  const ba = panel.querySelector('#busca-adic');
  if (ba) {
    const ra = panel.querySelector('#res-adic'); let tb;
    ba.addEventListener('input', () => { clearTimeout(tb); tb = setTimeout(async () => {
      if (ba.value.trim().length < 2) { ra.hidden = true; return; }
      const x = await llamar('listarEmpleados', { buscar: ba.value.trim() });
      const lista = x.ok ? x.data.empleados.filter((e) => e.estado !== 'Inactivo' && e.empresa === l.empresa).slice(0, 8) : [];
      ra.innerHTML = lista.map((e) => `<button type="button" class="opcion-nom" data-agr="${esc(e.clave)}"${d.lineas.some((y) => y.clave === e.clave) ? ' disabled' : ''}><b>${esc(e.nombre)}</b><span>${esc(e.clave)}${e.puesto ? ' · ' + esc(e.puesto) : ''}${d.lineas.some((y) => y.clave === e.clave) ? ' · ya está en el lote' : ''}</span></button>`).join('') || `<p class="suave">Nadie activo de ${esc(l.empresa)} coincide.</p>`;
      ra.hidden = false;
      ra.querySelectorAll('[data-agr]').forEach((o) => o.addEventListener('click', () => {
        const monto = numVe(prompt('Monto adicional en Bs.:') || ''); if (!(monto > 0)) return;
        const nota = prompt('¿Por qué? (opcional)') || '';
        ajustar(o.dataset.agr, { adicional: monto, nota, agregar: true });
      }));
    }, 300); });
  }
  const ajustar = async (clave, cambio) => {
    const x = await llamar('omegaAjustarLinea', { id: q.id, lote: l.id, clave, cambio });
    if (!x.ok) return toast(x.message);
    pintarLoteOmega(panel, x.data);
  };
  panel.querySelectorAll('[data-anticipo]').forEach((i) => i.addEventListener('change', () => {
    const v = numVe(i.value);
    if (v !== '' && !(v >= 0)) { toast('Anticipo no válido.'); return; }
    ajustar(i.dataset.anticipo, { anticipo: v === '' ? null : v });
  }));
  panel.querySelectorAll('[data-incluir]').forEach((c) => c.addEventListener('change', () => ajustar(c.dataset.incluir, { excluir: !c.checked })));
  panel.querySelectorAll('[data-monto]').forEach((i) => i.addEventListener('change', () => {
    const linea = d.lineas.find((x) => x.clave === i.dataset.monto), v = numVe(i.value);
    if (v !== '' && !(v >= 0)) { toast('Monto no válido.'); return; }
    ajustar(i.dataset.monto, { monto: v === '' || (linea.calculado != null && Math.abs(v - linea.calculado) < 0.005) ? null : v });
  }));
  const qi = panel.querySelector('#q-om'); let tq;
  qi.addEventListener('input', () => { clearTimeout(tq); tq = setTimeout(() => { omegaUI.buscar = qi.value; pintarLoteOmega(panel, d); const n = panel.querySelector('#q-om'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); });
  panel.querySelector('#f-om').addEventListener('change', (e) => { omegaUI.filtro = e.target.value; pintarLoteOmega(panel, d); });
  panel.querySelector('#om-validar')?.addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
    if (!confirm(`¿Validar «${l.nombre}» con ${r.personas} personas por ${bs(r.totales.subtotal)}? Quedará fijo y podrás generar el TXT.`)) return;
    const x = await llamar('omegaValidarLote', { id: q.id, lote: l.id });
    if (!x.ok) return toast(x.message);
    toast('Lote validado.'); pintarLoteOmega(panel, x.data);
  }));
  panel.querySelector('#om-reabrir')?.addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
    if (!confirm('¿Reabrir el lote? Se volverá a calcular con los datos actuales y tendrás que validarlo de nuevo.')) return;
    const x = await llamar('omegaReabrirLote', { id: q.id, lote: l.id });
    if (!x.ok) return toast(x.message);
    pintarLoteOmega(panel, x.data);
  }));
  panel.querySelector('#om-txt')?.addEventListener('click', () => {
    const h = new Date(Date.now() - 4 * 3600e3);
    const a = window.Omega.archivoDeposito({ razonSocial: d.empresa.razonSocial, rif: d.empresa.rif, fecha: { y: h.getUTCFullYear(), m: h.getUTCMonth() + 1, d: h.getUTCDate() }, lineas: d.lineas });
    if (a.error) { toast(a.error); return; }
    descargarTexto(nombreArchivoOmega(l.tipo === 'CESTATICKET' ? 'Cestaticket' : 'Transferencia', q.quincena, q.mes, l.empresa), a.contenido);
    toast(`Archivo generado: ${a.beneficiarios} beneficiarios por ${bs(a.total)}.`);
  });
  panel.querySelector('#om-xls').addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
    const XLSX = await cargarXlsx();
    const filas = d.lineas.map((x) => {
      const o = { 'Cédula': Number(x.cedula), Nombre: x.nombre, 'Mes en $': x.usd };
      Object.entries(x.detalle || {}).forEach(([k, v]) => { o[k] = v; });
      if (q.quincena === 2) o['Anticipo 1Q (Bs.)'] = x.anticipoBs;
      o['Monto (Bs.)'] = x.montoBs; o.Estado = x.excluida ? 'Excluida' : x.ajustado ? 'Monto cambiado' : '';
      return o;
    });
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filas), 'Detalle');
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([['Lote', l.nombre], ['Quincena', etiquetaQ(q)], ['Tasa', q.tasa], ['Personas', r.personas], ['Monto del lote', r.totales.subtotal],
      [`Comisión (${pct(p.comision)})`, r.totales.comision], [`IVA (${pct(p.iva)})`, r.totales.iva], [`Retención (${pct(p.retencion)})`, r.totales.retencion], ['Total a pagar a Omega', r.totales.totalPagar]]), 'Totales');
    XLSX.writeFile(libro, nombreArchivoOmega(l.tipo === 'CESTATICKET' ? 'Cestaticket' : 'Transferencia', q.quincena, q.mes, l.empresa, 'xlsx'));
  }));
}

/** Descarga un texto tal cual (latin-1, como el archivo que genera Excel en Windows). */
function descargarTexto(nombre, texto) {
  const bytes = Uint8Array.from(texto, (c) => { const n = c.charCodeAt(0); return n < 256 ? n : 63; });
  const url = URL.createObjectURL(new Blob([bytes], { type: 'text/plain' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function vistaTarjetasOmega(panel) {
  const lista = respuestaOmega(panel, await llamar('omegaTarjetas', {}));
  if (!lista) return;
  const pintar = () => {
    const norm = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase(), b = norm(omegaUI.buscar || '');
    const vis = lista.filter((x) => (!b || norm(x.nombre).includes(b) || x.clave.includes(b)) && (omegaUI.filtro !== 'sin' || x.sinTarjeta) && (omegaUI.filtro !== 'recientes' || x.reciente));
    panel.innerHTML = `<div>${volverOmega()}</div>
      <section class="tarjeta"><div><h2>Tarjetas de alimentación</h2><p class="suave">Marca a quien <b>no tiene tarjeta</b>: su cestaticket se paga por Omega Transferencia. Quien ingresa en el mes cobra el proporcional por Transferencia aunque no lo marques. ${lista.filter((x) => x.sinTarjeta).length} sin tarjeta de ${lista.length} activos.</p></div>
        <div class="fila"><label class="grow">Buscar <input id="q-om" value="${esc(omegaUI.buscar)}" placeholder="Nombre o cédula"></label>
          <label>Ver <select id="f-om"><option value="">Todos</option><option value="sin"${omegaUI.filtro === 'sin' ? ' selected' : ''}>Sin tarjeta</option><option value="recientes"${omegaUI.filtro === 'recientes' ? ' selected' : ''}>Ingresos recientes</option></select></label></div>
        <div class="tabla-caja"><table class="tabla-omega"><thead><tr><th>Colaborador</th><th>Empresa</th><th>Ingreso</th><th>Sin tarjeta</th></tr></thead><tbody>
        ${vis.map((x) => `<tr><td><b>${esc(x.nombre)}</b><br><span class="suave">${esc(x.clave)} · ${esc(x.organizacion)}</span></td><td>${esc(x.empresa)}</td>
          <td>${esc(x.ingreso)}${x.reciente ? ' <span class="chip chip-austral">reciente</span>' : ''}</td><td><input type="checkbox" data-tarj="${esc(x.clave)}"${x.sinTarjeta ? ' checked' : ''} aria-label="Sin tarjeta"></td></tr>`).join('') || '<tr><td colspan="4" class="vacio">Nadie coincide.</td></tr>'}
        </tbody></table></div></section>`;
    panel.querySelector('[data-om-volver]').addEventListener('click', () => irOmega(panel, { vista: 'inicio' }));
    panel.querySelectorAll('[data-tarj]').forEach((c) => c.addEventListener('change', async () => {
      const x = await llamar('omegaMarcarTarjeta', { claves: [c.dataset.tarj], sinTarjeta: c.checked });
      if (!x.ok) { toast(x.message); c.checked = !c.checked; return; }
      lista.find((y) => y.clave === c.dataset.tarj).sinTarjeta = c.checked; toast(c.checked ? 'Marcado sin tarjeta.' : 'Con tarjeta.');
    }));
    const qi = panel.querySelector('#q-om'); let tq;
    qi.addEventListener('input', () => { clearTimeout(tq); tq = setTimeout(() => { omegaUI.buscar = qi.value; pintar(); const n = panel.querySelector('#q-om'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); });
    panel.querySelector('#f-om').addEventListener('change', (e) => { omegaUI.filtro = e.target.value; pintar(); });
  };
  pintar();
}

async function vistaBeneficiosOmega(panel) {
  const lista = respuestaOmega(panel, await llamar('omegaBeneficios', {}));
  if (!lista) return;
  const suma = (k) => lista.reduce((t, b) => t + (b[k] || 0), 0);
  panel.innerHTML = `<div>${volverOmega()}</div>
    <section class="tarjeta"><div><h2>Beneficios de Omega Transferencia</h2><p class="suave">Sube el Excel de complemento de alimentación (columnas «Cédula», «Monto de complemento de alimentación aprobado» y, si las trae, «Ayuda de vehículo», «Bono especial» y «Comisiones garantizadas»). Reemplaza la lista completa. Los cambios se aplican a los lotes que aún no estén validados.</p></div>
      <div class="fila"><label class="grow">Excel <input type="file" id="arch-om" accept=".xlsx,.xls,.csv"></label><label class="grow" id="lbl-hoja-om" hidden>Hoja <select id="hoja-om"></select></label></div>
      <div id="previa-om"></div></section>
    <section class="tarjeta"><div><h2>Agregar o cambiar a una persona</h2><p class="suave">Para ingresos nuevos o un ajuste puntual, sin volver a cargar el Excel. Busca entre los colaboradores activos y coloca sus montos en $.</p></div>
      <label>Buscar <input type="search" id="buscar-om" placeholder="Nombre o cédula" autocomplete="off"></label>
      <div id="res-om" class="lista"></div></section>
    <section class="tarjeta"><h2>${lista.length} personas</h2><p class="suave">Al mes: complemento ${usd(suma('complemento'))} · vehículo ${usd(suma('vehiculo'))} · bono ${usd(suma('bono'))} · comisiones ${usd(suma('comisiones'))}.</p>
      <div class="tabla-caja"><table class="tabla-omega"><thead><tr><th>Colaborador</th><th class="num">Complemento</th><th class="num">Vehículo</th><th class="num">Bono</th><th class="num">Comisiones</th><th></th></tr></thead><tbody>
      ${lista.map((b) => `<tr><td><b>${esc(b.nombre)}</b><br><span class="suave">${esc(b.clave)}</span></td>${['complemento', 'vehiculo', 'bono', 'comisiones'].map((k) => `<td class="num">${b[k] ? usd(b[k]) : '<span class="suave">—</span>'}</td>`).join('')}
        <td><button class="btn btn-sec btn-chico" data-editar-om="${esc(b.clave)}">Editar</button></td></tr>`).join('') || '<tr><td colspan="6" class="vacio">Todavía no hay beneficios cargados.</td></tr>'}</tbody></table></div></section>`;
  panel.querySelector('[data-om-volver]').addEventListener('click', () => irOmega(panel, { vista: 'inicio' }));
  panel.querySelectorAll('[data-editar-om]').forEach((b) => b.addEventListener('click', () => editarBeneficioOmega(panel, lista.find((x) => x.clave === b.dataset.editarOm))));
  activarCargaOmega(panel);
  const buscar = panel.querySelector('#buscar-om'), res = panel.querySelector('#res-om');
  let espera = null, turno = 0;
  buscar.addEventListener('input', () => {
    clearTimeout(espera);
    const q = buscar.value.trim();
    if (q.length < 3) { res.innerHTML = q ? '<p class="suave">Escribe al menos 3 letras o números.</p>' : ''; return; }
    espera = setTimeout(async () => {
      const mio = ++turno;
      res.innerHTML = '<p class="suave">Buscando…</p>';
      const r = await llamar('listarEmpleados', { buscar: q });
      if (mio !== turno) return;
      if (!r.ok) { res.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
      const activos = r.data.empleados.filter((e) => e.estado !== 'Inactivo').slice(0, 15);
      res.innerHTML = activos.length ? activos.map((e) => {
        const ya = lista.find((x) => x.clave === e.clave);
        return `<div class="item"><div class="item-cab"><div><b>${esc(e.nombre)}</b><p class="suave">${esc(e.clave)} · ${esc(e.empresa || '')}${e.puesto ? ` · ${esc(e.puesto)}` : ''}${ya ? ' · ya tiene beneficios' : ''}</p></div>
          <button class="btn ${ya ? 'btn-sec' : ''} btn-chico" data-agregar-om="${esc(e.clave)}">${ya ? 'Editar' : 'Agregar'}</button></div></div>`;
      }).join('') : '<p class="vacio">No hay colaboradores activos con ese nombre o cédula.</p>';
      res.querySelectorAll('[data-agregar-om]').forEach((b) => b.addEventListener('click', () => {
        const e = activos.find((x) => x.clave === b.dataset.agregarOm);
        editarBeneficioOmega(panel, lista.find((x) => x.clave === e.clave) || { clave: e.clave, nombre: e.nombre });
      }));
    }, 300);
  });
}

function activarCargaOmega(panel) {
  const arch = panel.querySelector('#arch-om'), lbl = panel.querySelector('#lbl-hoja-om'), sel = panel.querySelector('#hoja-om'), previa = panel.querySelector('#previa-om');
  let libro = null;
  const mostrar = async () => {
    const XLSX = await cargarXlsx();
    const m = XLSX.utils.sheet_to_json(libro.Sheets[sel.value], { header: 1, defval: null, raw: true });
    const r = window.Omega.leerExcelBeneficios(m);
    if (r.error || !r.filas.length) { previa.innerHTML = `<p class="error-msg">${esc(r.error || 'Esa hoja no trae personas.')}</p>`; return; }
    const sum = (k) => r.filas.reduce((t, x) => t + x[k], 0);
    previa.innerHTML = `<p class="aviso">Hoja «${esc(sel.value)}»: <b>${r.filas.length} personas</b>. Complemento ${usd(sum('complemento'))} · vehículo ${usd(sum('vehiculo'))} · bono ${usd(sum('bono'))} · comisiones ${usd(sum('comisiones'))} al mes.
      ${r.faltan.length ? `<br>Sin columna de: ${r.faltan.join(', ')} (quedan en 0).` : ''}</p>
      <div class="fila"><button class="btn" id="subir-om">Reemplazar los beneficios con esta hoja</button></div>`;
    previa.querySelector('#subir-om').addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
      const x = await llamar('omegaImportarBeneficios', { filas: r.filas });
      if (!x.ok) { previa.innerHTML = `<p class="error-msg">${esc(x.message)}</p>`; return; }
      toast(`${x.data.cargados} personas con beneficios cargados.`);
      await panelOmega(panel);
      if (x.data.noEncontrados.length || x.data.porNombre) {
        panel.querySelector('#previa-om').innerHTML = `<p class="${x.data.noEncontrados.length ? 'error-msg' : 'aviso'}">Cargados: ${x.data.cargados}${x.data.porNombre ? ` (${x.data.porNombre} por nombre)` : ''}.
          ${x.data.noEncontrados.length ? `<br><b>${x.data.noEncontrados.length} no están en Empleados</b> y no se cargaron: ${x.data.noEncontrados.map((n) => esc(`${n.nombre || ''} (${n.cedula})`)).join(', ')}.` : ''}</p>`;
      }
    }));
  };
  arch.addEventListener('change', async () => {
    previa.innerHTML = ''; if (!arch.files[0]) return;
    try {
      libro = await leerLibro(arch.files[0]);
      const nombres = libro.SheetNames.filter((n) => !/^hoja\d*$/i.test(n));
      const usar = nombres.length ? nombres : libro.SheetNames;
      sel.innerHTML = usar.map((n) => `<option>${esc(n)}</option>`).join('');
      const h = new Date(Date.now() - 4 * 3600e3), mesNom = NOMBRE_MES[h.getUTCMonth()].toUpperCase();
      sel.value = usar.find((n) => n.toUpperCase().includes(mesNom)) || usar[usar.length - 1];
      lbl.hidden = usar.length < 2;
      sel.onchange = () => mostrar().catch((ex) => { previa.innerHTML = `<p class="error-msg">${esc(ex.message)}</p>`; });
      await mostrar();
    } catch (ex) { previa.innerHTML = `<p class="error-msg">${esc(ex.message || 'No se pudo leer el Excel.')}</p>`; }
  });
}

function editarBeneficioOmega(panel, b) {
  if (!b) return;
  dlg.innerHTML = `<form id="fbo" novalidate><h2>Beneficios en $ · ${esc(b.nombre)}</h2>
    <p class="suave">Montos mensuales en dólares que se pagan por Omega Transferencia.</p>
    ${[['complemento', 'Complemento de alimentación'], ['vehiculo', 'Ayuda de vehículo'], ['bono', 'Bono especial'], ['comisiones', 'Comisiones garantizadas']].map(([k, t]) =>
      `<label>${t} ($) <input name="${k}" inputmode="decimal" value="${b[k] || 0}"></label>`).join('')}
    <div class="error-msg" id="err" hidden></div>
    <div class="fila"><button class="btn grow" type="submit">Guardar</button><button class="btn btn-sec" type="button" id="no">Cerrar</button></div></form>`;
  const f = dlg.querySelector('#fbo'), err = dlg.querySelector('#err');
  dlg.querySelector('#no').addEventListener('click', () => dlg.close());
  f.addEventListener('submit', (e) => { e.preventDefault(); conBoton(f.querySelector('button[type=submit]'), async () => {
    const montos = {}; ['complemento', 'vehiculo', 'bono', 'comisiones'].forEach((k) => { montos[k] = f[k].value.replace(',', '.'); });
    const x = await llamar('omegaEditarBeneficio', { clave: b.clave, montos });
    if (!x.ok) return errorEn(err, x.message);
    dlg.close(); toast('Beneficios guardados.'); panelOmega(panel);
  }); });
  dlg.showModal();
}

async function vistaEmpresasOmega(panel) {
  const d = respuestaOmega(panel, await llamar('omegaInicio', {}));
  if (!d) return;
  const e = d.config.empresas, p = d.config.parametros, pc = (x) => (x * 100).toString().replace('.', ',');
  panel.innerHTML = `<div>${volverOmega()}</div>
    <section class="tarjeta"><div><h2>Empresas y porcentajes</h2><p class="suave">La razón social y el RIF van en el archivo TXT de Omega (y dan el nombre al archivo: DEP + razón social + fecha).</p></div>
      <form id="fe" class="form-vac" novalidate>
        ${Object.keys(e).map((k) => `<h3>${esc(k)}</h3><div class="fila">
          <label class="grow">Razón social <input name="rs_${k}" value="${esc(e[k].razonSocial)}"></label>
          <label class="grow">RIF <input name="rif_${k}" value="${esc(e[k].rif)}" placeholder="J123456789"></label></div>`).join('')}
        <h3>Porcentajes</h3>
        <div class="fila">
          <label class="grow">Cestaticket ($ al mes) <input name="cestaticket" inputmode="decimal" value="${p.cestaticket}"></label>
          <label class="grow">Comisión Omega (%) <input name="comision" inputmode="decimal" value="${pc(p.comision)}"></label>
          <label class="grow">IVA (%) <input name="iva" inputmode="decimal" value="${pc(p.iva)}"></label>
          <label class="grow">Retención del IVA (%) <input name="retencion" inputmode="decimal" value="${pc(p.retencion)}"></label>
        </div>
        <div class="error-msg" id="err-e" hidden></div>
        <div><button class="btn" type="submit">Guardar</button></div>
      </form></section>`;
  panel.querySelector('[data-om-volver]').addEventListener('click', () => irOmega(panel, { vista: 'inicio' }));
  const f = panel.querySelector('#fe'), err = panel.querySelector('#err-e');
  f.addEventListener('submit', (ev) => { ev.preventDefault(); errorEn(err, ''); conBoton(f.querySelector('button'), async () => {
    const empresas = {}; Object.keys(e).forEach((k) => { empresas[k] = { razonSocial: f['rs_' + k].value, rif: f['rif_' + k].value }; });
    const fr = (v) => (String(v).trim() === '' ? '' : Number(String(v).replace(',', '.')) / 100);
    const x = await llamar('omegaGuardarConfig', { empresas, parametros: { cestaticket: String(f.cestaticket.value).replace(',', '.'), comision: fr(f.comision.value), iva: fr(f.iva.value), retencion: fr(f.retencion.value) } });
    if (!x.ok) return errorEn(err, x.message);
    toast('Guardado.'); irOmega(panel, { vista: 'inicio' });
  }); });
}

/* ---------- RRHH: Nóminas especiales (el jefe solicita un pago especial; Gestión Humana lo registra en la nómina) ---------- */

let subNom = 'solicitar';
let borradorNomina = { concepto: '', moneda: 'Bs.', fechaPago: '', observacion: '', items: [] };
const ESTADOS_NOM = { SOLICITADA: ['Por registrar', 'espera'], REGISTRADA: ['Registrada', 'ok'], RECHAZADA: ['Rechazada', 'error'], CANCELADA: ['Cancelada', 'neutro'] };
const montoNom = (n, moneda) => (moneda === '$' ? usd(n) : bs(n));

async function panelNominas(panel) {
  const r = await llamar('listarNominasEspeciales', {});
  if (!r.ok) { if (r.code === 'SESION') { toast(r.message); return arrancar(); } panel.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
  const { yo, solicitudes } = r.data, pend = solicitudes.filter((x) => x.estado === 'SOLICITADA');
  const SUB = [['solicitar', 'Solicitar nómina'], ['pendientes', `Por registrar${pend.length ? ` (${pend.length})` : ''}`], ['historial', 'Historial']];
  panel.innerHTML = `<div class="submodulos" role="tablist">${SUB.map(([k, t]) => `<button class="submodulo" role="tab" data-sub="${k}" aria-selected="${k === subNom}">${t}</button>`).join('')}</div><div id="sub"></div>`;
  panel.querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => { subNom = b.dataset.sub; panelNominas(panel); }));
  const sub = panel.querySelector('#sub');
  if (subNom === 'pendientes') return pintarListaNominas(panel, sub, pend, yo, true);
  if (subNom === 'historial') return pintarListaNominas(panel, sub, solicitudes, yo, false);
  return pintarSolicitarNomina(panel, sub);
}

function pintarSolicitarNomina(panel, sub) {
  const b = borradorNomina, total = b.items.reduce((t, x) => t + (Number(x.monto) || 0), 0);
  sub.innerHTML = `<section class="tarjeta">
      <div><h2>Solicitar nómina de pago especial</h2><p class="suave">Busca a cada persona, asígnale el monto y envía la solicitud. Gestión Humana la recibe con cédula, nombre y monto para registrarla en el sistema de nómina.</p></div>
      <form id="fnom" class="form-vac" novalidate>
        <div class="fila">
          <label class="grow">Concepto <input name="concepto" maxlength="120" value="${esc(b.concepto)}" placeholder="Ej.: Bono por cierre de inventario"></label>
          <label>Moneda <select name="moneda">${['Bs.', '$'].map((m) => `<option${m === b.moneda ? ' selected' : ''}>${m}</option>`).join('')}</select></label>
          <label>Fecha de pago (opcional) <input type="date" name="fechaPago" value="${esc(b.fechaPago)}"></label>
        </div>
        <label>Observación (opcional) <textarea name="observacion" maxlength="500">${esc(b.observacion)}</textarea></label>
        <div class="carga-nom"><label class="grow">¿Te enviaron un Excel de comisiones? Cárgalo y el sistema busca a cada persona <input type="file" id="xls-nom" accept=".xlsx,.xls"></label></div>
        <div id="cruce-nom"></div>
        <label class="buscador-nom">Agregar persona <input id="busca-nom" placeholder="Escribe el nombre o la cédula" autocomplete="off"><div id="res-nom" class="resultados-nom" hidden></div></label>
        <div class="tabla-caja"><table class="tabla-omega"><thead><tr><th>Colaborador</th><th class="num">Cédula</th><th>Empresa</th><th class="num">Monto (${esc(b.moneda)})</th><th></th></tr></thead><tbody>
          ${b.items.map((x, i) => `<tr><td><b>${esc(x.nombre)}</b><br><span class="suave">${esc(x.manual ? 'No está en el CAC: escrita a mano' : x.puesto || '')}${x.nombresReporte && x.nombresReporte.length ? ' · en el Excel: ' + esc(x.nombresReporte.join(', ')) : ''}</span></td><td class="num">${esc(x.manual ? x.cedula : x.clave.slice(1))}</td><td>${esc(x.empresa || '')}</td>
            <td class="num"><input class="monto-om" data-monto-nom="${i}" value="${x.monto === '' || x.monto == null ? '' : Number(x.monto).toLocaleString('es-VE', { minimumFractionDigits: 2 })}" inputmode="decimal" placeholder="0,00" aria-label="Monto"></td>
            <td><button class="btn btn-sec btn-chico" type="button" data-quitar-nom="${i}">Quitar</button></td></tr>`).join('') || '<tr><td colspan="5" class="vacio">Todavía no has agregado personas.</td></tr>'}
          </tbody>${b.items.length ? `<tfoot><tr class="fila-total"><td colspan="3"><b>${b.items.length} persona${b.items.length === 1 ? '' : 's'}</b></td><td class="num"><b>${montoNom(total, b.moneda)}</b></td><td></td></tr></tfoot>` : ''}</table></div>
        <div class="error-msg" id="err-nom" hidden></div>
        <div class="fila"><button class="btn" type="submit">Solicitar</button>${b.items.length ? '<button class="btn btn-sec" type="button" id="limpiar-nom">Empezar de nuevo</button>' : ''}</div>
      </form></section>`;
  const f = sub.querySelector('#fnom'), err = sub.querySelector('#err-nom');
  ['concepto', 'moneda', 'fechaPago', 'observacion'].forEach((k) => f[k].addEventListener('change', () => { b[k] = f[k].value; if (k === 'moneda') pintarSolicitarNomina(panel, sub); }));
  sub.querySelectorAll('[data-monto-nom]').forEach((i) => i.addEventListener('change', () => { b.items[Number(i.dataset.montoNom)].monto = numVe(i.value); pintarSolicitarNomina(panel, sub); }));
  sub.querySelectorAll('[data-quitar-nom]').forEach((x) => x.addEventListener('click', () => { b.items.splice(Number(x.dataset.quitarNom), 1); pintarSolicitarNomina(panel, sub); }));
  sub.querySelector('#limpiar-nom')?.addEventListener('click', () => { if (confirm('¿Borrar esta solicitud sin enviarla?')) { borradorNomina = { concepto: '', moneda: 'Bs.', fechaPago: '', observacion: '', items: [] }; pintarSolicitarNomina(panel, sub); } });
  const busca = sub.querySelector('#busca-nom'), res = sub.querySelector('#res-nom'); let tb, ultima = '';
  busca.addEventListener('input', () => { clearTimeout(tb); tb = setTimeout(async () => {
    const q = busca.value.trim(); ultima = q;
    if (q.length < 2) { res.hidden = true; return; }
    const x = await llamar('listarEmpleados', { buscar: q });
    if (q !== ultima) return;
    const lista = x.ok ? x.data.empleados.filter((e) => e.estado !== 'Inactivo').slice(0, 8) : [];
    res.innerHTML = lista.map((e) => `<button type="button" class="opcion-nom" data-agregar='${esc(JSON.stringify({ clave: e.clave, nombre: e.nombre, empresa: e.empresa, puesto: e.puesto }))}'${b.items.some((y) => y.clave === e.clave) ? ' disabled' : ''}>
      <b>${esc(e.nombre)}</b><span>${esc(e.clave)} · ${esc(e.empresa)}${e.puesto ? ' · ' + esc(e.puesto) : ''}${b.items.some((y) => y.clave === e.clave) ? ' · ya agregado' : ''}</span></button>`).join('') || '<p class="suave">Nadie activo coincide.</p>';
    res.hidden = false;
    res.querySelectorAll('[data-agregar]').forEach((o) => o.addEventListener('click', () => {
      b.items.push(Object.assign(JSON.parse(o.dataset.agregar), { monto: '' }));
      pintarSolicitarNomina(panel, sub);
      const m = sub.querySelector(`[data-monto-nom="${b.items.length - 1}"]`); if (m) m.focus();
    }));
  }, 300); });
  activarCruceNomina(panel, sub);
  f.addEventListener('submit', (e) => { e.preventDefault(); errorEn(err, '');
    if (cruceNom && cruceNom.origen === 'solicitar') return errorEn(err, 'Termina de revisar el Excel: toca «Agregar a la solicitud» o descártalo.');
    ['concepto', 'moneda', 'fechaPago', 'observacion'].forEach((k) => { b[k] = f[k].value; });
    sub.querySelectorAll('[data-monto-nom]').forEach((i) => { b.items[Number(i.dataset.montoNom)].monto = numVe(i.value); });
    if (!b.concepto.trim()) return errorEn(err, 'Escribe el concepto del pago.');
    if (!b.items.length) return errorEn(err, 'Agrega al menos una persona.');
    const sinMonto = b.items.find((x) => !(Number(x.monto) > 0));
    if (sinMonto) return errorEn(err, `Falta el monto de ${sinMonto.nombre}.`);
    const tot = b.items.reduce((t, x) => t + Number(x.monto), 0);
    if (!confirm(`¿Solicitar «${b.concepto}» para ${b.items.length} persona${b.items.length === 1 ? '' : 's'} por ${montoNom(tot, b.moneda)}?`)) return;
    conBoton(f.querySelector('button[type=submit]'), async () => {
      const x = await llamar('solicitarNominaEspecial', { concepto: b.concepto, moneda: b.moneda, fechaPago: b.fechaPago, observacion: b.observacion,
        items: b.items.map((y) => (y.manual ? { cedula: y.cedula, nombre: y.nombre, monto: y.monto } : { clave: y.clave, monto: y.monto, nombresReporte: y.nombresReporte || [] })) });
      if (!x.ok) return errorEn(err, x.message);
      borradorNomina = { concepto: '', moneda: 'Bs.', fechaPago: '', observacion: '', items: [] };
      toast('Solicitud enviada a Gestión Humana.'); subNom = 'historial'; panelNominas(panel);
    });
  });
}

function pintarListaNominas(panel, sub, lista, yo, pendientes) {
  const digit = (c) => String(c || '').replace(/\D/g, '');
  sub.innerHTML = lista.length ? lista.map((n) => {
    const [txt, tono] = ESTADOS_NOM[n.estado] || [n.estado, 'neutro'], mia = digit(n.solicitadaPor) === yo;
    return `<section class="tarjeta">
      <div class="item-cab"><div><h2>${esc(n.concepto)}</h2><p class="suave">Solicitada por ${esc(n.solicitadaPorNombre)} · ${esc(fechaHoraMin(n.solicitada))}${n.fechaPago ? ` · pagar el ${esc(window.Vacaciones ? window.Vacaciones.corta(n.fechaPago) : n.fechaPago)}` : ''}</p></div><span class="chip chip-${tono}">${txt}</span></div>
      ${n.observacion ? `<p class="aviso">${esc(n.observacion)}</p>` : ''}
      <div class="tabla-caja"><table class="tabla-omega tabla-nom"><thead><tr><th class="num">Cédula</th><th>Nombre</th><th>Empresa</th><th class="num">Monto (${esc(n.moneda)})</th></tr></thead><tbody>
        ${n.items.map((x) => `<tr><td class="num">${esc(x.cedula)}</td><td>${esc(x.nombre)}</td><td>${esc(x.empresa)}</td><td class="num">${montoNom(x.monto, n.moneda)}</td></tr>`).join('')}
      </tbody><tfoot><tr class="fila-total"><td colspan="3"><b>${n.personas} persona${n.personas === 1 ? '' : 's'}</b></td><td class="num"><b>${montoNom(n.total, n.moneda)}</b></td></tr></tfoot></table></div>
      ${n.verificacion ? `<p class="${n.verificacion.menor || n.verificacion.no ? 'error-msg' : 'aviso'}">Verificada con «${esc(n.verificacion.archivo)}» el ${esc(fechaHoraMin(n.verificacion.cuando))}: ${n.verificacion.ok} correctas${n.verificacion.mayor ? `, ${n.verificacion.mayor} con otras asignaciones mayores` : ''}${n.verificacion.menor ? `, <b>${n.verificacion.menor} con monto menor</b>` : ''}${n.verificacion.no ? `, <b>${n.verificacion.no} sin registrar</b>` : ''}.</p>` : ''}
      <div id="verif-${esc(n.id)}"></div>
      ${n.estado === 'REGISTRADA' ? `<p class="suave">Registrada por ${esc(n.atendidaPorNombre)} · ${esc(fechaHoraMin(n.atendida))}${n.referencia ? ` · referencia ${esc(n.referencia)}` : ''}</p>` : ''}
      ${n.estado === 'RECHAZADA' ? `<p class="error-msg">Rechazada por ${esc(n.atendidaPorNombre)}: ${esc(n.motivo)}</p>` : ''}
      <div class="fila">
        <button class="btn btn-sec btn-chico" data-copiar-nom="${esc(n.id)}">Copiar cédula, nombre y monto</button>
        <button class="btn btn-sec btn-chico" data-xls-nom="${esc(n.id)}">Descargar Excel</button>
        <button class="btn btn-sec btn-chico" data-verif-nom="${esc(n.id)}">Verificar con el Resumen de Pago (PDF)</button>
        ${n.estado === 'SOLICITADA' ? `<button class="btn btn-chico" data-reg-nom="${esc(n.id)}">Marcar como registrada</button><button class="btn btn-sec btn-chico" data-rech-nom="${esc(n.id)}">Rechazar</button>` : ''}
        ${n.estado === 'SOLICITADA' && mia ? `<button class="btn btn-sec btn-chico" data-canc-nom="${esc(n.id)}">Cancelar mi solicitud</button>` : ''}
      </div></section>`;
  }).join('') : `<section class="tarjeta"><p class="vacio">${pendientes ? 'No hay nóminas especiales por registrar.' : 'Todavía no hay solicitudes.'}</p></section>`;
  const porId = (id) => lista.find((n) => n.id === id);
  sub.querySelectorAll('[data-copiar-nom]').forEach((b) => b.addEventListener('click', async () => {
    const n = porId(b.dataset.copiarNom);
    const texto = ['Cédula\tNombre\tMonto', ...n.items.map((x) => `${x.cedula}\t${x.nombre}\t${x.monto.toFixed(2).replace('.', ',')}`)].join('\n');
    try { await navigator.clipboard.writeText(texto); toast('Copiado: pégalo en Excel o en el sistema de nómina.'); } catch { toast('No se pudo copiar; usa «Descargar Excel».'); }
  }));
  sub.querySelectorAll('[data-xls-nom]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const n = porId(b.dataset.xlsNom), XLSX = await cargarXlsx(), libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(n.items.map((x) => ({ 'Cédula': Number(x.cedula), Nombre: x.nombre, Empresa: x.empresa, [`Monto (${n.moneda})`]: x.monto }))), 'Nómina especial');
    XLSX.writeFile(libro, `Nomina-especial-${n.concepto.replace(/[^\w\sáéíóúñÁÉÍÓÚÑ-]/g, '').replace(/\s+/g, '-').slice(0, 40)}-${n.id}.xlsx`);
  })));
  const atender = (accion, datos, mensaje) => async () => {
    const x = await llamar(accion, datos);
    if (!x.ok) { toast(x.message); return x; }
    toast(mensaje); panelNominas(panel); return x;
  };
  sub.querySelectorAll('[data-verif-nom]').forEach((b) => b.addEventListener('click', () => {
    const n = porId(b.dataset.verifNom), inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'application/pdf,.pdf' });
    inp.addEventListener('change', () => conBoton(b, async () => {
      const archivo = inp.files[0]; if (!archivo) return;
      try { await verificarNominaPdf(panel, sub, n, archivo, b); } catch (ex) { toast(ex.message || 'No se pudo leer el PDF.'); }
    }));
    inp.click();
  }));
  sub.querySelectorAll('[data-reg-nom]').forEach((b) => b.addEventListener('click', () => {
    const n = porId(b.dataset.regNom);
    dlg.innerHTML = `<form id="freg" novalidate><h2>Marcar como registrada</h2><p class="suave">«${esc(n.concepto)}»: ${n.personas} persona${n.personas === 1 ? '' : 's'} por ${montoNom(n.total, n.moneda)}. Se le avisa a ${esc(n.solicitadaPorNombre)}.</p>
      <label>Referencia de la nómina (opcional) <input name="referencia" maxlength="80" placeholder="Ej.: NE-015"></label>
      <div class="fila"><button class="btn grow" type="submit">Registrada</button><button class="btn btn-sec" type="button" id="no">Cerrar</button></div></form>`;
    const f = dlg.querySelector('#freg');
    dlg.querySelector('#no').addEventListener('click', () => dlg.close());
    f.addEventListener('submit', (e) => { e.preventDefault(); conBoton(f.querySelector('button'), async () => { dlg.close(); await atender('registrarNominaEspecial', { id: n.id, referencia: f.referencia.value }, 'Marcada como registrada.')(); }); });
    dlg.showModal(); f.referencia.focus();
  }));
  sub.querySelectorAll('[data-rech-nom]').forEach((b) => b.addEventListener('click', () => pedirMotivo('Rechazar nómina especial', async (motivo) => {
    const x = await llamar('rechazarNominaEspecial', { id: b.dataset.rechNom, motivo });
    if (x.ok) { toast('Rechazada.'); panelNominas(panel); }
    return x;
  })));
  sub.querySelectorAll('[data-canc-nom]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    if (!confirm('¿Cancelar tu solicitud?')) return;
    await atender('cancelarNominaEspecial', { id: b.dataset.cancNom }, 'Solicitud cancelada.')();
  })));
}

/* ---- Cargar el Excel de comisiones de la gerencia: nombres sin cédula → empleados del CAC ---- */
let cruceNom = null;   // { archivo, filas: [{ hoja, sucursal, nombre, monto, nota, clave, estado, candidatos, incluir, manual }], empleados }
const ESTADO_CRUCE = { alias: ['Ya conocido', 'ok'], exacto: ['Coincide', 'ok'], sugerido: ['Sugerido', 'austral'], ambiguo: ['Elige', 'espera'], sin: ['No encontrado', 'error'], manual: ['A mano', 'neutro'], elegido: ['Elegido', 'ok'] };

function activarCruceNomina(panel, sub) {
  const inp = sub.querySelector('#xls-nom'), caja = sub.querySelector('#cruce-nom');
  const destino = { origen: 'solicitar', caja,
    alDescartar: () => { cruceNom = null; pintarSolicitarNomina(panel, sub); },
    alAgregar: (grupos, avisos) => {
      const b = borradorNomina;
      grupos.forEach((g) => {
        const ya = b.items.find((y) => (g.manual ? y.manual && y.cedula === g.cedula : y.clave === g.clave));
        if (ya) { ya.monto = Math.round(((Number(ya.monto) || 0) + g.monto) * 100) / 100; ya.nombresReporte = [...new Set([...(ya.nombresReporte || []), ...g.nombresReporte])]; }
        else b.items.push(g);
      });
      if (!b.concepto) b.concepto = cruceNom.archivo.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').slice(0, 120);
      cruceNom = null; pintarSolicitarNomina(panel, sub);
      toast(avisos.length ? `Agregado. ${avisos.join('; ')}.` : 'Agregado a la solicitud. Revisa y toca «Solicitar».');
    } };
  inp.addEventListener('change', () => { const archivo = inp.files[0]; if (archivo) iniciarCruce(archivo, destino); });
  if (cruceNom && cruceNom.origen === 'solicitar') { Object.assign(cruceNom, destino); pintarCruceNomina(); }
}

/** Lee el Excel de comisiones y prepara la revisión. destino: { origen, caja, alAgregar(grupos, avisos), alDescartar() } */
async function iniciarCruce(archivo, destino) {
  const caja = destino.caja;
  {
    caja.innerHTML = '<p class="suave">Leyendo el Excel…</p>';
    try {
      const XLSX = await cargarXlsx(), libro = await leerLibro(archivo);
      const hojas = libro.SheetNames.map((nombre) => ({ nombre, matriz: XLSX.utils.sheet_to_json(libro.Sheets[nombre], { header: 1, defval: null, raw: true }) }));
      const filas = window.Comisiones.leerExcelComisiones(hojas);
      if (!filas.length) { caja.innerHTML = '<p class="error-msg">No encontré la columna «Total a pagar» o «Monto a pagar» en ninguna hoja.</p>'; return; }
      const r = await obtener('datosCruceNomina', {});
      if (!r.ok) { caja.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
      const emp = r.data.empleados;
      cruceNom = { ...destino, archivo: archivo.name, empleados: emp, filas: filas.map((f) => {
        const c = window.Comisiones.cruzarNombre(f.nombre, f.sucursal, emp, r.data.alias);
        return { ...f, ...c, incluir: f.monto !== 0 && !!c.clave && !window.Comisiones.notaExcluye(f.nota) };
      }) };
      pintarCruceNomina();
    } catch (ex) { caja.innerHTML = `<p class="error-msg">${esc(ex.message || 'No se pudo leer el Excel.')}</p>`; }
  }
}

function pintarCruceNomina() {
  const c = cruceNom;
  if (!c) return;
  const caja = c.caja;
  const emp = c.empleados.filter((e) => e.estado !== 'Inactivo').sort((a, b) => (a.nombre < b.nombre ? -1 : 1));
  const porClave = Object.fromEntries(c.empleados.map((e) => [e.clave, e]));
  const visibles = c.filas.map((f, i) => [f, i]).filter(([f]) => f.monto !== 0 || f.nota);
  const ocultas = c.filas.length - visibles.length;
  const revisar = c.filas.filter((f) => f.monto !== 0 && !f.clave && !f.manual && !window.Comisiones.notaExcluye(f.nota)).length;
  const incluidas = c.filas.filter((f) => f.incluir), total = incluidas.reduce((t, f) => t + f.monto, 0);
  const opciones = (f) => {
    const cand = (f.candidatos || []).map((x) => x.clave);
    const op = (e) => `<option value="${esc(e.clave)}"${e.clave === f.clave ? ' selected' : ''}>${esc(e.nombre)} · ${esc(e.clave)}${e.organizacion ? ' · ' + esc(e.organizacion.replace(/^SUCURSAL /i, '')) : ''}</option>`;
    return `<option value="">— Elige a la persona —</option>${cand.length ? `<optgroup label="Sugeridos">${cand.map((k) => porClave[k]).filter(Boolean).map(op).join('')}</optgroup>` : ''}
      <optgroup label="Todos los activos">${emp.filter((e) => !cand.includes(e.clave)).map(op).join('')}</optgroup>
      <option value="__manual">Otra persona (no está en el CAC)…</option>`;
  };
  caja.innerHTML = `<div class="revision-nom">
    <div class="item-cab"><div><b>Revisa el Excel «${esc(c.archivo)}»</b><p class="suave">${c.filas.length} filas${ocultas ? ` (${ocultas} en cero ocultas)` : ''}. El sistema buscó a cada persona por su nombre; confirma las sugeridas y elige las que falten. Lo que elijas aquí lo recordará la próxima vez.</p></div>
      ${revisar ? `<span class="chip chip-espera">${revisar} por revisar</span>` : '<span class="chip chip-ok">Todo cruzado</span>'}</div>
    <div class="tabla-caja"><table class="tabla-omega"><thead><tr><th>En el Excel</th><th class="num">Monto</th><th>Persona en el CAC</th><th>Incluir</th></tr></thead><tbody>
    ${visibles.map(([f, i]) => { const [t, tono] = ESTADO_CRUCE[f.manual ? 'manual' : f.estado] || ['', 'neutro'];
      return `<tr class="${f.incluir ? '' : 'inactivo'}"><td><b>${esc(f.nombre)}</b><br><span class="suave">${esc(f.sucursal.replace(/^SUCURSAL /i, ''))} · ${esc(f.hoja)}</span>
        ${f.nota ? `<br><span class="chip chip-${window.Comisiones.notaExcluye(f.nota) ? 'error' : 'austral'}">${esc(f.nota)}</span>` : ''}${f.monto < 0 ? '<br><span class="chip chip-espera">Monto negativo: se resta</span>' : ''}</td>
        <td class="num">${bs(f.monto)}</td>
        <td>${f.manual ? `<b>${esc(f.manual.nombre)}</b> · ${esc(f.manual.cedula)} <button type="button" class="btn btn-sec btn-chico" data-quitar-manual="${i}">Cambiar</button>`
          : `<select class="sel-nom" data-sel-nom="${i}">${opciones(f)}</select>`}<br><span class="chip chip-${tono}">${t}</span></td>
        <td><input type="checkbox" data-incl-nom="${i}"${f.incluir ? ' checked' : ''} aria-label="Incluir"></td></tr>`; }).join('')}
    </tbody><tfoot><tr class="fila-total"><td><b>${incluidas.length} filas incluidas</b></td><td class="num"><b>${bs(total)}</b></td><td colspan="2"></td></tr></tfoot></table></div>
    <div class="error-msg" id="err-cruce" hidden></div>
    <div class="fila"><button type="button" class="btn" id="agregar-cruce">Agregar a la solicitud</button><button type="button" class="btn btn-sec" id="descartar-cruce">Descartar el Excel</button></div></div>`;
  const repintar = () => pintarCruceNomina();
  caja.querySelectorAll('[data-incl-nom]').forEach((x) => x.addEventListener('change', () => { c.filas[Number(x.dataset.inclNom)].incluir = x.checked; repintar(); }));
  caja.querySelectorAll('[data-quitar-manual]').forEach((x) => x.addEventListener('click', () => { const f = c.filas[Number(x.dataset.quitarManual)]; f.manual = null; f.clave = ''; repintar(); }));
  caja.querySelectorAll('[data-sel-nom]').forEach((x) => x.addEventListener('change', () => {
    const f = c.filas[Number(x.dataset.selNom)];
    if (x.value === '__manual') {
      const ced = prompt(`Cédula de «${f.nombre}» (solo números):`); if (!ced || !/\d{5,}/.test(ced)) { repintar(); return; }
      const nom = prompt('Nombre y apellido como va en la nómina:', f.nombre.replace(/-\s*POS\b/i, '').trim()); if (!nom) { repintar(); return; }
      f.manual = { cedula: ced.replace(/\D/g, ''), nombre: nom.trim().toUpperCase() }; f.clave = ''; f.incluir = f.monto !== 0;
    } else { f.clave = x.value; f.estado = x.value ? 'elegido' : f.estado; f.incluir = !!x.value && f.monto !== 0; }
    repintar();
  }));
  caja.querySelector('#descartar-cruce').addEventListener('click', () => c.alDescartar());
  caja.querySelector('#agregar-cruce').addEventListener('click', () => {
    const err = caja.querySelector('#err-cruce');
    const sinPersona = c.filas.filter((f) => f.incluir && !f.clave && !f.manual);
    if (sinPersona.length) return errorEn(err, `Elige la persona de: ${sinPersona.map((f) => f.nombre).join(', ')} (o desmárcalas).`);
    const avisos = [], grupos = {};
    c.filas.filter((f) => f.incluir).forEach((f) => {
      const k = f.manual ? 'M' + f.manual.cedula : f.clave;
      if (!grupos[k]) {
        const e = porClave[f.clave];
        grupos[k] = f.manual ? { clave: '', manual: true, cedula: f.manual.cedula, nombre: f.manual.nombre, empresa: '', monto: 0, nombresReporte: [] }
          : { clave: e.clave, nombre: e.nombre, empresa: e.empresa, puesto: e.puesto, monto: 0, nombresReporte: [] };
      }
      grupos[k].monto = Math.round((grupos[k].monto + f.monto) * 100) / 100;
      if (!grupos[k].nombresReporte.includes(f.nombre)) grupos[k].nombresReporte.push(f.nombre);
    });
    const lista = Object.values(grupos).filter((g) => { if (g.monto > 0) return true; avisos.push(`${g.nombre} suma ${bs(g.monto)} y no se agregó`); return false; });
    c.alAgregar(lista, avisos);
  });
}

/* ---- Verificar una nómina especial contra el «Resumen de Pago» (PDF de la nómina): otras asignaciones por persona ---- */
async function lineasPdf(archivo, progreso) {
  const pdfjs = await cargarPdfJs(), doc = await pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) }).promise, lineas = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent(), filas = new Map();
    tc.items.forEach((it) => { if (!it.str.trim()) return; const y = Math.round(it.transform[5] / 3); if (!filas.has(y)) filas.set(y, []); filas.get(y).push(it); });
    [...filas.entries()].sort((a, b) => b[0] - a[0]).forEach(([, its]) => lineas.push(its.sort((a, b) => a.transform[4] - b.transform[4]).map((it) => it.str).join('  ')));
    if (progreso) progreso(i, doc.numPages);
  }
  return lineas;
}

async function verificarNominaPdf(panel, sub, n, archivo, boton) {
  const lineas = await lineasPdf(archivo, (i, t) => { boton.textContent = `Leyendo página ${i} de ${t}…`; });
  const personas = window.Comisiones.leerResumenPago(lineas);
  if (!personas.length) throw new Error('Ese PDF no parece un «Resumen de Pago» de la nómina (no encontré los «Total NOMBRE»).');
  const v = window.Comisiones.verificar(n.items, personas);
  const cuenta = (e) => v.filter((x) => x.estado === e).length;
  const r = await llamar('guardarVerificacionNomina', { id: n.id, resumen: { archivo: archivo.name, ok: cuenta('ok'), mayor: cuenta('mayor'), menor: cuenta('menor'), no: cuenta('no'), detalle: v } });
  if (r.ok) n.verificacion = r.data.verificacion;
  const ETQ = { ok: ['Registrada', 'ok'], mayor: ['Registrada (otras asignaciones mayores)', 'austral'], menor: ['Monto menor', 'error'], no: ['No aparece en otras asignaciones', 'error'] };
  const caja = sub.querySelector(`#verif-${CSS.escape(n.id)}`);
  caja.innerHTML = `<div class="revision-nom"><b>Resultado con «${esc(archivo.name)}» (${personas.length} personas en el reporte)</b>
    <p class="suave">${cuenta('ok')} correctas · ${cuenta('mayor')} con otras asignaciones mayores (pueden incluir otros pagos) · ${cuenta('menor')} con monto menor · ${cuenta('no')} sin registrar.</p>
    <div class="tabla-caja"><table class="tabla-omega"><thead><tr><th>Persona</th><th class="num">Solicitado</th><th class="num">Otras asignaciones</th><th class="num">Diferencia</th><th>Estado</th></tr></thead><tbody>
    ${v.sort((a, b) => ['no', 'menor', 'mayor', 'ok'].indexOf(a.estado) - ['no', 'menor', 'mayor', 'ok'].indexOf(b.estado)).map((x) => `<tr><td><b>${esc(x.nombre)}</b>${x.enReporte && x.enReporte !== x.nombre ? `<br><span class="suave">En el reporte: ${esc(x.enReporte)}</span>` : ''}</td>
      <td class="num">${montoNom(x.monto, n.moneda)}</td><td class="num">${x.enReporte ? bs(x.otras) : '—'}</td><td class="num">${x.estado === 'ok' ? '' : bs(x.diferencia)}</td>
      <td><span class="chip chip-${ETQ[x.estado][1]}">${ETQ[x.estado][0]}</span></td></tr>`).join('')}</tbody></table></div>
    ${n.estado === 'SOLICITADA' && !cuenta('no') && !cuenta('menor') ? '<p class="aviso">Todo quedó registrado: ya puedes marcarla como registrada.</p>' : ''}</div>`;
  boton.textContent = 'Verificar con el Resumen de Pago (PDF)';
}

/* ======================= Quincena: proceso completo de nómina =======================
 * 1 Detalle de empleado (ingresos y egresos) · 2 Vacaciones con pago · 3 Comisiones y Resumen de Pago
 * 4 Cestaticket (reporte del sistema de nómina) · 5 Complemento de alimentación (Omega Transferencia) */
const PASOS_Q = [['detalle', 'Detalle de empleado'], ['vacaciones', 'Vacaciones'], ['comisiones', 'Comisiones'], ['cestaticket', 'Cestaticket'], ['complemento', 'Complemento']];
const repPdf = {};   // resultados de reportes PDF leídos en esta sesión, por quincena y paso

async function vistaInicioQuincena(panel) {
  const [lq, ini] = await Promise.all([llamar('quincenaListar', {}), llamar('omegaInicio', {})]);
  const lista = respuestaOmega(panel, lq); if (!lista) return;
  const d = respuestaOmega(panel, ini); if (!d) return;
  const h = new Date(Date.now() - 4 * 3600e3), mesHoy = h.toISOString().slice(0, 7), qHoy = h.getUTCDate() <= 15 ? 1 : 2;
  const faltaRif = Object.entries(d.config.empresas).filter(([, e]) => !e.rif).map(([k]) => k);
  panel.innerHTML = `
    <section class="tarjeta">
      <div><h2>Quincena</h2><p class="suave">El proceso completo de la nómina quincenal: detalle de empleado (ingresos y egresos), vacaciones con pago, comisiones, cestaticket y complemento de alimentación, con los archivos para Omega.</p></div>
      <form id="fq" class="form-vac" novalidate>
        <div class="fila">
          <label class="grow">Mes <input type="month" name="mes" value="${mesHoy}"></label>
          <label class="grow">Quincena <select name="quincena"><option value="1"${qHoy === 1 ? ' selected' : ''}>1.ª quincena</option><option value="2"${qHoy === 2 ? ' selected' : ''}>2.ª quincena</option></select></label>
          <label class="grow">Tasa estimada (Bs. por $) <input name="tasa" inputmode="decimal" placeholder="0,00"></label>
        </div>
        <div class="error-msg" id="err-q" hidden></div>
        <div><button class="btn" type="submit">Abrir quincena</button></div>
      </form>
    </section>
    <section class="tarjeta"><h2>Quincenas</h2>
      ${lista.length ? `<div class="lista">${lista.map((q) => `<div class="item"><div class="item-cab"><div><b>${esc(etiquetaQ(q))}</b><p class="suave">Tasa Bs. ${q.tasa.toLocaleString('es-VE')} · ${q.hechos} de 5 pasos listos</p></div>
        ${q.hechos === 5 ? '<span class="chip chip-ok">Completa</span>' : '<span class="chip chip-espera">En proceso</span>'}</div>
        <div><button class="btn btn-chico" data-om-q="${esc(q.id)}">Abrir</button></div></div>`).join('')}</div>` : '<p class="vacio">Todavía no has abierto ninguna quincena.</p>'}
    </section>
    <section class="tarjeta"><h2>Configuración de Omega</h2>
      <div class="accesos">
        <button class="acceso acceso-azul" type="button" data-om-ir="tarjetas"><span class="acceso-texto"><b>Tarjetas de alimentación</b><span>${d.sinTarjeta} sin tarjeta: su cestaticket va por Transferencia.</span></span></button>
        <button class="acceso acceso-rojo" type="button" data-om-ir="beneficios"><span class="acceso-texto"><b>Complemento de alimentación</b><span>${d.beneficiosCargados} personas con montos en $ (complemento, vehículo, bono, comisiones garantizadas).</span></span></button>
        <button class="acceso acceso-oro" type="button" data-om-ir="nuevos"><span class="acceso-texto"><b>Nuevos beneficiarios</b><span>Archivo TXT para registrar en Omega a quienes ingresaron a la empresa.</span></span></button>
        <button class="acceso acceso-carbon" type="button" data-om-ir="empresas"><span class="acceso-texto"><b>Empresas y porcentajes</b><span>Razón social y RIF para los archivos de Omega.</span>${faltaRif.length ? `<span class="chip chip-error">Falta el RIF de ${faltaRif.join(' y ')}</span>` : ''}</span></button>
      </div></section>`;
  panel.querySelectorAll('[data-om-ir]').forEach((b) => b.addEventListener('click', () => irOmega(panel, { vista: b.dataset.omIr, buscar: '', filtro: '' })));
  panel.querySelectorAll('[data-om-q]').forEach((b) => b.addEventListener('click', () => irOmega(panel, { vista: 'quincena', id: b.dataset.omQ, paso: '' })));
  const f = panel.querySelector('#fq'), err = panel.querySelector('#err-q');
  f.addEventListener('submit', (e) => { e.preventDefault(); errorEn(err, ''); conBoton(f.querySelector('button'), async () => {
    const x = await llamar('quincenaAbrir', { mes: f.mes.value, quincena: Number(f.quincena.value), tasa: numVe(f.tasa.value) });
    if (!x.ok) {
      if (x.code === 'DUPLICADO') return irOmega(panel, { vista: 'quincena', id: `${f.mes.value}-${f.quincena.value}`, paso: '' });
      return errorEn(err, x.message);
    }
    irOmega(panel, { vista: 'quincena', id: x.data.id, paso: 'detalle' });
  }); });
}

async function vistaProcesoQuincena(panel) {
  const q = respuestaOmega(panel, await llamar('quincenaVer', { id: omegaUI.id }));
  if (!q) return;
  if (!omegaUI.paso) omegaUI.paso = (PASOS_Q.find(([k]) => !(q.pasos[k] && q.pasos[k].hecho)) || PASOS_Q[0])[0];
  const hayValidados = q.lotes.some((l) => l.estado === 'VALIDADO');
  panel.innerHTML = `<div>${volverOmega()}</div>
    <section class="tarjeta">
      <div class="item-cab"><div><h2>${esc(etiquetaQ(q))}</h2><p class="suave">${q.quincena === 1 ? `Cestaticket: anticipo de $20 a la tasa estimada.` : 'Cestaticket: $40 a la tasa estimada menos el anticipo de la 1.ª quincena.'}</p></div>
        <form id="ft" class="fila" novalidate><label>Tasa estimada <input name="tasa" inputmode="decimal" value="${q.tasa.toLocaleString('es-VE')}" ${hayValidados ? 'disabled' : ''} style="max-width:140px"></label>${hayValidados ? '' : '<div><button class="btn btn-sec btn-chico" type="submit">Cambiar</button></div>'}</form></div>
    ${q.quincena === 2 && (q.sin1Q || q.lotes.some((l) => l.falta1Q)) ? `<form id="fa1" class="recuadro-anticipo" novalidate>
        <div><b>Anticipo de la 1.ª quincena</b><p class="suave">${q.sin1Q ? 'La 1.ª quincena de este mes no se hizo en el CAC' : 'Hay lotes de la 1.ª quincena sin validar en el CAC'}. Escribe la tasa con la que se pagó el anticipo y el CAC lo descuenta a cada persona (50 % del mes en $; quien ingresó después del 15 no tuvo anticipo). También puedes cambiarlo persona por persona dentro de cada lote.</p></div>
        <div class="fila"><label class="grow">Tasa con la que se pagó la 1.ª quincena (Bs. por $) <input name="tasa1Q" inputmode="decimal" value="${q.tasa1Q ? q.tasa1Q.toLocaleString('es-VE') : ''}" placeholder="Ej.: 905" ${hayValidados ? 'disabled' : ''}></label>
          ${hayValidados ? '' : `<div><button class="btn btn-sec" type="submit">${q.tasa1Q ? 'Cambiar' : 'Aplicar'}</button></div>`}</div>
        ${q.tasa1Q ? `<p class="suave">Anticipo aplicado con tasa Bs. ${q.tasa1Q.toLocaleString('es-VE')}.</p>` : '<p class="suave">Sin tasa de la 1.ª quincena, la 2.ª paga el mes completo, sin descontar anticipos.</p>'}
      </form>` : ''}
      <ol class="pasos-q">${PASOS_Q.map(([k, t], i) => `<li><button type="button" data-paso="${k}" aria-current="${k === omegaUI.paso ? 'step' : 'false'}" class="${q.pasos[k] && q.pasos[k].hecho ? 'hecho' : ''}"><span class="num-paso">${q.pasos[k] && q.pasos[k].hecho ? '✓' : i + 1}</span>${t}</button></li>`).join('')}</ol>
    </section>
    <div id="paso-q">${esqueleto(2)}</div>`;
  panel.querySelector('[data-om-volver]').addEventListener('click', () => irOmega(panel, { vista: 'inicio' }));
  panel.querySelectorAll('[data-paso]').forEach((b) => b.addEventListener('click', () => irOmega(panel, { paso: b.dataset.paso })));
  const ft = panel.querySelector('#ft');
  ft.addEventListener('submit', (e) => { e.preventDefault(); conBoton(ft.querySelector('button'), async () => {
    const x = await llamar('omegaCambiarTasa', { id: q.id, tasa: numVe(ft.tasa.value) });
    if (!x.ok) return toast(x.message);
    toast('Tasa cambiada.'); panelOmega(panel);
  }); });
  panel.querySelector('#fa1')?.addEventListener('submit', (e) => { e.preventDefault(); const fa = e.currentTarget, tasa1Q = fa.tasa1Q.value.trim(); conBoton(e.submitter || fa.querySelector('button'), async () => {
    const x = await llamar('omegaAnticipo1Q', { id: q.id, tasa1Q });
    if (!x.ok) return toast(x.message);
    toast(x.data.tasa1Q ? 'Anticipo de la 1.ª quincena aplicado.' : 'Anticipo quitado.'); panelOmega(panel);
  }); });
  const cont = panel.querySelector('#paso-q');
  const ctx = { panel, cont, q, guardar: async (paso, datos) => { const x = await llamar('quincenaPaso', { id: q.id, paso, ...datos }); if (!x.ok) toast(x.message); return x; } };
  const PINTA = { detalle: pasoDetalleQ, vacaciones: pasoVacacionesQ, comisiones: pasoComisionesQ, cestaticket: pasoCestaticketQ, complemento: pasoComplementoQ };
  try { await PINTA[omegaUI.paso](ctx); } catch (ex) { cont.innerHTML = `<p class="error-msg">${esc(ex.message || 'Error')}</p>`; }
}

/** Botón «Marcar este paso como listo» (o «Reabrir»). */
function botonListo(ctx, paso, texto = 'Marcar este paso como listo') {
  const hecho = ctx.q.pasos[paso] && ctx.q.pasos[paso].hecho;
  const sig = PASOS_Q[PASOS_Q.findIndex(([k]) => k === paso) + 1];
  return `<div class="fila listo-q">${hecho ? `<span class="chip chip-ok">Listo · ${esc(fechaHoraMin(ctx.q.pasos[paso].cuando))}</span><button type="button" class="btn btn-sec btn-chico" data-listo="0">Reabrir este paso</button>`
    : `<button type="button" class="btn" data-listo="1">${texto}</button>`}${sig ? `<button type="button" class="btn btn-sec" data-ir-paso="${sig[0]}">Siguiente: ${sig[1]} ›</button>` : ''}</div>`;
}
function activarListo(ctx, paso, resumen = () => ({})) {
  ctx.cont.querySelectorAll('[data-listo]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const hecho = b.dataset.listo === '1', x = await ctx.guardar(paso, { hecho, resumen: hecho ? resumen() : {} });
    if (!x.ok) return;
    if (hecho) { const sig = PASOS_Q[PASOS_Q.findIndex(([k]) => k === paso) + 1]; omegaUI.paso = sig ? sig[0] : paso; }
    panelOmega(ctx.panel);
  })));
  ctx.cont.querySelectorAll('[data-ir-paso]').forEach((b) => b.addEventListener('click', () => irOmega(ctx.panel, { paso: b.dataset.irPaso })));
}

/* ---- Paso 1: Detalle de empleado ---- */
async function pasoDetalleQ(ctx) {
  const { cont, q } = ctx, p = q.pasos.detalle || {};
  const datos = await obtener('datosCruceNomina', {});
  if (!datos.ok) { cont.innerHTML = `<p class="error-msg">${esc(datos.message)}</p>`; return; }
  const emp = datos.data.empleados, porClave = Object.fromEntries(emp.map((e) => [e.clave, e]));
  const ingresos = (p.ingresos || []).map((x) => porClave[x.clave] || x);
  cont.innerHTML = `<section class="tarjeta">
      <div><h2>1 · Detalle de empleado</h2><p class="suave">Sube el «Detalle de Empleado» de esta quincena tal como lo bajas del sistema de nómina (no hace falta limpiarlo: las filas de conteo y los números sueltos se ignoran). El CAC te muestra los <b>ingresos</b> y los <b>egresos</b> antes de guardar.</p></div>
      <label>Detalle de empleado <input type="file" id="det-q" accept=".xlsx,.xls,.csv"></label>
      <div id="previa-det"></div>
    </section>
    ${ingresos.length || (p.egresos || []).length ? `<section class="tarjeta"><h2>Cargado ${p.archivo ? `«${esc(p.archivo)}»` : ''}</h2>
      ${ingresos.length ? `<h3>Ingresos (${ingresos.length})</h3><p class="suave">Asígnales el jefe directo. Los nuevos ingresos quedan <b>sin tarjeta</b> de alimentación: su cestaticket va por Omega Transferencia hasta que la tengan.</p>
        <div class="tabla-caja"><table class="tabla-omega"><thead><tr><th>Colaborador</th><th>Ingreso</th><th>Jefe directo</th><th>Sin tarjeta</th></tr></thead><tbody>
        ${ingresos.map((e) => `<tr><td><b>${esc(e.nombre)}</b><br><span class="suave">${esc(e.clave)} · ${esc(e.organizacion || '')} · ${esc(e.puesto || '')}</span></td><td>${esc(e.fechaIngreso ? window.Vacaciones.corta(e.fechaIngreso) : e.ingreso || '')}</td>
          <td>${e.jefe ? `${esc((porClave[e.jefe] || {}).nombre || e.jefe)} ` : '<span class="chip chip-espera">Sin jefe</span> '}<button class="btn btn-sec btn-chico" data-jefe-q="${esc(e.clave)}">${e.jefe ? 'Cambiar' : 'Asignar'}</button></td>
          <td><input type="checkbox" data-tarj-q="${esc(e.clave)}"${e.sinTarjeta ? ' checked' : ''} aria-label="Sin tarjeta"></td></tr>`).join('')}</tbody></table></div>` : '<p class="suave">Sin ingresos.</p>'}
      ${(p.egresos || []).length ? `<h3>Egresos (${p.egresos.length})</h3><p class="suave">Pasaron a inactivos: no cobran cestaticket ni complemento (se les paga en la liquidación).</p>
        <div class="lista">${p.egresos.map((x) => `<div class="item"><b>${esc(x.nombre)}</b><span class="suave">${esc(x.clave)} · ${esc(x.organizacion || '')}</span></div>`).join('')}</div>` : '<p class="suave">Sin egresos.</p>'}
      </section>` : ''}
    ${botonListo(ctx, 'detalle')}`;
  activarListo(ctx, 'detalle', () => ({ ingresos: p.ingresos || [], egresos: p.egresos || [], archivo: p.archivo || '' }));
  cont.querySelectorAll('[data-jefe-q]').forEach((b) => b.addEventListener('click', () => elegirJefe(`Jefe de ${(porClave[b.dataset.jefeQ] || {}).nombre || ''}`, async (jefe) => {
    const r = await llamar('asignarJefe', { claves: [b.dataset.jefeQ], jefe });
    if (r.ok) { toast('Jefe asignado.'); panelOmega(ctx.panel); }
    return r;
  })));
  cont.querySelectorAll('[data-tarj-q]').forEach((c) => c.addEventListener('change', async () => {
    const x = await llamar('omegaMarcarTarjeta', { claves: [c.dataset.tarjQ], sinTarjeta: c.checked });
    if (!x.ok) { toast(x.message); c.checked = !c.checked; } else toast(c.checked ? 'Sin tarjeta: cobra por Transferencia.' : 'Con tarjeta.');
  }));
  const previa = cont.querySelector('#previa-det');
  cont.querySelector('#det-q').addEventListener('change', async (ev) => {
    const archivo = ev.target.files[0]; if (!archivo) return;
    previa.innerHTML = '<p class="suave">Leyendo…</p>';
    try {
      const m = window.Empleados.mapearDetalle(await leerArchivoExcel(archivo));
      if (!m.filas.length || m.faltantes.includes('cedula')) { previa.innerHTML = '<p class="error-msg">No encontré las columnas Cédula y Nombre.</p>'; return; }
      const r = await llamar('previaDetalle', { filas: m.filas });
      if (!r.ok) { previa.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
      const x = r.data, lista = (arr) => arr.map((e) => `<div class="item"><b>${esc(e.nombre)}</b><span class="suave">${esc(e.clave)} · ${esc(e.organizacion)} · ${esc(e.puesto)}${e.ingreso ? ' · ingresó ' + esc(e.ingreso) : ''}</span></div>`).join('');
      previa.innerHTML = `<div class="revision-nom"><b>${x.filas} empleados en el archivo</b>${m.omitidas ? `<span class="suave">${m.omitidas} filas de conteo o vacías ignoradas.</span>` : ''}
        <h3>Ingresos (${x.ingresos.length})</h3>${lista(x.ingresos) || '<p class="suave">Ninguno.</p>'}
        ${x.reingresos.length ? `<h3>Reingresos (${x.reingresos.length})</h3>${lista(x.reingresos)}` : ''}
        ${x.parcial ? `<h3>Egresos</h3><p class="aviso">El archivo trae solo una parte del personal: no se inactiva a nadie (${x.noVinieron} activos no vienen en él y siguen activos). Para registrar egresos, carga el detalle completo.</p>`
          : `<h3>Egresos (${x.egresos.length})</h3><p class="suave">Estaban activos y ya no vienen en el detalle.</p>${lista(x.egresos) || '<p class="suave">Ninguno.</p>'}`}
        <p class="suave">${x.actualizados} personas se actualizan (cargo, organización, sueldo…).</p>
        <div class="fila"><button class="btn" id="conf-det">Confirmar y cargar</button></div></div>`;
      previa.querySelector('#conf-det').addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
        const c = await llamar('cargarEmpleados', { filas: m.filas });
        if (!c.ok) { toast(c.message); return; }
        const nuevos = x.ingresos.concat(x.reingresos);
        if (nuevos.length) await llamar('omegaMarcarTarjeta', { claves: nuevos.map((n) => n.clave), sinTarjeta: true });
        await ctx.guardar('detalle', { resumen: { archivo: archivo.name, ingresos: nuevos.map((n) => ({ clave: n.clave, nombre: n.nombre })), egresos: x.egresos.map((n) => ({ clave: n.clave, nombre: n.nombre, organizacion: n.organizacion })) } });
        toast('Detalle cargado.'); panelOmega(ctx.panel);
      }));
    } catch (ex) { previa.innerHTML = `<p class="error-msg">${esc(ex.message || 'No se pudo leer el archivo.')}</p>`; }
  });
}

/* ---- Paso 2: Vacaciones con pago ---- */
async function pasoVacacionesQ(ctx) {
  const { cont, q } = ctx, r = await llamar('vacacionesQuincena', { id: q.id });
  if (!r.ok) { cont.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
  const lista = r.data, ref = `Quincena ${etiquetaQ(q)}`;
  const fq = (f) => (f ? window.Vacaciones.corta(f) : '');
  const porEmp = {};
  lista.forEach((x) => { (porEmp[x.empresa || 'Sin empresa'] = porEmp[x.empresa || 'Sin empresa'] || []).push(x); });
  ['AIV', 'PCA'].forEach((e) => { porEmp[e] = porEmp[e] || []; });
  const grupos = Object.entries(porEmp).filter(([e, g]) => g.length || e === 'AIV' || e === 'PCA').sort((a, b) => (a[0] < b[0] ? -1 : 1));
  cont.innerHTML = `<section class="tarjeta">
    <div><h2>2 · Vacaciones con pago</h2><p class="suave">Solicitudes aprobadas de «Disfrute de días con pago» que se pagan en esta quincena (1.ª quincena: salen del 8 al 22 · 2.ª quincena: salen del 23 al 7 del mes siguiente). Regístralas en la nómina y márcalas aquí.</p></div>
    ${lista.length ? `<div class="vac-q-empresas">${grupos.map(([emp, g]) => {
      const pend = g.filter((x) => x.estado !== 'REGISTRADA').length;
      return `<details class="vac-q-empresa"><summary><span class="vac-q-nombre">${esc(emp)}</span><span class="suave">${g.length} ${g.length === 1 ? 'vacación' : 'vacaciones'} · ${pend ? `${pend} por registrar` : 'todas registradas'}</span></summary>
      <div class="tabla-caja"><table class="tabla-omega"><thead><tr><th>Colaborador</th><th class="num">Cédula</th><th>Inicio</th><th>Culminación</th><th>Reintegro</th><th class="num">Días</th><th>Período que se paga</th><th>Estado</th><th></th></tr></thead><tbody>
      ${g.map((x) => `<tr><td><b>${esc(x.nombre)}</b>${x.atrasada ? `<br><span class="chip chip-espera">Atrasada · ${esc(x.quincenaPago)}</span>` : ''}</td><td class="num">${esc(x.cedula)}</td>
        <td>${esc(fq(x.inicio))}</td><td>${esc(fq(x.culminacion))}</td><td>${esc(fq(x.reintegro))}</td><td class="num">${x.dias}</td>
        <td>${x.periodos.map((p) => `${esc(p.periodo)} (${p.dias} días)`).join('<br>')}</td>
        <td>${x.estado === 'REGISTRADA' ? `<span class="chip chip-ok">Registrada</span><br><span class="suave">${esc(x.nomina)}</span>` : '<span class="chip chip-espera">Por registrar</span>'}</td>
        <td>${x.estado === 'REGISTRADA' ? '' : `<button class="btn btn-chico" data-reg-vac-q="${esc(x.id)}">Registrada en nómina</button>`}</td></tr>`).join('')}</tbody></table></div>
      <div class="fila"><button class="btn btn-sec btn-chico" data-copiar-vac-q="${esc(emp)}">Copiar ${esc(emp)}: cédula, nombre, fechas y días</button></div></details>`;
    }).join('')}</div>` : '<p class="vacio">No hay vacaciones con pago para esta quincena.</p>'}
    </section>${botonListo(ctx, 'vacaciones')}`;
  activarListo(ctx, 'vacaciones', () => ({ total: lista.length, registradas: lista.filter((x) => x.estado === 'REGISTRADA').length }));
  cont.querySelectorAll('[data-reg-vac-q]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const x = await llamar('registrarVacaciones', { id: b.dataset.regVacQ, nomina: ref });
    if (!x.ok) return toast(x.message);
    toast('Registrada.'); panelOmega(ctx.panel);
  })));
  cont.querySelectorAll('[data-copiar-vac-q]').forEach((b) => b.addEventListener('click', async () => {
    const g = porEmp[b.dataset.copiarVacQ] || [];
    const t = ['Cédula\tNombre\tInicio\tCulminación\tReintegro\tDías\tPeríodo pagado', ...g.map((x) => `${x.cedula}\t${x.nombre}\t${fq(x.inicio)}\t${fq(x.culminacion)}\t${fq(x.reintegro)}\t${x.dias}\t${x.periodos.map((p) => `${p.periodo} (${p.dias})`).join(', ')}`)].join('\n');
    try { await navigator.clipboard.writeText(t); toast('Copiado.'); } catch { toast('No se pudo copiar.'); }
  }));
}

/** Lee un reporte PDF de la nómina y lo revisa contra los empleados del CAC. */
async function revisarPdfNomina(archivo, opciones = {}, boton) {
  const lineas = await lineasPdf(archivo, boton ? (i, t) => { boton.textContent = `Leyendo página ${i} de ${t}…`; } : null);
  const personas = window.Comisiones.leerResumenPago(lineas);
  if (!personas.length) throw new Error('Ese PDF no parece un reporte de la nómina (no encontré los «Total NOMBRE»).');
  const d = await llamar('datosCruceNomina', {});
  if (!d.ok) throw new Error(d.message);
  const rev = window.Comisiones.revisarReporte(personas, d.data.empleados, { alias: d.data.alias, excluirFaltantes: opciones.excluir });
  return { archivo: archivo.name, personas, rev, empleados: d.data.empleados };
}

/** Bloque con el resultado de un reporte: faltan, egresados, no están en el CAC, otra empresa. */
function htmlRevision(r, extra = '') {
  const v = r.rev, item = (x, t) => `<div class="item"><b>${esc(x.nombre)}</b><span class="suave">${t || ''}</span></div>`;
  return `<div class="revision-nom"><div class="item-cab"><b>«${esc(r.archivo)}» · ${esc(v.empresas.join(', ') || 'empresa no identificada')} · ${r.personas.length} personas</b>
      ${!v.faltan.length && !v.egresados.length && !v.noEnCac.length ? '<span class="chip chip-ok">Todo cuadra</span>' : '<span class="chip chip-espera">Hay diferencias</span>'}</div>
    <p class="suave">${v.ok.length} activos en el reporte${v.esperados.length ? ` · ${v.esperados.length} activos no van en este reporte (${[...new Set(v.esperados.map((x) => x.motivo))].join(', ')})` : ''}.</p>
    ${v.egresados.length ? `<h3>Egresados en el reporte (${v.egresados.length})</h3><p class="error-msg">No deberían cobrar: quítalos en el sistema de nómina.</p>${v.egresados.map((x) => item(x, `${x.clave} · en el reporte: ${x.enReporte}`)).join('')}` : ''}
    ${v.faltan.length ? `<h3>Activos que faltan en el reporte (${v.faltan.length})</h3>${v.faltan.map((x) => `<div class="item"><div class="item-cab"><div><b>${esc(x.nombre)}</b><span class="suave"> ${esc(x.clave)} · ${esc(x.empresa)}</span></div>${extra === 'cesta' ? `<button class="btn btn-sec btn-chico" data-sin-tarjeta="${esc(x.clave)}">No tiene tarjeta: va por Transferencia</button>` : ''}</div></div>`).join('')}` : ''}
    ${v.noEnCac.length ? `<h3>En el reporte pero no se encontraron en el CAC (${v.noEnCac.length})</h3>${v.noEnCac.map((x) => `<div class="item"><div class="item-cab"><div><b>${esc(x.nombre)}</b>${x.posible ? `<span class="suave"> ¿Es ${esc(x.posible.nombre)}?</span>` : '<span class="suave"> Puede ser un egresado o un nombre distinto en el CAC.</span>'}</div>
      ${x.posible ? `<button class="btn btn-sec btn-chico" data-alias-nom="${esc(x.nombre)}" data-alias-clave="${esc(x.posible.clave)}">Sí, es la misma persona</button>` : ''}</div></div>`).join('')}` : ''}
    ${v.otraEmpresa.length ? `<p class="suave">De otra empresa en el CAC: ${v.otraEmpresa.map((x) => `${esc(x.nombre)} (${esc(x.empresa)})`).join(', ')}.</p>` : ''}
  </div>`;
}
function resumenRevision(r) { const v = r.rev; return { archivo: r.archivo, personas: r.personas.length, ok: v.ok.length, faltan: v.faltan.length, egresados: v.egresados.length, noEnCac: v.noEnCac.length }; }
function activarRevision(ctx, caja, reabrir) {
  caja.querySelectorAll('[data-alias-nom]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const x = await llamar('guardarAliasNombre', { nombre: b.dataset.aliasNom, clave: b.dataset.aliasClave });
    if (!x.ok) return toast(x.message);
    toast('Listo: lo recordará la próxima vez.'); reabrir();
  })));
  caja.querySelectorAll('[data-sin-tarjeta]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const x = await llamar('omegaMarcarTarjeta', { claves: [b.dataset.sinTarjeta], sinTarjeta: true });
    if (!x.ok) return toast(x.message);
    toast('Marcado sin tarjeta: cobra por Transferencia.'); reabrir();
  })));
}

/* ---- Paso 3: Comisiones ---- */
async function pasoComisionesQ(ctx) {
  const { cont, q } = ctx, n = q.comisiones, guardados = (q.pasos.comisiones || {}).reportes || {};
  const clave = q.id + ':comisiones', leidos = repPdf[clave] = repPdf[clave] || {};
  cont.innerHTML = `<section class="tarjeta">
      <div><h2>3 · Comisiones</h2><p class="suave">Sube el Excel de comisiones de la gerencia: el CAC busca a cada persona aunque el nombre esté incompleto o mal escrito. Regístralas en <b>Otras Asignaciones</b> y después valida con el «Resumen de Pago».</p></div>
      ${n ? `<div class="aviso">Comisiones cargadas: <b>${n.personas} personas por ${bs(n.total)}</b> (${esc(ESTADOS_NOM[n.estado][0])}).</div>
        <div class="tabla-caja"><table class="tabla-omega tabla-nom"><thead><tr><th class="num">Cédula</th><th>Nombre</th><th>Empresa</th><th class="num">Monto</th></tr></thead><tbody>
          ${n.items.map((x) => `<tr><td class="num">${esc(x.cedula)}</td><td>${esc(x.nombre)}</td><td>${esc(x.empresa)}</td><td class="num">${bs(x.monto)}</td></tr>`).join('')}</tbody></table></div>
        <div class="fila"><button class="btn btn-sec btn-chico" id="copiar-com-q">Copiar cédula, nombre y monto</button>${n.estado === 'SOLICITADA' ? '<button class="btn btn-sec btn-chico" id="otra-com-q">Cargar otro Excel</button>' : ''}</div>`
        : `<label>Excel de comisiones <input type="file" id="xls-com-q" accept=".xlsx,.xls"></label>`}
      <div id="cruce-com-q"></div>
    </section>
    <section class="tarjeta"><div><h2>Validar con el «Resumen de Pago»</h2><p class="suave">Sube el PDF del Resumen de Pago de cada empresa (después de registrar). El CAC revisa que las comisiones estén en Otras Asignaciones, que estén <b>todos los activos</b> de la empresa y que <b>no haya egresados</b>.</p></div>
      <label>Resumen de Pago (PDF) <input type="file" id="pdf-com-q" accept="application/pdf,.pdf"></label>
      <div id="res-com-q">${Object.keys(leidos).map((k) => leidos[k].html).join('') || Object.entries(guardados).map(([emp, x]) => `<p class="suave">${esc(emp)}: «${esc(x.archivo)}» · ${x.ok} activos · ${x.faltan} faltan · ${x.egresados} egresados · comisiones: ${x.comOk || 0} correctas, ${x.comMal || 0} por revisar.</p>`).join('')}</div>
    </section>${botonListo(ctx, 'comisiones')}`;
  activarListo(ctx, 'comisiones', () => ({ nomina: n ? n.id : '', reportes: { ...guardados, ...Object.fromEntries(Object.entries(leidos).map(([k, v]) => [k, v.resumen])) } }));
  const copiar = cont.querySelector('#copiar-com-q');
  if (copiar) copiar.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(['Cédula\tNombre\tMonto', ...n.items.map((x) => `${x.cedula}\t${x.nombre}\t${x.monto.toFixed(2).replace('.', ',')}`)].join('\n')); toast('Copiado.'); } catch { toast('No se pudo copiar.'); }
  });
  const iniciar = (archivo) => iniciarCruce(archivo, { origen: 'quincena', caja: cont.querySelector('#cruce-com-q'),
    alDescartar: () => { cruceNom = null; panelOmega(ctx.panel); },
    alAgregar: async (grupos) => {
      if (n && n.estado === 'SOLICITADA') await llamar('cancelarNominaEspecial', { id: n.id });
      const x = await llamar('solicitarNominaEspecial', { concepto: `Comisiones · ${etiquetaQ(q)}`, moneda: 'Bs.',
        items: grupos.map((y) => (y.manual ? { cedula: y.cedula, nombre: y.nombre, monto: y.monto } : { clave: y.clave, monto: y.monto, nombresReporte: y.nombresReporte })) });
      if (!x.ok) { toast(x.message); return; }
      cruceNom = null;
      await ctx.guardar('comisiones', { resumen: { nomina: x.data.id } });
      toast('Comisiones guardadas.'); panelOmega(ctx.panel);
    } });
  cont.querySelector('#xls-com-q')?.addEventListener('change', (e) => { if (e.target.files[0]) iniciar(e.target.files[0]); });
  cont.querySelector('#otra-com-q')?.addEventListener('click', () => {
    const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.xlsx,.xls' });
    inp.addEventListener('change', () => { if (inp.files[0]) iniciar(inp.files[0]); }); inp.click();
  });
  if (cruceNom && cruceNom.origen === 'quincena') { cruceNom.caja = cont.querySelector('#cruce-com-q'); pintarCruceNomina(); }
  const pdf = cont.querySelector('#pdf-com-q'), res = cont.querySelector('#res-com-q');
  pdf.addEventListener('change', async () => {
    const archivo = pdf.files[0]; if (!archivo) return;
    res.insertAdjacentHTML('afterbegin', '<p class="suave" id="leyendo-q">Leyendo el PDF…</p>');
    try {
      const r = await revisarPdfNomina(archivo, { excluir: () => '' });
      const emp = r.rev.empresas.join('+') || 'SIN EMPRESA';
      // las otras asignaciones de cada persona en esta quincena quedan en su historial (AR-I y 14-100)
      await llamar('guardarOtrasAsignaciones', { periodo: `${ctx.q.mes}-${ctx.q.quincena}`, items: r.rev.ok.concat(r.rev.egresados).map((x) => ({ clave: x.clave, monto: x.otras || 0 })), fuente: archivo.name });
      let comHtml = '', comOk = 0, comMal = 0;
      if (n) {
        const deEmpresa = n.items.filter((x) => !x.empresa || r.rev.empresas.includes(x.empresa));
        const v = window.Comisiones.verificar(deEmpresa, r.personas);
        comOk = v.filter((x) => x.estado === 'ok').length; comMal = v.length - comOk;
        await llamar('guardarVerificacionNomina', { id: n.id, resumen: { archivo: archivo.name, ok: comOk, mayor: v.filter((x) => x.estado === 'mayor').length, menor: v.filter((x) => x.estado === 'menor').length, no: v.filter((x) => x.estado === 'no').length, detalle: v } });
        const ETQ = { ok: ['Correcta', 'ok'], mayor: ['Otras asignaciones mayores', 'austral'], menor: ['Monto menor', 'error'], no: ['No está en otras asignaciones', 'error'] };
        comHtml = `<h3>Comisiones (${v.length})</h3><div class="tabla-caja"><table class="tabla-omega"><thead><tr><th>Persona</th><th class="num">Comisión</th><th class="num">Otras asignaciones</th><th>Estado</th></tr></thead><tbody>
          ${v.sort((a, b) => (a.estado === 'ok') - (b.estado === 'ok')).map((x) => `<tr><td>${esc(x.nombre)}</td><td class="num">${bs(x.monto)}</td><td class="num">${x.enReporte ? bs(x.otras) : '—'}</td><td><span class="chip chip-${ETQ[x.estado][1]}">${ETQ[x.estado][0]}</span></td></tr>`).join('')}</tbody></table></div>`;
      }
      leidos[emp] = { html: htmlRevision(r).replace(/<\/div>$/, comHtml + '</div>'), resumen: { ...resumenRevision(r), comOk, comMal } };
      await ctx.guardar('comisiones', { resumen: { reportes: { ...guardados, ...Object.fromEntries(Object.entries(leidos).map(([k, v]) => [k, v.resumen])) } } });
      res.innerHTML = Object.values(leidos).map((x) => x.html).join('');
      activarRevision(ctx, res, () => { delete leidos[emp]; toast('Vuelve a subir el PDF para revisar de nuevo.'); panelOmega(ctx.panel); });
    } catch (ex) { cont.querySelector('#leyendo-q')?.remove(); toast(ex.message || 'No se pudo leer el PDF.'); }
    pdf.value = '';
  });
  activarRevision(ctx, res, () => panelOmega(ctx.panel));
}

/* ---- Paso 4: Cestaticket ---- */
async function pasoCestaticketQ(ctx) {
  const { cont, q } = ctx, guardados = (q.pasos.cestaticket || {}).reportes || {};
  const clave = q.id + ':cesta', leidos = repPdf[clave] = repPdf[clave] || {};
  const lotes = q.lotes.filter((l) => l.tipo === 'CESTATICKET');
  const esperado = q.quincena === 1 ? `$20 × ${q.tasa.toLocaleString('es-VE')} = ${bs(20 * q.tasa)}` : `$40 × ${q.tasa.toLocaleString('es-VE')} − el anticipo de la 1.ª quincena`;
  cont.innerHTML = `<section class="tarjeta">
      <div><h2>4 · Cestaticket</h2><p class="suave">Sube el reporte «Nómina Bono de Alimentación» (PDF) que bajas del sistema de nómina. El CAC revisa que estén <b>todos los activos con tarjeta</b>, que <b>no haya egresados</b> y el monto de cada persona (${esc(esperado)}). Los nuevos ingresos sin tarjeta no van aquí: cobran por Omega Transferencia.</p></div>
      <label>Reporte de cestaticket (PDF) <input type="file" id="pdf-ct-q" accept="application/pdf,.pdf"></label>
      <div id="res-ct-q">${Object.values(leidos).map((x) => x.html).join('') || Object.entries(guardados).map(([emp, x]) => `<p class="suave">${esc(emp)}: «${esc(x.archivo)}» · ${x.ok} activos · ${x.faltan} faltan · ${x.egresados} egresados · ${x.montosMal || 0} montos distintos.</p>`).join('')}</div>
    </section>
    <section class="tarjeta"><div><h2>Archivo para Omega</h2><p class="suave">Entra a cada lote, revisa, valida y genera el TXT.</p></div>
      <div class="lotes-omega">${lotes.map(htmlLoteQ).join('')}</div></section>
    ${botonListo(ctx, 'cestaticket')}`;
  activarListo(ctx, 'cestaticket', () => ({ reportes: { ...guardados, ...Object.fromEntries(Object.entries(leidos).map(([k, v]) => [k, v.resumen])) } }));
  activarLotesQ(ctx);
  const pdf = cont.querySelector('#pdf-ct-q'), res = cont.querySelector('#res-ct-q');
  pdf.addEventListener('change', async () => {
    const archivo = pdf.files[0]; if (!archivo) return;
    res.insertAdjacentHTML('afterbegin', '<p class="suave" id="leyendo-q">Leyendo el PDF…</p>');
    try {
      const mesIng = (e) => e.fechaIngreso && e.fechaIngreso.slice(0, 7) === q.mes;
      const r = await revisarPdfNomina(archivo, { excluir: (e) => (e.sinTarjeta ? 'sin tarjeta' : mesIng(e) ? 'ingresó este mes' : '') });
      const emp = r.rev.empresas.join('+') || 'SIN EMPRESA';
      // montos: contra el lote de cestaticket del CAC
      const montos = [], soloLote = [], soloReporte = [];
      for (const e of r.rev.empresas) {
        const l = await llamar('omegaLote', { id: q.id, lote: 'CT-' + e });
        if (!l.ok) continue;
        const porClave = Object.fromEntries(l.data.lineas.map((x) => [x.clave, x])), enRep = new Set(r.rev.ok.map((x) => x.clave));
        l.data.lineas.filter((x) => !x.excluida && !enRep.has(x.clave)).forEach((x) => soloLote.push(x.nombre));
        r.rev.ok.filter((x) => x.empresa === e && !porClave[x.clave]).forEach((x) => soloReporte.push(x.nombre));
        r.rev.ok.filter((x) => x.empresa === e).forEach((x) => { const c = porClave[x.clave]; if (c && Math.abs(c.montoBs - x.monto) >= 0.01) montos.push({ nombre: x.nombre, reporte: x.monto, cac: c.montoBs }); });
      }
      const cambiar = r.rev.faltan.length || soloReporte.length;
      const tarj = `<h3>Lote de cestaticket del CAC</h3><p class="suave">${soloLote.length ? `En el lote pero no en el reporte: ${soloLote.map(esc).join(', ')}. ` : ''}${soloReporte.length ? `En el reporte pero no en el lote (el CAC los tiene sin tarjeta): ${soloReporte.map(esc).join(', ')}. ` : ''}${!soloLote.length && !soloReporte.length ? 'El lote tiene a las mismas personas que el reporte.' : ''}</p>
        ${cambiar ? `<div><button class="btn btn-sec btn-chico" id="usar-rep-ct">Usar este reporte para las tarjetas</button> <span class="suave">Quien sale en el reporte tiene tarjeta; los activos de ${esc(r.rev.empresas.join(', '))} que no salen, no (cobran por Transferencia).</span></div>` : ''}`;
      const html = htmlRevision(r, 'cesta').replace(/<\/div>$/, tarj + (montos.length ? `<h3>Montos distintos al cálculo del CAC (${montos.length})</h3><div class="tabla-caja"><table class="tabla-omega"><thead><tr><th>Persona</th><th class="num">En el reporte</th><th class="num">Según el CAC</th></tr></thead><tbody>
        ${montos.map((x) => `<tr><td>${esc(x.nombre)}</td><td class="num">${bs(x.reporte)}</td><td class="num">${bs(x.cac)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="suave">Los montos coinciden con el cálculo del CAC.</p>') + '</div>');
      leidos[emp] = { html, resumen: { ...resumenRevision(r), montosMal: montos.length } };
      await ctx.guardar('cestaticket', { resumen: { reportes: { ...guardados, ...Object.fromEntries(Object.entries(leidos).map(([k, v]) => [k, v.resumen])) } } });
      res.innerHTML = Object.values(leidos).map((x) => x.html).join('');
      activarRevision(ctx, res, () => { delete leidos[emp]; toast('Vuelve a subir el PDF para revisar de nuevo.'); panelOmega(ctx.panel); });
      res.querySelector('#usar-rep-ct')?.addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
        const con = r.rev.ok.map((x) => x.clave), sin = r.rev.faltan.map((x) => x.clave);
        if (!confirm(`¿Marcar ${con.length} con tarjeta y ${sin.length} sin tarjeta según este reporte?`)) return;
        if (con.length) await llamar('omegaMarcarTarjeta', { claves: con, sinTarjeta: false });
        if (sin.length) await llamar('omegaMarcarTarjeta', { claves: sin, sinTarjeta: true });
        delete leidos[emp]; toast('Tarjetas actualizadas. Vuelve a subir el reporte para confirmar.'); panelOmega(ctx.panel);
      }));
    } catch (ex) { cont.querySelector('#leyendo-q')?.remove(); toast(ex.message || 'No se pudo leer el PDF.'); }
    pdf.value = '';
  });
}

function htmlLoteQ(l) {
  return `<section class="tarjeta lote-omega">
    <div class="item-cab"><h3>${esc(l.nombre)}</h3>${l.estado === 'VALIDADO' ? '<span class="chip chip-ok">Validado</span>' : '<span class="chip chip-espera">Por validar</span>'}</div>
    <div class="cifras-lote"><div><b>${l.personas}</b><span>personas</span></div><div><b>${bs(l.totales.subtotal)}</b><span>monto del lote</span></div><div><b>${bs(l.totales.totalPagar)}</b><span>a pagar a Omega</span></div></div>
    ${l.falta1Q ? '<p class="aviso">Primero valida este lote en la 1.ª quincena.</p>' : ''}
    <div><button class="btn btn-chico" data-om-lote="${l.id}">Entrar</button></div></section>`;
}
function activarLotesQ(ctx) { ctx.cont.querySelectorAll('[data-om-lote]').forEach((b) => b.addEventListener('click', () => irOmega(ctx.panel, { vista: 'lote', lote: b.dataset.omLote, buscar: '', filtro: '' }))); }

/* ---- Paso 5: Complemento de alimentación (Omega Transferencia) ---- */
async function pasoComplementoQ(ctx) {
  const { cont, q } = ctx, lotes = q.lotes.filter((l) => l.tipo === 'TRANSFERENCIA');
  cont.innerHTML = `<section class="tarjeta">
      <div><h2>5 · Complemento de alimentación</h2><p class="suave">Omega Transferencia: complemento, ayuda de vehículo, bono especial, comisiones garantizadas y el cestaticket de quien no tiene tarjeta (los nuevos ingresos, proporcional a sus días). En cada lote puedes <b>añadir un monto adicional</b> que se pague en esta quincena, validar y generar el TXT.</p></div>
      <div class="lotes-omega">${lotes.map(htmlLoteQ).join('')}</div>
      <p class="suave">Los montos en $ por persona se editan en «Complemento de alimentación» (pantalla de Quincenas).</p>
    </section>${botonListo(ctx, 'complemento')}`;
  activarListo(ctx, 'complemento', () => ({ lotes: lotes.map((l) => ({ id: l.id, estado: l.estado, personas: l.personas, total: l.totales.subtotal })) }));
  activarLotesQ(ctx);
}

/* ---------- Mi perfil (colaborador): resumen y actualización pregunta por pregunta ---------- */

const PF = () => window.Perfil;
const cuantasPreguntas = (n) => (n === 1 ? 'Es una pregunta corta' : `Son ${n} preguntas cortas`);
const NOMBRE_SECCION = (id) => (PF().seccion(id) || {}).nombre || id;
let asistente = null;   // actualización en curso: { d, secciones, campana, i, datos, familia, tieneFamilia }

function controlCampo(c, valor, nombre, foco) {
  const v = esc(valor || ''), af = foco ? ' autofocus' : '';
  if (c.tipo === 'lista') return `<select name="${nombre}"${af}><option value="">Elige…</option>${PF().LISTAS[c.lista].map((o) => `<option${o === valor ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  if (c.tipo === 'fecha') return `<input type="date" name="${nombre}" value="${v}"${af}>`;
  if (c.tipo === 'correo') return `<input type="email" name="${nombre}" value="${v}" autocomplete="email" maxlength="120" placeholder="nombre@correo.com"${af}>`;
  if (c.tipo === 'telefono') return `<input type="tel" name="${nombre}" value="${v}" inputmode="tel" placeholder="0414-1234567" maxlength="16"${af}>`;
  if (c.tipo === 'numero' || c.tipo === 'cuenta') return `<input name="${nombre}" value="${v}" inputmode="numeric" maxlength="${c.tipo === 'cuenta' ? 24 : 15}"${af}>`;
  if (c.largo > 120) return `<textarea name="${nombre}" maxlength="${c.largo}"${af}>${v}</textarea>`;
  return `<input name="${nombre}" value="${v}" maxlength="120"${af}>`;
}

async function seccionPerfil(cont) {
  cont.innerHTML = `${volver()}${esqueleto(3)}`;
  const r = await obtener('miPerfil', conToken());
  if (!r.ok) { if (r.code === 'SESION') { toast(r.message); return arrancar(); } cont.innerHTML = `${volver()}<p class="error-msg">${esc(r.message)}</p>`; return; }
  if (asistente && asistente.d.nomina.cedula === r.data.nomina.cedula) { asistente.d = r.data; return pintarAsistente(cont); }
  asistente = null;
  pintarPerfil(cont, r.data);
}

const valorTexto = (c, v) => (!v ? '' : c.tipo === 'fecha' ? V().corta(v) : v);
const textoFamiliar = (f) => `${esc(f.nombre)} · ${esc(f.parentesco)}${f.fechaNacimiento ? ` · ${esc(V().corta(f.fechaNacimiento))}` : ''}`;

/** Resumen: datos de nómina, lo que tiene cargado y el botón para actualizar (una pregunta a la vez). */
function pintarPerfil(cont, d) {
  const datos = d.datos || {}, n = d.nomina;
  const preguntas = (secs) => secs.reduce((t, id) => t + (PF().seccion(id).lista ? 1 : PF().seccion(id).campos.length), 0);
  cont.innerHTML = `${volver()}
    ${d.campanas.map((c, k) => `<section class="tarjeta aviso-campana">
      <h2>${esc(c.titulo)}</h2>${c.mensaje ? `<p>${esc(c.mensaje)}</p>` : ''}
      <p class="suave">Gestión Humana te pide revisar: <b>${c.secciones.map(NOMBRE_SECCION).map(esc).join(', ')}</b>. Tienes hasta el <b>${esc(V().corta(c.hasta))}</b>.
        ${cuantasPreguntas(preguntas(c.secciones))}, una a la vez.</p>
      <div><button class="btn" type="button" data-empezar="${k}">Empezar</button></div></section>`).join('')}
    <section class="tarjeta">
      <div><h2>Mi perfil</h2><p class="suave">Tus datos principales en el Grupo Prosein.${d.actualizado ? ` Última actualización de tus datos: ${fechaHoraMin(d.actualizado)}.` : ''}</p></div>
      <dl class="datos-nomina">
        <div><dt>Nombre</dt><dd>${esc(n.nombre)}</dd></div><div><dt>Cédula</dt><dd>${esc(n.cedula.slice(1))}</dd></div>
        <div><dt>Cargo</dt><dd>${esc(n.cargo || '—')}</dd></div><div><dt>Empresa</dt><dd>${n.empresa === 'AIV' ? 'Austral' : 'Prosein'}</dd></div>
        <div><dt>Departamento</dt><dd>${esc(n.departamento || '—')}</dd></div><div><dt>Localidad</dt><dd>${esc(n.localidad || '—')}</dd></div>
        <div><dt>Fecha de ingreso</dt><dd>${n.fechaIngreso ? esc(V().corta(n.fechaIngreso)) : '—'}</dd></div>
      </dl>
      <p class="suave">Estos datos vienen de la nómina. Si alguno está mal, avísale a Gestión Humana.</p>
    </section>
    ${!d.campanas.length ? '<p class="suave" style="text-align:center">No hay actualizaciones de datos abiertas. Gestión Humana te avisará cuando abra una.</p>' : ''}`;
  cont.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => navegar(b.dataset.ir)));
  const empezar = (secciones, campana) => {
    const fam = (datos.familia || []).map((f) => ({ ...f }));
    asistente = { d, secciones, campana, i: 0, datos: JSON.parse(JSON.stringify(datos)), familia: fam, tieneFamilia: fam.length ? true : datos.sinFamilia ? false : null };
    PF().SECCIONES.forEach((s) => { if (!s.lista) asistente.datos[s.id] = asistente.datos[s.id] || {}; });
    pintarAsistente(cont);
  };
  cont.querySelectorAll('[data-empezar]').forEach((b) => b.addEventListener('click', () => { const c = d.campanas[Number(b.dataset.empezar)]; empezar(c.secciones, c); }));
}

/** Los pasos de la actualización: una pregunta por pantalla (cada familiar es un paso) y al final, revisar. */
function pasosAsistente(a) {
  const p = [];
  PF().SECCIONES.filter((s) => a.secciones.includes(s.id)).forEach((s) => {
    if (s.lista) { p.push({ tipo: 'tieneFamilia', s }); if (a.tieneFamilia) a.familia.forEach((_, k) => p.push({ tipo: 'familiar', s, k })); }
    else s.campos.forEach((c) => p.push({ tipo: 'campo', s, c }));
  });
  p.push({ tipo: 'revisar' });
  return p;
}

function pintarAsistente(cont) {
  const a = asistente, pasos = pasosAsistente(a);
  a.i = Math.max(0, Math.min(a.i, pasos.length - 1));
  const paso = pasos[a.i], total = pasos.length - 1, ultimo = paso.tipo === 'revisar';
  const opciones = (lista, actual, attr) => `<div class="opciones">${lista.map((o) => `<button type="button" class="opcion" ${attr}="${esc(o)}" aria-pressed="${o === actual}">${esc(o)}</button>`).join('')}</div>`;
  let cuerpo = '';
  if (paso.tipo === 'campo') {
    const { s, c } = paso, val = a.datos[s.id][c.id] || '';
    cuerpo = `<p class="kicker-perfil">${esc(s.nombre)}</p><h2 class="pregunta">${esc(c.pregunta || c.nombre)}</h2>
      ${c.ayuda || !c.req ? `<p class="suave">${esc(c.ayuda || '')}${c.req ? '' : `${c.ayuda ? ' ' : ''}<span class="chip chip-neutro">Opcional</span>`}</p>` : ''}
      ${c.tipo === 'lista' && PF().LISTAS[c.lista].length <= 10 ? opciones(PF().LISTAS[c.lista], val, 'data-opcion') : `<label class="respuesta"><span class="sr">${esc(c.nombre)}</span>${controlCampo(c, val, 'resp', true)}</label>`}`;
  } else if (paso.tipo === 'tieneFamilia') {
    cuerpo = `<p class="kicker-perfil">${esc(paso.s.nombre)}</p><h2 class="pregunta">¿Tienes carga familiar?</h2>
      <p class="suave">Hijos, cónyuge, padres u otras personas que dependen de ti.</p>
      <div class="opciones"><button type="button" class="opcion" data-fam="si" aria-pressed="${a.tieneFamilia === true}">Sí</button>
        <button type="button" class="opcion" data-fam="no" aria-pressed="${a.tieneFamilia === false}">No, no tengo carga familiar</button></div>`;
  } else if (paso.tipo === 'familiar') {
    const f = a.familia[paso.k] || {};
    cuerpo = `<p class="kicker-perfil">${esc(paso.s.nombre)} · familiar ${paso.k + 1} de ${a.familia.length}</p><h2 class="pregunta">Cuéntanos de tu familiar</h2>
      <div class="campos-familiar">${paso.s.campos.map((c, j) => `<label><span>${esc(c.nombre)}${c.req ? ' <span class="req" aria-hidden="true">*</span>' : ''}</span>${controlCampo(c, f[c.id], 'fam-' + c.id, j === 0)}</label>`).join('')}</div>
      <div class="fila"><button type="button" class="btn btn-sec btn-chico" id="otro-fam">Agregar otro familiar</button>
        <button type="button" class="btn btn-sec btn-chico" id="quitar-fam">Quitar este familiar</button></div>`;
  } else {
    const fila = (txt, valor, idx) => `<div class="revisa-fila"><div><span class="suave">${esc(txt)}</span><b>${valor || '<span class="suave">—</span>'}</b></div><button type="button" class="enlace" data-ir-paso="${idx}">Cambiar</button></div>`;
    cuerpo = `<h2 class="pregunta">Revisa tus respuestas</h2><p class="suave">Si todo está bien, pulsa «Guardar». Puedes cambiar cualquier respuesta.</p>
      <div class="revisa">${pasos.slice(0, -1).map((p, idx) => p.tipo === 'campo' ? fila(p.c.nombre, esc(valorTexto(p.c, a.datos[p.s.id][p.c.id])), idx)
        : p.tipo === 'tieneFamilia' ? fila('Carga familiar', a.tieneFamilia ? `${a.familia.length} familiar${a.familia.length === 1 ? '' : 'es'}` : 'No tengo carga familiar', idx)
        : fila(`Familiar ${p.k + 1}`, textoFamiliar(a.familia[p.k]), idx)).join('')}</div>`;
  }
  cont.innerHTML = `<div><button class="btn btn-sec btn-chico" type="button" id="salir-asis">✕ Salir sin guardar</button></div>
    <form class="tarjeta asistente" id="fpaso" novalidate>
      ${a.campana ? `<p class="suave">${esc(a.campana.titulo)}</p>` : ''}
      <div class="avance-asis"><div class="barra-avance"><span style="width:${Math.round((a.i / total) * 100)}%"></span></div>
        <span class="suave">${ultimo ? 'Último paso' : `Pregunta ${a.i + 1} de ${total}`}</span></div>
      ${cuerpo}
      <div class="error-msg" id="err-paso" hidden></div>
      <div class="fila nav-asis">${a.i > 0 ? '<button class="btn btn-sec" type="button" id="atras">Atrás</button>' : ''}
        <button class="btn" type="submit">${ultimo ? 'Guardar' : 'Siguiente'}</button></div>
    </form>`;
  window.scrollTo(0, 0);
  const f = cont.querySelector('#fpaso'), err = cont.querySelector('#err-paso');
  const ir = (i) => { a.i = i; pintarAsistente(cont); };
  /** Toma la respuesta de la pantalla; devuelve el error a mostrar o ''. */
  const tomar = () => {
    if (paso.tipo === 'campo') {
      const { s, c } = paso, el = f.elements.resp, r = PF().limpiarCampo(c, el ? el.value : a.datos[s.id][c.id]);
      if (r.error) return r.error.replace(/^[^:]+: /, '');
      if (c.req && !r.valor) return 'Responde esta pregunta para continuar.';
      a.datos[s.id][c.id] = r.valor; return '';
    }
    if (paso.tipo === 'tieneFamilia') return a.tieneFamilia == null ? 'Elige una opción.' : '';
    if (paso.tipo === 'familiar') {
      const o = {}, errores = [];
      paso.s.campos.forEach((c) => { const r = PF().limpiarCampo(c, f.elements['fam-' + c.id].value); o[c.id] = r.valor; if (r.error) errores.push(r.error); else if (c.req && !r.valor) errores.push(`Falta: ${c.nombre.toLowerCase()}.`); });
      a.familia[paso.k] = o;
      return errores.join(' ');
    }
    return '';
  };
  const siguiente = () => { const e = tomar(); if (e) return errorEn(err, e); ir(a.i + 1); };
  cont.querySelector('#salir-asis').addEventListener('click', () => { if (confirm('¿Salir sin guardar? Se perderán las respuestas de esta actualización.')) { const d = a.d; asistente = null; pintarPerfil(cont, d); } });
  cont.querySelector('#atras')?.addEventListener('click', () => { if (paso.tipo === 'campo' || paso.tipo === 'familiar') tomar(); ir(a.i - 1); });
  cont.querySelectorAll('[data-opcion]').forEach((b) => b.addEventListener('click', () => { a.datos[paso.s.id][paso.c.id] = b.dataset.opcion; ir(a.i + 1); }));
  cont.querySelectorAll('[data-fam]').forEach((b) => b.addEventListener('click', () => {
    a.tieneFamilia = b.dataset.fam === 'si';
    if (a.tieneFamilia && !a.familia.length) a.familia.push({});
    ir(a.i + 1);
  }));
  cont.querySelector('#otro-fam')?.addEventListener('click', () => {
    const e = tomar(); if (e) return errorEn(err, e);
    if (a.familia.length >= PF().MAX_FAMILIA) return errorEn(err, `Puedes registrar hasta ${PF().MAX_FAMILIA} familiares.`);
    a.familia.push({}); ir(pasosAsistente(a).findIndex((p) => p.tipo === 'familiar' && p.k === a.familia.length - 1));
  });
  cont.querySelector('#quitar-fam')?.addEventListener('click', () => {
    a.familia.splice(paso.k, 1);
    if (!a.familia.length) { a.tieneFamilia = null; return ir(pasosAsistente(a).findIndex((p) => p.tipo === 'tieneFamilia')); }
    const k = Math.min(paso.k, a.familia.length - 1);
    ir(pasosAsistente(a).findIndex((p) => p.tipo === 'familiar' && p.k === k));
  });
  cont.querySelectorAll('[data-ir-paso]').forEach((b) => b.addEventListener('click', () => ir(Number(b.dataset.irPaso))));
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!ultimo) return siguiente();
    conBoton(e.submitter || f.querySelector('button[type=submit]'), async () => {
      const envio = {};
      a.secciones.forEach((id) => { if (PF().seccion(id).lista) { envio.familia = a.tieneFamilia ? a.familia : []; envio.sinFamilia = a.tieneFamilia === false; } else envio[id] = a.datos[id]; });
      const x = await llamar('guardarMiPerfil', { datos: envio, ...conToken() });
      if (!x.ok) { if (x.code === 'SESION') { toast(x.message); return arrancar(); } return errorEn(err, x.message); }
      const d = { ...a.d, datos: x.data.datos, actualizado: x.data.actualizado, campanas: x.data.campanas, faltan: x.data.faltan };
      asistente = null;
      toast(x.data.confirmadas.length ? '¡Gracias! Tus datos quedaron actualizados.' : 'Datos guardados.');
      pintarPerfil(cont, d); window.scrollTo(0, 0);
    });
  });
}

/* ---------- Datos del personal (Gestión Humana) ---------- */

let subDatos = 'campanas', campanaAbierta = '', buscaDatos = '';

async function panelDatosPersonal(panel) {
  const SUB = [['campanas', 'Campañas de actualización'], ['consultar', 'Consultar datos'], ['cambios', 'Cambios recientes'], ['celebraciones', 'Cumpleaños y aniversarios'], ['salarios', 'Salarios e IVSS'], ['ari', 'Planilla AR-I']];
  panel.innerHTML = `<div class="submodulos" role="tablist">${SUB.map(([k, t]) => `<button class="submodulo" role="tab" data-sub="${k}" aria-selected="${k === subDatos}">${t}</button>`).join('')}</div><div id="sub">${esqueleto(2)}</div>`;
  panel.querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => { subDatos = b.dataset.sub; campanaAbierta = ''; editandoCamp = null; panelDatosPersonal(panel); }));
  const sub = panel.querySelector('#sub');
  if (subDatos === 'campanas') return campanaAbierta ? pintarCampana(panel, sub, campanaAbierta) : pintarCampanas(panel, sub);
  if (subDatos === 'celebraciones') return pintarCelebraciones(sub);
  if (subDatos === 'salarios') return pintarSalarios(sub);
  if (subDatos === 'ari') return pintarAriRRHH(sub);
  const r = await obtener('datosPersonal', {});
  if (!r.ok) { if (r.code === 'SESION') { toast(r.message); return arrancar(); } sub.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
  if (subDatos === 'cambios') return pintarCambiosPerfil(sub, r.data.cambios);
  return pintarConsultaDatos(sub, r.data.filas);
}

const alcanceTexto = (a) => (a.tipo === 'empresas' ? a.empresas.map((e) => (e === 'AIV' ? 'Austral' : 'Prosein')).join(' y ') : a.tipo === 'personas' ? `${a.claves.length} persona${a.claves.length === 1 ? '' : 's'}` : 'Todo el personal');

let editandoCamp = null;   // campaña planificada que se está editando en el formulario

const fechaIsoLocal = (dias = 0) => { const t = new Date(Date.now() + dias * 86400000); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };

async function pintarCampanas(panel, sub) {
  const r = await obtener('listarCampanasDatos', {});
  if (!r.ok) { if (r.code === 'SESION') { toast(r.message); return arrancar(); } sub.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
  const plan = r.data.filter((c) => c.estado === 'PLANIFICADA'), otras = r.data.filter((c) => c.estado !== 'PLANIFICADA');
  const e = editandoCamp, hoy = fechaIsoLocal(), al = !e ? 'todos' : e.alcance.tipo === 'empresas' ? e.alcance.empresas[0] : 'todos';
  const pctCamp = (c) => (c.personas ? Math.round((c.completos / c.personas) * 100) : 0);
  const preguntas = (c) => c.secciones.reduce((t, id) => t + (PF().seccion(id).lista ? 1 : PF().seccion(id).campos.length), 0);
  sub.innerHTML = `
    ${!r.data.length ? `<section class="tarjeta aviso-campana"><h2>Plan sugerido: el perfil en 4 campañas</h2>
      <p class="suave">Una campaña por sección, para que cada una tome 2 o 3 minutos: <b>1</b> tu contacto · <b>2</b> contacto de emergencia · <b>3</b> carga familiar · <b>4</b> tallas y datos personales.
        Quedan <b>planificadas</b> (nadie las ve todavía) y tú lanzas cada una cuando quieras, con su fecha límite.</p>
      <div><button class="btn" id="cargar-plan">Cargar las 4 campañas</button></div></section>` : ''}
    ${plan.length ? `<section class="tarjeta"><div><h2>Planificadas</h2><p class="suave">Todavía no las ven los colaboradores. Al lanzar una, les llega el aviso y la ven en su inicio.</p></div>
      <div class="lista">${plan.map((c, k) => `<div class="item"><div class="item-cab"><div><b>${esc(c.titulo)}</b>
          <p class="suave">${alcanceTexto(c.alcance)} · ${c.secciones.map(NOMBRE_SECCION).map(esc).join(', ')} · ${preguntas(c)} pregunta${preguntas(c) === 1 ? '' : 's'}</p>${c.mensaje ? `<p class="suave">«${esc(c.mensaje)}»</p>` : ''}</div>
          <span class="chip chip-neutro">${k === 0 ? 'Siguiente' : 'Planificada'}</span></div>
        <div class="fila"><button class="btn btn-chico" data-lanzar="${esc(c.id)}">Lanzar</button>
          <button class="btn btn-sec btn-chico" data-editar-camp="${esc(c.id)}">Editar</button>
          <button class="btn btn-sec btn-chico" data-eliminar-camp="${esc(c.id)}">Eliminar</button></div></div>`).join('')}</div></section>` : ''}
    <div class="dos-col"><div class="col"><section class="tarjeta" id="caja-fcamp">
      <div><h2>${e ? 'Editar campaña planificada' : 'Nueva campaña'}</h2><p class="suave">Cada colaborador recibe un aviso y responde una pregunta a la vez. Lo que guardan queda registrado directo, y aquí ves quién completó.</p></div>
      <form id="fcamp" class="form-vac" novalidate>
        <label>Título <input name="titulo" maxlength="100" value="${esc(e ? e.titulo : '')}" placeholder="Ej.: Actualización de datos diciembre 2026"></label>
        <label>Mensaje para el colaborador (opcional) <textarea name="mensaje" maxlength="500" placeholder="Ej.: Necesitamos tus datos al día para la dotación de uniformes.">${esc(e ? e.mensaje : '')}</textarea></label>
        <fieldset class="checks"><legend>¿Qué datos debe revisar?</legend>${PF().SECCIONES.map((s) => `<label class="check"><input type="checkbox" name="sec" value="${s.id}"${!e || e.secciones.includes(s.id) ? ' checked' : ''}> ${esc(s.nombre)}</label>`).join('')}</fieldset>
        <div class="fila">
          <label class="grow">¿A quién? <select name="alcance">${[['todos', 'Todo el personal'], ['PCA', 'Solo Prosein'], ['AIV', 'Solo Austral']].map(([v, t]) => `<option value="${v}"${v === al ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          ${e ? '' : `<label class="grow">Fecha límite <input type="date" name="hasta" min="${hoy}" value="${fechaIsoLocal(14)}"></label>`}
        </div>
        <div class="error-msg" id="err-camp" hidden></div>
        <div class="fila">${e ? '<button class="btn" type="submit" data-modo="editar">Guardar cambios</button><button class="btn btn-sec" type="button" id="cancelar-edit">Cancelar</button>'
          : '<button class="btn" type="submit" data-modo="abrir">Abrir ya y avisar</button><button class="btn btn-sec" type="submit" data-modo="planificar">Guardar para lanzar después</button>'}</div>
      </form></section></div>
    <div class="col"><section class="tarjeta"><h2>En curso y anteriores</h2>${otras.length ? `<div class="lista">${otras.map((c) => `
      <div class="item"><div class="item-cab"><div><b>${esc(c.titulo)}</b><p class="suave">${alcanceTexto(c.alcance)} · hasta el ${esc(V().corta(c.hasta))} · ${c.secciones.map(NOMBRE_SECCION).map(esc).join(', ')}</p></div>
        ${c.estado === 'CERRADA' ? '<span class="chip chip-neutro">Cerrada</span>' : c.vencida ? '<span class="chip chip-error">Vencida</span>' : '<span class="chip chip-ok">Abierta</span>'}</div>
        <div class="barra-avance" title="${c.completos} de ${c.personas}"><span style="width:${pctCamp(c)}%"></span></div>
        <p class="suave"><b>${c.completos}</b> de ${c.personas} completaron (${pctCamp(c)} %)</p>
        <div class="fila"><button class="btn btn-sec btn-chico" data-ver-camp="${esc(c.id)}">Ver detalle</button></div></div>`).join('')}</div>` : '<p class="vacio">Todavía no has lanzado campañas.</p>'}</section></div></div>`;
  const porId = (id) => r.data.find((c) => c.id === id);
  const f = sub.querySelector('#fcamp'), err = sub.querySelector('#err-camp');
  sub.querySelectorAll('[data-ver-camp]').forEach((b) => b.addEventListener('click', () => { campanaAbierta = b.dataset.verCamp; panelDatosPersonal(panel); }));
  sub.querySelector('#cargar-plan')?.addEventListener('click', (ev) => conBoton(ev.currentTarget, async () => {
    const x = await llamar('cargarPlanCampanas', {});
    if (!x.ok) return toast(x.message);
    toast(`${x.data.creadas} campañas planificadas.`); panelDatosPersonal(panel);
  }));
  sub.querySelectorAll('[data-editar-camp]').forEach((b) => b.addEventListener('click', () => { editandoCamp = porId(b.dataset.editarCamp); pintarCampanas(panel, sub).then(() => sub.querySelector('#caja-fcamp').scrollIntoView({ behavior: 'smooth' })); }));
  sub.querySelector('#cancelar-edit')?.addEventListener('click', () => { editandoCamp = null; pintarCampanas(panel, sub); });
  sub.querySelectorAll('[data-eliminar-camp]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    if (!confirm(`¿Eliminar la campaña planificada «${porId(b.dataset.eliminarCamp).titulo}»?`)) return;
    const x = await llamar('eliminarCampanaDatos', { id: b.dataset.eliminarCamp });
    if (!x.ok) return toast(x.message);
    if (editandoCamp && editandoCamp.id === b.dataset.eliminarCamp) editandoCamp = null;
    toast('Campaña eliminada.'); panelDatosPersonal(panel);
  })));
  sub.querySelectorAll('[data-lanzar]').forEach((b) => b.addEventListener('click', () => {
    const c = porId(b.dataset.lanzar);
    dlg.innerHTML = `<form id="flanzar" novalidate><h2>Lanzar campaña</h2><p><b>${esc(c.titulo)}</b></p>
      <p class="suave">Se avisará a ${esc(alcanceTexto(c.alcance).toLowerCase())} y la verán en su inicio hasta que la completen.</p>
      <label>Fecha límite <input type="date" name="hasta" min="${hoy}" value="${fechaIsoLocal(14)}"></label>
      <div class="error-msg" id="err-l" hidden></div>
      <div class="fila"><button class="btn" type="submit">Lanzar y avisar</button><button class="btn btn-sec" type="button" id="no">Cancelar</button></div></form>`;
    dlg.querySelector('#no').addEventListener('click', () => dlg.close());
    const fl = dlg.querySelector('#flanzar');
    fl.addEventListener('submit', (ev) => { ev.preventDefault(); conBoton(fl.querySelector('button[type=submit]'), async () => {
      const x = await llamar('lanzarCampanaDatos', { id: c.id, hasta: fl.hasta.value });
      if (!x.ok) return errorEn(dlg.querySelector('#err-l'), x.message);
      dlg.close(); toast(`Campaña lanzada: se avisó a ${x.data.personas} persona${x.data.personas === 1 ? '' : 's'}.`);
      campanaAbierta = c.id; panelDatosPersonal(panel);
    }); });
    dlg.showModal();
  }));
  f.addEventListener('submit', (ev) => { ev.preventDefault(); const modo = (ev.submitter || {}).dataset?.modo || 'abrir'; conBoton(ev.submitter || f.querySelector('button[type=submit]'), async () => {
    errorEn(err, '');
    const a = f.alcance.value, secciones = [...f.querySelectorAll('[name=sec]:checked')].map((x) => x.value);
    const datos = { titulo: f.titulo.value, mensaje: f.mensaje.value, secciones, alcance: a === 'todos' ? { tipo: 'todos' } : { tipo: 'empresas', empresas: [a] } };
    if (modo === 'editar') {
      const x = await llamar('editarCampanaDatos', { id: editandoCamp.id, ...datos });
      if (!x.ok) return errorEn(err, x.message);
      editandoCamp = null; toast('Campaña actualizada.'); return panelDatosPersonal(panel);
    }
    if (modo === 'planificar') {
      const x = await llamar('crearCampanaDatos', { ...datos, planificada: true });
      if (!x.ok) return errorEn(err, x.message);
      toast('Campaña guardada en «Planificadas».'); return panelDatosPersonal(panel);
    }
    datos.hasta = f.hasta.value;
    if (!confirm(`¿Abrir la campaña «${datos.titulo}» y avisar a ${a === 'todos' ? 'todo el personal' : a === 'AIV' ? 'Austral' : 'Prosein'}?`)) return;
    const x = await llamar('crearCampanaDatos', datos);
    if (!x.ok) return errorEn(err, x.message);
    toast(`Campaña abierta: se avisó a ${x.data.personas} persona${x.data.personas === 1 ? '' : 's'}.`);
    campanaAbierta = x.data.id; panelDatosPersonal(panel);
  }); });
}

async function pintarCampana(panel, sub, id) {
  const r = await llamar('panelCampanaDatos', { id });
  if (!r.ok) { sub.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
  const { campana: c, filas } = r.data, pend = filas.filter((x) => !x.completo);
  let filtro = 'pendientes';
  const pintar = () => {
    const lista = filtro === 'pendientes' ? pend : filtro === 'completos' ? filas.filter((x) => x.completo) : filas;
    sub.innerHTML = `<div><button class="btn btn-sec btn-chico" type="button" id="volver-camp">← Todas las campañas</button></div>
      <section class="tarjeta"><div class="item-cab"><div><h2>${esc(c.titulo)}</h2>
        <p class="suave">${alcanceTexto(c.alcance)} · hasta el ${esc(V().corta(c.hasta))} · ${c.secciones.map(NOMBRE_SECCION).map(esc).join(', ')}</p>${c.mensaje ? `<p>${esc(c.mensaje)}</p>` : ''}</div>
        ${c.estado === 'CERRADA' ? '<span class="chip chip-neutro">Cerrada</span>' : '<span class="chip chip-ok">Abierta</span>'}</div>
        <p><b>${filas.length - pend.length}</b> de ${filas.length} completaron · <b>${pend.length}</b> pendientes</p>
        <div class="fila">
          ${c.estado === 'ABIERTA' && pend.length ? `<button class="btn" id="recordar-camp">Recordar a los ${pend.length} pendientes</button>` : ''}
          <button class="btn btn-sec" id="xls-camp">Descargar Excel</button>
          ${c.estado === 'ABIERTA' ? '<button class="btn btn-sec" id="cerrar-camp">Cerrar campaña</button>' : ''}
        </div></section>
      <section class="tarjeta"><div class="fila">${[['pendientes', `Pendientes (${pend.length})`], ['completos', `Completaron (${filas.length - pend.length})`], ['todos', 'Todos']].map(([k, t]) =>
        `<button class="btn btn-chico ${k === filtro ? '' : 'btn-sec'}" data-f="${k}">${t}</button>`).join('')}</div>
        <div class="tabla-caja"><table class="tabla-omega"><thead><tr><th>Colaborador</th><th>Empresa</th><th>Localidad</th><th>Estado</th><th>Actualizó</th></tr></thead><tbody>
        ${lista.map((x) => `<tr><td><b>${esc(x.nombre)}</b><br><span class="suave">${esc(x.clave.slice(1))}</span></td><td>${esc(x.empresa)}</td><td>${esc(x.localidad)}</td>
          <td>${x.completo ? '<span class="chip chip-ok">Completo</span>' : `<span class="chip chip-espera">Falta: ${x.faltan.map(NOMBRE_SECCION).map(esc).join(', ') || 'confirmar'}</span>`}</td>
          <td>${x.actualizado ? fechaHoraMin(x.actualizado) : '—'}</td></tr>`).join('') || '<tr><td colspan="5" class="vacio">Nadie en esta lista.</td></tr>'}
        </tbody></table></div></section>`;
    sub.querySelector('#volver-camp').addEventListener('click', () => { campanaAbierta = ''; panelDatosPersonal(panel); });
    sub.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { filtro = b.dataset.f; pintar(); }));
    sub.querySelector('#recordar-camp')?.addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
      const x = await llamar('recordarCampanaDatos', { id });
      toast(x.ok ? `Recordatorio enviado a ${x.data.avisados} persona${x.data.avisados === 1 ? '' : 's'}.` : x.message);
    }));
    sub.querySelector('#cerrar-camp')?.addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
      if (!confirm('¿Cerrar la campaña? Los colaboradores dejarán de verla como pendiente (sus datos guardados se mantienen).')) return;
      const x = await llamar('cerrarCampanaDatos', { id });
      if (!x.ok) return toast(x.message);
      toast('Campaña cerrada.'); pintarCampana(panel, sub, id);
    }));
    sub.querySelector('#xls-camp').addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
      const XLSX = await cargarXlsx(), libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filas.map((x) => ({ 'Cédula': Number(x.clave.slice(1)), Nombre: x.nombre, Empresa: x.empresa, Departamento: x.departamento,
        Localidad: x.localidad, Estado: x.completo ? 'Completo' : 'Pendiente', Falta: x.faltan.map(NOMBRE_SECCION).join(', '), 'Actualizó': x.actualizado ? fechaHoraMin(x.actualizado) : '' }))), 'Avance');
      XLSX.writeFile(libro, `Campana-${c.titulo.replace(/[^\w\sáéíóúñÁÉÍÓÚÑ-]/g, '').replace(/\s+/g, '-').slice(0, 40)}.xlsx`);
    }));
  };
  pintar();
}

/** Una fila plana por persona (y otra hoja con la carga familiar) para el Excel de datos del personal. */
function filasExcelPerfil(filas) {
  const plano = [], familia = [];
  filas.forEach((x) => {
    const d = x.datos || {}, o = { 'Cédula': Number(x.clave.slice(1)), Nombre: x.nombre, Empresa: x.empresa, Departamento: x.departamento, Localidad: x.localidad, Cargo: x.cargo, 'Fecha de ingreso': x.fechaIngreso };
    PF().SECCIONES.filter((s) => !s.lista).forEach((s) => s.campos.forEach((c) => { o[`${s.nombre} · ${c.nombre}`] = (d[s.id] || {})[c.id] || ''; }));
    o['Carga familiar'] = d.familia && d.familia.length ? d.familia.length : d.sinFamilia ? 'No tiene' : '';
    o['Última actualización'] = x.actualizado ? fechaHoraMin(x.actualizado) : '';
    plano.push(o);
    (d.familia || []).forEach((f) => familia.push({ 'Cédula del colaborador': Number(x.clave.slice(1)), Colaborador: x.nombre, Empresa: x.empresa, Familiar: f.nombre, Parentesco: f.parentesco, 'Fecha de nacimiento': f.fechaNacimiento, 'Cédula del familiar': f.cedula || '' }));
  });
  return { plano, familia };
}

function pintarConsultaDatos(sub, filas) {
  const conDatos = filas.filter((x) => x.actualizado).length;
  const pintar = () => {
    const q = buscaDatos.trim().toLowerCase(), lista = q ? filas.filter((x) => x.nombre.toLowerCase().includes(q) || x.clave.includes(q.replace(/\D/g, '') || '§')) : filas;
    sub.querySelector('#lista-datos').innerHTML = lista.slice(0, 60).map((x) => {
      const d = x.datos || {};
      const linea = (s) => (s.lista ? (d.familia || []).map((f) => `${esc(f.nombre)} (${esc(f.parentesco)}, ${esc(f.fechaNacimiento ? V().corta(f.fechaNacimiento) : '')})`).join('<br>') || (d.sinFamilia ? 'No tiene carga familiar' : '—')
        : s.campos.map((c) => ((d[s.id] || {})[c.id] ? `<span class="suave">${esc(c.nombre)}:</span> ${esc(d[s.id][c.id])}` : '')).filter(Boolean).join('<br>') || '—');
      return `<details class="item"><summary class="item-cab"><div><b>${esc(x.nombre)}</b><p class="suave">${esc(x.clave.slice(1))} · ${esc(x.empresa)} · ${esc(x.localidad)}</p></div>
        ${x.actualizado ? (x.faltan.length ? '<span class="chip chip-espera">Incompleto</span>' : '<span class="chip chip-ok">Completo</span>') : '<span class="chip chip-neutro">Sin datos</span>'}</summary>
        <dl class="datos-nomina">${PF().SECCIONES.map((s) => `<div><dt>${esc(s.nombre)}</dt><dd>${linea(s)}</dd></div>`).join('')}</dl>
        ${x.actualizado ? `<p class="suave">Actualizó el ${fechaHoraMin(x.actualizado)}</p>` : ''}</details>`;
    }).join('') + (lista.length > 60 ? `<p class="suave">Mostrando 60 de ${lista.length}. Escribe para buscar.</p>` : '') || '<p class="vacio">Sin resultados.</p>';
  };
  sub.innerHTML = `<section class="tarjeta"><div class="item-cab"><div><h2>Datos del personal</h2><p class="suave"><b>${conDatos}</b> de ${filas.length} colaboradores activos han cargado sus datos.</p></div>
      <button class="btn btn-sec" id="xls-datos">Descargar Excel</button></div>
    <label>Buscar <input id="busca-datos" value="${esc(buscaDatos)}" placeholder="Nombre o cédula" autocomplete="off"></label>
    <div class="lista" id="lista-datos"></div></section>`;
  sub.querySelector('#busca-datos').addEventListener('input', (e) => { buscaDatos = e.target.value; pintar(); });
  sub.querySelector('#xls-datos').addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
    const XLSX = await cargarXlsx(), libro = XLSX.utils.book_new(), { plano, familia } = filasExcelPerfil(filas);
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(plano), 'Personal');
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(familia.length ? familia : [{ Familiar: 'Sin registros' }]), 'Carga familiar');
    XLSX.writeFile(libro, `Datos-del-personal-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }));
  pintar();
}

function pintarCambiosPerfil(sub, cambios) {
  sub.innerHTML = `<section class="tarjeta"><div><h2>Cambios recientes</h2><p class="suave">Lo que cada colaborador cambió en su perfil (los últimos 300 cambios).</p></div>
    <div class="tabla-caja"><table class="tabla-omega"><thead><tr><th>Fecha</th><th>Colaborador</th><th>Dato</th><th>Antes</th><th>Ahora</th></tr></thead><tbody>
    ${cambios.map((c) => `<tr><td>${fechaHoraMin(c.cuando)}</td><td><b>${esc(c.nombre)}</b><br><span class="suave">${esc(c.clave.slice(1))}</span></td><td>${esc(c.campo)}</td>
      <td class="suave">${esc(c.antes || '—')}</td><td>${esc(c.despues || '—')}</td></tr>`).join('') || '<tr><td colspan="5" class="vacio">Todavía no hay cambios.</td></tr>'}
    </tbody></table></div></section>`;
}

/* ---------- Cumpleaños y aniversarios ---------- */

async function seccionCelebracion(cont) {
  cont.innerHTML = `${volver()}${esqueleto(1)}`;
  const r = await obtener('miCelebracion', conToken());
  if (!r.ok) { if (r.code === 'SESION') { toast(r.message); return arrancar(); } cont.innerHTML = `${volver()}<p class="error-msg">${esc(r.message)}</p>`; return; }
  const d = r.data, tarjetas = [...(d.cumpleanos ? [{ tipo: 'CUMPLEANOS', nombre: d.nombre }] : []), ...(d.aniversario ? [{ tipo: 'ANIVERSARIO', nombre: d.nombre, anios: d.aniversario }] : [])];
  if (!tarjetas.length) { cont.innerHTML = `${volver()}<section class="tarjeta"><h2>Celebraciones</h2><p class="vacio">Hoy no tienes celebraciones. ¡Te esperamos en tu día!</p></section>`; cont.querySelector('[data-ir]').addEventListener('click', () => navegar('inicio')); return; }
  cont.innerHTML = `${volver()}${tarjetas.map((t, i) => `<section class="tarjeta tarjeta-celebracion"><div class="lienzo" data-t="${i}" aria-label="Tarjeta de ${t.tipo === 'CUMPLEANOS' ? 'cumpleaños' : 'aniversario'}">${esqueleto(1)}</div>
    <div class="fila"><button class="btn" type="button" data-bajar="${i}">Descargar imagen</button></div></section>`).join('')}`;
  cont.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => navegar(b.dataset.ir)));
  for (const [i, t] of tarjetas.entries()) {
    const cv = await dibujarTarjeta(t), img = new Image();
    img.src = cv.toDataURL('image/png'); img.alt = t.tipo === 'CUMPLEANOS' ? `¡Feliz cumpleaños, ${t.nombre}!` : `¡Feliz aniversario, ${t.nombre}! ${t.anios} años`;
    const caja = cont.querySelector(`[data-t="${i}"]`); caja.innerHTML = ''; caja.appendChild(img);
  }
  cont.querySelectorAll('[data-bajar]').forEach((b) => b.addEventListener('click', () => conBoton(b, () => descargarTarjeta(tarjetas[Number(b.dataset.bajar)]))));
}

let mesCelebraciones = '';
async function pintarCelebraciones(sub) {
  const r = await obtener('celebracionesDelMes', { mes: mesCelebraciones });
  if (!r.ok) { if (r.code === 'SESION') { toast(r.message); return arrancar(); } sub.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
  const d = r.data, hoyDia = d.hoy.slice(0, 7) === d.mes ? Number(d.hoy.slice(8, 10)) : 0;
  const nombreMes = new Date(d.mes + '-15T12:00:00Z').toLocaleDateString('es-VE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const cumple = d.filas.filter((f) => f.tipo === 'CUMPLEANOS').length, aniv = d.filas.length - cumple;
  sub.innerHTML = `<section class="tarjeta"><div class="item-cab"><div><h2>Cumpleaños y aniversarios</h2>
      <p class="suave">Cada mañana, a las 7, el CAC envía los avisos del día. <b>Cumpleaños:</b> a la persona, su felicitación, y a todos, quién cumple. <b>Aniversario:</b> solo a la persona.</p></div>
      <label>Mes <input type="month" id="mes-cel" value="${esc(d.mes)}"></label></div>
    <p><b>${cumple}</b> cumpleaños y <b>${aniv}</b> aniversarios en ${esc(nombreMes)}.</p>
    ${d.sinNacimiento ? `<p class="nota-cel">${d.sinNacimiento} colaborador${d.sinNacimiento === 1 ? '' : 'es'} activo${d.sinNacimiento === 1 ? '' : 's'} sin fecha de nacimiento. Se toma de la columna <b>«Cumpleaños»</b> del Detalle de empleado: vuelve a cargarlo en Empleados.</p>` : ''}
    <div class="tabla-caja"><table class="tabla-omega tabla-cel"><thead><tr><th>Día</th><th>Celebración</th><th>Colaborador</th><th>Localidad</th><th></th></tr></thead><tbody>
    ${d.filas.map((f, i) => `<tr${f.dia === hoyDia ? ' class="fila-hoy"' : ''}><td><b>${f.dia}</b>${f.dia === hoyDia ? ' <span class="chip chip-ok">Hoy</span>' : ''}</td>
      <td>${f.tipo === 'CUMPLEANOS' ? '🎂 Cumpleaños' : `🎉 Aniversario · ${f.anios} año${f.anios === 1 ? '' : 's'}`}</td>
      <td><b>${esc(f.nombre)}</b><br><span class="suave">${esc([f.cargo, f.empresa === 'AIV' ? 'Austral' : 'Prosein'].filter(Boolean).join(' · '))}</span></td><td>${esc(f.localidad)}</td>
      <td><div class="acciones-cel"><button class="btn btn-sec btn-chico" data-tarjeta="${i}">Descargar tarjeta</button>${f.dia === hoyDia ? `<button class="btn btn-sec btn-chico" data-reenviar="${i}" title="Volver a enviar el aviso a esta persona">Reenviar</button>` : ''}</div></td></tr>`).join('') || '<tr><td colspan="5" class="vacio">Nadie celebra en este mes.</td></tr>'}
    </tbody></table></div></section>`;
  sub.querySelector('#mes-cel').addEventListener('change', (e) => { mesCelebraciones = e.target.value; pintarCelebraciones(sub); });
  sub.querySelectorAll('[data-reenviar]').forEach((b) => b.addEventListener('click', () => conBoton(b, async () => {
    const f = d.filas[Number(b.dataset.reenviar)], que = f.tipo === 'CUMPLEANOS' ? 'la felicitación de cumpleaños' : `la felicitación de aniversario (${f.anios} año${f.anios === 1 ? '' : 's'})`;
    if (!confirm(`¿Enviar de nuevo ${que} a ${f.nombre}? Le llega solo a esa persona, a la campanita y al celular.`)) return;
    const x = await llamar('reenviarCelebracion', { clave: f.clave, tipo: f.tipo });
    if (!x.ok) return toast(x.message);
    toast(x.data.push === 'ENVIADO' ? `Aviso enviado a ${x.data.nombre}.` : `Aviso enviado a la campanita de ${x.data.nombre}${x.data.push === 'SIN_DESTINATARIOS' ? ' (no tiene los avisos al celular activados)' : ''}.`);
  })));
  sub.querySelectorAll('[data-tarjeta]').forEach((b) => b.addEventListener('click', () => conBoton(b, () => { const f = d.filas[Number(b.dataset.tarjeta)]; return descargarTarjeta({ tipo: f.tipo, nombre: f.nombre, anios: f.anios }); })));
}

/* ---------- Salarios mes a mes y forma 14-100 del IVSS ---------- */

const NOMBRES_MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
let salariosUI = { clave: '', buscar: '' };
const hoyIso = () => fechaIsoLocal();
/** «NOMBRE1 NOMBRE2 APELLIDO1 APELLIDO2» → «APELLIDO1 APELLIDO2 NOMBRE1 NOMBRE2» (como va en la 14-100). */
const apellidosPrimero = (n) => { const p = String(n || '').trim().split(/\s+/); return p.length === 4 ? [p[2], p[3], p[0], p[1]].join(' ') : p.length === 3 ? [p[1], p[2], p[0]].join(' ') : p.join(' '); };

async function pintarSalarios(sub) {
  sub.innerHTML = `<section class="tarjeta"><div><h2>Salarios e IVSS</h2><p class="suave">El salario de cada mes se guarda solo al cargar el Detalle de empleado, y las otras asignaciones al leer el Resumen de Pago en la Quincena. Hasta septiembre de 2021 la 14-100 lleva 0,01 (reconversión). Los meses anteriores a hoy se cargan por tramos.</p></div>
      <label>Buscar colaborador (activo o egresado) <input id="busca-sal" value="${esc(salariosUI.buscar)}" placeholder="Nombre o cédula" autocomplete="off"></label>
      <div id="res-sal" class="lista"></div></section>
    <div id="persona-sal"></div>
    <section class="tarjeta" id="empresas-ivss">${esqueleto(1)}</section>`;
  const busca = sub.querySelector('#busca-sal'), res = sub.querySelector('#res-sal'); let tb;
  const buscar = async () => {
    salariosUI.buscar = busca.value;
    if (busca.value.trim().length < 2) { res.innerHTML = ''; return; }
    const x = await llamar('listarEmpleados', { buscar: busca.value.trim() });
    const lista = x.ok ? x.data.empleados.slice(0, 8) : [];
    res.innerHTML = lista.map((e) => `<button type="button" class="opcion-nom" data-sal="${esc(e.clave)}"><b>${esc(e.nombre)}</b><span>${esc(e.clave)}${e.puesto ? ' · ' + esc(e.puesto) : ''}${e.estado === 'Inactivo' ? ' · egresado' : ''}</span></button>`).join('') || '<p class="suave">Nadie coincide.</p>';
    res.querySelectorAll('[data-sal]').forEach((b) => b.addEventListener('click', () => { salariosUI.clave = b.dataset.sal; res.innerHTML = ''; pintarPersonaSalarios(sub); }));
  };
  busca.addEventListener('input', () => { clearTimeout(tb); tb = setTimeout(buscar, 300); });
  pintarEmpresasIvss(sub.querySelector('#empresas-ivss'));
  if (salariosUI.clave) pintarPersonaSalarios(sub);
}

async function pintarPersonaSalarios(sub, hasta = '') {
  const caja = sub.querySelector('#persona-sal');
  caja.innerHTML = esqueleto(2);
  const [r, re] = await Promise.all([llamar('historialSalarios', { clave: salariosUI.clave, hasta }), obtener('empresasIvss', {})]);
  if (!r.ok) { caja.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
  const { persona: p, meses, faltan } = r.data, empresas = re.ok ? re.data : [];
  const porMes = Object.fromEntries(meses.map((m) => [m.mes, m]));
  const anios = [...new Set(meses.map((m) => m.mes.slice(0, 4)))];
  const celda = (a, i) => { const m = porMes[`${a}-${String(i + 1).padStart(2, '0')}`]; if (!m) return '<td class="fuera"></td>';
    return `<td class="num ${m.salario == null ? 'falta' : m.fuente === 'RECONVERSION' ? 'auto' : m.fuente === 'MANUAL' ? 'manual' : ''}" title="${m.otras ? 'Otras asignaciones: ' + bs(m.otras) : ''}">${m.salario == null ? '—' : bs(m.salario).replace('Bs. ', '')}${m.otras ? `<small>+${bs(m.otras).replace('Bs. ', '')}</small>` : ''}</td>`; };
  const empDef = empresas.find((e) => e.empresaCac === p.empresa) || empresas[0];
  const ultimo = meses[meses.length - 1].mes;
  caja.innerHTML = `<section class="tarjeta">
      <div class="item-cab"><div><h2>${esc(p.nombre)}</h2><p class="suave">${esc(p.clave)} · ${esc(p.cargo)} · ${p.empresa === 'AIV' ? 'Austral' : 'Prosein'} · ingresó el ${esc(V().corta(p.fechaIngreso))}${p.estado === 'Inactivo' ? ' · egresado' : ''}</p></div>
        ${faltan ? `<span class="chip chip-espera">${faltan} mes${faltan === 1 ? '' : 'es'} sin salario</span>` : '<span class="chip chip-ok">Completo</span>'}</div>
      <div class="tabla-caja"><table class="tabla-omega tabla-sal"><thead><tr><th>Año</th>${NOMBRES_MES.map((m) => `<th class="num">${m}</th>`).join('')}</tr></thead><tbody>
        ${anios.map((a) => `<tr><td><b>${a}</b></td>${NOMBRES_MES.map((_, i) => celda(a, i)).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="suave leyenda-sal"><span class="auto">0,01</span> reconversión · <span class="manual">a mano</span> · <span class="falta">—</span> falta · <small>+ otras asignaciones del mes</small></p>
      <form id="ftramo" class="fila" novalidate>
        <label>Desde (mes) <input type="month" name="desde" value="${esc((meses.find((m) => m.salario == null) || meses[0]).mes)}"></label>
        <label>Hasta (mes) <input type="month" name="hasta" value="${esc(ultimo)}"></label>
        <label class="grow">Salario mensual (Bs.) <input name="monto" inputmode="decimal" placeholder="0,00"></label>
        <div><button class="btn btn-sec" type="submit">Guardar tramo</button></div>
      </form>
    </section>
    <section class="tarjeta"><div><h2>Forma 14-100</h2><p class="suave">Constancia de trabajo para el IVSS: una planilla por cada 6 años desde el año de ingreso, con el salario de cada mes. ${faltan ? '<b>Los meses sin salario salen en 0,00.</b>' : ''}</p></div>
      <form id="f14100" class="form-vac" novalidate>
        <div class="fila">
          <label class="grow">Empresa <select name="empresa">${empresas.map((e, k) => `<option value="${k}"${e === empDef ? ' selected' : ''}>${esc(e.razonSocial)}</option>`).join('') || '<option value="">Primero carga las empresas (abajo)</option>'}</select></label>
          <label>Nacionalidad <select name="nac">${['V', 'E', 'A', 'R'].map((x) => `<option${x === (p.letra || 'V') ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
        </div>
        <label>Apellidos y nombres (como van en la planilla) <input name="nombre" value="${esc(apellidosPrimero(p.nombre))}"></label>
        <div class="fila">
          <label class="grow">Fecha de retiro (vacía si sigue activo) <input type="date" name="retiro"></label>
          <label class="grow">Fecha de emisión <input type="date" name="emision" value="${hoyIso()}"></label>
        </div>
        <label>Observaciones (opcional) <input name="obs" maxlength="200"></label>
        <div class="error-msg" id="err-14100" hidden></div>
        <div><button class="btn" type="submit">Generar 14-100 (PDF)</button></div>
      </form></section>`;
  const ft = caja.querySelector('#ftramo');
  ft.addEventListener('submit', (e) => { e.preventDefault(); conBoton(ft.querySelector('button'), async () => {
    const x = await llamar('guardarTramoSalario', { clave: p.clave, desde: ft.desde.value, hasta: ft.hasta.value, monto: ft.monto.value });
    if (!x.ok) return toast(x.message);
    toast('Tramo guardado.'); pintarPersonaSalarios(sub);
  }); });
  const f = caja.querySelector('#f14100'), err = caja.querySelector('#err-14100');
  f.retiro.addEventListener('change', () => { if (f.retiro.value) pintarPersonaSalarios(sub, f.retiro.value.slice(0, 7)).then(() => { const g = sub.querySelector('#f14100'); if (g) g.retiro.value = f.retiro.value; }); });
  f.addEventListener('submit', (e) => { e.preventDefault(); conBoton(f.querySelector('button'), async () => {
    errorEn(err, '');
    const emp = empresas[Number(f.empresa.value)];
    if (!emp) return errorEn(err, 'Carga primero los datos de las empresas ante el IVSS.');
    if (f.retiro.value && f.retiro.value < p.fechaIngreso) return errorEn(err, 'La fecha de retiro es anterior al ingreso.');
    const salarios = Object.fromEntries(meses.filter((m) => m.salario != null).map((m) => [m.mes, m.salario]));
    const n = await descargarForma14100({ empresa: emp, trabajador: { nombre: f.nombre.value.trim().toUpperCase(), nacionalidad: f.nac.value, cedula: p.cedula },
      ingreso: p.fechaIngreso, retiro: f.retiro.value, emision: f.emision.value || hoyIso(), observaciones: f.obs.value.trim(), salarios });
    toast(`Forma 14-100 generada: ${n} planilla${n === 1 ? '' : 's'}.`);
  }); });
}

async function pintarEmpresasIvss(caja) {
  const r = await llamar('empresasIvss', {});
  const lista = r.ok ? r.data : [];
  const CAMPOS = [['razonSocial', 'Razón social'], ['numeroIvss', 'N.º empresa IVSS'], ['rif', 'RIF'], ['direccion', 'Dirección'], ['representante', 'Representante legal'], ['ciRepresentante', 'C.I. representante'],
    ['telefono', 'Teléfono'], ['correo', 'Correo'], ['firmante', 'Firmante'], ['cargoFirmante', 'Cargo del firmante'], ['ciFirmante', 'C.I. firmante'], ['lugar', 'Lugar'], ['empresaCac', 'Empresa en el CAC (PCA/AIV)']];
  caja.innerHTML = `<div class="item-cab"><div><h2>Empresas ante el IVSS</h2><p class="suave">Datos que salen en la 14-100. Puedes importarlos de tu planilla con macros (hoja EMPRESAS).</p></div>
      <label class="btn btn-sec btn-chico" style="display:inline-flex">Importar de la planilla 14-100 <input type="file" id="imp-ivss" accept=".xlsm,.xlsx" hidden></label></div>
    ${lista.length ? `<div class="tabla-caja"><table class="tabla-omega"><thead><tr><th>Razón social</th><th>N.º IVSS</th><th>RIF</th><th>Firmante</th><th>En el CAC</th></tr></thead><tbody>
      ${lista.map((e) => `<tr><td><b>${esc(e.razonSocial)}</b><br><span class="suave">${esc(e.direccion)}</span></td><td>${esc(e.numeroIvss)}</td><td>${esc(e.rif)}</td><td>${esc(e.firmante)}<br><span class="suave">${esc(e.cargoFirmante)}</span></td><td>${esc(e.empresaCac || '—')}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="vacio">Todavía no hay empresas: importa la hoja EMPRESAS de tu planilla 14-100.</p>'}`;
  caja.querySelector('#imp-ivss').addEventListener('change', async (ev) => {
    const archivo = ev.target.files[0]; if (!archivo) return;
    try {
      const XLSX = await cargarXlsx(), libro = XLSX.read(await archivo.arrayBuffer(), { type: 'array' });
      const hoja = libro.Sheets.EMPRESAS || libro.Sheets[libro.SheetNames.find((n) => /empresa/i.test(n))];
      if (!hoja) return toast('No encontré la hoja EMPRESAS en ese archivo.');
      const filas = XLSX.utils.sheet_to_json(hoja, { header: 1, raw: false, defval: '' });
      const ini = filas.findIndex((f) => /raz[oó]n social/i.test(String(f[0])));
      const empresas = filas.slice(ini + 1).filter((f) => String(f[0]).trim()).map((f) => {
        const o = {}; CAMPOS.slice(0, 12).forEach(([k], i) => { o[k] = String(f[[0, 1, 7, 2, 3, 4, 5, 6, 8, 9, 10, 11][i]] || '').trim(); });
        o.empresaCac = /austral/i.test(o.razonSocial) ? 'AIV' : /^prosein c\.?a/i.test(o.razonSocial) ? 'PCA' : '';
        return o;
      });
      if (!empresas.length) return toast('La hoja EMPRESAS no trae empresas.');
      const x = await llamar('guardarEmpresasIvss', { empresas });
      if (!x.ok) return toast(x.message);
      toast(`${x.data.length} empresas importadas.`); pintarEmpresasIvss(caja);
    } catch (e) { toast('No se pudo leer el archivo: ' + (e.message || e)); }
  });
}

/* ---------- Planilla AR-I (colaborador): paso a paso ---------- */

let ariAsis = null;
const montoTxt = (v) => (v === '' || v == null ? '' : Number(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

async function seccionAri(cont) {
  cont.innerHTML = `${volver()}${esqueleto(2)}`;
  const r = await obtener('miAri', conToken());
  if (!r.ok) { if (r.code === 'SESION') { toast(r.message); return arrancar(); } cont.innerHTML = `${volver()}<p class="error-msg">${esc(r.message)}</p>`; return; }
  const d = r.data, p = d.pendiente;
  if (p && (!ariAsis || ariAsis.id !== p.id)) {
    const ant = p.anterior && p.anterior.datos;
    ariAsis = { id: p.id, i: 0, d, v: {
      rem: ant ? ant.remuneraciones.slice() : [p.estimacion.total, 0, 0, 0], otras: ant ? ant.remuneraciones.slice(1).some((x) => x > 0) : null,
      unico: ant ? !!ant.unico : null, des: ant ? { ...ant.desgravamenes } : { educacion: 0, hcm: 0, medicos: 0, vivienda: 0 },
      cargas: ant ? ant.cargas : p.cargasPerfil, retenidoDeMas: ant ? ant.retenidoDeMas : 0, retenido: '', percibido: p.percibido } };
  }
  if (p) return pintarAsistenteAri(cont);
  ariAsis = null;
  cont.innerHTML = `${volver()}<section class="tarjeta"><div><h2>Planilla AR-I</h2><p class="suave">Con la AR-I estimas lo que cobrarás en el año y se calcula el porcentaje de retención del ISLR de tu salario. Gestión Humana te avisa cuando debas llenarla.</p></div>
    ${d.entregadas.length ? `<div class="lista">${d.entregadas.map((a, k) => `<div class="item"><div class="item-cab"><div><b>AR-I ${esc(a.anio)} · ${a.tipo === 'VARIACION' ? 'variación' : 'estimación inicial'}</b>
      <p class="suave">Entregada el ${fechaHoraMin(a.entregada)} · retención ${a.tipo === 'VARIACION' && a.resultado.K != null ? montoTxt(a.resultado.K) : montoTxt(a.resultado.J)} %</p></div></div>
      <div><button class="btn btn-sec btn-chico" data-pdf-ari="${k}">Descargar PDF</button></div></div>`).join('')}</div>` : '<p class="vacio">No tienes planillas AR-I pendientes.</p>'}</section>`;
  cont.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => navegar(b.dataset.ir)));
  cont.querySelectorAll('[data-pdf-ari]').forEach((b) => b.addEventListener('click', () => conBoton(b, () => descargarAriPdf({ persona: d.persona, ari: d.entregadas[Number(b.dataset.pdfAri)] }))));
}

function pasosAri(a) {
  const p = a.d.pendiente, v = a.v;
  return ['intro', 'a', 'otras', ...(v.otras ? ['bcd'] : []), 'desg', ...(v.unico === false ? ['detalle'] : []), 'cargas', 'retenidoMas', ...(p.tipo === 'VARIACION' ? ['variacion'] : []), 'revisar'];
}
function datosAri(a) {
  const v = a.v, p = a.d.pendiente;
  return { ut: p.periodo.ut, remuneraciones: v.rem.map((x, i) => (i && !v.otras ? 0 : Number(x) || 0)), desgravamenes: v.unico ? {} : v.des, cargas: Number(v.cargas) || 0,
    retenidoDeMas: Number(v.retenidoDeMas) || 0, variacion: p.tipo === 'VARIACION' ? { retenido: Number(v.retenido) || 0, percibido: Number(v.percibido) || 0 } : null };
}

function pintarAsistenteAri(cont) {
  const a = ariAsis, p = a.d.pendiente, v = a.v, pasos = pasosAri(a);
  a.i = Math.max(0, Math.min(a.i, pasos.length - 1));
  const paso = pasos[a.i], total = pasos.length - 1, ultimo = paso === 'revisar', e = p.estimacion;
  const campoBs = (nombre, valor, foco = true) => `<label class="respuesta"><span class="sr">Monto en Bs.</span><input name="${nombre}" inputmode="decimal" value="${montoTxt(valor)}" placeholder="0,00"${foco ? ' autofocus' : ''}></label>`;
  const opciones = (attr, lista, actual) => `<div class="opciones">${lista.map(([val, txt]) => `<button type="button" class="opcion" data-${attr}="${val}" aria-pressed="${actual === (val === 'si')}">${txt}</button>`).join('')}</div>`;
  const r = window.Ari.calcular(datosAri(a));
  const C = {
    intro: `<p class="kicker-perfil">AR-I ${p.periodo.anio}${p.tipo === 'VARIACION' ? ' · variación' : ''}</p><h2 class="pregunta">${p.tipo === 'VARIACION' ? 'Actualiza tu estimación del año' : 'Vamos a llenar tu planilla AR-I'}</h2>
      <p class="suave">Con la AR-I estimas lo que cobrarás en ${p.periodo.anio} y el CAC calcula el <b>porcentaje de retención del ISLR</b> que se aplicará a tu salario. ${p.tipo === 'VARIACION' ? esc(p.motivo) + '.' : 'Son unas pocas preguntas: muchas ya vienen con una propuesta.'}</p>
      <p class="suave">Unidad tributaria del año: <b>Bs. ${montoTxt(p.periodo.ut)}</b>. Si estimas menos de 1.000 U.T. (Bs. ${montoTxt(1000 * p.periodo.ut)}) no se te retiene.</p>`,
    a: `<p class="kicker-perfil">A · Remuneraciones</p><h2 class="pregunta">¿Cuánto estimas cobrar en ${p.periodo.anio} en ${p.empresa === 'AIV' ? 'Austral' : 'Prosein'}?</h2>
      <p class="suave">Incluye salario, comisiones, utilidades, bono vacacional y demás pagos (no los viáticos). Te proponemos este cálculo; ajústalo si esperas algo distinto.</p>
      <div class="desglose"><span>Salario: Bs. ${montoTxt(p.salarioMensual)} × 12</span><b>${montoTxt(e.partes.salario)}</b>
        <span>Otras asignaciones (promedio Bs. ${montoTxt(p.otrasPromedio)}) × 12</span><b>${montoTxt(e.partes.otras)}</b>
        <span>Utilidades (${e.diasUtilidades} días)</span><b>${montoTxt(e.partes.utilidades)}</b>
        <span>Bono vacacional (${e.diasBono} días)</span><b>${montoTxt(e.partes.bonoVacacional)}</b>
        <span><b>Propuesta</b></span><b>Bs. ${montoTxt(e.total)}</b></div>${campoBs('r0', v.rem[0])}`,
    otras: `<p class="kicker-perfil">A · Remuneraciones</p><h2 class="pregunta">¿Trabajas también en otra empresa u organismo este año?</h2><p class="suave">Por ejemplo, un segundo empleo con recibo de pago.</p>${opciones('otras', [['si', 'Sí'], ['no', 'No']], v.otras)}`,
    bcd: `<p class="kicker-perfil">A · Remuneraciones</p><h2 class="pregunta">¿Cuánto estimas cobrar en el año en las otras empresas?</h2>
      <div class="campos-familiar">${[1, 2, 3].map((i) => `<label>Empresa u organismo ${'bcd'[i - 1]}) (Bs.) <input name="r${i}" inputmode="decimal" value="${montoTxt(v.rem[i] || '')}" placeholder="0,00"${i === 1 ? ' autofocus' : ''}></label>`).join('')}</div>`,
    desg: `<p class="kicker-perfil">C · Desgravámenes</p><h2 class="pregunta">¿Qué desgravamen usarás?</h2>
      <p class="suave">El <b>desgravamen único</b> (774 U.T.) no necesita soportes y es lo más común. El <b>detallado</b> suma lo que pagues de educación, HCM, gastos médicos y vivienda: debes guardar las facturas.</p>
      ${opciones('unico', [['si', 'Desgravamen único (774 U.T.)'], ['no', 'Desgravamen detallado']], v.unico)}`,
    detalle: `<p class="kicker-perfil">C · Desgravámenes detallados</p><h2 class="pregunta">¿Cuánto estimas pagar en el año?</h2>
      <div class="campos-familiar">${window.Ari.DESGRAVAMENES.map((x, i) => `<label>${esc(x.nombre)} (Bs.) <input name="d_${x.id}" inputmode="decimal" value="${montoTxt(v.des[x.id] || '')}" placeholder="0,00"${i ? '' : ' autofocus'}></label>`).join('')}</div>`,
    cargas: `<p class="kicker-perfil">H · Rebajas</p><h2 class="pregunta">¿Cuántas cargas familiares tienes?</h2>
      <p class="suave">Cónyuge no separado de bienes, hijos menores de 18 años (o hasta 25 si estudian, o incapacitados) y padres que dependan de ti. Cada uno rebaja 10 U.T. ${p.cargasPerfil ? `En tu perfil tienes <b>${p.cargasPerfil}</b> registrada${p.cargasPerfil === 1 ? '' : 's'}.` : ''}</p>
      <label class="respuesta"><span class="sr">Cargas familiares</span><input name="cargas" type="number" min="0" max="20" step="1" inputmode="numeric" value="${esc(v.cargas)}" autofocus></label>`,
    retenidoMas: `<p class="kicker-perfil">H · Rebajas</p><h2 class="pregunta">¿Te retuvieron ISLR de más en años anteriores?</h2>
      <p class="suave">Solo si tu declaración de ISLR te dio un monto a favor (reintegro). Si no, déjalo en 0.</p>${campoBs('retenidoDeMas', v.retenidoDeMas)}`,
    variacion: `<p class="kicker-perfil">K · Variación</p><h2 class="pregunta">¿Cuánto llevas cobrado y retenido este año?</h2>
      <p class="suave">Los encuentras en tus recibos de pago. Te proponemos lo cobrado según el CAC.</p>
      <div class="campos-familiar"><label>Remuneraciones percibidas hasta la fecha (Bs.) <input name="percibido" inputmode="decimal" value="${montoTxt(v.percibido)}" autofocus></label>
        <label>Impuesto retenido hasta la fecha (Bs.) <input name="retenido" inputmode="decimal" value="${montoTxt(v.retenido)}" placeholder="0,00"></label></div>`,
    revisar: `<h2 class="pregunta">Revisa tu AR-I</h2>
      <div class="resultado-ari"><span>Porcentaje de retención${p.tipo === 'VARIACION' ? ' (variación)' : ''}</span><b>${montoTxt(p.tipo === 'VARIACION' && r.K != null ? r.K : r.J)} %</b>${r.sobreUmbral ? '' : '<small>Estimas menos de 1.000 U.T.: no se te retiene.</small>'}</div>
      <div class="desglose">
        <span>A · Total que estimas percibir</span><b>Bs. ${montoTxt(r.A)}</b><span>B · En unidades tributarias</span><b>${montoTxt(r.B)} U.T.</b>
        <span>${r.unico ? 'E · Desgravamen único' : 'D · Desgravámenes detallados'}</span><b>${montoTxt(r.unico ? r.E : r.D)} U.T.</b>
        <span>G · Impuesto según la tarifa</span><b>${montoTxt(r.G)} U.T.</b><span>H · Rebajas (personal + ${r.cargas} carga${r.cargas === 1 ? '' : 's'})</span><b>${montoTxt(r.H)} U.T.</b>
        <span>I · Impuesto estimado del año</span><b>${montoTxt(r.I)} U.T.</b></div>
      <div class="revisa">${[['Lo que estimas cobrar', 1], ['Desgravamen', pasos.indexOf('desg')], ['Cargas familiares', pasos.indexOf('cargas')]].map(([t2, idx]) => `<div class="revisa-fila"><div><span class="suave">${t2}</span></div><button type="button" class="enlace" data-ir-paso="${idx}">Cambiar</button></div>`).join('')}</div>
      <p class="suave">Al entregarla, Gestión Humana recibe tu AR-I y aplicará este porcentaje en tus pagos. Podrás descargarla en PDF para firmarla.</p>`,
  };
  cont.innerHTML = `<div><button class="btn btn-sec btn-chico" type="button" id="salir-ari">✕ Salir</button></div>
    <form class="tarjeta asistente" id="fari" novalidate>
      <div class="avance-asis"><div class="barra-avance"><span style="width:${Math.round((a.i / total) * 100)}%"></span></div><span class="suave">${ultimo ? 'Último paso' : `Paso ${a.i + 1} de ${total}`}</span></div>
      ${C[paso]}
      <div class="error-msg" id="err-ari" hidden></div>
      <div class="fila nav-asis">${a.i > 0 ? '<button class="btn btn-sec" type="button" id="atras-ari">Atrás</button>' : ''}<button class="btn" type="submit">${ultimo ? 'Entregar mi AR-I' : paso === 'intro' ? 'Empezar' : 'Siguiente'}</button></div>
    </form>`;
  window.scrollTo(0, 0);
  const f = cont.querySelector('#fari'), err = cont.querySelector('#err-ari');
  const ir = (i) => { a.i = i; pintarAsistenteAri(cont); };
  const num = (n) => { const x = numVe(f.elements[n] ? f.elements[n].value : ''); return x === '' ? 0 : x; };
  const tomar = () => {
    if (paso === 'a') { const x = num('r0'); if (!(x > 0)) return 'Escribe cuánto estimas cobrar en el año.'; v.rem[0] = x; }
    if (paso === 'otras' && v.otras == null) return 'Elige una opción.';
    if (paso === 'bcd') { [1, 2, 3].forEach((i) => { v.rem[i] = num('r' + i); }); if (![1, 2, 3].some((i) => v.rem[i] > 0)) return 'Escribe al menos un monto, o vuelve y responde que no.'; }
    if (paso === 'desg' && v.unico == null) return 'Elige una opción.';
    if (paso === 'detalle') { window.Ari.DESGRAVAMENES.forEach((x) => { v.des[x.id] = num('d_' + x.id); }); if (!Object.values(v.des).some((x) => x > 0)) return 'Escribe al menos un monto, o elige el desgravamen único.'; }
    if (paso === 'cargas') { const c = Number(f.cargas.value); if (!(c >= 0 && c <= 20 && Math.floor(c) === c)) return 'Escribe un número de 0 a 20.'; v.cargas = c; }
    if (paso === 'retenidoMas') v.retenidoDeMas = num('retenidoDeMas');
    if (paso === 'variacion') { v.percibido = num('percibido'); v.retenido = num('retenido'); }
    if ([v.rem[0], v.retenidoDeMas].some((x) => !isFinite(x))) return 'Revisa el monto: escribe solo números.';
    return '';
  };
  cont.querySelector('#salir-ari').addEventListener('click', () => navegar('inicio'));
  cont.querySelector('#atras-ari')?.addEventListener('click', () => { tomar(); ir(a.i - 1); });
  cont.querySelectorAll('[data-otras]').forEach((b) => b.addEventListener('click', () => { v.otras = b.dataset.otras === 'si'; ir(a.i + 1); }));
  cont.querySelectorAll('[data-unico]').forEach((b) => b.addEventListener('click', () => { v.unico = b.dataset.unico === 'si'; ir(a.i + 1); }));
  cont.querySelectorAll('[data-ir-paso]').forEach((b) => b.addEventListener('click', () => ir(Number(b.dataset.irPaso))));
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const e2 = tomar(); if (e2) return errorEn(err, e2);
    if (!ultimo) return ir(a.i + 1);
    conBoton(ev.submitter || f.querySelector('button[type=submit]'), async () => {
      const dd = datosAri(a);
      const x = await llamar('enviarAri', { id: a.id, datos: { ...dd, unico: !!v.unico, retenido: v.retenido, percibido: v.percibido }, ...conToken() });
      if (!x.ok) { if (x.code === 'SESION') { toast(x.message); return arrancar(); } return errorEn(err, x.message); }
      ariAsis = null;
      const persona = a.d.persona;
      cont.innerHTML = `${volver()}<section class="tarjeta"><h2>¡Listo! Entregaste tu AR-I ${esc(x.data.anio)}</h2>
        <div class="resultado-ari"><span>Porcentaje de retención</span><b>${montoTxt(x.data.tipo === 'VARIACION' && x.data.resultado.K != null ? x.data.resultado.K : x.data.resultado.J)} %</b></div>
        <p class="suave">Descárgala en PDF y fírmala si Gestión Humana te la pide firmada.</p><div><button class="btn" id="pdf-ari">Descargar mi AR-I (PDF)</button></div></section>`;
      cont.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => navegar(b.dataset.ir)));
      cont.querySelector('#pdf-ari').addEventListener('click', (e3) => conBoton(e3.currentTarget, () => descargarAriPdf({ persona, ari: x.data })));
      toast('AR-I entregada.');
    });
  });
}

/* ---------- Planilla AR-I (Gestión Humana) ---------- */

let ariRRHH = '';
async function pintarAriRRHH(sub) {
  const r = await llamar('listarAri', {});
  if (!r.ok) { sub.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
  const periodos = r.data, hoy = fechaIsoLocal(), anioSug = new Date().getMonth() >= 9 ? new Date().getFullYear() + 1 : new Date().getFullYear();
  if (!ariRRHH && periodos.length) ariRRHH = periodos[0].id;
  sub.innerHTML = `<div class="dos-col"><div class="col"><section class="tarjeta"><div><h2>Abrir la AR-I del año</h2><p class="suave">Se la pide a todos los colaboradores activos: les llega el aviso y la llenan paso a paso en el CAC. Cuando suba un salario (al cargar el Detalle), el CAC le pide la variación a esa persona.</p></div>
      <form id="fari-abrir" class="form-vac" novalidate><div class="fila">
        <label class="grow">Año gravable <input name="anio" type="number" value="${anioSug}" min="2024" max="2100"></label>
        <label class="grow">Valor de la U.T. (Bs.) <input name="ut" inputmode="decimal" value="43"></label>
        <label class="grow">Fecha límite <input name="hasta" type="date" min="${hoy}" value="${fechaIsoLocal(21)}"></label></div>
        <div class="error-msg" id="err-ari-a" hidden></div><div><button class="btn" type="submit">Abrir AR-I y avisar</button></div></form></section></div>
    <div class="col"><section class="tarjeta"><h2>AR-I</h2>${periodos.length ? `<div class="lista">${periodos.map((p) => `<div class="item"><div class="item-cab"><div><b>AR-I ${p.anio}</b><p class="suave">U.T. Bs. ${montoTxt(p.ut)} · hasta el ${esc(V().corta(p.hasta))} · ${p.entregadas} entregadas · ${p.pendientes} pendientes</p></div>
      ${p.estado === 'CERRADA' ? '<span class="chip chip-neutro">Cerrada</span>' : '<span class="chip chip-ok">Abierta</span>'}</div><div><button class="btn btn-sec btn-chico" data-ari-p="${esc(p.id)}">Ver</button></div></div>`).join('')}</div>` : '<p class="vacio">Todavía no has abierto ninguna AR-I.</p>'}</section></div></div>
    <div id="panel-ari"></div>`;
  const f = sub.querySelector('#fari-abrir');
  f.addEventListener('submit', (e) => { e.preventDefault(); conBoton(f.querySelector('button'), async () => {
    if (!confirm(`¿Abrir la AR-I ${f.anio.value} y avisar a todos los colaboradores?`)) return;
    const x = await llamar('abrirAri', { anio: f.anio.value, ut: f.ut.value, hasta: f.hasta.value });
    if (!x.ok) return errorEn(sub.querySelector('#err-ari-a'), x.message);
    toast(`AR-I ${x.data.anio} abierta: se avisó a ${x.data.personas} personas.`); ariRRHH = x.data.id; pintarAriRRHH(sub);
  }); });
  sub.querySelectorAll('[data-ari-p]').forEach((b) => b.addEventListener('click', () => { ariRRHH = b.dataset.ariP; pintarPanelAri(sub.querySelector('#panel-ari')); }));
  if (ariRRHH) pintarPanelAri(sub.querySelector('#panel-ari'));
}

async function pintarPanelAri(caja) {
  caja.innerHTML = esqueleto(1);
  const r = await llamar('panelAri', { periodo: ariRRHH });
  if (!r.ok) { caja.innerHTML = `<p class="error-msg">${esc(r.message)}</p>`; return; }
  const { periodo: p, filas } = r.data, pend = filas.filter((x) => x.pendiente).length;
  caja.innerHTML = `<section class="tarjeta"><div class="item-cab"><div><h2>AR-I ${p.anio}</h2><p class="suave">${filas.length - pend} con AR-I vigente · ${pend} pendientes</p></div>
      ${p.estado === 'CERRADA' ? '<span class="chip chip-neutro">Cerrada</span>' : '<span class="chip chip-ok">Abierta</span>'}</div>
    <div class="fila">${p.estado === 'ABIERTA' && pend ? `<button class="btn" id="ari-rec">Recordar a los ${pend} pendientes</button>` : ''}
      ${p.estado === 'ABIERTA' ? `<label>Pedir variación de <select id="ari-mes">${[[3, 'marzo'], [6, 'junio'], [9, 'septiembre'], [12, 'diciembre']].map(([m, t]) => `<option value="${m}">${t}</option>`).join('')}</select></label><button class="btn btn-sec" id="ari-var">Pedir variación</button>` : ''}
      <button class="btn btn-sec" id="ari-xls">Descargar Excel</button><button class="btn btn-sec" id="ari-cerrar">${p.estado === 'ABIERTA' ? 'Cerrar' : 'Reabrir'}</button></div></section>
    <section class="tarjeta"><div class="tabla-caja"><table class="tabla-omega tabla-cel"><thead><tr><th>Colaborador</th><th>Estado</th><th class="num">Retención</th><th>Entregada</th><th></th></tr></thead><tbody>
    ${filas.map((x, k) => `<tr><td><b>${esc(x.nombre)}</b><br><span class="suave">${esc(x.clave)} · ${esc(x.cargo)}</span></td>
      <td>${x.pendiente ? `<span class="chip chip-espera">${x.pendiente.tipo === 'VARIACION' ? 'Variación pendiente' : 'Pendiente'}</span>${x.pendiente.motivo ? `<br><span class="suave">${esc(x.pendiente.motivo)}</span>` : ''}` : '<span class="chip chip-ok">Entregada</span>'}</td>
      <td class="num"><b>${x.porcentaje == null ? '—' : montoTxt(x.porcentaje) + ' %'}</b></td><td>${x.ultima ? fechaHoraMin(x.ultima.entregada) : '—'}</td>
      <td>${x.ultima ? `<button class="btn btn-sec btn-chico" data-ari-pdf="${k}">PDF</button>` : ''}</td></tr>`).join('')}</tbody></table></div></section>`;
  caja.querySelector('#ari-rec')?.addEventListener('click', (e) => conBoton(e.currentTarget, async () => { const x = await llamar('recordarAri', { periodo: p.id }); toast(x.ok ? `Recordatorio enviado a ${x.data.avisados}.` : x.message); }));
  caja.querySelector('#ari-var')?.addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
    const mes = caja.querySelector('#ari-mes').value;
    if (!confirm('¿Pedir la variación a todos los que ya entregaron su AR-I?')) return;
    const x = await llamar('pedirVariacionAri', { periodo: p.id, mes }); toast(x.ok ? `Variación pedida a ${x.data.pedidas} personas.` : x.message); if (x.ok) pintarPanelAri(caja);
  }));
  caja.querySelector('#ari-cerrar').addEventListener('click', (e) => conBoton(e.currentTarget, async () => { const x = await llamar('cerrarAri', { periodo: p.id }); if (!x.ok) return toast(x.message); pintarAriRRHH(caja.closest('#sub')); }));
  caja.querySelectorAll('[data-ari-pdf]').forEach((b) => b.addEventListener('click', () => conBoton(b, () => { const x = filas[Number(b.dataset.ariPdf)];
    return descargarAriPdf({ persona: { nombre: x.nombre, cedula: x.cedula, letra: x.letra, empresa: x.empresa }, ari: { ...x.ultima, anio: p.anio } }); })));
  caja.querySelector('#ari-xls').addEventListener('click', (e) => conBoton(e.currentTarget, async () => {
    const XLSX = await cargarXlsx(), libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filas.map((x) => { const u = x.ultima, rr = u && u.resultado; return {
      'Cédula': Number(x.cedula), Nombre: x.nombre, Empresa: x.empresa, Localidad: x.localidad, Estado: x.pendiente ? (x.pendiente.tipo === 'VARIACION' ? 'Variación pendiente' : 'Pendiente') : 'Entregada',
      'Retención %': x.porcentaje == null ? '' : x.porcentaje, Tipo: u ? (u.tipo === 'VARIACION' ? 'Variación' : 'Inicial') : '', 'Remuneración estimada (A)': rr ? rr.A : '',
      Desgravamen: rr ? (rr.unico ? 'Único' : 'Detallado') : '', 'Cargas': rr ? rr.cargas : '', 'J %': rr ? rr.J : '', 'K %': rr && rr.K != null ? rr.K : '', Entregada: u ? fechaHoraMin(u.entregada) : '' }; })), `AR-I ${p.anio}`);
    XLSX.writeFile(libro, `AR-I-${p.anio}.xlsx`);
  }));
}

/* ---------- Omega: archivo de nuevos beneficiarios (formato de registro V10.1) ---------- */

let nuevosUI = { empresa: 'PCA', servicio: 'TRANSFERENCIA', todos: false, datos: null, sel: {} };
async function vistaNuevosBeneficiarios(panel) {
  if (!nuevosUI.datos || nuevosUI.datos.empresa.id !== nuevosUI.empresa) {
    panel.innerHTML = `<div>${volverOmega()}</div>${esqueleto(2)}`;
    const r = await llamar('omegaNuevosBeneficiarios', { empresa: nuevosUI.empresa });
    if (!r.ok) { panel.innerHTML = `<div>${volverOmega()}</div><p class="error-msg">${esc(r.message)}</p>`; panel.querySelector('[data-om-volver]').addEventListener('click', () => irOmega(panel, { vista: 'inicio' })); return; }
    nuevosUI.datos = r.data; nuevosUI.sel = {};
    r.data.personas.forEach((x) => { if (x.reciente && !x.registrado) nuevosUI.sel[x.clave] = true; });
  }
  const d = nuevosUI.datos, e = d.empresa, lista = d.personas.filter((x) => nuevosUI.todos || nuevosUI.sel[x.clave] || (x.reciente && !x.registrado));
  const CAMPOS = [['tipo', 'Tipo', 3], ['cedula', 'Cédula', 9], ['nombre1', '1er nombre', 12], ['nombre2', '2do nombre', 10], ['apellido1', '1er apellido', 12], ['apellido2', '2do apellido', 10],
    ['sexo', 'Sexo', 3], ['nacimiento', 'Nacimiento', 0], ['correo', 'Correo', 18], ['celular', 'Celular', 11], ['cuenta', 'Cuenta (20 dígitos)', 20]];
  const marcadas = d.personas.filter((x) => nuevosUI.sel[x.clave]);
  panel.innerHTML = `<div>${volverOmega()}</div>
    <section class="tarjeta"><div><h2>Nuevos beneficiarios de Omega</h2><p class="suave">Arma el TXT del «Formato de registro de beneficiarios» (V10.1) para registrar en Omega a quienes ingresaron. Te proponemos a los que entraron en los últimos 60 días y no se han registrado; revisa sus datos (los que faltan vienen de «Mi perfil» o hay que escribirlos).</p></div>
      <div class="fila">
        <label>Empresa <select id="nb-emp">${[['PCA', 'Prosein'], ['AIV', 'Austral']].map(([k, t]) => `<option value="${k}"${k === nuevosUI.empresa ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Tipo de servicio <select id="nb-serv">${['TRANSFERENCIA', 'TARJETA'].map((k) => `<option${k === nuevosUI.servicio ? ' selected' : ''}>${k}</option>`).join('')}</select></label>
        <label>Empresa (nombre del archivo) <input id="nb-nom" value="${esc(e.nombreArchivo)}" style="max-width:160px"></label>
        <label>RIF <input id="nb-rif" value="${esc(e.rif)}" style="max-width:140px"></label>
        <label class="grow">Correo de la empresa <input id="nb-correo" value="${esc(e.correo)}"></label>
      </div>
      <label class="check"><input type="checkbox" id="nb-todos"${nuevosUI.todos ? ' checked' : ''}> Mostrar a todos los activos de la empresa (para agregar a alguien más)</label>
    </section>
    <section class="tarjeta"><div class="item-cab"><div><h2>${marcadas.length} beneficiario${marcadas.length === 1 ? '' : 's'} en el archivo</h2></div></div>
      <div class="tabla-caja"><table class="tabla-omega tabla-nb"><thead><tr><th></th><th>Colaborador</th>${CAMPOS.map(([, t]) => `<th>${t}</th>`).join('')}</tr></thead><tbody>
      ${lista.map((x) => `<tr class="${nuevosUI.sel[x.clave] ? '' : 'inactivo'}" data-fila="${esc(x.clave)}"><td><input type="checkbox" data-sel="${esc(x.clave)}"${nuevosUI.sel[x.clave] ? ' checked' : ''} aria-label="Incluir"></td>
        <td><b>${esc(x.nombre)}</b><br><span class="suave">ingresó ${x.ingreso ? esc(V().corta(x.ingreso)) : '—'}${x.sinTarjeta ? ' · sin tarjeta' : ''}${x.registrado ? ` · registrado el ${esc(V().corta(x.registrado.fecha))}` : ''}</span></td>
        ${CAMPOS.map(([k, , w]) => `<td><input data-k="${k}" value="${esc(x[k] || '')}"${k === 'nacimiento' ? ' type="date"' : ` style="width:${Math.max(3, w) * 0.62 + 1}em"`}${k === 'cedula' || k === 'cuenta' || k === 'celular' ? ' inputmode="numeric"' : ''}></td>`).join('')}</tr>`).join('') || `<tr><td colspan="${CAMPOS.length + 2}" class="vacio">No hay ingresos recientes por registrar. Marca «Mostrar a todos» para agregar a alguien.</td></tr>`}
      </tbody></table></div>
      <div class="error-msg" id="nb-err" hidden></div>
      <div class="fila"><button class="btn" id="nb-txt"${marcadas.length ? '' : ' disabled'}>Generar TXT de nuevos beneficiarios</button></div></section>`;
  panel.querySelector('[data-om-volver]').addEventListener('click', () => irOmega(panel, { vista: 'inicio' }));
  const persona = (k) => d.personas.find((x) => x.clave === k);
  panel.querySelectorAll('[data-fila] [data-k]').forEach((i) => i.addEventListener('change', () => { persona(i.closest('[data-fila]').dataset.fila)[i.dataset.k] = i.value.trim(); }));
  panel.querySelectorAll('[data-sel]').forEach((c) => c.addEventListener('change', () => { if (c.checked) nuevosUI.sel[c.dataset.sel] = true; else delete nuevosUI.sel[c.dataset.sel]; vistaNuevosBeneficiarios(panel); }));
  panel.querySelector('#nb-todos').addEventListener('change', (ev) => { nuevosUI.todos = ev.target.checked; vistaNuevosBeneficiarios(panel); });
  panel.querySelector('#nb-emp').addEventListener('change', (ev) => { nuevosUI.empresa = ev.target.value; nuevosUI.datos = null; vistaNuevosBeneficiarios(panel); });
  panel.querySelector('#nb-serv').addEventListener('change', (ev) => { nuevosUI.servicio = ev.target.value; });
  panel.querySelector('#nb-txt').addEventListener('click', (ev) => conBoton(ev.currentTarget, async () => {
    const err = panel.querySelector('#nb-err'); errorEn(err, '');
    panel.querySelectorAll('[data-fila]').forEach((tr) => tr.querySelectorAll('[data-k]').forEach((i) => { persona(tr.dataset.fila)[i.dataset.k] = i.value.trim(); }));
    const hoy = new Date(), sel = d.personas.filter((x) => nuevosUI.sel[x.clave]);
    const r = window.Omega.archivoBeneficiarios({ empresa: panel.querySelector('#nb-nom').value, rif: panel.querySelector('#nb-rif').value, correo: panel.querySelector('#nb-correo').value,
      servicio: nuevosUI.servicio, fecha: { y: hoy.getFullYear(), m: hoy.getMonth() + 1, d: hoy.getDate() }, filas: sel });
    panel.querySelectorAll('[data-fila]').forEach((tr) => tr.classList.remove('fila-error'));
    if (r.error) {
      (r.errores || []).forEach((x) => panel.querySelector(`[data-fila="${CSS.escape(sel[x.fila - 1].clave)}"]`)?.classList.add('fila-error'));
      return errorEn(err, r.errores ? 'Revisa: ' + [...new Set(r.errores.map((x) => `${sel[x.fila - 1].nombre}: ${x.texto}`))].slice(0, 8).join(' · ') : r.error);
    }
    const hq = new Date(Date.now() - 4 * 3600e3), mesHoy = `${hq.getUTCFullYear()}-${String(hq.getUTCMonth() + 1).padStart(2, '0')}`;
    const nombreNb = nombreArchivoOmega('Nuevos ingresos', hq.getUTCDate() <= 15 ? 1 : 2, mesHoy, nuevosUI.empresa);
    descargarTexto(nombreNb, r.contenido);
    if (confirm(`Se descargó «${nombreNb}» con ${r.beneficiarios} beneficiario(s). ¿Marcarlos como registrados en Omega para que no se vuelvan a proponer?`)) {
      const x = await llamar('omegaMarcarRegistrados', { empresa: nuevosUI.empresa, claves: sel.map((p) => p.clave), archivo: nombreNb, correo: panel.querySelector('#nb-correo').value, nombreArchivo: panel.querySelector('#nb-nom').value });
      if (!x.ok) return toast(x.message);
      nuevosUI.datos = null; toast('Listo: quedaron marcados como registrados.'); vistaNuevosBeneficiarios(panel);
    }
  }));
}

/* ---------- Reportes a la medida: columnas a elección, filtros, Excel y plantillas ---------- */

const repUI = { sel: ['cedula', 'nombre', 'empresa', 'departamento', 'puesto', 'fechaIngreso'], filtros: {}, plantilla: '', inactivos: false };

async function panelReportes(panel) {
  panel.innerHTML = `<section class="tarjeta"><h2>Reportes</h2>${esqueleto(2)}</section>`;
  const [r, rp] = await Promise.all([obtener('datosReporte', repUI.inactivos ? { inactivos: true } : {}), obtener('listarPlantillasReporte')]);
  if (!r.ok) { panel.innerHTML = `<section class="tarjeta"><h2>Reportes</h2><div class="error-msg">${esc(r.message)}</div></section>`; return; }
  const { columnas, filas } = r.data, plantillas = rp.ok ? rp.data : [];
  const porId = Object.fromEntries(columnas.map((c) => [c.id, c]));
  repUI.sel = repUI.sel.filter((id) => porId[id]);
  const grupos = [...new Set(columnas.map((c) => c.grupo))];
  const valores = (k) => [...new Set(filas.map((f) => f[k]).filter(Boolean))].sort();
  const FILTROS = [['empresa', 'Empresa'], ['departamento', 'Departamento'], ['localidad', 'Localidad'], ['puesto', 'Cargo']];

  panel.innerHTML = `<div class="dos-col izq-angosta"><div class="col">
    <section class="tarjeta">
      <h2>Plantillas</h2>
      <p class="suave">Guarda las columnas y filtros que usas seguido para bajar el mismo reporte con un clic.</p>
      ${plantillas.length ? `<label>Plantilla <select id="rp-pl"><option value="">Elige una plantilla</option>${plantillas.map((x) => `<option value="${esc(x.id)}" ${x.id === repUI.plantilla ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></label>
      <div class="fila"><button class="btn btn-sec" id="rp-borrar" ${repUI.plantilla ? '' : 'disabled'}>Eliminar plantilla</button></div>` : '<p class="suave">Todavía no hay plantillas guardadas.</p>'}
    </section>
    <section class="tarjeta">
      <h2>Columnas</h2>
      <label>Buscar columna <input id="rp-q" placeholder="Ej.: talla, vacaciones, salario" autocomplete="off"></label>
      <div id="rp-cols" class="rep-grupos">${grupos.map((g) => `<details class="rep-grupo" ${['Colaborador'].includes(g) ? 'open' : ''}><summary><b>${esc(g)}</b> <span class="suave" data-cuenta="${esc(g)}"></span></summary>
        <div class="fila rep-todas"><button class="enlace" data-todas="${esc(g)}">Marcar todas</button><button class="enlace" data-ninguna="${esc(g)}">Ninguna</button></div>
        ${columnas.filter((c) => c.grupo === g).map((c) => `<label class="check rep-col" data-texto="${esc((c.nombre + ' ' + g).toLowerCase())}"><input type="checkbox" value="${esc(c.id)}" ${repUI.sel.includes(c.id) ? 'checked' : ''}> ${esc(c.nombre)}</label>`).join('')}</details>`).join('')}</div>
    </section>
    </div><div class="col">
    <section class="tarjeta">
      <h2>Filtros</h2>
      <div class="filtros">${FILTROS.map(([k, t]) => `<label>${t} <select data-filtro="${k}"><option value="">Todos</option>${valores(k).map((v) => `<option ${repUI.filtros[k] === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`).join('')}</div>
      <label class="check"><input type="checkbox" id="rp-inac" ${repUI.inactivos ? 'checked' : ''}> Incluir colaboradores inactivos</label>
    </section>
    <section class="tarjeta">
      <div class="fila"><h2 class="grow">Vista previa</h2><span class="suave" id="rp-total"></span></div>
      <p class="suave">Orden de las columnas (usa las flechas para moverlas):</p>
      <div id="rp-orden" class="rep-orden"></div>
      <div class="tabla-caja" id="rp-tabla"></div>
      <div class="fila"><button class="btn" id="rp-excel">Descargar Excel</button><button class="btn btn-sec" id="rp-guardar">Guardar como plantilla</button></div>
    </section></div></div>`;

  const filtradas = () => filas.filter((f) => FILTROS.every(([k]) => !repUI.filtros[k] || f[k] === repUI.filtros[k]));
  const celda = (c, v) => (v === '' || v == null ? '' : c.tipo === 'monto' ? bs(v) : esc(v));
  function pintar() {
    const lista = filtradas();
    panel.querySelector('#rp-total').textContent = `${lista.length} colaborador${lista.length === 1 ? '' : 'es'} · ${repUI.sel.length} columna${repUI.sel.length === 1 ? '' : 's'}`;
    panel.querySelector('#rp-orden').innerHTML = repUI.sel.map((id, i) => `<span class="rep-chip">${i ? `<button data-mover="${i}" data-dir="-1" aria-label="Mover a la izquierda">‹</button>` : ''}${esc(porId[id].nombre)}${i < repUI.sel.length - 1 ? `<button data-mover="${i}" data-dir="1" aria-label="Mover a la derecha">›</button>` : ''}<button data-quitar="${esc(id)}" aria-label="Quitar">×</button></span>`).join('') || '<span class="suave">Marca columnas a la izquierda.</span>';
    const cols = repUI.sel.map((id) => porId[id]);
    panel.querySelector('#rp-tabla').innerHTML = cols.length ? `<table><thead><tr>${cols.map((c) => `<th>${esc(c.nombre)}</th>`).join('')}</tr></thead><tbody>${lista.slice(0, 30).map((f) => `<tr>${cols.map((c) => `<td>${celda(c, f[c.id])}</td>`).join('')}</tr>`).join('')}</tbody></table>${lista.length > 30 ? `<p class="suave" style="padding:8px 12px">Se muestran 30 de ${lista.length}. El Excel lleva todos.</p>` : ''}` : '';
    grupos.forEach((g) => { const n = columnas.filter((c) => c.grupo === g && repUI.sel.includes(c.id)).length; panel.querySelector(`[data-cuenta="${CSS.escape(g)}"]`).textContent = n ? `· ${n}` : ''; });
    panel.querySelector('#rp-excel').disabled = !cols.length || !lista.length;
  }
  const marcar = (id, si) => { if (si && !repUI.sel.includes(id)) repUI.sel.push(id); if (!si) repUI.sel = repUI.sel.filter((x) => x !== id); };
  panel.querySelector('#rp-cols').addEventListener('change', (e) => { if (e.target.type === 'checkbox') { marcar(e.target.value, e.target.checked); pintar(); } });
  panel.querySelector('#rp-cols').addEventListener('click', (e) => {
    const g = e.target.dataset.todas || e.target.dataset.ninguna; if (!g) return;
    const si = !!e.target.dataset.todas;
    columnas.filter((c) => c.grupo === g).forEach((c) => { marcar(c.id, si); panel.querySelector(`#rp-cols input[value="${CSS.escape(c.id)}"]`).checked = si; });
    pintar();
  });
  panel.querySelector('#rp-q').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    panel.querySelectorAll('.rep-col').forEach((l) => { l.hidden = !!q && !l.dataset.texto.includes(q); });
    panel.querySelectorAll('.rep-grupo').forEach((d) => { const vis = [...d.querySelectorAll('.rep-col')].some((l) => !l.hidden); d.hidden = !vis; if (q && vis) d.open = true; });
  });
  panel.querySelector('#rp-orden').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.quitar) { marcar(b.dataset.quitar, false); const cb = panel.querySelector(`#rp-cols input[value="${CSS.escape(b.dataset.quitar)}"]`); if (cb) cb.checked = false; }
    else { const i = Number(b.dataset.mover), j = i + Number(b.dataset.dir); [repUI.sel[i], repUI.sel[j]] = [repUI.sel[j], repUI.sel[i]]; }
    pintar();
  });
  panel.querySelectorAll('[data-filtro]').forEach((s) => s.addEventListener('change', () => { repUI.filtros[s.dataset.filtro] = s.value; pintar(); }));
  panel.querySelector('#rp-inac').addEventListener('change', (e) => { repUI.inactivos = e.target.checked; panelReportes(panel); });
  const pl = panel.querySelector('#rp-pl');
  if (pl) pl.addEventListener('change', () => {
    repUI.plantilla = pl.value;
    const x = plantillas.find((p) => p.id === pl.value);
    if (x) { repUI.sel = x.columnas.filter((id) => porId[id] || /^vac:/.test(id)); repUI.filtros = { ...x.filtros }; }
    panelReportes(panel);
  });
  const borrar = panel.querySelector('#rp-borrar');
  if (borrar) borrar.addEventListener('click', (ev) => conBoton(ev.currentTarget, async () => {
    const x = plantillas.find((p) => p.id === repUI.plantilla);
    if (!x || !confirm(`¿Eliminar la plantilla «${x.nombre}»?`)) return;
    const r2 = await llamar('eliminarPlantillaReporte', { id: x.id });
    if (!r2.ok) return toast(r2.message);
    repUI.plantilla = ''; toast('Plantilla eliminada.'); panelReportes(panel);
  }));
  panel.querySelector('#rp-guardar').addEventListener('click', (ev) => conBoton(ev.currentTarget, async () => {
    if (!repUI.sel.length) return toast('Marca al menos una columna.');
    const actual = plantillas.find((p) => p.id === repUI.plantilla);
    const nombre = prompt('Nombre de la plantilla (si ya existe una con ese nombre, se reemplaza):', actual ? actual.nombre : '');
    if (!nombre) return;
    const filtros = Object.fromEntries(Object.entries(repUI.filtros).filter(([, v]) => v));
    const r2 = await llamar('guardarPlantillaReporte', { plantilla: { nombre, columnas: repUI.sel, filtros } });
    if (!r2.ok) return toast(r2.message);
    repUI.plantilla = r2.data.id; toast('Plantilla guardada.'); panelReportes(panel);
  }));
  panel.querySelector('#rp-excel').addEventListener('click', (ev) => conBoton(ev.currentTarget, async () => {
    let XLSX; try { XLSX = await cargarXlsx(); } catch (e) { return toast(e.message); }
    const cols = repUI.sel.map((id) => porId[id]), lista = filtradas();
    const aoa = [cols.map((c) => c.nombre), ...lista.map((f) => cols.map((c) => (f[c.id] == null ? '' : f[c.id])))];
    const hoja = XLSX.utils.aoa_to_sheet(aoa);
    hoja['!cols'] = cols.map((c, j) => ({ wch: Math.min(45, Math.max(c.nombre.length, ...aoa.slice(1).map((r3) => String(r3[j]).length)) + 2) }));
    hoja['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: cols.length - 1 } }) };
    cols.forEach((c, j) => { if (c.tipo === 'monto') for (let i = 1; i < aoa.length; i++) { const ref = XLSX.utils.encode_cell({ r: i, c: j }); if (hoja[ref] && hoja[ref].t === 'n') hoja[ref].z = '#,##0.00'; } });
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Reporte');
    const nombre = (plantillas.find((p) => p.id === repUI.plantilla) || {}).nombre || 'Reporte de personal';
    XLSX.writeFile(libro, `${nombre.replace(/[^\wÁÉÍÓÚáéíóúÑñ ]+/g, '').trim().replace(/\s+/g, '_')}_${r.data.hoy}.xlsx`);
  }));
  pintar();
}
