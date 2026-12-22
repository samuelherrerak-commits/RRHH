/* ============================================================
 * RRHH Prosein / Austral · API de Apps Script (ARCHIVO GENERADO)
 * No lo edites aquí: cambia los archivos de core/ o src/api.gs
 * y ejecuta `npm run build:gas`.
 *
 * Cómo usarlo: en Apps Script borra todos los archivos del proyecto,
 * deja uno solo y pega TODO este contenido (más de 1.500 líneas).
 * ============================================================ */

// Errores al cargar los módulos (se muestran al abrir la URL /exec).
var ERRORES_CARGA = [];
// ===== core/calculo.js =====
var Calculo = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Cálculo del aporte trimestral al fideicomiso.
       Funciones puras: sin hojas, sin DOM, sin fecha del sistema.
       Las usan el servidor (Apps Script), el navegador y las pruebas.
       Las fechas se manejan como { y, m, d } (m = 1..12) para no
       depender de zonas horarias.
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      var PARAMETROS_POR_DEFECTO = {
        anioBase: 2025,
        diasMinimosMes: 1,
        diasUtilidades: 120,
        diasPorMes: 30,
        diasAntiguedadPorMes: 5,
        vacacionesBase: 15,
        vacacionesMaximo: 30,
        adicionalesMaximo: 30,
      };
    
      function redondear2(n) {
        var signo = n < 0 ? -1 : 1;
        return signo * Math.round((Math.abs(n) + 1e-9) * 100) / 100;
      }
    
      function diasDelMes(y, m) {
        return new Date(Date.UTC(y, m, 0)).getUTCDate();
      }
    
      /** Acepta {y,m,d}, "dd/mm/aaaa", "aaaa-mm-dd" o Date. Devuelve {y,m,d} o null. */
      function aFecha(v) {
        if (v == null || v === '') return null;
        var f = null;
        if (v instanceof Date) {
          if (isNaN(v.getTime())) return null;
          f = { y: v.getFullYear(), m: v.getMonth() + 1, d: v.getDate() };
        } else if (typeof v === 'object' && v.y) {
          f = { y: +v.y, m: +v.m, d: +v.d };
        } else if (typeof v === 'string') {
          var s = v.trim(), r;
          if ((r = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(s))) f = { y: +r[3], m: +r[2], d: +r[1] };
          else if ((r = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) f = { y: +r[1], m: +r[2], d: +r[3] };
        }
        if (!f || f.m < 1 || f.m > 12 || f.d < 1 || f.d > diasDelMes(f.y, f.m)) return null;
        return f;
      }
    
      /** Meses (1..12) que cubre un trimestre: T1 ene-mar ... T4 oct-dic. */
      function mesesDelTrimestre(trimestre) {
        if (!(trimestre >= 1 && trimestre <= 4)) throw new Error('Trimestre inválido: ' + trimestre);
        var primero = (trimestre - 1) * 3 + 1;
        return [primero, primero + 1, primero + 2];
      }
    
      /**
       * Meses que cuentan en el trimestre (0..3). Un mes cuenta si los días
       * trabajados en él son >= diasMinimosMes (por defecto 1: el mes completo
       * cuenta desde el primer día trabajado).
       */
      function mesesTrabajados(ingreso, anio, trimestre, diasMinimosMes) {
        var min = diasMinimosMes == null ? PARAMETROS_POR_DEFECTO.diasMinimosMes : diasMinimosMes;
        var f = aFecha(ingreso);
        if (!f) return 0;
        var cuenta = 0;
        mesesDelTrimestre(trimestre).forEach(function (m) {
          var dm = diasDelMes(anio, m), dias;
          if (f.y > anio || (f.y === anio && f.m > m)) dias = 0;
          else if (f.y === anio && f.m === m) dias = dm - f.d + 1;
          else dias = dm;
          if (dias >= min && dias > 0) cuenta++;
        });
        return cuenta;
      }
    
      /** Años cumplidos en el aniversario del trimestre, o null si no cae en él. */
      function aniosEnAniversario(ingreso, anio, trimestre) {
        var f = aFecha(ingreso);
        if (!f) return null;
        if (mesesDelTrimestre(trimestre).indexOf(f.m) === -1) return null;
        return anio - f.y;
      }
    
      function diasVacaciones(ingreso, p) {
        var f = aFecha(ingreso);
        var antig = f ? Math.max(0, p.anioBase - f.y) : 0;
        return Math.min(p.vacacionesMaximo, p.vacacionesBase + antig);
      }
    
      /**
       * Días adicionales por antigüedad: si el aniversario cae dentro del
       * trimestre, MIN(30, 2 × (años cumplidos − 1)); si no, 0.
       * Con 1 año cumplido (o menos) da 0.
       */
      function diasAdicionales(ingreso, anio, trimestre, p) {
        var anios = aniosEnAniversario(ingreso, anio, trimestre);
        if (anios == null) return 0;
        return Math.min(p.adicionalesMaximo, Math.max(0, 2 * (anios - 1)));
      }
    
      /**
       * Aporte de un empleado.
       * entrada: { monto, ingreso, anio, trimestre, diasAdicionalesForzados? }
       * Devuelve todos los componentes para mostrarlos en el detalle.
       */
      function calcularAporte(entrada, parametros) {
        var p = Object.assign({}, PARAMETROS_POR_DEFECTO, parametros || {});
        var monto = Number(entrada.monto);
        var meses = mesesTrabajados(entrada.ingreso, entrada.anio, entrada.trimestre, p.diasMinimosMes);
        var forzado = entrada.diasAdicionalesForzados;
        var hayForzado = forzado !== null && forzado !== undefined && forzado !== '';
        var r = {
          monto: monto,
          meses: meses,
          salarioDiario: 0,
          alicUtilidades: 0,
          diasVacaciones: diasVacaciones(entrada.ingreso, p),
          alicVacaciones: 0,
          diasAntiguedad: p.diasAntiguedadPorMes * meses,
          diasAdicionales: hayForzado ? Number(forzado) : diasAdicionales(entrada.ingreso, entrada.anio, entrada.trimestre, p),
          adicionalesForzados: hayForzado,
          total: 0,
        };
        if (!(meses > 0) || !isFinite(monto)) return r;
        r.salarioDiario = monto / (p.diasPorMes * meses);
        r.alicUtilidades = r.salarioDiario * p.diasUtilidades / 360;
        r.alicVacaciones = r.salarioDiario * r.diasVacaciones / 360;
        r.total = redondear2(
          (r.salarioDiario + r.alicUtilidades + r.alicVacaciones) * (r.diasAntiguedad + r.diasAdicionales)
        );
        return r;
      }
    
      var api = {
        PARAMETROS_POR_DEFECTO: PARAMETROS_POR_DEFECTO,
        redondear2: redondear2, diasDelMes: diasDelMes, aFecha: aFecha,
        mesesDelTrimestre: mesesDelTrimestre, mesesTrabajados: mesesTrabajados,
        aniosEnAniversario: aniosEnAniversario, diasVacaciones: diasVacaciones,
        diasAdicionales: diasAdicionales, calcularAporte: calcularAporte,
      };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Calculo = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Calculo: ' + (e && e.message)); return undefined; }
})();

// ===== core/empleados.js =====
var Empleados = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Base de empleados y cruce del aporte. Funciones puras.
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      // En Apps Script los archivos se cargan en el orden de la lista; así la dependencia se resuelve al usarla, no al cargar.
      function dependencia(r, n) { return new Proxy({}, { get: function (_, k) { return r[n][k]; } }); }
    
      var Calculo = (typeof require === 'function' && typeof module !== 'undefined') ? require('./calculo.js') : dependencia(raiz, 'Calculo');
    
      /** Mayúsculas, sin tildes, sin signos raros y sin espacios dobles. */
      function normalizarNombre(s) {
        return String(s == null ? '' : s)
          .normalize('NFD').replace(/[̀-ͯ]/g, '')
          .toUpperCase().replace(/[^A-Z0-9Ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
      }
    
      var VALOR_LETRA = { V: 1, E: 2, J: 3, P: 4, G: 5 };
    
      /** Dígito verificador del RIF venezolano (letra + 8 dígitos). */
      function verificadorRif(letra, ocho) {
        var nums = [VALOR_LETRA[letra] || 1].concat(String(ocho).split('').map(Number));
        var pesos = [4, 3, 2, 7, 6, 5, 4, 3, 2], t = 0;
        for (var i = 0; i < 9; i++) t += nums[i] * pesos[i];
        var r = 11 - (t % 11);
        return r >= 10 ? 0 : r;
      }
    
      /**
       * Cédula tal como viene en el detalle (RIF: letra + 8 dígitos + verificador) → cédula real.
       * - 9 dígitos: el último es el verificador del RIF y se quita; si no coincide se marca para revisar.
       * - Los ceros a la izquierda se quitan: V09123456 es la cédula 9.123.456 (7 dígitos).
       * - 8 dígitos: cédula completa, salvo que el último dígito sea un verificador válido de una
       *   cédula de 7 dígitos; en ese caso queda dudoso y se marca para revisar.
       */
      function parsearCedula(crudo) {
        var s = String(crudo == null ? '' : crudo).toUpperCase().replace(/[^A-Z0-9]/g, '');
        var m = /^([VEJGP]?)(\d+)$/.exec(s);
        if (!m) return { letra: '', numero: '', revisar: true, motivo: 'Cédula vacía o con formato inesperado' };
        var letra = m[1] || 'V', dig = m[2], sinCeros = function (x) { return x.replace(/^0+/, '') || '0'; };
        if (dig.length === 9) {
          var coincide = verificadorRif(letra, dig.slice(0, 8)) === Number(dig[8]);
          return { letra: letra, numero: sinCeros(dig.slice(0, 8)), revisar: !coincide, motivo: coincide ? '' : 'El dígito verificador del RIF no coincide' };
        }
        if (dig.length === 8) {
          var dudoso = verificadorRif(letra, '0' + dig.slice(0, 7)) === Number(dig[7]);
          return { letra: letra, numero: sinCeros(dig), revisar: dudoso, motivo: dudoso ? '8 dígitos: podría traer verificador' : '' };
        }
        if (dig.length > 9) return { letra: letra, numero: dig, revisar: true, motivo: dig.length + ' dígitos' };
        return { letra: letra, numero: sinCeros(dig), revisar: false, motivo: '' };
      }
    
      /** 130 | "130" | "1.234,56" | "1234.56" → número; vacío o inválido → null. */
      function numeroDeMonto(v) {
        if (typeof v === 'number') return isFinite(v) && v >= 0 ? v : null;
        var t = String(v == null ? '' : v).trim().replace(/[^\d.,]/g, '');
        if (!t) return null;
        if (t.indexOf(',') !== -1) t = t.replace(/\./g, '').replace(',', '.');
        else if ((t.match(/\./g) || []).length > 1) t = t.replace(/\./g, '');
        var n = parseFloat(t);
        return isFinite(n) ? n : null;
      }
    
      /** Quita espacios dobles y en los extremos («LUIS PAUL  ROJAS » → «LUIS PAUL ROJAS»). */
      function espacios(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
    
      /** El export trae 'Active'; la hoja usa 'Activo' / 'Inactivo'. */
      function estadoEnEspanol(v) {
        var t = normalizarNombre(v);
        return /^(INACTIV|INACTIVE|RETIRAD|EGRESAD|BAJA)/.test(t) ? 'Inactivo' : 'Activo';
      }
    
      /**
       * Lo que escribe una persona (con o sin letra, con RIF o sin él, con ceros) → número de cédula limpio.
       * '305803231' (RIF) → '30580323'; '09123456' → '9123456'. Devuelve '' si no parece una cédula.
       */
      function numeroDeCedulaTexto(texto) {
        var d = String(texto == null ? '' : texto).replace(/\D/g, '');
        if (d.length < 5 || d.length > 9) return '';
        if (d.length === 9) d = d.slice(0, 8);
        return d.replace(/^0+/, '');
      }
    
      /**
       * Busca al jefe por su nombre (como viene en la columna «JEFE DIRECTO») entre los empleados activos.
       * 1) nombre exacto (sin tildes ni espacios dobles); 2) si viene abreviado («CARLOS CAMACARO»), el único empleado
       * cuyo nombre contiene todas esas palabras. Devuelve { clave, nombre, tipo: 'exacto'|'palabras'|'ambiguo'|'no_encontrado' }.
       */
      function resolverJefe(nombreJefe, empleados, usuarios) {
        var buscado = normalizarNombre(nombreJefe);
        if (!buscado) return { clave: '', nombre: '', tipo: 'vacio' };
        var r = buscarPorNombre(buscado, empleados.filter(function (e) { return e.estado !== 'Inactivo' && e.cedulaNumero; }));
        if (r.tipo !== 'no_encontrado' || !usuarios || !usuarios.length) return r;
        // usuarios de RRHH que no son empleados (p. ej. la CEO): { clave:'V123', nombre }
        var u = buscarPorNombre(buscado, usuarios.map(function (x) { return { cedulaLetra: x.clave.charAt(0), cedulaNumero: x.clave.slice(1), nombre: x.nombre }; }));
        return u.clave ? { clave: u.clave, nombre: u.nombre, tipo: 'usuario' } : u;
      }
    
      function buscarPorNombre(buscado, activos) {
        var exactos = activos.filter(function (e) { return normalizarNombre(e.nombre) === buscado; });
        if (exactos.length === 1) return { clave: claveCedula(exactos[0]), nombre: exactos[0].nombre, tipo: 'exacto' };
        var palabras = buscado.split(' ');
        var candidatos = (exactos.length ? exactos : activos).filter(function (e) {
          var suyas = normalizarNombre(e.nombre).split(' ');
          return palabras.every(function (p) { return suyas.indexOf(p) !== -1; });
        });
        if (candidatos.length === 1) return { clave: claveCedula(candidatos[0]), nombre: candidatos[0].nombre, tipo: 'palabras' };
        return { clave: '', nombre: '', tipo: candidatos.length ? 'ambiguo' : 'no_encontrado' };
      }
    
      var ORGANIZACION_POR_EMPRESA = { PCA: 'PROSEIN CENTRAL', AIV: 'AUSTRAL IMPORT DE VENEZUELA C.A' };
    
      /**
       * Empleado que no está en la nómina (no viene en el Detalle de Empleado) pero está activo: lo agrega RRHH a mano.
       * datos: { cedula, nombre, empresa:'PCA'|'AIV', departamento, puesto, fechaIngreso, genero, salarioMensual }
       * Devuelve { empleado } o { errores[] }.
       */
      function empleadoFueraDeNomina(datos) {
        var e = [], c = parsearCedula(datos.cedula);
        if (!c.numero || c.numero.length < 5) e.push('Escribe una cédula válida (al menos 5 dígitos).');
        if (!espacios(datos.nombre)) e.push('Escribe el nombre y apellido.');
        if (['PCA', 'AIV'].indexOf(datos.empresa) === -1) e.push('Elige la empresa.');
        var f = Calculo.aFecha(datos.fechaIngreso);
        if (!f) e.push('Escribe la fecha de ingreso.');
        if (e.length) return { errores: e };
        return { empleado: {
          cedulaLetra: c.letra, cedulaNumero: c.numero, revisarCedula: false, motivoRevision: '',
          nombre: espacios(datos.nombre).toUpperCase(), nombreNorm: normalizarNombre(datos.nombre),
          organizacion: ORGANIZACION_POR_EMPRESA[datos.empresa], departamento: espacios(datos.departamento), puesto: espacios(datos.puesto),
          estado: 'Activo', fechaIngreso: f, empresaDetalle: datos.empresa, empresaFideicomiso: datos.empresa,
          salarioMensual: numeroDeMonto(datos.salarioMensual), genero: espacios(datos.genero), jefe: '', editados: [], fueraNomina: true,
        } };
      }
    
      /** ¿Asignar `jefeClave` como jefe de `clave` crearía un ciclo (A jefe de B y B jefe de A, o más largo)? */
      function creaCicloDeJefes(empleados, clave, jefeClave) {
        var porClave = {};
        empleados.forEach(function (e) { porClave[claveCedula(e)] = e; });
        var actual = jefeClave, pasos = 0;
        while (actual && pasos++ < 100) {
          if (actual === clave) return true;
          actual = porClave[actual] ? porClave[actual].jefe : '';
        }
        return false;
      }
    
      /** AUSTRAL IMPORT DE VENEZUELA C.A → AIV; todo lo demás → PCA. */
      function empresaDesdeDetalle(texto) {
        return normalizarNombre(texto).indexOf('AUSTRAL IMPORT DE VENEZUELA') === 0 ? 'AIV' : 'PCA';
      }
    
      /** La columna editable "Empresa fideicomiso" anula la regla. */
      function empresaFideicomiso(emp) {
        return emp.empresaFideicomiso || emp.empresaDetalle || 'PCA';
      }
    
      /** Clave de unión: letra + número de cédula. */
      function claveCedula(emp) {
        return emp.cedulaLetra + emp.cedulaNumero;
      }
    
      /**
       * Fila del "Detalle de Empleado" → empleado.
       * fila: { organizacion, departamento, puesto, cedula, nombre, estado, fechaInicio }
       */
      function empleadoDesdeDetalle(fila) {
        var c = parsearCedula(fila.cedula);
        var f = Calculo.aFecha(fila.fechaInicio);
        return {
          cedulaLetra: c.letra,
          cedulaNumero: c.numero,
          revisarCedula: c.revisar,
          motivoRevision: c.motivo,
          nombre: espacios(fila.nombre),
          nombreNorm: normalizarNombre(fila.nombre),
          organizacion: espacios(fila.organizacion),
          departamento: espacios(fila.departamento),
          puesto: espacios(fila.puesto),
          estado: estadoEnEspanol(fila.estado),
          fechaIngreso: f,
          fechaNacimiento: fila.fechaNacimiento ? Calculo.aFecha(fila.fechaNacimiento) : null,
          empresaDetalle: empresaDesdeDetalle(fila.organizacion),
          salarioMensual: numeroDeMonto(fila.salarioMensual),
          genero: espacios(fila.genero),                        // 'Femenino' / 'Masculino' (para el saludo)   // Salario M. del detalle; lo usa la constancia de trabajo
          empresaFideicomiso: '',
          jefe: '',            // clave de cédula del jefe directo (se asigna desde RRHH)
          editados: [],
        };
      }
    
      var CAMPOS_DETALLE = ['genero', 'salarioMensual', 'nombre', 'organizacion', 'departamento', 'puesto', 'estado', 'fechaIngreso', 'fechaNacimiento', 'empresaDetalle', 'cedulaLetra', 'cedulaNumero', 'revisarCedula', 'motivoRevision'];
    
      /**
       * Recarga del detalle: actualiza los existentes, agrega los nuevos y
       * conserva las correcciones manuales (campos listados en `editados` y
       * la empresa fideicomiso). Lo que no viene en el detalle pasa a "Inactivo"
       * (el detalle solo trae activos), sin borrarse.
       */
      /**
       * ¿El archivo es el detalle completo? Lo es si trae al menos la mitad de los activos de nómina (o hay 5 activos o menos).
       * Si es parcial (por ejemplo, solo los ingresos nuevos), nadie pasa a inactivo.
       */
      function esDetalleCompleto(existentes, filas) {
        var enArchivo = {};
        filas.forEach(function (f) { var c = parsearCedula(f.cedula); enArchivo[c.letra + c.numero] = true; });
        var activos = existentes.filter(function (e) { return e.estado !== 'Inactivo' && !e.fueraNomina; });
        if (activos.length <= 5) return true;
        var vienen = activos.filter(function (e) { return enArchivo[claveCedula(e)]; }).length;
        return vienen >= activos.length * 0.5;
      }
    
      /** opciones.inactivar (por defecto true): pasar a inactivo a quien no venga en el archivo. */
      function fusionarDetalle(existentes, filas, opciones) {
        var inactivar = !(opciones && opciones.inactivar === false);
        var porClave = {};
        existentes.forEach(function (e) { porClave[claveCedula(e)] = e; });
        var vistos = {}, resumen = { agregados: 0, actualizados: 0, inactivados: 0 };
        if (!inactivar) { resumen.parcial = true; resumen.noVinieron = 0; }
        var salida = existentes.map(function (e) { return Object.assign({}, e); });
        var idx = {};
        salida.forEach(function (e, i) { idx[claveCedula(e)] = i; });
    
        filas.forEach(function (fila) {
          var nuevo = empleadoDesdeDetalle(fila), k = claveCedula(nuevo);
          vistos[k] = true;
          if (k in idx) {
            var actual = salida[idx[k]];
            CAMPOS_DETALLE.forEach(function (c) {
              if (actual.editados && actual.editados.indexOf(c) !== -1) return;
              if (c === 'salarioMensual' && nuevo.salarioMensual == null) return;   // el archivo no trae sueldo: se conserva el anterior
              if (c === 'genero' && !nuevo.genero) return;
              if (c === 'fechaNacimiento' && !nuevo.fechaNacimiento) return;   // archivo sin la columna «Cumpleaños»: se conserva
              actual[c] = nuevo[c];
            });
            if (actual.estado === 'Inactivo') actual.estado = nuevo.estado;
            actual.fueraNomina = false;
            resumen.actualizados++;
          } else {
            idx[k] = salida.push(nuevo) - 1;
            resumen.agregados++;
          }
        });
    
        salida.forEach(function (e) {
          if (vistos[claveCedula(e)] || e.estado === 'Inactivo' || e.fueraNomina) return;
          if (inactivar) { e.estado = 'Inactivo'; resumen.inactivados++; } else resumen.noVinieron++;
        });
        return { empleados: salida, resumen: resumen };
      }
    
      /* ---------- Cruce por nombre ---------- */
    
      function distancia(a, b) {
        var prev = [], i, j;
        for (j = 0; j <= b.length; j++) prev[j] = j;
        for (i = 1; i <= a.length; i++) {
          var cur = [i];
          for (j = 1; j <= b.length; j++) {
            cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
          }
          prev = cur;
        }
        return prev[b.length];
      }
    
      /** 0..1: mezcla de palabras compartidas (sin importar el orden) y distancia de edición. */
      function similitud(a, b) {
        a = normalizarNombre(a); b = normalizarNombre(b);
        if (!a || !b) return 0;
        if (a === b) return 1;
        var ta = a.split(' '), tb = b.split(' ');
        var comunes = ta.filter(function (t) { return tb.indexOf(t) !== -1; }).length;
        var dice = (2 * comunes) / (ta.length + tb.length);
        var ed = 1 - distancia(a, b) / Math.max(a.length, b.length);
        var ordenadas = function (t) { return t.slice().sort().join(' '); };
        var edOrd = 1 - distancia(ordenadas(ta), ordenadas(tb)) / Math.max(a.length, b.length);
        return Math.max(ed, edOrd * 0.95, dice * 0.9);
      }
    
      /**
       * Cruza las filas del Excel (nombre, monto) con los empleados activos.
       * Devuelve { exactas, sugeridas, sinEmpleado, duplicadas }.
       * `sugeridas` lleva hasta 3 candidatos para resolver a mano.
       */
      function cruzarPorNombre(filasExcel, empleados, umbral) {
        umbral = umbral == null ? 0.72 : umbral;
        var porNorm = {};
        empleados.forEach(function (e) { (porNorm[e.nombreNorm] = porNorm[e.nombreNorm] || []).push(e); });
        var r = { exactas: [], sugeridas: [], sinEmpleado: [], duplicadas: [] };
        var usados = {};
        filasExcel.forEach(function (fila, i) {
          var n = normalizarNombre(fila.nombre);
          var hit = porNorm[n];
          if (hit && hit.length === 1) {
            var k = claveCedula(hit[0]);
            if (usados[k] != null) r.duplicadas.push({ fila: i, nombre: fila.nombre, empleado: hit[0] });
            else { usados[k] = i; r.exactas.push({ fila: i, monto: fila.monto, empleado: hit[0] }); }
            return;
          }
          var cand = empleados.map(function (e) { return { empleado: e, puntaje: similitud(n, e.nombreNorm) }; })
            .filter(function (c) { return c.puntaje >= umbral; })
            .sort(function (x, y) { return y.puntaje - x.puntaje; }).slice(0, 3);
          if (cand.length) r.sugeridas.push({ fila: i, nombre: fila.nombre, monto: fila.monto, candidatos: cand });
          else r.sinEmpleado.push({ fila: i, nombre: fila.nombre, monto: fila.monto });
        });
        return r;
      }
    
      /** Alertas del paso 3 del flujo. `asignados` = claves de cédula con monto. */
      function generarAlertas(cruce, empleadosEmpresa, asignados, montos) {
        var a = [];
        cruce.sinEmpleado.forEach(function (x) { a.push({ tipo: 'EXCEL_SIN_EMPLEADO', nombre: x.nombre }); });
        empleadosEmpresa.forEach(function (e) {
          var k = claveCedula(e);
          if (!(k in asignados)) a.push({ tipo: 'SIN_MONTO', nombre: e.nombre, cedula: k });
          if (!e.fechaIngreso) a.push({ tipo: 'SIN_FECHA_INGRESO', nombre: e.nombre, cedula: k });
        });
        Object.keys(montos).forEach(function (k) {
          if (!(montos[k] > 0)) a.push({ tipo: 'MONTO_NO_POSITIVO', cedula: k, monto: montos[k] });
        });
        return a;
      }
    
      /**
       * Nuevos ingresos: activos de la empresa que no estaban en el aporte
       * anterior, o cuya fecha de ingreso cae dentro del trimestre.
       * Retirados: estaban en el aporte anterior y ya no están activos.
       * `anterior` = claves de cédula del aporte previo (de la misma empresa).
       */
      function detectarNuevosYRetirados(empleadosEmpresa, anterior, anio, trimestre, todosEmpleados) {
        var meses = Calculo.mesesDelTrimestre(trimestre);
        var enAnterior = {};
        anterior.forEach(function (k) { enAnterior[k] = true; });
        var nuevos = empleadosEmpresa.filter(function (e) {
          if (e.estado === 'Inactivo') return false;
          var f = e.fechaIngreso;
          var dentro = f && f.y === anio && meses.indexOf(f.m) !== -1;
          return dentro || !enAnterior[claveCedula(e)];
        });
        var activos = {};
        empleadosEmpresa.forEach(function (e) { if (e.estado !== 'Inactivo') activos[claveCedula(e)] = true; });
        var porClave = {};
        (todosEmpleados || []).forEach(function (e) { porClave[claveCedula(e)] = e; });
        var retirados = anterior.filter(function (k) { return !activos[k]; })
          .map(function (k) { return { clave: k, empleado: porClave[k] || null }; });
        return { nuevos: nuevos, retirados: retirados };
      }
    
      /* ---------- Excel "Detalle de Empleado" ---------- */
    
      var COLUMNAS_DETALLE = {
        cedula: ['CEDULA', 'CI', 'DOCUMENTO'],
        nombre: ['NOMBRE', 'NOMBRE SOCIO DEL NEGOCIO', 'NOMBRES Y APELLIDOS', 'EMPLEADO'],
        organizacion: ['ORGANIZACION', 'EMPRESA'],
        departamento: ['DEPARTAMENTO'],
        puesto: ['PUESTO', 'PUESTO NOMINA', 'CARGO'],
        estado: ['ESTADO', 'STATUS'],
        jefeNombre: ['JEFE DIRECTO', 'JEFE', 'SUPERVISOR', 'SUPERVISOR DIRECTO'],
        genero: ['GENERO', 'SEXO'],
        salarioMensual: ['SALARIO M', 'SALARIO MENSUAL', 'SUELDO MENSUAL', 'SALARIO'],
        fechaInicio: ['FECHA INICIO', 'FECHA DE INICIO', 'FECHA INGRESO', 'FECHA DE INGRESO', 'INGRESO'],
        fechaNacimiento: ['CUMPLEANOS', 'FECHA NACIMIENTO', 'FECHA DE NACIMIENTO', 'NACIMIENTO', 'FECHA NAC'],
      };
    
      /** Convierte un serial de Excel (p. ej. 45356) o texto en "dd/mm/aaaa". */
      function fechaDeExcel(v) {
        if (v == null || v === '') return '';
        var t = String(v).trim();
        if (/^\d{4,6}(\.\d+)?$/.test(t)) {   // algunos Excel traen hora: 45721.5
          var d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 86400000);
          return ('0' + d.getUTCDate()).slice(-2) + '/' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '/' + d.getUTCFullYear();
        }
        return t;
      }
    
      /**
       * Filas del Excel (objetos con los encabezados tal cual vienen) → filas del detalle.
       * Reconoce los encabezados sin importar tildes, mayúsculas ni espacios. Devuelve
       * { filas, faltantes: [columnas no encontradas], omitidas: n filas sin cédula ni nombre }.
       */
      function mapearDetalle(filasCrudas) {
        var encabezados = filasCrudas.length ? Object.keys(filasCrudas[0]) : [];
        var indice = {};
        encabezados.forEach(function (h) { indice[normalizarNombre(h)] = h; });
        var col = {}, faltantes = [];
        Object.keys(COLUMNAS_DETALLE).forEach(function (campo) {
          var hit = COLUMNAS_DETALLE[campo].filter(function (n) { return indice[n]; })[0];
          if (hit) col[campo] = indice[hit]; else faltantes.push(campo);
        });
        var omitidas = 0, filas = [], arrastre = {};
        filasCrudas.forEach(function (f) {
          var cedula = col.cedula ? String(f[col.cedula] == null ? '' : f[col.cedula]).trim() : '';
          var nombre = col.nombre ? String(f[col.nombre] == null ? '' : f[col.nombre]).trim() : '';
          if (!cedula && !nombre) { omitidas++; return; }
          // Reportes agrupados: filas de conteo («Asesor Comercial №», «Conteo», números sueltos) sin cédula → se ignoran
          if (!cedula && (/^[\d.,\s]*$/.test(nombre) || /№|^conteo$/i.test(nombre))) { omitidas++; return; }
          var o = { cedula: cedula, nombre: nombre };
          ['organizacion', 'departamento', 'puesto', 'estado'].forEach(function (k) {
            var v = col[k] ? f[col[k]] : '';
            if ((k === 'organizacion' || k === 'departamento') && (v == null || String(v).trim() === '') && arrastre[k]) v = arrastre[k];   // celda combinada: hereda la de arriba
            if (k === 'organizacion' || k === 'departamento') { if (v && !/№/.test(String(v))) arrastre[k] = v; }
            o[k] = v;
          });
          o.salarioMensual = col.salarioMensual ? f[col.salarioMensual] : '';
          o.genero = col.genero ? f[col.genero] : '';
          o.jefeNombre = col.jefeNombre ? espacios(f[col.jefeNombre]) : '';
          o.fechaInicio = col.fechaInicio ? fechaDeExcel(f[col.fechaInicio]) : '';
          o.fechaNacimiento = col.fechaNacimiento ? fechaDeExcel(f[col.fechaNacimiento]) : '';
          filas.push(o);
        });
        return { filas: filas, faltantes: faltantes, omitidas: omitidas };
      }
    
      var api = {
        mapearDetalle: mapearDetalle, fechaDeExcel: fechaDeExcel,
        resolverJefe: resolverJefe, empleadoFueraDeNomina: empleadoFueraDeNomina, numeroDeMonto: numeroDeMonto, numeroDeCedulaTexto: numeroDeCedulaTexto, creaCicloDeJefes: creaCicloDeJefes,
        normalizarNombre: normalizarNombre, parsearCedula: parsearCedula, verificadorRif: verificadorRif, estadoEnEspanol: estadoEnEspanol,
        empresaDesdeDetalle: empresaDesdeDetalle, empresaFideicomiso: empresaFideicomiso,
        claveCedula: claveCedula, empleadoDesdeDetalle: empleadoDesdeDetalle,
        fusionarDetalle: fusionarDetalle, esDetalleCompleto: esDetalleCompleto, similitud: similitud, cruzarPorNombre: cruzarPorNombre,
        generarAlertas: generarAlertas, detectarNuevosYRetirados: detectarNuevosYRetirados,
      };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Empleados = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Empleados: ' + (e && e.message)); return undefined; }
})();

// ===== core/prestaciones.js =====
var Prestaciones = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Módulo 1 · Prestaciones sociales: lo que ve el trabajador y
       las reglas del anticipo. Funciones puras.
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      // En Apps Script los archivos se cargan en el orden de la lista; así la dependencia se resuelve al usarla, no al cargar.
      function dependencia(r, n) { return new Proxy({}, { get: function (_, k) { return r[n][k]; } }); }
    
      var Calculo = (typeof require === 'function' && typeof module !== 'undefined') ? require('./calculo.js') : dependencia(raiz, 'Calculo');
    
      var PARAMETROS = {
        porcentajeAnticipoMax: 0.75,      // editable en PARAMETROS
        motivos: ['Vivienda', 'Salud', 'Educación'],
      };
    
      /** Ciclo de vida de un cierre trimestral por empresa. */
      var ESTADOS_CIERRE = ['ABIERTO', 'CERRADO', 'ACREDITADO'];
      var SIGUIENTE_CIERRE = { ABIERTO: ['CERRADO'], CERRADO: ['ACREDITADO', 'ABIERTO'], ACREDITADO: [] };
    
      /** Ciclo de vida de una solicitud de anticipo. */
      var SIGUIENTE_SOLICITUD = {
        PENDIENTE: ['EN_ARCHIVO', 'APROBADA', 'RECHAZADA', 'CANCELADA'],   // sin aprobación: RRHH la incluye directo en el archivo del banco
        APROBADA: ['EN_ARCHIVO', 'RECHAZADA'],
        EN_ARCHIVO: ['PAGADA', 'APROBADA', 'RECHAZADA'],   // enviada al banco; se puede devolver, o el banco la rechaza
        PAGADA: [], RECHAZADA: [], CANCELADA: [],
      };
    
      function puedePasar(tabla, de, a) {
        return (tabla[de] || []).indexOf(a) !== -1;
      }
    
      /**
       * Lo que ve el trabajador: solo aportes de cierres ACREDITADOS
       * (el banco ya los procesó). aportes: [{anio, trimestre, empresa, total, estadoCierre}]
       */
      function resumenTrabajador(aportes, anticipos, parametros) {
        var p = Object.assign({}, PARAMETROS, parametros || {});
        var visibles = aportes.filter(function (a) { return a.estadoCierre === 'ACREDITADO'; })
          .sort(function (a, b) { return a.anio - b.anio || a.trimestre - b.trimestre; });
        var acumulado = 0;
        var detalle = visibles.map(function (a) {
          acumulado = Calculo.redondear2(acumulado + a.total);
          return { anio: a.anio, trimestre: a.trimestre, empresa: a.empresa, aporte: a.total, acumulado: acumulado };
        });
        var pagado = anticipos.filter(function (x) { return x.estado === 'PAGADA'; })
          .reduce(function (s, x) { return s + x.monto; }, 0);
        var comprometido = anticipos.filter(function (x) { return ['PENDIENTE', 'APROBADA', 'EN_ARCHIVO'].indexOf(x.estado) !== -1; })
          .reduce(function (s, x) { return s + x.monto; }, 0);
        var tope = Calculo.redondear2(acumulado * p.porcentajeAnticipoMax);
        return {
          totalAportado: acumulado,
          anticiposPagados: Calculo.redondear2(pagado),
          anticiposEnTramite: Calculo.redondear2(comprometido),
          disponible: Math.max(0, Calculo.redondear2(tope - pagado - comprometido)),
          porcentajeMax: p.porcentajeAnticipoMax,
          detalle: detalle,
        };
      }
    
      /** Validación de una solicitud nueva. Devuelve { ok, errores[] }. */
      function validarSolicitudAnticipo(sol, resumen, empleado, parametros) {
        var p = Object.assign({}, PARAMETROS, parametros || {});
        var e = [];
        if (!empleado || empleado.estado === 'Inactivo') e.push('El empleado no está activo.');
        var monto = Number(sol.monto);
        if (!isFinite(monto) || monto <= 0) e.push('El monto debe ser mayor a cero.');
        else if (monto > resumen.disponible) e.push('El monto supera lo disponible (' + resumen.disponible.toFixed(2) + ').');
        if (p.motivos.indexOf(sol.motivo) === -1) e.push('Motivo no válido.');
        return { ok: e.length === 0, errores: e };
      }
    
      /* ---------- Aperturas de solicitudes (las abre RRHH con fecha de inicio y final) ----------
       * El colaborador no ve su saldo en el sistema: lo revisa en su banco. Cada apertura corresponde a un trimestre
       * (por ejemplo, del 05/01/2027 al 16/01/2027 por el 4.º trimestre de 2026) y admite UNA solicitud por persona.
       * Fechas como texto 'AAAA-MM-DD'. Una apertura: { id, clave:'2026-T4', inicio, fin }.
       */
    
      var ORDINAL = { 1: '1.er', 2: '2.º', 3: '3.er', 4: '4.º' };
    
      /** '2026-T4' → '4.º trimestre de 2026' */
      function etiquetaVentana(clave) {
        var m = /^(\d{4})-T([1-4])$/.exec(String(clave || ''));
        return m ? ORDINAL[m[2]] + ' trimestre de ' + m[1] : '';
      }
    
      function estadoApertura(c, hoy) { return hoy < c.inicio ? 'PROXIMA' : hoy > c.fin ? 'CERRADA' : 'ABIERTA'; }
    
      /** La apertura vigente hoy (o null) y la próxima programada (o null). */
      function aperturas(lista, hoy) {
        var orden = (lista || []).slice().sort(function (a, b) { return a.inicio < b.inicio ? -1 : 1; });
        return {
          activa: orden.filter(function (c) { return estadoApertura(c, hoy) === 'ABIERTA'; }).pop() || null,
          proxima: orden.filter(function (c) { return estadoApertura(c, hoy) === 'PROXIMA'; })[0] || null,
        };
      }
    
      /** Valida una apertura nueva o editada contra las existentes: fechas, trimestre único y sin cruces. */
      function validarApertura(c, lista) {
        var e = [], re = /^\d{4}-\d{2}-\d{2}$/;
        if (!etiquetaVentana(c.clave)) e.push('Elige el trimestre.');
        if (!re.test(c.inicio || '') || !re.test(c.fin || '')) e.push('Indica la fecha de inicio y la fecha final.');
        else if (c.fin < c.inicio) e.push('La fecha final no puede ser anterior a la de inicio.');
        if (e.length) return { ok: false, errores: e };
        (lista || []).forEach(function (o) {
          if (o.id === c.id) return;
          if (o.clave === c.clave) e.push('Ya hay una apertura para el ' + etiquetaVentana(c.clave) + '.');
          else if (!(c.fin < o.inicio || c.inicio > o.fin)) e.push('Se cruza con la apertura del ' + etiquetaVentana(o.clave) + '.');
        });
        return { ok: e.length === 0, errores: e };
      }
    
      /**
       * Solicitud sin saldo en el sistema: monto y motivo, aceptación de responsabilidad, apertura vigente y una por apertura.
       * c: { empleado, previas (anticipos del colaborador), activa, proxima, parametros }
       */
      function validarSolicitudBanco(sol, c) {
        var p = Object.assign({}, PARAMETROS, c.parametros || {}), e = [];
        var luego = c.proxima ? 'La próxima apertura es del ' + corta(c.proxima.inicio) + ' al ' + corta(c.proxima.fin) + '.' : 'Gestión Humana anunciará la próxima apertura.';
        if (!c.activa) return { ok: false, errores: ['La solicitud de anticipos no está abierta en este momento. ' + luego] };
        if (!c.empleado || c.empleado.estado === 'Inactivo') e.push('El empleado no está activo.');
        var monto = Number(sol.monto);
        if (!isFinite(monto) || monto <= 0) e.push('Escribe el monto que quieres solicitar.');
        if (p.motivos.indexOf(sol.motivo) === -1) e.push('Elige el motivo.');
        if (sol.acepta !== true) e.push('Debes confirmar que revisaste tu disponible en el banco y que envías el monto bajo tu responsabilidad.');
        var ya = (c.previas || []).filter(function (a) { return a.ventana === c.activa.clave && a.estado !== 'CANCELADA'; })[0];
        if (ya) e.unshift('Ya enviaste tu solicitud del ' + etiquetaVentana(c.activa.clave) + '. ' + luego);
        return { ok: e.length === 0, errores: e };
      }
    
      function corta(txt) { var x = String(txt).split('-'); return x[2] + '/' + x[1] + '/' + x[0]; }
    
      var api = {
        etiquetaVentana: etiquetaVentana, estadoApertura: estadoApertura, aperturas: aperturas, validarApertura: validarApertura,
        validarSolicitudBanco: validarSolicitudBanco,
        PARAMETROS: PARAMETROS, ESTADOS_CIERRE: ESTADOS_CIERRE,
        SIGUIENTE_CIERRE: SIGUIENTE_CIERRE, SIGUIENTE_SOLICITUD: SIGUIENTE_SOLICITUD,
        puedePasar: puedePasar, resumenTrabajador: resumenTrabajador,
        validarSolicitudAnticipo: validarSolicitudAnticipo,
      };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Prestaciones = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Prestaciones: ' + (e && e.message)); return undefined; }
})();

// ===== core/exportes.js =====
var Exportes = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Archivos para el banco. Funciones puras.
       Diseño NOMINA APORTES: FIDEICOMISO | Cedula (letra) | (número)
       | TIPO T | FORMA | MONTO | NS (nombre).
       Aportes: TIPO T = 1. Anticipos: TIPO T = 5.
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      var ENCABEZADO = ['FIDEICOMISO', 'Cedula', '', 'TIPO T', 'FORMA', 'MONTO', 'NS'];
    
      /**
       * items: [{ cedulaLetra, cedulaNumero, nombre, monto }]
       * config: { fideicomiso, tipoT, forma }  (por empresa y tipo de archivo)
       */
      function filasNomina(items, config) {
        var filas = items.map(function (x) {
          return [config.fideicomiso, x.cedulaLetra, x.cedulaNumero, config.tipoT, config.forma, x.monto, x.nombre];
        });
        return [ENCABEZADO].concat(filas);
      }
    
      /** opciones.decimales = { indiceColumna: n } fuerza n decimales en esa columna (no en el encabezado). */
      function aCsv(filas, opciones) {
        var dec = (opciones && opciones.decimales) || {};
        return filas.map(function (f, i) {
          return f.map(function (c, j) {
            var s = String(c == null ? '' : c);
            if (i > 0 && dec[j] != null && typeof c === 'number') s = c.toFixed(dec[j]);
            return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
          }).join(';');
        }).join('\r\n');
      }
    
      var api = { ENCABEZADO: ENCABEZADO, filasNomina: filasNomina, aCsv: aCsv };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Exportes = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Exportes: ' + (e && e.message)); return undefined; }
})();

// ===== core/constancia.js =====
var Constancia = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Constancia de trabajo: textos, monto en letras y vigencia (30 días).
       Funciones puras; las usan el servidor, el navegador (PDF) y las pruebas.
       Las fechas de emisión se calculan en hora de Caracas (UTC-4, sin horario de verano).
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      var VIGENCIA_DIAS = 30;
      var OFFSET_CARACAS_MS = -4 * 3600 * 1000;
      var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
      var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    
      var UNIDADES = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince',
        'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
      var DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
      var CENTENAS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
    
      /** 0..999 en letras (sin apócope: «uno», «veintiuno»). */
      function menorAMil(n) {
        if (n === 100) return 'cien';
        var c = Math.floor(n / 100), r = n % 100, partes = [];
        if (c) partes.push(CENTENAS[c]);
        if (r) {
          if (r < 30) partes.push(UNIDADES[r]);
          else partes.push(DECENAS[Math.floor(r / 10)] + (r % 10 ? ' y ' + UNIDADES[r % 10] : ''));
        }
        return partes.join(' ');
      }
    
      /** Entero 0..999 999 999 999 en letras. «un» antes de mil y millón: «veintiún mil», «un millón». */
      function enteroEnLetras(n) {
        if (n === 0) return 'cero';
        var mm = Math.floor(n / 1e9), m = Math.floor((n % 1e9) / 1e6), k = Math.floor((n % 1e6) / 1e3), u = n % 1e3, partes = [];
        var apocope = function (txt) { return txt.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un'); };
        if (mm) partes.push(mm === 1 ? 'mil' : apocope(menorAMil(mm)) + ' mil', m ? '' : 'millones');
        if (m) partes.push(m === 1 ? 'un millón' : apocope(menorAMil(m)) + ' millones');
        if (k) partes.push(k === 1 ? 'mil' : apocope(menorAMil(k)) + ' mil');
        if (u) partes.push(menorAMil(u));
        // «mil millones» cuando hay miles de millones exactos; se limpia lo vacío
        return partes.filter(Boolean).join(' ').replace('mil millones millones', 'mil millones').replace(/\s+/g, ' ').trim();
      }
    
      function redondear2(n) { return Math.round((Math.abs(n) + 1e-9) * 100) / 100 * (n < 0 ? -1 : 1); }
    
      /** 5500 → «Cinco mil quinientos bolívares con 00/100 Céntimos» */
      function montoEnLetras(monto) {
        var m = redondear2(Number(monto));
        if (!isFinite(m) || m < 0 || m >= 1e12) throw new Error('Monto fuera de rango');
        var ent = Math.floor(m + 1e-9), cent = Math.round((m - ent) * 100);
        var texto = ent === 1 ? 'un' : enteroEnLetras(ent);
        var unidad = ent === 1 ? 'bolívar' : (ent >= 1e6 && ent % 1e6 === 0 ? 'de bolívares' : 'bolívares');
        var cc = (cent < 10 ? '0' : '') + cent;
        var frase = texto + ' ' + unidad + ' con ' + cc + '/100 Céntimos';
        return frase.charAt(0).toUpperCase() + frase.slice(1);
      }
    
      /** 5500 → «5.500,00» */
      function formatoMonto(monto) {
        var m = redondear2(Number(monto)).toFixed(2).split('.');
        return m[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + m[1];
      }
    
      /** ms → { y, m, d, dia } en hora de Caracas. */
      function fechaCaracas(ms) {
        var d = new Date(ms + OFFSET_CARACAS_MS);
        return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), dia: d.getUTCDay() };
      }
    
      function diasDelMes(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
    
      /** Suma meses a una fecha {y,m,d}; si el día no existe en el mes destino queda en su último día. */
      function sumarMeses(f, meses) {
        var idx = f.y * 12 + (f.m - 1) + meses, y = Math.floor(idx / 12), m = idx % 12 + 1;
        return { y: y, m: m, d: Math.min(f.d, diasDelMes(y, m)) };
      }
    
      /** Fin del día {y,m,d} en Caracas, como ms. */
      function finDelDia(f) {
        return Date.UTC(f.y, f.m - 1, f.d, 23, 59, 59) - OFFSET_CARACAS_MS;
      }
    
      /** Suma días a una fecha {y,m,d}. */
      function sumarDias(f, dias) {
        var d = new Date(Date.UTC(f.y, f.m - 1, f.d) + dias * 86400000);
        return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
      }
    
      /** Vencimiento: 30 días después de la emisión, hasta el final de ese día (hora de Caracas). */
      function vencimiento(emisionMs) {
        return finDelDia(sumarDias(fechaCaracas(emisionMs), VIGENCIA_DIAS));
      }
    
      /** 'VIGENTE' | 'VENCIDA' | 'ANULADA' */
      function estadoConstancia(c, ahoraMs) {
        if (c.estado === 'ANULADA') return 'ANULADA';
        return ahoraMs > c.vence ? 'VENCIDA' : 'VIGENTE';
      }
    
      /** 29 de octubre de 2026 */
      function fechaLarga(f) { return f.d + ' de ' + MESES[f.m - 1] + ' de ' + f.y; }
    
      /** jueves, 29 de octubre de 2026 */
      function fechaLargaConDia(f) { return DIAS[f.dia] + ', ' + fechaLarga(f); }
    
      /** {y,m,d} → 29/10/2026 */
      function fechaCorta(f) { return ('0' + f.d).slice(-2) + '/' + ('0' + f.m).slice(-2) + '/' + f.y; }
    
      var NOMBRES_EMPRESA = { PCA: 'PROSEIN CENTRAL', AIV: 'AUSTRAL IMPORT DE VENEZUELA C.A' };
    
      var api = {
        VIGENCIA_DIAS: VIGENCIA_DIAS, sumarDias: sumarDias, NOMBRES_EMPRESA: NOMBRES_EMPRESA,
        enteroEnLetras: enteroEnLetras, montoEnLetras: montoEnLetras, formatoMonto: formatoMonto,
        fechaCaracas: fechaCaracas, sumarMeses: sumarMeses, vencimiento: vencimiento, estadoConstancia: estadoConstancia,
        fechaLarga: fechaLarga, fechaLargaConDia: fechaLargaConDia, fechaCorta: fechaCorta,
      };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Constancia = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Constancia: ' + (e && e.message)); return undefined; }
})();

// ===== core/vacaciones.js =====
var Vacaciones = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Vacaciones: días hábiles, períodos, saldo y reglas de la solicitud.
       Funciones puras. Fechas como texto 'AAAA-MM-DD' (sin horas ni zonas).
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      var REGLAS = { anticipacionMin: 15, anticipacionMax: 20, diasBase: 15, diasTope: 30, anticipoMax: 15 };
      var ACTIVAS = ['PENDIENTE_JEFE', 'APROBADA_JEFE', 'REGISTRADA'];
      var CON_PAGO = 'Disfrute de días con pago';
      var SIN_PAGO = 'Disfrute';
    
      /* ---------- Fechas ---------- */
    
      function aDia(txt) {                       // 'AAAA-MM-DD' → número de día (UTC)
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(txt || ''));
        if (!m) return NaN;
        var t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
        var d = new Date(t);
        if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return NaN;
        return t / 86400000;
      }
      function deDia(n) {
        var d = new Date(n * 86400000);
        return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
      }
      function sumarDiasTxt(txt, n) { return deDia(aDia(txt) + n); }
      function esFecha(txt) { return !isNaN(aDia(txt)); }
      /** {y,m,d} → 'AAAA-MM-DD' */
      function deObjeto(f) { return f ? f.y + '-' + ('0' + f.m).slice(-2) + '-' + ('0' + f.d).slice(-2) : ''; }
      /** 'AAAA-MM-DD' → 'DD/MM/AAAA' */
      function corta(txt) { var p = String(txt).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
    
      function conjunto(feriados) {
        var s = {};
        (feriados || []).forEach(function (f) { s[f] = true; });
        return s;
      }
    
      /** Lunes a viernes que no sea feriado. */
      function esHabil(txt, fer) {
        var dow = new Date(aDia(txt) * 86400000).getUTCDay();
        return dow !== 0 && dow !== 6 && !fer[txt];
      }
    
      /** Días hábiles entre dos fechas, ambas incluidas (como NETWORKDAYS). */
      function contarHabiles(desde, hasta, feriados) {
        var fer = conjunto(feriados), n = 0;
        for (var d = aDia(desde); d <= aDia(hasta); d++) if (esHabil(deDia(d), fer)) n++;
        return n;
      }
    
      /** Fecha del día hábil número `dias` contando desde `inicio` (inicio = día 1). */
      function culminacion(inicio, dias, feriados) {
        var fer = conjunto(feriados), d = aDia(inicio), cuenta = 0;
        for (var i = 0; i < 400; i++, d++) {
          if (esHabil(deDia(d), fer) && ++cuenta === dias) return deDia(d);
        }
        return '';
      }
    
      /** Siguiente día hábil después de `fecha` (reintegro). */
      function siguienteHabil(fecha, feriados) {
        var fer = conjunto(feriados), d = aDia(fecha) + 1;
        while (!esHabil(deDia(d), fer)) d++;
        return deDia(d);
      }
    
      /* ---------- Feriados nacionales de Venezuela ---------- */
    
      function dosDigitos(n) { return ('0' + n).slice(-2); }
    
      /** Domingo de Pascua (calendario gregoriano, algoritmo de Meeus/Jones/Butcher). */
      function pascua(y) {
        var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
        var g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
        var l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
        return y + '-' + dosDigitos(Math.floor((h + l - 7 * m + 114) / 31)) + '-' + dosDigitos(((h + l - 7 * m + 114) % 31) + 1);
      }
    
      /**
       * Feriados nacionales de Venezuela de un año (los que usa la empresa: incluye 24 y 31 de diciembre).
       * Fijos más Carnaval (lunes y martes, 48 y 47 días antes de Pascua) y Jueves y Viernes Santo.
       * Si dos caen el mismo día, quedan en una sola fecha con los dos motivos. Devuelve [[fecha, motivo]] en orden.
       */
      function feriadosVenezuela(y) {
        var p = pascua(y), mov = function (n) { return sumarDiasTxt(p, n); };
        var lista = [
          [y + '-01-01', 'Año Nuevo'], [mov(-48), 'Lunes de Carnaval'], [mov(-47), 'Martes de Carnaval'], [mov(-3), 'Jueves Santo'],
          [mov(-2), 'Viernes Santo'], [y + '-04-19', 'Declaración de la Independencia'], [y + '-05-01', 'Día del Trabajador'],
          [y + '-06-24', 'Batalla de Carabobo'], [y + '-07-05', 'Día de la Independencia'], [y + '-07-24', 'Natalicio del Libertador'],
          [y + '-10-12', 'Día de la Resistencia Indígena'], [y + '-12-24', 'Víspera de Navidad'], [y + '-12-25', 'Navidad'], [y + '-12-31', 'Fin de Año'],
        ];
        var porFecha = {};
        lista.forEach(function (f) { porFecha[f[0]] = porFecha[f[0]] ? porFecha[f[0]] + ' y ' + f[1] : f[1]; });
        return Object.keys(porFecha).sort().map(function (k) { return [k, porFecha[k]]; });
      }
    
      /* ---------- Períodos y saldo ---------- */
    
      /** Días que corresponden al cumplir `anios` de servicio: 15 + (años − 1), tope 30. */
      function diasPorAnios(anios, r) {
        r = r || REGLAS;
        return anios >= 1 ? Math.min(r.diasTope, r.diasBase + anios - 1) : 0;
      }
    
      /** '2024-2025' → año en que termina (2025). */
      function finPeriodo(p) { return Number(String(p).split('-')[1]); }
    
      /**
       * Períodos de un empleado: los importados del cierre y, después del último (o desde el ingreso si
       * no hay cierre), uno por cada aniversario ya cumplido hasta `hoy`, con la regla de la ley.
       * importados: [{ periodo:'2024-2025', correspondientes, disfrutadosPrevios }]
       */
      function periodosDeEmpleado(ingreso, importados, hoy, r) {
        var lista = (importados || []).map(function (p) {
          return { periodo: p.periodo, correspondientes: Number(p.correspondientes) || 0, disfrutadosPrevios: Number(p.disfrutadosPrevios) || 0, origen: 'CIERRE' };
        }).sort(function (a, b) { return finPeriodo(a.periodo) - finPeriodo(b.periodo); });
        if (!esFecha(ingreso)) return lista;
        var yIng = Number(ingreso.slice(0, 4)), mmdd = ingreso.slice(5);
        var desde = lista.length ? finPeriodo(lista[lista.length - 1].periodo) + 1 : yIng + 1;
        var yHoy = Number(hoy.slice(0, 4));
        for (var y = desde; y <= yHoy; y++) {
          var aniversario = y + '-' + (mmdd === '02-29' ? '02-28' : mmdd);
          if (aniversario > hoy) break;                 // aún no lo cumple
          lista.push({ periodo: (y - 1) + '-' + y, correspondientes: diasPorAnios(y - yIng, r), disfrutadosPrevios: 0, origen: 'REGLA' });
        }
        return lista;
      }
    
      /**
       * Saldo por período descontando las solicitudes activas (pendientes, aprobadas o registradas).
       * Pago: nómina paga un período completo cuando se empieza a disfrutar. Según el cierre, están pagados
       * todos los períodos hasta el último que tenga días disfrutados (antes del sistema o en una solicitud activa),
       * aunque alguno anterior figure con 0 disfrutados.
       */
      function saldo(periodos, solicitudes) {
        var usados = {};
        (solicitudes || []).filter(function (s) { return ACTIVAS.indexOf(s.estado) !== -1; }).forEach(function (s) {
          (s.imputacion || []).forEach(function (i) { usados[i.periodo] = (usados[i.periodo] || 0) + i.dias; });
        });
        var ultimoPagado = -1;
        periodos.forEach(function (p, i) { if (p.disfrutadosPrevios > 0 || usados[p.periodo]) ultimoPagado = i; });
        var porPeriodo = periodos.map(function (p, i) {
          var enSistema = usados[p.periodo] || 0;
          return {
            periodo: p.periodo, correspondientes: p.correspondientes, disfrutadosPrevios: p.disfrutadosPrevios, enSistema: enSistema,
            pendientes: Math.max(0, p.correspondientes - p.disfrutadosPrevios - enSistema), origen: p.origen,
            pagado: i <= ultimoPagado,
          };
        });
        return { porPeriodo: porPeriodo, total: porPeriodo.reduce(function (t, p) { return t + p.pendientes; }, 0) };
      }
    
      /**
       * Período en curso (el próximo aniversario) del que se pueden adelantar días.
       * Devuelve { periodo, correspondientes, aniversario, usados, disponibles } o null.
       * usados: días ya adelantados de ese período en solicitudes activas; disponibles: lo que aún se puede adelantar
       * (tope: reglas.anticipoMax y los días que le corresponderán en ese período).
       */
      function periodoAnticipable(ingreso, periodos, solicitudes, r) {
        r = Object.assign({}, REGLAS, r || {});
        if (!esFecha(ingreso) || !(r.anticipoMax > 0)) return null;
        var yIng = Number(ingreso.slice(0, 4)), mmdd = ingreso.slice(5);
        var y = periodos && periodos.length ? finPeriodo(periodos[periodos.length - 1].periodo) + 1 : yIng + 1;
        if (y <= yIng) y = yIng + 1;
        var periodo = (y - 1) + '-' + y, corresp = diasPorAnios(y - yIng, r), usados = 0;
        (solicitudes || []).filter(function (x) { return ACTIVAS.indexOf(x.estado) !== -1; }).forEach(function (x) {
          (x.imputacion || []).forEach(function (i) { if (i.periodo === periodo) usados += Number(i.dias) || 0; });
        });
        return {
          periodo: periodo, correspondientes: corresp, aniversario: y + '-' + (mmdd === '02-29' ? '02-28' : mmdd),
          usados: usados, disponibles: Math.max(0, Math.min(r.anticipoMax, corresp) - usados),
        };
      }
    
      /**
       * Reparte `dias` empezando por el período más antiguo con días pendientes.
       * Cada parte dice si con ella se paga el período (primera vez que se disfruta de él).
       */
      function imputar(saldoActual, dias, anticipo) {
        var resto = dias, partes = [];
        saldoActual.porPeriodo.forEach(function (p) {
          if (resto <= 0 || p.pendientes <= 0) return;
          var toma = Math.min(resto, p.pendientes);
          partes.push({ periodo: p.periodo, dias: toma, pagaPeriodo: !p.pagado, diasDelPeriodo: p.correspondientes });
          resto -= toma;
        });
        // lo que falte se adelanta del período en curso (se descuenta solo cuando se cumpla el aniversario)
        if (resto > 0 && anticipo && anticipo.disponibles >= resto) {
          partes.push({ periodo: anticipo.periodo, dias: resto, pagaPeriodo: !anticipo.usados, diasDelPeriodo: anticipo.correspondientes, anticipado: true });
          resto = 0;
        }
        return resto > 0 ? null : partes;
      }
    
      /** Días adelantados (de un período aún no cumplido) en una solicitud. */
      function diasAnticipados(sol) {
        return (sol && sol.imputacion || []).reduce(function (t, i) { return t + (i.anticipado ? Number(i.dias) || 0 : 0); }, 0);
      }
    
      function condicion(imputacion) {
        return imputacion.some(function (i) { return i.pagaPeriodo; }) ? CON_PAGO : SIN_PAGO;
      }
    
      /**
       * Valida una solicitud. Devuelve { ok, errores[], calculo: { culminacion, reintegro, imputacion, condicion } }.
       * c: { hoy, feriados, saldo, solicitudes (propias), tieneJefe, reglas }
       */
      function validarSolicitud(sol, c) {
        var r = Object.assign({}, REGLAS, c.reglas || {}), e = [];
        var dias = Number(sol.dias), inicio = String(sol.inicio || '');
        if (!c.tieneJefe) e.push('No tienes jefe directo asignado. Comunícate con Gestión Humana para que lo registren.');
        if (!(dias >= 1) || Math.floor(dias) !== dias) e.push('Indica cuántos días hábiles quieres disfrutar.');
        if (!esFecha(inicio)) e.push('Elige la fecha de inicio.');
        if (e.length) return { ok: false, errores: e };
    
        var desde = sumarDiasTxt(c.hoy, r.anticipacionMin), hasta = sumarDiasTxt(c.hoy, r.anticipacionMax);
        if (inicio < desde || inicio > hasta) e.push('La fecha de inicio debe estar entre el ' + corta(desde) + ' y el ' + corta(hasta) + ' (de ' + r.anticipacionMin + ' a ' + r.anticipacionMax + ' días de anticipación).');
        else if (!esHabil(inicio, conjunto(c.feriados))) e.push('La fecha de inicio debe ser un día hábil (no fin de semana ni feriado).');
        var ant = c.saldo.anticipo, adelanta = Math.max(0, dias - c.saldo.total);
        if (adelanta > 0 && !(ant && ant.disponibles >= adelanta)) {
          e.push('Solo tienes ' + c.saldo.total + ' días pendientes' + (ant && ant.disponibles > 0
            ? ' y puedes adelantar hasta ' + ant.disponibles + ' del período ' + ant.periodo + ' (máximo ' + (c.saldo.total + ant.disponibles) + ' días).'
            : (ant ? ' y ya adelantaste todos los días permitidos del período ' + ant.periodo + '.' : '.')));
        }
        if (e.length) return { ok: false, errores: e };
    
        var fin = culminacion(inicio, dias, c.feriados);
        var choca = (c.solicitudes || []).filter(function (s) {
          return ACTIVAS.indexOf(s.estado) !== -1 && !(fin < s.inicio || inicio > s.culminacion);
        })[0];
        if (choca) return { ok: false, errores: ['Se cruza con otra solicitud tuya (del ' + corta(choca.inicio) + ' al ' + corta(choca.culminacion) + ').'] };
        var imp = imputar(c.saldo, dias, ant);
        return { ok: true, errores: [], calculo: { culminacion: fin, reintegro: siguienteHabil(fin, c.feriados), imputacion: imp, condicion: condicion(imp),
          anticipados: adelanta, anticipo: adelanta ? { periodo: ant.periodo, aniversario: ant.aniversario } : null } };
      }
    
      /* ---------- Constancia de aprobación ---------- */
    
      /** Número de serie de Excel de una fecha (días desde 30/12/1899). */
      function serialExcel(txt) { return aDia(txt) + 25569; }
    
      /**
       * Número de constancia igual al del Excel de RRHH: serial(inicio) + cédula (8 dígitos) + serial(culminación) + serial(reintegro).
       * Ej.: 46272 + V07924627 + 46283 + 46286 → «46272V079246274628346286».
       */
      function numeroConstancia(sol, letra, numero) {
        var ced = (letra || 'V') + ('00000000' + String(numero)).slice(-8);
        return '' + serialExcel(sol.inicio) + ced + serialExcel(sol.culminacion) + serialExcel(sol.reintegro);
      }
    
      /**
       * Pendientes que quedan «una vez aplicado el presente disfrute»: cuenta esta solicitud y las activas
       * anteriores a ella (no las que se pidieron después).
       */
      function pendientesTras(periodos, solicitudes, sol) {
        var previas = (solicitudes || []).filter(function (x) {
          return x.id === sol.id || (ACTIVAS.indexOf(x.estado) !== -1 && x.creada <= sol.creada);
        }).map(function (x) { return x.id === sol.id ? Object.assign({}, x, { estado: 'REGISTRADA' }) : x; });
        if (!previas.some(function (x) { return x.id === sol.id; })) previas.push(Object.assign({}, sol, { estado: 'REGISTRADA' }));
        var s = saldo(periodos, previas);
        return { porPeriodo: s.porPeriodo.map(function (p) { return { periodo: p.periodo, pendientes: p.pendientes }; }), total: s.total };
      }
    
      /* ---------- Importar el «CIERRE DE VACACIONES» ---------- */
    
      /**
       * filas: matriz (primera fila = encabezados) de la hoja «CIERRE DE VACACIONES».
       * Por cada «DISFRUTADOS AA-AA» toma «CORRESPONDIENTE AA-AA» (o, si no tiene título, la columna anterior).
       * Devuelve { personas: [{ cedula, periodos:[{periodo:'2024-2025', correspondientes, disfrutadosPrevios}] }], periodos:[...] }
       */
      function mapearCierre(filas) {
        var norm = function (h) { return String(h == null ? '' : h).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim(); };
        var cab = (filas[0] || []).map(norm);
        var iCed = cab.indexOf('CEDULA'), iNom = cab.indexOf('NOMBRE');
        if (iCed === -1) throw new Error('No encontré la columna CEDULA en la hoja del cierre.');
        var cols = [];
        cab.forEach(function (h, j) {
          var m = /^DISFRUTADOS (\d{2})-(\d{2})$/.exec(h);
          if (!m) return;
          var jc = cab.indexOf('CORRESPONDIENTE ' + m[1] + '-' + m[2]);
          if (jc === -1) jc = j - 1;
          cols.push({ periodo: '20' + m[1] + '-20' + m[2], jc: jc, jd: j });
        });
        if (!cols.length) throw new Error('No encontré columnas «DISFRUTADOS AA-AA» en el cierre.');
        var num = function (v) { var n = Number(v); return isFinite(n) && v !== '' && v !== null ? n : 0; };
        var personas = [];
        filas.slice(1).forEach(function (f) {
          var ced = String(f[iCed] == null ? '' : f[iCed]).trim();
          var nombre = iNom !== -1 ? String(f[iNom] == null ? '' : f[iNom]).replace(/\s+/g, ' ').trim() : '';
          var cedOk = /^[VE]?-?\d{5,9}$/i.test(ced.replace(/\./g, ''));
          if (!cedOk && !(nombre && !/TOTAL/i.test(nombre))) return;      // sin cédula: se identifica por el nombre al importar
          personas.push({
            cedula: cedOk ? ced : '', nombre: nombre,
            periodos: cols.map(function (c) { return { periodo: c.periodo, correspondientes: num(f[c.jc]), disfrutadosPrevios: num(f[c.jd]) }; })
              .filter(function (p) { return p.correspondientes > 0 || p.disfrutadosPrevios > 0; }),
          });
        });
        return { personas: personas, periodos: cols.map(function (c) { return c.periodo; }) };
      }
    
      var api = {
        REGLAS: REGLAS, ACTIVAS: ACTIVAS, CON_PAGO: CON_PAGO, SIN_PAGO: SIN_PAGO,
        aDia: aDia, deDia: deDia, sumarDiasTxt: sumarDiasTxt, esFecha: esFecha, deObjeto: deObjeto, corta: corta,
        esHabil: function (txt, feriados) { return esHabil(txt, conjunto(feriados)); },
        contarHabiles: contarHabiles, culminacion: culminacion, siguienteHabil: siguienteHabil,
        diasPorAnios: diasPorAnios, periodosDeEmpleado: periodosDeEmpleado, saldo: saldo, imputar: imputar, periodoAnticipable: periodoAnticipable, diasAnticipados: diasAnticipados, condicion: condicion,
        validarSolicitud: validarSolicitud, mapearCierre: mapearCierre,
        serialExcel: serialExcel, numeroConstancia: numeroConstancia, pendientesTras: pendientesTras, pascua: pascua, feriadosVenezuela: feriadosVenezuela,
      };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Vacaciones = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Vacaciones: ' + (e && e.message)); return undefined; }
})();

// ===== core/aportes.js =====
var Aportes = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Aporte trimestral al fideicomiso: arma la vista previa a partir del Excel (nombre + monto).
       Función pura: recibe empleados, filas, días adicionales forzados y el aporte anterior.
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      function dependencia(r, n) { return new Proxy({}, { get: function (_, k) { return r[n][k]; } }); }
      var isNode = typeof require === 'function' && typeof module !== 'undefined';
      var Calculo = isNode ? require('./calculo.js') : dependencia(raiz, 'Calculo');
      var Empleados = isNode ? require('./empleados.js') : dependencia(raiz, 'Empleados');
    
      function trimestreAnterior(anio, trimestre) { return trimestre === 1 ? { anio: anio - 1, trimestre: 4 } : { anio: anio, trimestre: trimestre - 1 }; }
      function fechaTexto(f) { return f ? ('0' + f.d).slice(-2) + '/' + ('0' + f.m).slice(-2) + '/' + f.y : ''; }
    
      /**
       * e: { anio, trimestre, empresa, filas:[{ nombre, monto, clave? }], forzados:{ clave: dias }, empleados (todos),
       *      anterior: [claves del aporte del trimestre anterior] o null si no hay (primer aporte en el sistema), parametros }
       * Devuelve { lineas, sugeridas, sinEmpleado, alertas, retirados, totales, primeraCarga, listo }.
       */
      function prepararAporte(e) {
        var empresaDe = function (x) { return Empleados.empresaFideicomiso(x); };
        var deLaEmpresa = (e.empleados || []).filter(function (x) { return x.cedulaNumero && empresaDe(x) === e.empresa; });
        var porClave = {};
        (e.empleados || []).forEach(function (x) { porClave[Empleados.claveCedula(x)] = x; });
    
        // 1) Filas ya resueltas a mano (traen clave) y el resto por nombre
        var asignadas = [], porNombre = [], alertas = [];
        (e.filas || []).forEach(function (f, i) {
          var monto = Number(f.monto);
          if (f.clave && porClave[f.clave]) asignadas.push({ fila: i, monto: monto, empleado: porClave[f.clave] });
          else porNombre.push(Object.assign({}, f, { _i: i, monto: monto }));
        });
        var cruce = Empleados.cruzarPorNombre(porNombre, deLaEmpresa);
        var orig = function (j) { return porNombre[j]._i; };
        cruce.exactas.forEach(function (x) { asignadas.push({ fila: orig(x.fila), monto: x.monto, empleado: x.empleado }); });
        var sugeridas = cruce.sugeridas.map(function (x) {
          return { fila: orig(x.fila), nombre: x.nombre, monto: x.monto, candidatos: x.candidatos.map(function (c) { return { clave: Empleados.claveCedula(c.empleado), nombre: c.empleado.nombre, puntaje: Math.round(c.puntaje * 100) }; }) };
        });
        var sinEmpleado = cruce.sinEmpleado.map(function (x) { return { fila: orig(x.fila), nombre: x.nombre, monto: x.monto }; });
        cruce.duplicadas.forEach(function (x) { alertas.push({ tipo: 'DUPLICADA', texto: '«' + x.nombre + '» aparece más de una vez en el Excel: se toma solo la primera fila.' }); });
    
        // 2) Una línea por empleado (si una misma persona quedó dos veces, se toma la primera)
        var vistos = {}, montos = {};
        asignadas.sort(function (a, b) { return a.fila - b.fila; });
        asignadas = asignadas.filter(function (a) {
          var k = Empleados.claveCedula(a.empleado);
          if (vistos[k]) { alertas.push({ tipo: 'DUPLICADA', texto: a.empleado.nombre + ' tiene más de una fila en el Excel: se toma solo la primera.' }); return false; }
          vistos[k] = true; montos[k] = a.monto; return true;
        });
    
        // 3) Nuevos ingresos y retirados
        var primeraCarga = !e.anterior;
        var activos = deLaEmpresa.filter(function (x) { return x.estado !== 'Inactivo'; });
        var nyr = Empleados.detectarNuevosYRetirados(activos, e.anterior || [], e.anio, e.trimestre, e.empleados);
        var nuevos = {};
        nyr.nuevos.forEach(function (x) {
          var f = x.fechaIngreso, dentro = f && f.y === e.anio && Calculo.mesesDelTrimestre(e.trimestre).indexOf(f.m) !== -1;
          if (!primeraCarga || dentro) nuevos[Empleados.claveCedula(x)] = true;    // en la primera carga solo cuentan los que ingresaron en el trimestre
        });
        var retirados = primeraCarga ? [] : nyr.retirados.map(function (r) {
          return { clave: r.clave, nombre: r.empleado ? r.empleado.nombre : '', fechaIngreso: r.empleado ? fechaTexto(r.empleado.fechaIngreso) : '' };
        });
    
        // 4) Cálculo por persona
        var lineas = asignadas.map(function (a) {
          var x = a.empleado, k = Empleados.claveCedula(x), forz = e.forzados && e.forzados[k];
          var c = Calculo.calcularAporte({ monto: a.monto, ingreso: x.fechaIngreso, anio: e.anio, trimestre: e.trimestre, diasAdicionalesForzados: forz }, e.parametros);
          if (c.meses === 0 && x.fechaIngreso) alertas.push({ tipo: 'SIN_MESES', texto: x.nombre + ': ingresó después del trimestre, su aporte da 0.' });
          return {
            clave: k, nombre: x.nombre, fechaIngreso: fechaTexto(x.fechaIngreso), estado: x.estado, nuevo: !!nuevos[k],
            monto: c.monto, meses: c.meses, salarioDiario: Calculo.redondear2(c.salarioDiario), alicUtilidades: Calculo.redondear2(c.alicUtilidades),
            diasVacaciones: c.diasVacaciones, alicVacaciones: Calculo.redondear2(c.alicVacaciones), diasAntiguedad: c.diasAntiguedad,
            diasAdicionales: c.diasAdicionales, adicionalesForzados: c.adicionalesForzados, total: c.total,
          };
        }).sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; });
    
        // 5) Alertas del paso 3
        Empleados.generarAlertas({ sinEmpleado: [] }, activos, montos, montos).forEach(function (a) {
          var nom = a.nombre || (porClave[a.cedula] ? porClave[a.cedula].nombre : a.cedula);
          if (a.tipo === 'SIN_MONTO') alertas.push({ tipo: a.tipo, texto: nom + ' está activo en ' + e.empresa + ' y no tiene monto en el Excel.' });
          else if (a.tipo === 'SIN_FECHA_INGRESO') alertas.push({ tipo: a.tipo, texto: nom + ' no tiene fecha de ingreso: su aporte da 0.' });
          else if (a.tipo === 'MONTO_NO_POSITIVO') alertas.push({ tipo: a.tipo, texto: nom + ': el monto es cero o negativo.' });
        });
        sinEmpleado.forEach(function (x) { alertas.push({ tipo: 'EXCEL_SIN_EMPLEADO', texto: '«' + x.nombre + '» del Excel no corresponde a ningún empleado de ' + e.empresa + ': no se incluye.' }); });
    
        var suma = function (ls) { return Calculo.redondear2(ls.reduce(function (t, l) { return t + l.total; }, 0)); };
        var lNuevos = lineas.filter(function (l) { return l.nuevo; });
        return {
          lineas: lineas, sugeridas: sugeridas, sinEmpleado: sinEmpleado, alertas: alertas, retirados: retirados, primeraCarga: primeraCarga,
          totales: { personas: lineas.length, total: suma(lineas), nuevos: lNuevos.length, totalNuevos: suma(lNuevos), retirados: retirados.length },
          listo: sugeridas.length === 0 && lineas.length > 0,
        };
      }
    
      var api = { trimestreAnterior: trimestreAnterior, prepararAporte: prepararAporte };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Aportes = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Aportes: ' + (e && e.message)); return undefined; }
})();

// ===== core/recibos.js =====
var Recibos = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Recibos de pago: leer cada hoja del PDF de nómina (texto ya extraído),
       proponer el concepto y asignar cada hoja a su colaborador.
       Funciones puras: las usan el navegador, Apps Script y las pruebas.
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      function dependencia(r, n) { return new Proxy({}, { get: function (_, k) { return r[n][k]; } }); }
      var isNode = typeof require === 'function' && typeof module !== 'undefined';
      var Empleados = isNode ? require('./empleados.js') : dependencia(raiz, 'Empleados');
    
      var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    
      /** Cédula impresa en la hoja («Cédula … V028180545» o «V-14.891.031»). Devuelve el texto tal cual o ''. */
      function cedulaDeTexto(texto) {
        var t = String(texto || '');
        var tras = /C[ée]dula[\s\S]{0,200}?\b([VE])\s*-?\s*([\d.]{6,12})\b/i.exec(t);
        var m = tras || /\b([VE])\s*-?\s*(\d{6,10})\b/.exec(t);
        return m ? (m[1].toUpperCase() + m[2].replace(/\./g, '')) : '';
      }
    
      /** Nombre del colaborador en la hoja: «Total a Pagar NOMBRE 28.096,05» (formato de la nómina) o la línea bajo «Nombre y Apellido». */
      function nombreDeTexto(texto) {
        var t = String(texto || '').replace(/\s+/g, ' ');
        var m = /Total a Pagar\s+(.+?)\s+-?[\d.]+,\d{2}\b/i.exec(t) || /Nombre y Apellido\s+(?:Departamento\s+)?([A-ZÁÉÍÓÚÑÜ][A-ZÁÉÍÓÚÑÜ' ]{3,80}?)\s{1,}(?=[A-ZÁÉÍÓÚ][a-záéíóúñ])/.exec(t);
        return m ? m[1].trim() : '';
      }
    
      /**
       * Concepto propuesto a partir del encabezado «Nómina: Nómina Quincenal - NQ-155 (16/10/2026 - 31/10/2026)».
       * Quincena 1-15 → «1Q», 16-fin → «2Q»; mes completo → solo el mes. Devuelve '' si no lo reconoce.
       */
      function conceptoSugerido(texto) {
        var t = String(texto || '').replace(/\s+/g, ' ');
        var nom = /N[óo]mina:\s*([^()]+?)\s*\((\d{1,2})\/(\d{1,2})\/(\d{4})\s*-\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\)/i.exec(t);
        if (!nom) return '';
        var nombre = nom[1], d1 = +nom[2], m1 = +nom[3], y1 = +nom[4], d2 = +nom[5], m2 = +nom[6];
        var tipo = /cesta|alimenta/i.test(nombre) ? 'Cestaticket' : /vacaci/i.test(nombre) ? 'Vacaciones' : /utilidad|aguinaldo/i.test(nombre) ? 'Utilidades'
          : /bono/i.test(nombre) ? 'Bono' : 'Nómina';
        if (m1 !== m2) return tipo + ' ' + nom[2] + '/' + nom[3] + ' al ' + nom[5] + '/' + nom[6] + '/' + nom[7];
        var mes = MESES[m1 - 1] + ' ' + y1;
        if (d1 === 1 && d2 <= 15) return tipo + ' 1Q ' + mes;
        if (d1 >= 16) return tipo + ' 2Q ' + mes;
        return tipo + ' ' + mes;
      }
    
      /**
       * Asigna cada hoja a un empleado: 1) por cédula (con o sin dígito verificador); 2) por nombre exacto
       * (sin tildes ni espacios dobles). hojas: [{ pagina, cedula, nombre }]. Devuelve la misma lista con
       * { clave, nombreEmpleado, como: 'cedula' | 'nombre' | '', inactivo, repetida }.
       */
      function asignarHojas(hojas, empleados) {
        var porNumero = {}, porNombre = {};
        (empleados || []).forEach(function (e) {
          if (!e.cedulaNumero) return;
          var n = String(e.cedulaNumero).replace(/^0+/, '');
          if (!porNumero[n] || porNumero[n].estado === 'Inactivo') porNumero[n] = e;
          var k = Empleados.normalizarNombre(e.nombre);
          porNombre[k] = porNombre[k] === undefined ? e : null;   // nombre repetido: no se usa
        });
        var usadas = {};
        return (hojas || []).map(function (h) {
          var r = { pagina: h.pagina, cedula: h.cedula || '', nombre: h.nombre || '', clave: '', nombreEmpleado: '', como: '', inactivo: false, repetida: false };
          var c = Empleados.parsearCedula(h.cedula || '');
          var e = c.numero ? porNumero[c.numero] : null;
          if (!e && h.cedula) {
            var d = String(h.cedula).replace(/\D/g, '');
            if (d.length === 8) e = porNumero[d.slice(0, 7).replace(/^0+/, '')] || null;   // cédula de 7 dígitos con verificador
          }
          if (e) r.como = 'cedula';
          else if (h.nombre && porNombre[Empleados.normalizarNombre(h.nombre)]) { e = porNombre[Empleados.normalizarNombre(h.nombre)]; r.como = 'nombre'; }
          if (e) {
            r.clave = Empleados.claveCedula(e); r.nombreEmpleado = e.nombre; r.inactivo = e.estado === 'Inactivo';
            if (usadas[r.clave]) r.repetida = true;
            usadas[r.clave] = true;
          }
          return r;
        });
      }
    
      var api = { cedulaDeTexto: cedulaDeTexto, nombreDeTexto: nombreDeTexto, conceptoSugerido: conceptoSugerido, asignarHojas: asignarHojas, MESES: MESES };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Recibos = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Recibos: ' + (e && e.message)); return undefined; }
})();

// ===== core/planificacion.js =====
var Planificacion = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Planificación anual de vacaciones y su cumplimiento.
       Funciones puras. Fechas como texto 'AAAA-MM-DD'.
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      function dependencia(r, n) { return new Proxy({}, { get: function (_, k) { return r[n][k]; } }); }
      var isNode = typeof require === 'function' && typeof module !== 'undefined';
      var Vacaciones = isNode ? require('./vacaciones.js') : dependencia(raiz, 'Vacaciones');
    
      var ESTADOS = { BORRADOR: 'BORRADOR', ENVIADA: 'ENVIADA', APROBADA: 'APROBADA', RECHAZADA: 'RECHAZADA' };
      var DIA = 86400000;
      function aDia(t) { var p = String(t).split('-'); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / DIA); }
      function deDia(n) { return new Date(n * DIA).toISOString().slice(0, 10); }
      function esFecha(t) { return /^\d{4}-\d{2}-\d{2}$/.test(String(t)) && !isNaN(aDia(t)); }
      function corta(t) { var p = String(t).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
    
      /** Valida las fechas de una planificación que abre RRHH. */
      function validarCiclo(c) {
        var e = [];
        if (!String(c.nombre || '').trim()) e.push('Escribe el nombre (por ejemplo, «Vacaciones 2027»).');
        ['desde', 'hasta', 'abre', 'cierra'].forEach(function (k) { if (!esFecha(c[k])) e.push('Falta la fecha «' + k + '».'); });
        if (!e.length) {
          if (c.hasta <= c.desde) e.push('El período a planificar debe terminar después de empezar.');
          if (c.cierra < c.abre) e.push('La fecha de cierre debe ser después de la de apertura.');
          if (aDia(c.hasta) - aDia(c.desde) > 450) e.push('El período a planificar no puede pasar de 15 meses.');
        }
        return { ok: !e.length, errores: e };
      }
    
      /**
       * Días que la persona debe planificar: sus pendientes de hoy más los de cada período que cumple dentro de
       * [desde, hasta]. disponibles: [{ fecha, dias }] — desde qué fecha puede usar cada grupo de días (no se adelantan).
       */
      function requeridos(saldoTotal, ingreso, importados, hoy, desde, hasta) {
        var actuales = Vacaciones.periodosDeEmpleado(ingreso, importados, hoy);
        var conocidos = {}; actuales.forEach(function (p) { conocidos[p.periodo] = true; });
        var disponibles = [{ fecha: desde, dias: saldoTotal, periodo: 'pendientes' }];
        var nuevos = Vacaciones.periodosDeEmpleado(ingreso, importados, hasta).filter(function (p) { return !conocidos[p.periodo]; });
        nuevos.forEach(function (p) {
          var y = Number(p.periodo.split('-')[1]), mmdd = String(ingreso).slice(5);
          var aniversario = y + '-' + (mmdd === '02-29' ? '02-28' : mmdd);
          disponibles.push({ fecha: aniversario < desde ? desde : aniversario, dias: p.correspondientes, periodo: p.periodo });
        });
        return { total: disponibles.reduce(function (t, d) { return t + d.dias; }, 0), pendientes: saldoTotal, nuevos: nuevos.map(function (p, i) {
          return { periodo: p.periodo, dias: p.correspondientes, desde: disponibles[i + 1].fecha };
        }), disponibles: disponibles };
      }
    
      /** Completa cada bloque { inicio, dias } con culminación y reintegro, en orden de fecha. */
      function calcularBloques(bloques, feriados) {
        return (bloques || []).map(function (b) {
          var dias = Number(b.dias), inicio = String(b.inicio || '');
          var fin = esFecha(inicio) && dias >= 1 ? Vacaciones.culminacion(inicio, dias, feriados) : '';
          return { inicio: inicio, dias: dias, culminacion: fin, reintegro: fin ? Vacaciones.siguienteHabil(fin, feriados) : '' };
        }).sort(function (a, b) { return a.inicio < b.inicio ? -1 : 1; });
      }
    
      /**
       * Revisa una planificación. Para enviarla: bloques dentro del período, en día hábil, sin cruzarse, sin usar días
       * antes de tenerlos y sumando exactamente los días requeridos. ciclo: { desde, hasta }; req: resultado de requeridos().
       */
      function validarPlan(bloques, ciclo, req, feriados, paraEnviar) {
        var e = [], calc = calcularBloques(bloques, feriados);
        calc.forEach(function (b, i) {
          var n = 'Bloque ' + (i + 1) + ': ';
          if (!esFecha(b.inicio)) { e.push(n + 'elige la fecha de inicio.'); return; }
          if (!(b.dias >= 1 && b.dias === Math.floor(b.dias))) { e.push(n + 'los días deben ser un número entero mayor que cero.'); return; }
          if (b.inicio < ciclo.desde || b.culminacion > ciclo.hasta) e.push(n + 'debe quedar entre el ' + corta(ciclo.desde) + ' y el ' + corta(ciclo.hasta) + '.');
          if (Vacaciones.contarHabiles(b.inicio, b.inicio, feriados) !== 1) e.push(n + 'debe empezar en un día hábil.');
          if (i > 0 && calc[i - 1].culminacion && b.inicio <= calc[i - 1].culminacion) e.push(n + 'se cruza con el bloque anterior.');
        });
        var total = calc.reduce(function (t, b) { return t + (b.dias > 0 ? b.dias : 0); }, 0);
        // sin adelantar días: hasta cada bloque, lo planificado no puede pasar de lo que ya tendría
        var acumulado = 0;
        calc.forEach(function (b, i) {
          if (!esFecha(b.inicio) || !(b.dias > 0)) return;
          acumulado += b.dias;
          var tiene = req.disponibles.filter(function (d) { return d.fecha <= b.inicio; }).reduce(function (t, d) { return t + d.dias; }, 0);
          if (acumulado > tiene) e.push('Bloque ' + (i + 1) + ': para el ' + corta(b.inicio) + ' solo tendrías ' + tiene + ' días acumulados (no se adelantan días).');
        });
        if (total > req.total) e.push('Planificaste ' + total + ' días y te corresponden ' + req.total + '.');
        if (paraEnviar && total < req.total) e.push('Te faltan ' + (req.total - total) + ' días por planificar (debes planificar ' + req.total + ').');
        if (paraEnviar && !calc.length) e.push('Agrega al menos un bloque de vacaciones.');
        return { ok: !e.length, errores: e, bloques: calc, total: total };
      }
    
      /** Días hábiles en que se cruzan dos rangos [a1, a2] y [b1, b2]. */
      function cruce(a1, a2, b1, b2, feriados) {
        var d = a1 > b1 ? a1 : b1, h = a2 < b2 ? a2 : b2;
        return d <= h ? Vacaciones.contarHabiles(d, h, feriados) : 0;
      }
    
      /** ¿La solicitud cae completa dentro de los bloques planificados? */
      function enPlan(sol, bloques, feriados) {
        var dentro = (bloques || []).reduce(function (t, b) { return t + (b.culminacion ? cruce(sol.inicio, sol.culminacion, b.inicio, b.culminacion, feriados) : 0); }, 0);
        return dentro >= Vacaciones.contarHabiles(sol.inicio, sol.culminacion, feriados);
      }
    
      /** Meses 'AAAA-MM' entre dos fechas. */
      function meses(desde, hasta) {
        var r = [], y = +desde.slice(0, 4), m = +desde.slice(5, 7), fy = +hasta.slice(0, 4), fm = +hasta.slice(5, 7);
        while (y < fy || (y === fy && m <= fm)) { r.push(y + '-' + ('0' + m).slice(-2)); m++; if (m > 12) { m = 1; y++; } }
        return r;
      }
      function finDeMes(mes) { var y = +mes.slice(0, 4), m = +mes.slice(5, 7); return deDia(aDia((m === 12 ? y + 1 : y) + '-' + ('0' + (m === 12 ? 1 : m + 1)).slice(-2) + '-01') - 1); }
    
      /**
       * Cumplimiento de una persona: lo planificado contra lo disfrutado (solicitudes aprobadas por el jefe o registradas).
       * aLaFecha: días planificados que ya debieron disfrutarse hasta hoy. coinciden: días disfrutados dentro de lo planificado.
       */
      function cumplimiento(bloques, solicitudes, ciclo, feriados, hoy) {
        var reales = (solicitudes || []).filter(function (s) { return (s.estado === 'APROBADA_JEFE' || s.estado === 'REGISTRADA') && s.culminacion >= ciclo.desde && s.inicio <= ciclo.hasta; });
        var tope = hoy < ciclo.hasta ? hoy : ciclo.hasta;
        var r = { planificados: 0, aLaFecha: 0, disfrutados: 0, coinciden: 0, fueraDePlan: 0, porMes: {} };
        meses(ciclo.desde, ciclo.hasta).forEach(function (m) { r.porMes[m] = { planificados: 0, disfrutados: 0 }; });
        (bloques || []).forEach(function (b) {
          if (!b.culminacion) return;
          r.planificados += b.dias;
          r.aLaFecha += cruce(b.inicio, b.culminacion, ciclo.desde, tope, feriados);
          Object.keys(r.porMes).forEach(function (m) { r.porMes[m].planificados += cruce(b.inicio, b.culminacion, m + '-01', finDeMes(m), feriados); });
        });
        reales.forEach(function (s) {
          var dias = cruce(s.inicio, s.culminacion, ciclo.desde, ciclo.hasta, feriados);
          var dentro = (bloques || []).reduce(function (t, b) { return t + (b.culminacion ? cruce(s.inicio, s.culminacion, b.inicio, b.culminacion, feriados) : 0); }, 0);
          r.disfrutados += dias; r.coinciden += dentro; r.fueraDePlan += Math.max(0, dias - dentro);
          Object.keys(r.porMes).forEach(function (m) { r.porMes[m].disfrutados += cruce(s.inicio, s.culminacion, m + '-01', finDeMes(m), feriados); });
        });
        // % sobre lo que ya debió cumplirse (si aún no toca nada, no hay porcentaje)
        r.porcentaje = r.aLaFecha ? Math.round(Math.min(r.coinciden, r.aLaFecha) / r.aLaFecha * 100) : null;
        return r;
      }
    
      var api = { ESTADOS: ESTADOS, validarCiclo: validarCiclo, requeridos: requeridos, calcularBloques: calcularBloques, validarPlan: validarPlan,
        enPlan: enPlan, cumplimiento: cumplimiento, meses: meses };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Planificacion = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Planificacion: ' + (e && e.message)); return undefined; }
})();

// ===== core/omega.js =====
var Omega = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Omega Capital: cestaticket y Omega Transferencia (complemento de alimentación
       y otros beneficios en $), por quincena y en 4 lotes:
         Cestaticket PCA · Cestaticket AIV · Transferencia PCA · Transferencia AIV.
       Reglas:
       - Cestaticket: $40 al mes por ley. Va a la tarjeta de alimentación. Quien no tiene tarjeta, o
         ingresó en el mes (cobra proporcional a los días), lo cobra por Transferencia.
       - Transferencia: complemento + ayuda de vehículo + bono especial + comisiones garantizadas
         (+ el cestaticket de quien no tiene tarjeta o ingresó en el mes).
       - 1.ª quincena: 50 % del monto en $ × tasa estimada de la 1Q (nada si ingresó después del 15).
       - 2.ª quincena: 100 % × tasa estimada de la 2Q − lo pagado en la 1Q en ese mismo lote.
       - Los egresados no cobran: se les paga en la liquidación.
       El TXT replica la macro «FORMATO DE SOLICITUD DE DEPÓSITO A BENEFICIARIOS V7.0» de Omega.
       Funciones puras: las usan el navegador, Apps Script y las pruebas. Fechas como { y, m, d }.
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      var PARAMETROS = { cestaticket: 40, comision: 0.013, iva: 0.16, retencion: 0.75 };
      var EMPRESAS = {
        PCA: { razonSocial: 'PROSEIN PROVEEDURIA Y SERVICIO INDUSTRIAL CA', rif: 'J001417710' },
        AIV: { razonSocial: 'AUSTRAL IMPORT DE VENEZUELA CA', rif: 'J003266191' },
      };
      var LOTES = [
        { id: 'CT-PCA', tipo: 'CESTATICKET', empresa: 'PCA', nombre: 'Cestaticket PCA' },
        { id: 'CT-AIV', tipo: 'CESTATICKET', empresa: 'AIV', nombre: 'Cestaticket AIV' },
        { id: 'TR-PCA', tipo: 'TRANSFERENCIA', empresa: 'PCA', nombre: 'Omega Transferencia PCA' },
        { id: 'TR-AIV', tipo: 'TRANSFERENCIA', empresa: 'AIV', nombre: 'Omega Transferencia AIV' },
      ];
      var ADICIONALES = ['complemento', 'vehiculo', 'bono', 'comisiones'];
    
      function r2(x) { return Math.round((Number(x) || 0) * 100) / 100; }
      function esMes(m) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || '')); }
      function idQuincena(mes, q) { return mes + '-' + q; }
      function lote(id) { return LOTES.filter(function (l) { return l.id === id; })[0] || null; }
    
      /** Días del mes de cestaticket (mes comercial de 30 días): antes del mes 30; en el mes, del día de ingreso al 30; después 0. */
      function diasCestaticket(fechaIngreso, mes) {
        if (!fechaIngreso || !fechaIngreso.y) return 30;
        var y = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7));
        var ing = fechaIngreso.y * 12 + fechaIngreso.m, act = y * 12 + m;
        if (ing < act) return 30;
        if (ing > act) return 0;
        return Math.max(0, 30 - Math.min(fechaIngreso.d, 30) + 1);
      }
      function ingresoEnElMes(fechaIngreso, mes) {
        return !!(fechaIngreso && fechaIngreso.y === Number(mes.slice(0, 4)) && fechaIngreso.m === Number(mes.slice(5, 7)));
      }
      /** ¿Ingresó después de la 1.ª quincena de ese mes? (no recibe anticipo). */
      function ingresoTrasPrimeraQuincena(fechaIngreso, mes) {
        return ingresoEnElMes(fechaIngreso, mes) && fechaIngreso.d > 15;
      }
    
      /**
       * Monto en $ del mes de una persona en cada tipo de lote.
       * persona: { fechaIngreso, sinTarjeta }; beneficio: { complemento, vehiculo, bono, comisiones } o null.
       * Devuelve { dias, cestaticketUSD, cestaticketPor: 'CESTATICKET'|'TRANSFERENCIA', CESTATICKET: $, TRANSFERENCIA: $, detalle }.
       */
      function montosDelMes(persona, mes, beneficio, parametros) {
        var p = Object.assign({}, PARAMETROS, parametros || {});
        var dias = diasCestaticket(persona.fechaIngreso, mes);
        var cesta = r2(p.cestaticket * dias / 30);
        var porTransferencia = !!persona.sinTarjeta || ingresoEnElMes(persona.fechaIngreso, mes);
        var det = { cestaticket: cesta };
        ADICIONALES.forEach(function (k) { det[k] = r2(beneficio && beneficio[k]); });
        var adic = ADICIONALES.reduce(function (t, k) { return t + det[k]; }, 0);
        return { dias: dias, cestaticketUSD: cesta, cestaticketPor: porTransferencia ? 'TRANSFERENCIA' : 'CESTATICKET',
          CESTATICKET: porTransferencia ? 0 : cesta, TRANSFERENCIA: r2(adic + (porTransferencia ? cesta : 0)), detalle: det };
      }
    
      /** Bs. a pagar en la quincena: 1Q = 50 % × tasa (0 si ingresó tras el 15); 2Q = 100 % × tasa − lo pagado en la 1Q. */
      function montoQuincena(usd, q, tasa, pagado1Q, sinAnticipo) {
        if (Number(q) === 1) return sinAnticipo ? 0 : r2(usd / 2 * Number(tasa || 0));
        return r2(usd * Number(tasa || 0) - Number(pagado1Q || 0));
      }
    
      /**
       * Líneas de los 4 lotes de una quincena.
       * personas: [{ clave, cedula, nombre, empresa, fechaIngreso, sinTarjeta }] (solo activos: los egresados no cobran)
       * beneficios: { clave: {...} }; pagado1Q: { loteId: { clave: Bs } } (lo cerrado en la 1Q, para la 2Q)
       * tasa1Q: si la 1Q de un lote no se hizo en el CAC, el anticipo se estima con esa tasa (50 % del mes en $, salvo quien ingresó tras el 15).
       * Devuelve { 'CT-PCA': [ { clave, cedula, nombre, usd, montoBs, dias, sinAnticipo, detalle } ], ... }.
       */
      function lineasQuincena(personas, beneficios, mes, q, tasa, pagado1Q, parametros, tasa1Q) {
        var r = {}; LOTES.forEach(function (l) { r[l.id] = []; });
        personas.forEach(function (pe) {
          var m = montosDelMes(pe, mes, beneficios[pe.clave], parametros), sinAnticipo = ingresoTrasPrimeraQuincena(pe.fechaIngreso, mes);
          ['CESTATICKET', 'TRANSFERENCIA'].forEach(function (tipo) {
            var id = (tipo === 'CESTATICKET' ? 'CT-' : 'TR-') + pe.empresa;
            if (!r[id]) return;
            var hay1Q = !!(pagado1Q && pagado1Q[id]), pag = hay1Q ? pagado1Q[id][pe.clave] || 0 : 0, origen = hay1Q ? '1Q' : '';
            if (Number(q) === 2 && !hay1Q && Number(tasa1Q) > 0) { pag = sinAnticipo ? 0 : r2(m[tipo] / 2 * Number(tasa1Q)); origen = 'tasa1Q'; }
            if (!(m[tipo] > 0) && !(pag > 0)) return;
            var monto = montoQuincena(m[tipo], q, tasa, pag, sinAnticipo);
            r[id].push({ clave: pe.clave, cedula: pe.cedula, nombre: pe.nombre, usd: m[tipo], montoBs: monto, anticipoBs: Number(q) === 2 ? r2(pag) : 0, anticipoOrigen: Number(q) === 2 ? origen : '',
              dias: m.dias, sinAnticipo: Number(q) === 1 && sinAnticipo, sinTarjeta: !!pe.sinTarjeta, ingresoMes: ingresoEnElMes(pe.fechaIngreso, mes),
              detalle: tipo === 'CESTATICKET' ? { cestaticket: m.CESTATICKET } : Object.assign({}, m.detalle, { cestaticket: m.cestaticketPor === 'TRANSFERENCIA' ? m.cestaticketUSD : 0 }) });
          });
        });
        Object.keys(r).forEach(function (k) { r[k].sort(function (a, b) { return a.nombre < b.nombre ? -1 : a.nombre > b.nombre ? 1 : 0; }); });
        return r;
      }
    
      /** Totales de un lote para Omega: subtotal + comisión + IVA de la comisión − retención del IVA. */
      function totalesOmega(subtotal, parametros) {
        var p = Object.assign({}, PARAMETROS, parametros || {});
        var comision = r2(subtotal * p.comision), iva = r2(comision * p.iva), retencion = r2(iva * p.retencion);
        return { subtotal: r2(subtotal), comision: comision, iva: iva, retencion: retencion, totalPagar: r2(subtotal + comision + iva - retencion) };
      }
    
      /** Avisos de la macro de Omega para una línea (no impiden generar el archivo, salvo los errores). */
      function revisarLinea(l) {
        var avisos = [], ced = Number(String(l.cedula).replace(/\D/g, ''));
        if (!(ced > 0)) avisos.push({ tipo: 'error', texto: 'Cédula no válida' });
        else if (ced < 1000000 || (ced > 30000000 && ced < 80000000) || ced > 100000000) avisos.push({ tipo: 'aviso', texto: 'Cédula fuera del rango habitual' });
        if (!(l.montoBs > 0)) avisos.push({ tipo: 'aviso', texto: 'Monto en cero: no va en el archivo' });
        return avisos;
      }
    
      function soloAlfanumerico(t) {
        return String(t || '').toUpperCase().replace(/ /g, ' ').split('').filter(function (c) { return c === ' ' || '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZÁÉÍÓÚÄËÏÖÜ'.indexOf(c) !== -1; }).join('').trim();
      }
    
      /**
       * Archivo de solicitud de depósito de Omega (igual que la macro V7.0):
       *   control: '255' + aammdd + RIF (10) + n.º de beneficiarios (5) + '005' + aaaammdd + total en céntimos (18)
       *   detalle: n.º TAB cédula TAB monto en céntimos TAB, con CRLF; la última línea sin salto.
       * datos: { razonSocial, rif, fecha: { y, m, d }, lineas: [{ cedula, montoBs }] }. Solo van las líneas con monto > 0.
       */
      function archivoDeposito(datos) {
        var rif = String(datos.rif || '').replace(/-/g, '').trim().toUpperCase();
        if (!/^[JGVE]\d{9}$/.test(rif)) return { error: 'El RIF de la empresa debe ser una letra (J, G, V o E) y 9 dígitos. Ejemplo: J001417710.' };
        var empresa = soloAlfanumerico(datos.razonSocial);
        if (!empresa) return { error: 'Falta la razón social de la empresa.' };
        var f = datos.fecha, dos = function (n) { return ('0' + n).slice(-2); };
        var aammdd = String(f.y).slice(2) + dos(f.m) + dos(f.d);
        var lineas = (datos.lineas || []).filter(function (l) { return Math.round(r2(l.montoBs) * 100) > 0; });
        if (!lineas.length) return { error: 'El lote no tiene montos para depositar.' };
        var malas = lineas.filter(function (l) { return !(Number(String(l.cedula).replace(/\D/g, '')) > 0); });
        if (malas.length) return { error: 'Hay ' + malas.length + ' cédula(s) no válida(s).' };
        var total = lineas.reduce(function (t, l) { return t + Math.round(r2(l.montoBs) * 100); }, 0);
        var pad = function (n, k) { var s = String(n); while (s.length < k) s = '0' + s; return s; };
        var control = '255' + aammdd + (rif + '               ').slice(0, 10) + pad(lineas.length, 5) + '005' + f.y + dos(f.m) + dos(f.d) + pad(total, 18);
        var det = lineas.map(function (l, i) { return (i + 1) + '\t' + Number(String(l.cedula).replace(/\D/g, '')) + '\t' + Math.round(r2(l.montoBs) * 100) + '\t'; });
        return { nombre: 'DEP' + empresa.replace(/ /g, '') + aammdd + '.txt', contenido: control + '\r\n' + det.join('\r\n'), beneficiarios: lineas.length, total: total / 100 };
      }
    
      function filtrar(t, validos, mayus) {
        return String(t == null ? '' : t).replace(/\u00a0/g, ' ').split('').filter(function (c) { return c === ' ' || validos.indexOf(c.toUpperCase()) !== -1; }).join('').replace(/\s+/g, ' ').trim()[mayus ? 'toUpperCase' : 'toString']();
      }
      var LETRAS = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZÁÉÍÓÚÄËÏÖÜ', ALFA = '0123456789' + LETRAS + '-', IMPRIMIBLES = ALFA + '(),@.';
      /** Teléfono como la macro: solo dígitos, sin el 0 inicial, 10 dígitos (si no, vacío). */
      function telefonoOmega(t) { var d = String(t || '').replace(/\D/g, ''); if (d.charAt(0) === '0') d = d.slice(1); return d.length === 10 ? d : ''; }
    
      /**
       * Archivo de nuevos beneficiarios de Omega (igual que la macro «Formato de registro de beneficiarios V10.1»):
       *   control: '255' + aammdd + RIF (10) + n.º de beneficiarios (5) + '007' + aaaammdd + 18 ceros + TAB + correo de la empresa (mayúsculas)
       *   detalle: n.º, tipo doc., cédula, 1er nombre, 1er apellido, 2do nombre, 2do apellido, sexo, nacimiento ddmmaaaa, correo, celular,
       *            teléfono, dirección, código de localidad, código de beneficiario, cuenta (cada uno seguido de TAB), con CRLF; la última sin salto.
       * datos: { empresa, rif, correo, servicio: 'TRANSFERENCIA'|'TARJETA', fecha: { y, m, d }, filas: [{ tipo, cedula, nombre1, nombre2, apellido1, apellido2,
       *          sexo, nacimiento: 'aaaa-mm-dd', correo, celular, telefono, direccion, localidad, codigo, cuenta }] }
       * Devuelve { nombre, contenido, beneficiarios } o { error, errores: [{ fila, texto }] }.
       */
      function archivoBeneficiarios(datos) {
        var empresa = filtrar(datos.empresa, ALFA, true);
        if (!empresa) return { error: 'Indica el nombre de la empresa.' };
        var rif = String(datos.rif || '').replace(/-/g, '').trim().toUpperCase();
        if (!/^[JGVE]\d{9}$/.test(rif)) return { error: 'El RIF debe comenzar con J, G, V o E y tener 9 dígitos luego de la letra. Ejemplo: J001417710.' };
        var servicio = String(datos.servicio || 'TRANSFERENCIA').toUpperCase(), correoEmp = String(datos.correo || '').trim().toUpperCase();
        if (servicio === 'TRANSFERENCIA' && !correoEmp) return { error: 'Indica el correo electrónico de la empresa.' };
        var errores = [], filas = datos.filas || [];
        if (!filas.length) return { error: 'Agrega al menos un beneficiario.' };
        var det = filas.map(function (f, i) {
          var n = i + 1, mal = function (t) { errores.push({ fila: n, texto: t }); };
          var tipo = filtrar(f.tipo, LETRAS, true) || 'V';
          if ('VEJ'.indexOf(tipo.charAt(0)) === -1) mal('tipo de documento (V, E o J)');
          var ced = Number(String(f.cedula || '').replace(/\D/g, ''));
          if (!(ced > 0)) mal('cédula');
          var n1 = filtrar(f.nombre1, LETRAS), a1 = filtrar(f.apellido1, LETRAS);
          if (!n1) mal('primer nombre'); if (!a1) mal('primer apellido');
          var sx = String(f.sexo || '').trim().toUpperCase().charAt(0); if (sx !== 'F' && sx !== 'M') sx = '';
          var nac = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(f.nacimiento || ''));
          if (!nac) mal('fecha de nacimiento');
          var correo = filtrar(f.correo, IMPRIMIBLES);
          if (!correo) mal('correo electrónico');
          var cuenta = String(f.cuenta || '').replace(/\D/g, '').slice(0, 20);
          if (servicio === 'TRANSFERENCIA' && cuenta.length < 20) mal('cuenta de 20 dígitos');
          return [n, tipo, ced, n1, a1, filtrar(f.nombre2, LETRAS), filtrar(f.apellido2, LETRAS), sx, nac ? nac[3] + nac[2] + nac[1] : '', correo,
            telefonoOmega(f.celular), telefonoOmega(f.telefono), filtrar(f.direccion, IMPRIMIBLES), filtrar(f.localidad, ALFA), filtrar(f.codigo, ALFA), cuenta].join('\t') + '\t';
        });
        if (errores.length) return { error: errores.length + ' dato(s) por corregir.', errores: errores };
        var fch = datos.fecha, dos = function (x) { return ('0' + x).slice(-2); }, aammdd = String(fch.y).slice(2) + dos(fch.m) + dos(fch.d);
        var control = '255' + aammdd + (rif + '               ').slice(0, 10) + ('0000' + filas.length).slice(-5) + '007' + fch.y + dos(fch.m) + dos(fch.d) + '000000000000000000' + '\t' + correoEmp;
        return { nombre: 'EMP' + empresa.replace(/ /g, '') + aammdd + '.txt', contenido: control + '\r\n' + det.join('\r\n'), beneficiarios: filas.length };
      }
    
      /**
       * Lee el Excel de beneficios de Omega Transferencia (encabezados en las primeras filas):
       * «Cédula», «Nombre…», «Monto de complemento de alimentación aprobado», «Ayuda de vehículo», «Bono especial», «Comisiones garantizadas».
       */
      function leerExcelBeneficios(matriz) {
        var norm = function (s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); };
        var REGLAS = {
          cedula: function (h) { return /^cedula/.test(h); },
          nombre: function (h) { return /^nombre/.test(h); },
          complemento: function (h) { return /complemento/.test(h) && !/pagar/.test(h); },
          vehiculo: function (h) { return /vehiculo/.test(h); },
          bono: function (h) { return /^bono/.test(h); },
          comisiones: function (h) { return /comisiones? garantizad/.test(h); },
        };
        for (var f = 0; f < Math.min(6, matriz.length); f++) {
          var cab = (matriz[f] || []).map(norm), col = {};
          Object.keys(REGLAS).forEach(function (k) { for (var j = 0; j < cab.length; j++) if (col[k] == null && REGLAS[k](cab[j])) col[k] = j; });
          if (col.cedula == null || col.complemento == null) continue;
          var monto = function (v) { var n = typeof v === 'number' ? v : Number(String(v == null ? '' : v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isFinite(n) && n > 0 ? r2(n) : 0; };
          var filas = [];
          for (var i = f + 1; i < matriz.length; i++) {
            var row = matriz[i] || [], ced = String(row[col.cedula] == null ? '' : row[col.cedula]).replace(/\D/g, '');
            if (ced.length < 5) continue;
            var o = { cedula: ced, nombre: col.nombre != null ? String(row[col.nombre] || '').trim() : '' };
            ADICIONALES.forEach(function (k) { o[k] = col[k] != null ? monto(row[col[k]]) : 0; });
            filas.push(o);
          }
          return { filas: filas, faltan: ADICIONALES.filter(function (k) { return col[k] == null; }) };
        }
        return { filas: [], faltan: ['cedula', 'complemento'], error: 'No encontré las columnas «Cédula» y «Monto de complemento de alimentación aprobado».' };
      }
    
    
      /**
       * Quincena en la que se paga una vacación con pago, según el día en que sale:
       * del 8 al 22 → 1.ª quincena de ese mes; del 23 al fin de mes → 2.ª de ese mes; del 1 al 7 → 2.ª del mes anterior.
       */
      function quincenaDePagoVacaciones(inicio) {
        var y = Number(inicio.slice(0, 4)), m = Number(inicio.slice(5, 7)), d = Number(inicio.slice(8, 10));
        if (d >= 8 && d <= 22) return idQuincena(y + '-' + ('0' + m).slice(-2), 1);
        if (d <= 7) { if (m === 1) { y--; m = 12; } else m--; }
        return idQuincena(y + '-' + ('0' + m).slice(-2), 2);
      }
    
      var api = { PARAMETROS: PARAMETROS, EMPRESAS: EMPRESAS, LOTES: LOTES, ADICIONALES: ADICIONALES, r2: r2, esMes: esMes, idQuincena: idQuincena, lote: lote,
        diasCestaticket: diasCestaticket, ingresoEnElMes: ingresoEnElMes, ingresoTrasPrimeraQuincena: ingresoTrasPrimeraQuincena, montosDelMes: montosDelMes,
        montoQuincena: montoQuincena, lineasQuincena: lineasQuincena, totalesOmega: totalesOmega, revisarLinea: revisarLinea, archivoDeposito: archivoDeposito, archivoBeneficiarios: archivoBeneficiarios, telefonoOmega: telefonoOmega,
        leerExcelBeneficios: leerExcelBeneficios, soloAlfanumerico: soloAlfanumerico, quincenaDePagoVacaciones: quincenaDePagoVacaciones };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Omega = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Omega: ' + (e && e.message)); return undefined; }
})();

// ===== core/comisiones.js =====
var Comisiones = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Comisiones: leer el Excel de comisiones que envía la gerencia (nombres escritos a mano, sin cédula),
       cruzar cada nombre con los empleados del CAC, y verificar contra el «Resumen de Pago» de la nómina
       que las comisiones quedaron registradas en «Otras Asignaciones».
       Funciones puras: las usan el navegador, Apps Script y las pruebas.
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      var VACIAS = { DE: 1, DEL: 1, LA: 1, LAS: 1, LOS: 1, Y: 1, POS: 1, VENTAS: 1, PROPIAS: 1 };
    
      function sinTildes(s) { return String(s == null ? '' : s).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
      /** Palabras significativas de un nombre: sin tildes, sin lo que va entre paréntesis ni sufijos como «-POS». */
      function palabras(nombre) {
        return sinTildes(nombre).replace(/\([^)]*\)/g, ' ').replace(/-\s*POS\b/g, ' ').replace(/[^A-ZÑ ]/g, ' ').split(/\s+/).filter(function (p) { return p && !VACIAS[p]; });
      }
      function clave(nombre) { return palabras(nombre).join(' '); }
    
      /** Distancia de edición con trasposición (Varela/Valera = 1). */
      function distancia(a, b) {
        var m = a.length, n = b.length, d = [];
        for (var i = 0; i <= m; i++) { d[i] = [i]; }
        for (var j = 0; j <= n; j++) d[0][j] = j;
        for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) {
          var c = a[i - 1] === b[j - 1] ? 0 : 1;
          d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
          if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
        return d[m][n];
      }
      /** ¿La palabra del reporte coincide con la del empleado? igual, abreviada (≥4 letras) o con un error de tipeo (≥5 letras). */
      function parecida(p, q) {
        if (p === q) return 2;
        if (p.length >= 4 && q.indexOf(p) === 0) return 1.5;
        if (p.length >= 5 && q.length >= 5 && distancia(p, q) <= 1) return 1;
        if (p.length >= 6 && q.length >= 6 && distancia(p, q) <= 2) return 0.5;
        return 0;
      }
      /** Puntaje de un nombre del reporte contra un empleado: todas sus palabras deben aparecer (en cualquier orden). */
      function puntaje(rep, emp) {
        if (!rep.length) return 0;
        var usadas = {}, total = 0;
        for (var i = 0; i < rep.length; i++) {
          var mejor = 0, cual = -1;
          for (var j = 0; j < emp.length; j++) { if (usadas[j]) continue; var s = parecida(rep[i], emp[j]); if (s > mejor) { mejor = s; cual = j; } }
          if (!mejor) return 0;
          usadas[cual] = true; total += mejor;
        }
        return total + (rep.length >= 2 ? 1 : 0);
      }
      function mismaSucursal(sucursal, emp) {
        var s = palabras(String(sucursal || '').replace(/sucursal/i, '')), o = palabras(emp.organizacion);
        return s.length > 0 && s.every(function (p) { return o.some(function (q) { return parecida(p, q) >= 1; }); });
      }
    
      /**
       * Cruza un nombre del reporte con los empleados. empleados: [{ clave, nombre, organizacion, estado }]; alias: { 'CLAVE DEL NOMBRE': claveEmpleado }.
       * Devuelve { clave, estado: 'alias'|'exacto'|'sugerido'|'ambiguo'|'sin', candidatos: [{ clave, nombre, organizacion }] }.
       */
      function cruzarNombre(nombre, sucursal, empleados, alias) {
        var k = clave(nombre), rep = palabras(nombre);
        var activos = empleados.filter(function (e) { return e.estado !== 'Inactivo'; });
        if (alias && alias[k] && empleados.some(function (e) { return e.clave === alias[k]; })) return { clave: alias[k], estado: 'alias', candidatos: [] };
        var exactos = activos.filter(function (e) { return clave(e.nombre) === k; });
        if (exactos.length === 1) return { clave: exactos[0].clave, estado: 'exacto', candidatos: [] };
        var c = activos.map(function (e) { return { e: e, s: puntaje(rep, palabras(e.nombre)) + (mismaSucursal(sucursal, e) ? 0.5 : 0) }; })
          .filter(function (x) { return x.s >= 2; }).sort(function (a, b) { return b.s - a.s; });
        var cand = c.slice(0, 5).map(function (x) { return { clave: x.e.clave, nombre: x.e.nombre, organizacion: x.e.organizacion || '' }; });
        if (!c.length) return { clave: '', estado: 'sin', candidatos: [] };
        if (c.length === 1 || c[0].s > c[1].s) return { clave: c[0].e.clave, estado: 'sugerido', candidatos: cand };
        return { clave: '', estado: 'ambiguo', candidatos: cand };
      }
    
      function r2(x) { return Math.round((Number(x) || 0) * 100) / 100; }
      function texto(v) { return v == null ? '' : String(v).trim(); }
    
      /**
       * Lee las hojas del Excel de comisiones. hojas: [{ nombre, matriz }] (matriz = filas de celdas).
       * En cada hoja busca la fila de encabezados con una columna «Total/Monto a pagar…»; la columna de nombres es la de «Sucursal».
       * Las filas «SUCURSAL …» marcan la sucursal; las de «TOTAL» se ignoran. Un texto a la derecha del nombre es una nota
       * (p. ej. «Pagar por Pago Especial»). Devuelve [{ hoja, fila, sucursal, nombre, monto, nota }].
       */
      function leerExcelComisiones(hojas) {
        var out = [];
        (hojas || []).forEach(function (h) {
          var m = h.matriz || [], cab = -1, colNom = -1, colMonto = -1;
          for (var f = 0; f < Math.min(15, m.length) && cab < 0; f++) {
            var fila = (m[f] || []).map(function (v) { return sinTildes(v).trim(); });
            var mon = -1, nom = -1;
            fila.forEach(function (v, j) {
              if (/PAGAR/.test(v) && /^(TOTAL|MONTO)/.test(v)) mon = j;
              if (nom < 0 && /^SUCURSAL$|^NOMBRE|^COLABORADOR|^TRABAJADOR/.test(v)) nom = j;
            });
            if (mon >= 0 && nom >= 0) { cab = f; colMonto = mon; colNom = nom; }
          }
          if (cab < 0) return;
          var sucursal = '';
          for (var i = cab + 1; i < m.length; i++) {
            var row = m[i] || [], nombre = texto(row[colNom]);
            if (!nombre) continue;
            var N = sinTildes(nombre);
            if (/^SUCURSAL\b/.test(N)) { sucursal = nombre; continue; }
            if (/^TOTAL\b/.test(N)) continue;
            if (!palabras(nombre).length) continue;
            var v = row[colMonto], monto = typeof v === 'number' ? r2(v) : (isFinite(Number(texto(v).replace(',', '.'))) && texto(v) ? r2(Number(texto(v).replace(',', '.'))) : 0);
            var notas = [];
            if (typeof v === 'string' && texto(v) && !isFinite(Number(texto(v).replace(',', '.')))) notas.push(texto(v));
            for (var j = colMonto + 1; j < row.length; j++) if (typeof row[j] === 'string' && texto(row[j])) notas.push(texto(row[j]));
            out.push({ hoja: h.nombre, fila: i + 1, sucursal: sucursal, nombre: nombre, monto: monto, nota: notas.join(' · ') });
          }
        });
        return out;
      }
    
      /** Suma por persona las filas cruzadas e incluidas. filas: [{ clave, monto, incluir }] → [{ clave, monto, filas }]. */
      function consolidar(filas) {
        var por = {}, orden = [];
        filas.forEach(function (f) {
          if (!f.incluir || !f.clave) return;
          if (!por[f.clave]) { por[f.clave] = { clave: f.clave, monto: 0, filas: 0 }; orden.push(f.clave); }
          por[f.clave].monto = r2(por[f.clave].monto + f.monto); por[f.clave].filas++;
        });
        return orden.map(function (k) { return por[k]; });
      }
    
      /**
       * Lee el «Resumen de Pago» (Detalle de Nómina) a partir de sus líneas de texto, en orden.
       * Cada persona termina en «Total NOMBRE asignaciones deducciones total»; antes vienen sus conceptos.
       * Devuelve [{ nombre, otrasAsignaciones, asignaciones }].
       */
      function leerResumenPago(lineas) {
        var montoRe = /(-?\d{1,3}(?:\.\d{3})*,\d{2})/g, num = function (s) { return Number(s.replace(/\./g, '').replace(',', '.')); };
        var out = [], otras = 0;
        (lineas || []).forEach(function (l) {
          var t = String(l).replace(/\s+/g, ' ').trim(), montos = t.match(montoRe) || [];
          var tot = /\bTotal (.+?) -?\d{1,3}(?:\.\d{3})*,\d{2}/.exec(t);
          if (tot && !/^(Total )?(N[oó]mina|Contrato|General)\b/i.test(tot[1]) && !/Total General/i.test(t)) {
            out.push({ nombre: tot[1].trim(), otrasAsignaciones: r2(otras), asignaciones: montos.length ? r2(num(montos[0])) : 0 });
            otras = 0; return;
          }
          if (/Otras Asignaciones/i.test(t) && montos.length) otras += num(montos[0]);
        });
        return out;
      }
    
      /**
       * Compara lo solicitado con el reporte. items: [{ clave, nombre, monto }]; personas: leerResumenPago(...).
       * Estado: 'ok' (otras asignaciones = monto), 'mayor' (otras asignaciones > monto: puede incluir otros pagos),
       * 'menor' (falta), 'no' (no aparece o sin otras asignaciones).
       */
      function verificar(items, personas) {
        var usados = {};
        return items.map(function (it) {
          var rep = palabras(it.nombre), mejor = null, ms = 0;
          personas.forEach(function (p, i) {
            if (usados[i]) return;
            var k1 = clave(p.nombre) === clave(it.nombre) ? 100 : 0;
            var s = k1 || Math.max(puntaje(palabras(p.nombre), rep), puntaje(rep, palabras(p.nombre)));
            if (s > ms) { ms = s; mejor = i; }
          });
          if (mejor == null || ms < 3) return { clave: it.clave, nombre: it.nombre, monto: it.monto, enReporte: '', otras: 0, estado: 'no', diferencia: -it.monto };
          usados[mejor] = true;
          var p = personas[mejor], dif = r2(p.otrasAsignaciones - it.monto);
          var estado = !(p.otrasAsignaciones > 0) ? 'no' : Math.abs(dif) < 0.01 ? 'ok' : dif > 0 ? 'mayor' : 'menor';
          return { clave: it.clave, nombre: it.nombre, monto: it.monto, enReporte: p.nombre, otras: p.otrasAsignaciones, estado: estado, diferencia: dif };
        });
      }
    
    
      /** Empleado de un nombre del reporte de nómina (nombres completos o abreviados). Devuelve el empleado o null. */
      function empleadoDeNombre(nombre, empleados, usados, alias) {
        var k = clave(nombre), rep = palabras(nombre), mejor = null, ms = 0, empate = false;
        if (alias && alias[k]) { var a = empleados.filter(function (e) { return e.clave === alias[k] && !(usados && usados[e.clave]); })[0]; if (a) return a; }
        empleados.forEach(function (e) {
          if (usados && usados[e.clave]) return;
          var pe = palabras(e.nombre), s = clave(e.nombre) === k ? 100 : Math.max(puntaje(rep, pe), puntaje(pe, rep));
          if (s > ms) { ms = s; mejor = e; empate = false; } else if (s === ms && s > 0) empate = true;
        });
        return ms >= 3 && (!empate || ms === 100) ? mejor : null;
      }
    
      /**
       * Revisa un reporte de nómina (personas: [{ nombre, asignaciones, otrasAsignaciones }]) contra los empleados del CAC.
       * empleados: [{ clave, nombre, estado, empresa, fueraNomina, sinTarjeta, ingresoMes }].
       * opciones: { empresas: ['PCA'] (si no, las del reporte), excluirFaltantes: fn(e) → motivo para no exigirlo (p. ej. sin tarjeta) }.
       * Devuelve { empresas, ok: [...], egresados: [...], noEnCac: [...], faltan: [...], esperados: [...] }.
       */
      function revisarReporte(personas, empleados, opciones) {
        opciones = opciones || {};
        var usados = {}, ok = [], egresados = [], noEnCac = [], cuenta = {};
        personas.forEach(function (p) {
          var e = empleadoDeNombre(p.nombre, empleados, usados, opciones.alias);
          if (!e) { noEnCac.push({ nombre: p.nombre, monto: p.asignaciones }); return; }
          usados[e.clave] = true;
          var x = { clave: e.clave, nombre: e.nombre, enReporte: p.nombre, empresa: e.empresa, monto: p.asignaciones, otras: p.otrasAsignaciones };
          if (e.estado === 'Inactivo') egresados.push(x); else { ok.push(x); cuenta[e.empresa] = (cuenta[e.empresa] || 0) + 1; }
        });
        var empresas = opciones.empresas || Object.keys(cuenta).filter(function (k) { return cuenta[k] >= Math.max(3, ok.length * 0.1); });
        var faltan = [], esperados = [];
        empleados.forEach(function (e) {
          if (e.estado === 'Inactivo' || e.fueraNomina || usados[e.clave] || empresas.indexOf(e.empresa) === -1) return;
          var motivo = opciones.excluirFaltantes ? opciones.excluirFaltantes(e) : '';
          (motivo ? esperados : faltan).push({ clave: e.clave, nombre: e.nombre, empresa: e.empresa, motivo: motivo || '' });
        });
        // nombres del reporte que no se encontraron: ¿será alguno de los que faltan? (2 palabras iguales o más)
        noEnCac.forEach(function (n) {
          var rp = palabras(n.nombre), mejor = null, ms = 1;
          faltan.concat(esperados).forEach(function (f) { var c = palabras(f.nombre).filter(function (w) { return rp.indexOf(w) !== -1; }).length; if (c > ms) { ms = c; mejor = f; } });
          if (mejor) n.posible = { clave: mejor.clave, nombre: mejor.nombre };
        });
        var otraEmpresa = ok.filter(function (x) { return empresas.indexOf(x.empresa) === -1; });
        return { empresas: empresas, ok: ok, egresados: egresados, noEnCac: noEnCac, faltan: faltan, esperados: esperados, otraEmpresa: otraEmpresa };
      }
    
      var api = { palabras: palabras, clave: clave, distancia: distancia, cruzarNombre: cruzarNombre, leerExcelComisiones: leerExcelComisiones,
        notaExcluye: function (n) { return /pago especial|liquidaci|no pagar|no se paga/i.test(String(n || '').normalize('NFD').replace(/[̀-ͯ]/g, '')); },
        consolidar: consolidar, empleadoDeNombre: empleadoDeNombre, revisarReporte: revisarReporte, leerResumenPago: leerResumenPago, verificar: verificar, r2: r2 };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Comisiones = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Comisiones: ' + (e && e.message)); return undefined; }
})();

// ===== core/perfil.js =====
var Perfil = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Perfil del trabajador: datos que el propio colaborador mantiene al día
       (contacto, contacto de emergencia, carga familiar, datos personales y otros)
       y las campañas de actualización de datos que abre Gestión Humana.
       Funciones puras: las usan el navegador, Apps Script y las pruebas.
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      var LISTAS = {
        estadoCivil: ['Soltero(a)', 'Casado(a)', 'Concubino(a)', 'Divorciado(a)', 'Viudo(a)'],
        estudios: ['Primaria', 'Bachiller', 'Técnico Medio', 'TSU', 'Universitario', 'Postgrado'],
        tallaCamisa: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'],
        parentesco: ['Hijo(a)', 'Cónyuge', 'Concubino(a)', 'Padre', 'Madre', 'Hermano(a)', 'Otro'],
        parentescoEmergencia: ['Cónyuge', 'Padre', 'Madre', 'Hijo(a)', 'Hermano(a)', 'Otro familiar', 'Amigo(a)'],
        estados: ['Amazonas', 'Anzoátegui', 'Apure', 'Aragua', 'Barinas', 'Bolívar', 'Carabobo', 'Cojedes', 'Delta Amacuro', 'Distrito Capital', 'Falcón', 'Guárico',
          'La Guaira', 'Lara', 'Mérida', 'Miranda', 'Monagas', 'Nueva Esparta', 'Portuguesa', 'Sucre', 'Táchira', 'Trujillo', 'Yaracuy', 'Zulia'],
      };
    
      /** Secciones y campos. tipo: texto | telefono | correo | lista | numero | cuenta | fecha. req: obligatorio para dar la sección por completa. */
      var SECCIONES = [
        { id: 'contacto', nombre: 'Contacto', campos: [
          { id: 'telefono', nombre: 'Teléfono celular', tipo: 'telefono', req: true, pregunta: '¿Cuál es tu número de celular?', ayuda: 'El número donde te podemos ubicar.' },
          { id: 'telefono2', nombre: 'Otro teléfono', tipo: 'telefono', pregunta: '¿Tienes otro número de teléfono?', ayuda: 'De tu casa o un segundo celular.' },
          { id: 'correo', nombre: 'Correo personal', tipo: 'correo', req: true, pregunta: '¿Cuál es tu correo personal?' },
          { id: 'estado', nombre: 'Estado', tipo: 'lista', lista: 'estados', req: true, pregunta: '¿En qué estado vives?' },
          { id: 'ciudad', nombre: 'Ciudad o municipio', tipo: 'texto', req: true, pregunta: '¿En qué ciudad o municipio?' },
          { id: 'direccion', nombre: 'Dirección de habitación', tipo: 'texto', largo: 250, req: true, pregunta: '¿Cuál es tu dirección de habitación?', ayuda: 'Urbanización o sector, calle y número de casa o apartamento.' },
        ] },
        { id: 'emergencia', nombre: 'Contacto de emergencia', campos: [
          { id: 'nombre', nombre: 'Nombre y apellido', tipo: 'texto', req: true, pregunta: 'En caso de emergencia, ¿a quién llamamos?', ayuda: 'Nombre y apellido de esa persona.' },
          { id: 'parentesco', nombre: 'Parentesco', tipo: 'lista', lista: 'parentescoEmergencia', req: true, pregunta: '¿Qué es esa persona para ti?' },
          { id: 'telefono', nombre: 'Teléfono', tipo: 'telefono', req: true, pregunta: '¿A qué número la llamamos?' },
        ] },
        { id: 'familia', nombre: 'Carga familiar', lista: true, campos: [
          { id: 'nombre', nombre: 'Nombre y apellido', tipo: 'texto', req: true },
          { id: 'parentesco', nombre: 'Parentesco', tipo: 'lista', lista: 'parentesco', req: true },
          { id: 'fechaNacimiento', nombre: 'Fecha de nacimiento', tipo: 'fecha', req: true },
          { id: 'cedula', nombre: 'Cédula (si tiene)', tipo: 'numero' },
        ] },
        { id: 'personales', nombre: 'Datos personales y otros', campos: [
          { id: 'estadoCivil', nombre: 'Estado civil', tipo: 'lista', lista: 'estadoCivil', req: true, pregunta: '¿Cuál es tu estado civil?' },
          { id: 'estudios', nombre: 'Nivel de estudios', tipo: 'lista', lista: 'estudios', req: true, pregunta: '¿Cuál es tu nivel de estudios?', ayuda: 'El más alto que hayas terminado.' },
          { id: 'profesion', nombre: 'Profesión u oficio', tipo: 'texto', pregunta: '¿Cuál es tu profesión u oficio?' },
          { id: 'camisa', nombre: 'Talla de camisa', tipo: 'lista', lista: 'tallaCamisa', req: true, pregunta: '¿Qué talla de camisa usas?', ayuda: 'Para la dotación de uniformes.' },
          { id: 'pantalon', nombre: 'Talla de pantalón', tipo: 'numero', req: true, pregunta: '¿Qué talla de pantalón usas?', ayuda: 'Por ejemplo: 30, 32, 34.' },
          { id: 'zapatos', nombre: 'Talla de zapatos', tipo: 'numero', req: true, pregunta: '¿Qué talla de zapatos usas?', ayuda: 'Por ejemplo: 38, 40, 42.' },
          { id: 'banco', nombre: 'Banco de su cuenta nómina', tipo: 'texto', pregunta: '¿En qué banco cobras tu nómina?' },
          { id: 'cuenta', nombre: 'Número de cuenta (20 dígitos)', tipo: 'cuenta', pregunta: '¿Cuál es el número de esa cuenta?', ayuda: 'Los 20 dígitos, sin guiones.' },
        ] },
      ];
      var MAX_FAMILIA = 15;
    
      /** Plan sugerido: el perfil en 4 campañas cortas (una sección cada una) que Gestión Humana lanza de una en una. */
      var PLAN_CAMPANAS = [
        { titulo: 'Actualización de datos (1 de 4): tu contacto', secciones: ['contacto'],
          mensaje: 'Queremos tener al día tu teléfono, tu correo y tu dirección para poder comunicarnos contigo.' },
        { titulo: 'Actualización de datos (2 de 4): contacto de emergencia', secciones: ['emergencia'],
          mensaje: 'Si te pasa algo en el trabajo, ¿a quién llamamos?' },
        { titulo: 'Actualización de datos (3 de 4): tu carga familiar', secciones: ['familia'],
          mensaje: 'Cuéntanos quiénes dependen de ti para tomarlos en cuenta en los beneficios y actividades para tu familia.' },
        { titulo: 'Actualización de datos (4 de 4): tallas y datos personales', secciones: ['personales'],
          mensaje: 'Tus tallas para la dotación de uniformes, tu estado civil, tus estudios y tu cuenta nómina. Con esta terminas tu perfil.' },
      ];
    
      function seccion(id) { return SECCIONES.filter(function (s) { return s.id === id; })[0]; }
      function texto(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
    
      /** Limpia y valida un valor. Devuelve { valor, error }. */
      function limpiarCampo(c, v) {
        var t = texto(v);
        if (!t) return { valor: '' };
        if (c.tipo === 'telefono') {
          var d = t.replace(/\D/g, '');
          if (d.length === 12 && d.indexOf('58') === 0) d = '0' + d.slice(2);
          if (d.length === 10 && d[0] !== '0') d = '0' + d;
          if (d.length !== 11) return { valor: t, error: c.nombre + ': escribe 11 dígitos, por ejemplo 04141234567.' };
          return { valor: d.slice(0, 4) + '-' + d.slice(4) };
        }
        if (c.tipo === 'correo') {
          t = t.toLowerCase().replace(/\s/g, '');
          return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(t) ? { valor: t } : { valor: t, error: c.nombre + ': no parece un correo válido.' };
        }
        if (c.tipo === 'lista') return LISTAS[c.lista].indexOf(t) !== -1 ? { valor: t } : { valor: '', error: c.nombre + ': elige una opción de la lista.' };
        if (c.tipo === 'numero') return /^[\d.,\s-]{1,15}$/.test(t) ? { valor: t.replace(/[\s.]/g, '') } : { valor: t, error: c.nombre + ': escribe solo números.' };
        if (c.tipo === 'cuenta') { var n = t.replace(/\D/g, ''); return n.length === 20 ? { valor: n } : { valor: t, error: c.nombre + ': debe tener 20 dígitos.' }; }
        if (c.tipo === 'fecha') return /^\d{4}-\d{2}-\d{2}$/.test(t) ? { valor: t } : { valor: t, error: c.nombre + ': fecha no válida.' };
        return { valor: t.slice(0, c.largo || 120) };
      }
    
      /** Limpia los datos que envía el trabajador. Devuelve { datos, errores }. Solo se toman las secciones enviadas. */
      function normalizar(entrada) {
        var datos = {}, errores = [];
        SECCIONES.forEach(function (s) {
          if (!entrada || entrada[s.id] === undefined) return;
          if (s.lista) {
            var filas = Array.isArray(entrada[s.id]) ? entrada[s.id] : [];
            if (filas.length > MAX_FAMILIA) errores.push('Puedes registrar hasta ' + MAX_FAMILIA + ' familiares.');
            datos[s.id] = filas.slice(0, MAX_FAMILIA).map(function (f, i) {
              var o = {};
              s.campos.forEach(function (c) { var r = limpiarCampo(c, f && f[c.id]); o[c.id] = r.valor; if (r.error) errores.push('Familiar ' + (i + 1) + ' · ' + r.error); });
              return o;
            }).filter(function (o) { return s.campos.some(function (c) { return o[c.id]; }); });
            datos[s.id].forEach(function (o, i) { s.campos.forEach(function (c) { if (c.req && !o[c.id]) errores.push('Familiar ' + (i + 1) + ': falta ' + c.nombre.toLowerCase() + '.'); }); });
            return;
          }
          var o = {};
          s.campos.forEach(function (c) { var r = limpiarCampo(c, entrada[s.id] && entrada[s.id][c.id]); o[c.id] = r.valor; if (r.error) errores.push(r.error); });
          datos[s.id] = o;
        });
        if (entrada && entrada.sinFamilia !== undefined) datos.sinFamilia = !!entrada.sinFamilia;
        return { datos: datos, errores: errores };
      }
    
      /** ¿La sección está completa? (la carga familiar cuenta si hay familiares o si marcó «no tengo carga familiar»). */
      function seccionCompleta(datos, id) {
        var s = seccion(id), d = datos && datos[id];
        if (!s) return true;
        if (s.lista) return !!(datos && (datos.sinFamilia || (d && d.length)));
        return !!d && s.campos.every(function (c) { return !c.req || d[c.id]; });
      }
      function faltantes(datos, secciones) { return (secciones || SECCIONES.map(function (s) { return s.id; })).filter(function (id) { return !seccionCompleta(datos, id); }); }
    
      function aTexto(s, v) {
        if (s.lista) return (v || []).map(function (f) { return [f.nombre, f.parentesco, f.fechaNacimiento].filter(Boolean).join(' · '); }).join(' | ');
        return v || '';
      }
      /** Cambios entre el perfil anterior y el nuevo: [{ seccion, campo, nombre, antes, despues }]. */
      function diferencias(antes, despues) {
        var out = [];
        SECCIONES.forEach(function (s) {
          if (!despues || despues[s.id] === undefined) return;
          if (s.lista) {
            var a = aTexto(s, antes && antes[s.id]), b = aTexto(s, despues[s.id]);
            if (a !== b) out.push({ seccion: s.id, campo: s.id, nombre: s.nombre, antes: a, despues: b });
            return;
          }
          s.campos.forEach(function (c) {
            var a = (antes && antes[s.id] && antes[s.id][c.id]) || '', b = despues[s.id][c.id] || '';
            if (a !== b) out.push({ seccion: s.id, campo: c.id, nombre: s.nombre + ' · ' + c.nombre, antes: a, despues: b });
          });
        });
        return out;
      }
    
      /** ¿Esta campaña le toca a esta persona? alcance: { tipo: 'todos'|'empresas'|'personas', empresas: [], claves: [] } */
      function enAlcance(campana, persona) {
        var a = campana.alcance || { tipo: 'todos' };
        if (a.tipo === 'empresas') return (a.empresas || []).indexOf(persona.empresa) !== -1;
        if (a.tipo === 'personas') return (a.claves || []).indexOf(persona.clave) !== -1;
        return true;
      }
      /** Una persona completó la campaña si la confirmó y las secciones pedidas están completas. */
      function completo(campana, perfil) {
        return !!(perfil && perfil.confirmadas && perfil.confirmadas[campana.id]) && !faltantes(perfil.datos, campana.secciones).length;
      }
    
      var api = { LISTAS: LISTAS, SECCIONES: SECCIONES, PLAN_CAMPANAS: PLAN_CAMPANAS, MAX_FAMILIA: MAX_FAMILIA, seccion: seccion, limpiarCampo: limpiarCampo, normalizar: normalizar,
        seccionCompleta: seccionCompleta, faltantes: faltantes, diferencias: diferencias, enAlcance: enAlcance, completo: completo };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Perfil = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Perfil: ' + (e && e.message)); return undefined; }
})();

// ===== core/ari.js =====
var Ari = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Planilla AR-I (ISLR sobre sueldos y salarios): mismo cálculo que el formato del SENIAT
       que usa Gestión Humana («Planilla de ARI»), casilla por casilla.
       Funciones puras: las usan el navegador, Apps Script y las pruebas.
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      var UT_DEFECTO = 43;                 // valor de la unidad tributaria (Bs.) del Excel de Gestión Humana
      var DESGRAVAMEN_UNICO = 774;         // U.T. (art. 61 de la Ley)
      var REBAJA_PERSONAL = 10;            // U.T. (art. 63)
      var REBAJA_CARGA = 10;               // U.T. por cada carga familiar
      var UMBRAL = 1000;                   // U.T.: por debajo no hay retención obligatoria
      // Tarifa N.º 1: [hasta U.T., tasa, sustraendo U.T.]
      var TARIFA = [[1000, 0.06, 0], [1500, 0.09, 30], [2000, 0.12, 75], [2500, 0.16, 155], [3000, 0.20, 255], [4000, 0.24, 375], [6000, 0.29, 575], [Infinity, 0.34, 875]];
      var DESGRAVAMENES = [
        { id: 'educacion', nombre: 'Institutos docentes por la educación del contribuyente y descendientes no mayores de 25 años' },
        { id: 'hcm', nombre: 'Primas de seguros de hospitalización, cirugía y maternidad' },
        { id: 'medicos', nombre: 'Servicios médicos, odontológicos y de hospitalización (incluye carga familiar)' },
        { id: 'vivienda', nombre: 'Intereses para la adquisición de la vivienda principal o lo pagado por alquiler de la vivienda' },
      ];
      var MESES_VARIACION = { 3: 'MARZO', 6: 'JUNIO', 9: 'SEPT.', 12: 'DIC.' };
    
      function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
      function r2(v) { return Math.round((n(v) + Number.EPSILON) * 100) / 100; }
    
      /** Impuesto (U.T.) de la tarifa N.º 1 para un enriquecimiento F (U.T.), igual que la fórmula de la casilla G del Excel. */
      function impuestoTarifa(f) {
        for (var i = 0; i < TARIFA.length; i++) if (f <= TARIFA[i][0]) return f * TARIFA[i][1] - TARIFA[i][2];
        return 0;
      }
    
      /**
       * datos: { ut, remuneraciones: [a, b, c, d] (Bs.; a = esta empresa), desgravamenes: { educacion, hcm, medicos, vivienda } (Bs.),
       *          cargas (cantidad), retenidoDeMas (Bs., años anteriores), variacion: { retenido, percibido } (Bs., hasta la fecha) }
       * Devuelve todas las casillas: A (Bs.), B (U.T.), C (Bs.), D, E, F, G, H (U.T.), I (U.T.), J y K (%).
       */
      function calcular(datos) {
        var d = datos || {}, ut = n(d.ut) > 0 ? n(d.ut) : UT_DEFECTO;
        var rem = [0, 1, 2, 3].map(function (i) { return Math.max(0, n((d.remuneraciones || [])[i])); });
        var A = rem[0] + rem[1] + rem[2] + rem[3];
        var B = A / ut;
        var des = {}; DESGRAVAMENES.forEach(function (x) { des[x.id] = Math.max(0, n((d.desgravamenes || {})[x.id])); });
        var C = des.educacion + des.hcm + des.medicos + des.vivienda;
        var D = C / ut;
        var E = C > 0 ? 0 : DESGRAVAMEN_UNICO;
        var F = B - (D === 0 ? E : D);
        var G = impuestoTarifa(F);
        var cargas = Math.max(0, Math.floor(n(d.cargas)));
        var h3 = Math.max(0, n(d.retenidoDeMas)) / ut;
        var H = REBAJA_PERSONAL + cargas * REBAJA_CARGA + h3;
        var I = G < H ? 0 : G - H;
        var J = B > 0 ? I / B * 100 : 0;
        var v = d.variacion || null, K = null;
        if (v) {
          var base = rem[0] - n(v.percibido);
          K = base > 0 ? (I * ut - n(v.retenido)) / base * 100 : 0;
          if (K < 0) K = 0;
        }
        return {
          ut: ut, remuneraciones: rem, A: r2(A), B: r2(B), desgravamenes: des, C: r2(C), D: r2(D), E: E, unico: C === 0,
          F: r2(F), G: r2(G), cargas: cargas, rebajas: { personal: REBAJA_PERSONAL, cargas: cargas * REBAJA_CARGA, retenido: r2(h3) }, H: r2(H),
          I: r2(I), J: r2(J), K: K == null ? null : r2(K), sobreUmbral: B > UMBRAL,
        };
      }
    
      /**
       * Estimación de lo que cobrará en el año en esta empresa (casilla a): salario y otras asignaciones del mes × 12,
       * más utilidades (días × salario diario) y bono vacacional (15 días + 1 por año de servicio, hasta 30).
       * El salario diario incluye las otras asignaciones (comisiones), como el salario normal.
       */
      function estimarRemuneracion(p) {
        var sal = Math.max(0, n(p.salarioMensual)), otras = Math.max(0, n(p.otrasPromedio));
        var diario = (sal + otras) / 30, anios = Math.max(0, Math.floor(n(p.aniosServicio)));
        var diasBono = Math.min(30, 15 + Math.max(0, anios - 1)), diasUtil = n(p.diasUtilidades) > 0 ? n(p.diasUtilidades) : 120;
        var partes = { salario: r2(sal * 12), otras: r2(otras * 12), utilidades: r2(diario * diasUtil), bonoVacacional: r2(diario * diasBono) };
        return { partes: partes, diasUtilidades: diasUtil, diasBono: diasBono, total: r2(partes.salario + partes.otras + partes.utilidades + partes.bonoVacacional) };
      }
    
      var api = { UT_DEFECTO: UT_DEFECTO, DESGRAVAMEN_UNICO: DESGRAVAMEN_UNICO, UMBRAL: UMBRAL, TARIFA: TARIFA, DESGRAVAMENES: DESGRAVAMENES, MESES_VARIACION: MESES_VARIACION,
        impuestoTarifa: impuestoTarifa, calcular: calcular, estimarRemuneracion: estimarRemuneracion, r2: r2 };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Ari = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Ari: ' + (e && e.message)); return undefined; }
})();

// ===== core/servicio.js =====
var Servicio = (function () {
  try {
    var module = { exports: {} }, exports = module.exports;
    var require = function (ruta) { return ({ './calculo.js': Calculo, './empleados.js': Empleados, './prestaciones.js': Prestaciones, './exportes.js': Exportes, './constancia.js': Constancia, './vacaciones.js': Vacaciones, './aportes.js': Aportes, './recibos.js': Recibos, './planificacion.js': Planificacion, './omega.js': Omega, './comisiones.js': Comisiones, './perfil.js': Perfil, './ari.js': Ari, './servicio.js': Servicio })[ruta]; };
    /* ==========================================================
       Casos de uso del módulo de prestaciones. No sabe de Sheets:
       recibe un `repo` (hojas en producción, memoria en pruebas) y
       un `ctx` { ahora(), firmar(texto), hash(clave, sal) }.
       Cada función devuelve { ok:true, data } o { ok:false, code, message }.
       ========================================================== */
    (function (raiz) {
      'use strict';
    
      // En Apps Script los archivos se cargan en el orden de la lista; así la dependencia se resuelve al usarla, no al cargar.
      function dependencia(r, n) { return new Proxy({}, { get: function (_, k) { return r[n][k]; } }); }
    
      var isNode = typeof require === 'function' && typeof module !== 'undefined';
      var Calculo = isNode ? require('./calculo.js') : dependencia(raiz, 'Calculo');
      var Empleados = isNode ? require('./empleados.js') : dependencia(raiz, 'Empleados');
      var Prestaciones = isNode ? require('./prestaciones.js') : dependencia(raiz, 'Prestaciones');
      var Exportes = isNode ? require('./exportes.js') : dependencia(raiz, 'Exportes');
      var Constancia = isNode ? require('./constancia.js') : dependencia(raiz, 'Constancia');
      var Vacaciones = isNode ? require('./vacaciones.js') : dependencia(raiz, 'Vacaciones');
      var Aportes = isNode ? require('./aportes.js') : dependencia(raiz, 'Aportes');
      var Recibos = isNode ? require('./recibos.js') : dependencia(raiz, 'Recibos');
      var Planificacion = isNode ? require('./planificacion.js') : dependencia(raiz, 'Planificacion');
      var Omega = isNode ? require('./omega.js') : dependencia(raiz, 'Omega');
      var Comisiones = isNode ? require('./comisiones.js') : dependencia(raiz, 'Comisiones');
      var Perfil = isNode ? require('./perfil.js') : dependencia(raiz, 'Perfil');
      var Ari = isNode ? require('./ari.js') : dependencia(raiz, 'Ari');
    
      var HORAS_SESION = 8;
      var MAX_FALLOS_CEDULA = 5;
      var MAX_FALLOS_GLOBAL = 400;   // freno a quien prueba cédulas al azar; alto para que los errores de tipeo de 150 personas no bloqueen a todos
    
      function ok(data) { return { ok: true, data: data }; }
      function err(code, message) { return { ok: false, code: code, message: message }; }
    
      /* ---------- Sesiones firmadas ---------- */
    
      function crearToken(ctx, clave, rol) {
        var carga = JSON.stringify({ c: clave, r: rol, e: ctx.ahora() + HORAS_SESION * 3600 * 1000 });
        var b = ctx.base64(carga);
        return b + '.' + ctx.firmar(b);
      }
    
      function leerToken(ctx, token, roles) {
        var partes = String(token || '').split('.');
        if (partes.length !== 2 || ctx.firmar(partes[0]) !== partes[1]) return null;
        var s;
        try { s = JSON.parse(ctx.desbase64(partes[0])); } catch (e) { return null; }
        if (!s || s.e < ctx.ahora() || (roles && roles.indexOf(s.r) === -1)) return null;
        return { clave: s.c, rol: s.r };
      }
    
      /* ---------- Acceso ---------- */
    
      /**
       * Primer paso de la entrada: la cédula. Si esa cédula tiene usuario de RRHH/administrador
       * no se entrega sesión: se pide la clave (iniciarSesionAdmin). Si no, entra como trabajador.
       * Acepta con o sin letra, con RIF o sin él, y con o sin ceros a la izquierda.
       */
      /** PIN de 4 números, que no sea de los fáciles (todos iguales o seguidos, como 1234 o 4321). */
      function revisarPin(pin) {
        pin = String(pin == null ? '' : pin);
        if (!/^\d{4}$/.test(pin)) return 'El PIN debe tener exactamente 4 números.';
        var d = pin.split('').map(Number), sube = true, baja = true;
        for (var i = 1; i < 4; i++) { if (d[i] !== d[i - 1] + 1) sube = false; if (d[i] !== d[i - 1] - 1) baja = false; }
        if (/^(\d)\1{3}$/.test(pin) || sube || baja) return 'Ese PIN es muy fácil de adivinar. Elige otro (no uses números iguales ni seguidos).';
        return '';
      }
    
      function sesionTrabajador(repo, ctx, emp) {
        var clave = Empleados.claveCedula(emp);
        repo.log('LOGIN', clave, 'Entrada de trabajador');
        return ok({ token: crearToken(ctx, clave, 'TRABAJADOR'), nombre: emp.nombre, genero: emp.genero || '', empresa: Empleados.empresaFideicomiso(emp), pushId: idPush(ctx, clave) });
      }
    
      /**
       * Entrada del colaborador: cédula y PIN de 4 números. Sin PIN en la petición responde qué falta
       * ({ requierePin, crearPin }). La primera vez crea su PIN (crearPin); si lo olvida, RRHH lo restablece.
       */
      function iniciarSesion(repo, ctx, cedulaTexto, pinTexto) {
        var digitos = Empleados.numeroDeCedulaTexto(cedulaTexto);
        if (!digitos) return err('CEDULA', 'Escribe tu cédula, solo números.');
        if (repo.fallos('global') >= MAX_FALLOS_GLOBAL || repo.fallos(digitos) >= MAX_FALLOS_CEDULA) {
          return err('BLOQUEADO', 'Demasiados intentos. Espera unos minutos e intenta de nuevo.');
        }
        if (repo.usuario(digitos)) return ok({ requiereClave: true });
        var emp = repo.empleadoPorClave('V' + digitos) || repo.empleadoPorClave('E' + digitos);
        if (!emp || emp.estado === 'Inactivo') {
          repo.registrarFallo(digitos); repo.registrarFallo('global');
          return err('NO_ENCONTRADO', 'No encontramos esa cédula. Revisa el número o consulta con Recursos Humanos.');
        }
        if (repo.pinDe) {
          var reg = repo.pinDe(Empleados.claveCedula(emp));
          if (!reg) return ok({ requierePin: true, crearPin: true });
          if (pinTexto == null || pinTexto === '') return ok({ requierePin: true, crearPin: false });
          if (ctx.hash(String(pinTexto), reg.sal) !== reg.hash) {
            repo.registrarFallo(digitos); repo.registrarFallo('global');
            var quedan = MAX_FALLOS_CEDULA - repo.fallos(digitos);
            return err('PIN', quedan > 0 ? 'PIN incorrecto. Te queda' + (quedan === 1 ? '' : 'n') + ' ' + quedan + ' intento' + (quedan === 1 ? '' : 's') + '.'
              : 'PIN incorrecto. Por seguridad, espera unos minutos para intentarlo de nuevo.');
          }
        }
        return sesionTrabajador(repo, ctx, emp);
      }
    
      /** Primera entrada: el colaborador crea su PIN (dos veces) y entra. Si ya tiene uno, debe usarlo o pedir que lo restablezcan. */
      function crearPin(repo, ctx, cedulaTexto, pin, confirmacion) {
        var digitos = Empleados.numeroDeCedulaTexto(cedulaTexto);
        if (!digitos) return err('CEDULA', 'Escribe tu cédula, solo números.');
        if (repo.fallos('global') >= MAX_FALLOS_GLOBAL || repo.fallos(digitos) >= MAX_FALLOS_CEDULA) {
          return err('BLOQUEADO', 'Demasiados intentos. Espera unos minutos e intenta de nuevo.');
        }
        var emp = repo.empleadoPorClave('V' + digitos) || repo.empleadoPorClave('E' + digitos);
        if (!emp || emp.estado === 'Inactivo' || repo.usuario(digitos)) return err('NO_ENCONTRADO', 'No encontramos esa cédula. Revisa el número o consulta con Recursos Humanos.');
        var clave = Empleados.claveCedula(emp);
        if (repo.pinDe(clave)) return err('YA_TIENE', 'Ya creaste tu PIN: escríbelo para entrar. Si lo olvidaste, Gestión Humana lo restablece el primer día hábil de cada mes, sin excepción.');
        var problema = revisarPin(pin);
        if (problema) return err('VALIDACION', problema);
        if (String(pin) !== String(confirmacion)) return err('VALIDACION', 'Los dos PIN no coinciden. Escríbelos de nuevo.');
        var sal = ctx.firmar('pin:' + clave + ':' + ctx.ahora()).slice(0, 16);
        repo.guardarPin(clave, { sal: sal, hash: ctx.hash(String(pin), sal), creado: ctx.ahora() });
        repo.log('PIN_CREADO', clave, '');
        return sesionTrabajador(repo, ctx, emp);
      }
    
      /** RRHH borra el PIN de un colaborador (lo olvidó): al entrar de nuevo creará uno nuevo. */
      function restablecerPin(repo, ctx, token, clave) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var emp = repo.empleadoPorClave(String(clave || ''));
        if (!emp) return err('NO_ENCONTRADO', 'No encontramos ese empleado.');
        repo.borrarPin(Empleados.claveCedula(emp));
        repo.log('PIN_RESTABLECIDO', s.clave, Empleados.claveCedula(emp));
        return ok({ clave: Empleados.claveCedula(emp) });
      }
    
      /**
       * RRHH / administrador: cédula y clave (huella con sal en USUARIOS). Si además es empleado activo
       * recibe un segundo token de trabajador para ver su propio estado de cuenta.
       */
      function iniciarSesionAdmin(repo, ctx, cedulaTexto, claveTexto) {
        var digitos = Empleados.numeroDeCedulaTexto(cedulaTexto);
        if (!digitos) return err('CEDULA', 'Escribe tu cédula, solo números.');
        if (repo.fallos('admin:' + digitos) >= MAX_FALLOS_CEDULA) return err('BLOQUEADO', 'Demasiados intentos. Espera unos minutos.');
        var u = repo.usuario(digitos);
        if (u && !u.hash) return err('SIN_CLAVE', 'Tu usuario aún no tiene clave. Pídele a un administrador que la cree desde la hoja de Google (menú RRHH).');
        if (!u || ctx.hash(String(claveTexto || ''), u.sal) !== u.hash) {
          repo.registrarFallo('admin:' + digitos);
          return err('CREDENCIALES', 'Clave incorrecta.');
        }
        var emp = repo.empleadoPorClave('V' + digitos) || repo.empleadoPorClave('E' + digitos);
        repo.log('LOGIN_ADMIN', digitos, 'Entrada ' + u.rol);
        var data = { token: crearToken(ctx, digitos, u.rol), rol: u.rol, nombre: emp ? emp.nombre : '', genero: emp ? emp.genero || '' : '', pushId: idPush(ctx, digitos) };
        if (emp && emp.estado !== 'Inactivo') data.tokenTrabajador = crearToken(ctx, Empleados.claveCedula(emp), 'TRABAJADOR');
        if (!emp) data.nombre = u.nombre || '';
        var mias = ['V' + digitos, 'E' + digitos];
        data.esJefe = repo.todosEmpleados().some(function (e) { return mias.indexOf(e.jefe) !== -1 && e.estado !== 'Inactivo'; });
        return ok(data);
      }
    
      /* ---------- Trabajador ---------- */
    
      function miEstadoDeCuenta(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var p = repo.parametros();
        var resumen = Prestaciones.resumenTrabajador(repo.aportesDe(s.clave), repo.anticiposDe(s.clave), parametrosPrestaciones(p));
        return ok({ resumen: resumen, anticipos: repo.anticiposDe(s.clave).map(vistaAnticipo) });
      }
    
      function solicitarAnticipo(repo, ctx, token, datos) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var emp = repo.empleadoPorClave(s.clave), p = repo.parametros();
        var sol = { monto: Calculo.redondear2(Number(datos && datos.monto)), motivo: datos && datos.motivo, detalle: datos && datos.detalle, acepta: datos && datos.acepta === true };
        var previas = repo.anticiposDe(s.clave), ap = Prestaciones.aperturas(repo.aperturasAnticipo(), hoyCaracas(ctx));
        var v;
        if (String(p.anticipoValidarDisponible || '').toUpperCase() === 'SI') {   // cuando el sistema tenga los aportes acreditados
          v = Prestaciones.validarSolicitudAnticipo(sol, Prestaciones.resumenTrabajador(repo.aportesDe(s.clave), previas, parametrosPrestaciones(p)), emp, parametrosPrestaciones(p));
        } else {                                                                  // hoy: el colaborador ve su disponible en el banco
          v = Prestaciones.validarSolicitudBanco(sol, { empleado: emp, previas: previas, activa: ap.activa, proxima: ap.proxima, parametros: parametrosPrestaciones(p) });
        }
        if (!v.ok) return err('VALIDACION', v.errores.join(' '));
        var a = {
          id: repo.nuevoId(), clave: s.clave, monto: sol.monto, motivo: sol.motivo, detalle: String(sol.detalle || '').trim(),
          estado: 'PENDIENTE', creada: ctx.ahora(), decididaPor: '', motivoRechazo: '', ventana: ap.activa ? ap.activa.clave : '', acepto: ctx.ahora(),
        };
        repo.guardarAnticipo(a);
        repo.log('ANTICIPO_SOLICITADO', s.clave, a.id + ' · ' + a.monto);
        return ok(vistaAnticipo(a));
      }
    
      function vistaApertura(c, hoy) {
        return c ? { id: c.id, clave: c.clave, etiqueta: Prestaciones.etiquetaVentana(c.clave), inicio: c.inicio, fin: c.fin, estado: Prestaciones.estadoApertura(c, hoy) } : null;
      }
    
      /** Lo que ve el colaborador en Fideicomiso: la apertura vigente o la próxima, si puede solicitar y sus solicitudes. */
      function datosAnticipo(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var hoy = hoyCaracas(ctx), ap = Prestaciones.aperturas(repo.aperturasAnticipo(), hoy), anticipos = repo.anticiposDe(s.clave);
        var actual = ap.activa ? anticipos.filter(function (a) { return a.ventana === ap.activa.clave && a.estado !== 'CANCELADA'; })[0] : null;
        return ok({
          activa: vistaApertura(ap.activa, hoy), proxima: vistaApertura(ap.proxima, hoy), motivos: Prestaciones.PARAMETROS.motivos,
          puedeSolicitar: !!ap.activa && !actual, actual: actual ? vistaAnticipo(actual) : null,
          anticipos: anticipos.sort(function (a, b) { return b.creada - a.creada; }).map(vistaAnticipo),
        });
      }
    
      /** RRHH: aperturas de solicitudes con cuántas solicitudes recibió cada una. */
      function listarAperturas(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var hoy = hoyCaracas(ctx), conteo = {};
        repo.todosAnticipos().forEach(function (a) { if (a.estado !== 'CANCELADA') conteo[a.ventana] = (conteo[a.ventana] || 0) + 1; });
        return ok(repo.aperturasAnticipo().sort(function (a, b) { return a.inicio < b.inicio ? 1 : -1; })
          .map(function (c) { return Object.assign(vistaApertura(c, hoy), { solicitudes: conteo[c.clave] || 0 }); }));
      }
    
      /** RRHH abre (o corrige) una apertura: trimestre, fecha de inicio y fecha final. */
      function guardarApertura(repo, ctx, token, datos) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var lista = repo.aperturasAnticipo();
        var c = { id: datos && datos.id || repo.nuevoIdApertura(), clave: String(datos && datos.clave || ''), inicio: String(datos && datos.inicio || ''), fin: String(datos && datos.fin || '') };
        var previa = lista.filter(function (x) { return x.id === c.id; })[0];
        if (previa && previa.clave !== c.clave && repo.todosAnticipos().some(function (a) { return a.ventana === previa.clave && a.estado !== 'CANCELADA'; })) {
          return err('VALIDACION', 'Esta apertura ya tiene solicitudes: puedes cambiar sus fechas, pero no el trimestre.');
        }
        var v = Prestaciones.validarApertura(c, lista);
        if (!v.ok) return err('VALIDACION', v.errores.join(' '));
        repo.guardarAperturaAnticipo(Object.assign(previa || {}, c, { por: s.clave, actualizada: ctx.ahora() }));
        repo.log('ANTICIPO_APERTURA', s.clave, c.clave + ' · ' + c.inicio + ' a ' + c.fin);
        if (!previa) {
          var yaAbierta = c.inicio <= hoyCaracas(ctx);
          notificar(repo, ctx, '*', { tipo: 'ANTICIPO_APERTURA', ruta: 'fideicomiso',
            titulo: yaAbierta ? 'Ya puedes solicitar tu anticipo de fideicomiso' : 'Se abrirá la solicitud de anticipos de fideicomiso',
            texto: 'Del ' + fechaCorta(c.inicio) + ' al ' + fechaCorta(c.fin) + ' (' + Prestaciones.etiquetaVentana(c.clave) + ').' });
        }
        return ok(vistaApertura(c, hoyCaracas(ctx)));
      }
    
      function eliminarApertura(repo, ctx, token, id) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var c = repo.aperturasAnticipo().filter(function (x) { return x.id === id; })[0];
        if (!c) return err('NO_ENCONTRADO', 'No encontramos esa apertura.');
        if (repo.todosAnticipos().some(function (a) { return a.ventana === c.clave && a.estado !== 'CANCELADA'; })) {
          return err('VALIDACION', 'No se puede eliminar: ya tiene solicitudes. Si quieres cerrarla antes, cambia su fecha final.');
        }
        repo.eliminarAperturaAnticipo(id);
        repo.log('ANTICIPO_APERTURA_ELIMINADA', s.clave, c.clave);
        return ok({ id: id });
      }
    
      /** RRHH: el banco rechazó el anticipo (por ejemplo, el monto superaba el disponible). */
      function rechazarAnticipoBanco(repo, ctx, token, id, motivo) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var a = repo.anticipoPorId(id);
        if (!a) return err('NO_ENCONTRADO', 'No encontramos esa solicitud.');
        if (a.estado !== 'EN_ARCHIVO') return err('TRANSICION', 'Solo se marca así una solicitud enviada al banco.');
        var r = cambiarEstado(repo, ctx, a, 'RECHAZADA', s.clave, { motivoRechazo: String(motivo || '').trim() || 'Rechazada por el banco: el monto supera el disponible.' });
        if (r.ok) notificar(repo, ctx, [a.clave], { tipo: 'ANTICIPO_RECHAZADO', ruta: 'fideicomiso', titulo: 'El banco rechazó tu solicitud de anticipo', texto: a.motivoRechazo });
        return r;
      }
    
      function cancelarAnticipo(repo, ctx, token, id) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var a = repo.anticipoPorId(id);
        if (!a || a.clave !== s.clave) return err('NO_ENCONTRADO', 'No encontramos esa solicitud.');
        return cambiarEstado(repo, ctx, a, 'CANCELADA', s.clave, {});
      }
    
      /* ---------- RRHH ---------- */
    
      function bandejaAnticipos(repo, ctx, token, estado) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        return ok(repo.anticiposPorEstado(estado || 'PENDIENTE').map(function (a) {
          var e = repo.empleadoPorClave(a.clave) || {};
          return Object.assign(vistaAnticipo(a), { clave: a.clave, nombre: e.nombre || '', empresa: e.nombre ? Empleados.empresaFideicomiso(e) : '' });
        }));
      }
    
      function decidirAnticipo(repo, ctx, token, id, aprobar, motivoRechazo) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var a = repo.anticipoPorId(id);
        if (!a) return err('NO_ENCONTRADO', 'No encontramos esa solicitud.');
        if (!aprobar && !String(motivoRechazo || '').trim()) return err('VALIDACION', 'Indica el motivo del rechazo.');
        return cambiarEstado(repo, ctx, a, aprobar ? 'APROBADA' : 'RECHAZADA', s.clave, { motivoRechazo: aprobar ? '' : String(motivoRechazo).trim() });
      }
    
      /**
       * Genera el archivo de anticipos de una empresa con las solicitudes RECIBIDAS (PENDIENTE; también las
       * APROBADAS de antes) y las pasa a EN_ARCHIVO. RRHH no aprueba: el banco es quien acepta o rechaza.
       * Mismo diseño que NOMINA APORTES con TIPO T = 5.
       */
      function generarArchivoAnticipos(repo, ctx, token, empresa, repetir) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var cfg = repo.empresaConfig(empresa);
        if (!cfg) return err('VALIDACION', 'Empresa desconocida.');
        // repetir: vuelve a generar el archivo de las que ya están «Enviada al banco», sin cambiar nada
        var pendientes = (repetir ? repo.anticiposPorEstado('EN_ARCHIVO') : repo.anticiposPorEstado('PENDIENTE').concat(repo.anticiposPorEstado('APROBADA'))).filter(function (a) {
          var e = repo.empleadoPorClave(a.clave);
          return e && Empleados.empresaFideicomiso(e) === empresa;
        });
        if (!pendientes.length) return err('VACIO', repetir ? 'No hay anticipos de ' + empresa + ' enviados al banco.' : 'No hay solicitudes de anticipo recibidas para ' + empresa + '.');
        var items = pendientes.map(function (a) {
          var e = repo.empleadoPorClave(a.clave);
          return { cedulaLetra: e.cedulaLetra, cedulaNumero: e.cedulaNumero, nombre: e.nombre, monto: a.monto };
        });
        var filas = Exportes.filasNomina(items, { fideicomiso: cfg.fideicomiso, tipoT: cfg.tipoTAnticipo, forma: cfg.forma });
        if (!repetir) pendientes.forEach(function (a) { cambiarEstado(repo, ctx, a, 'EN_ARCHIVO', s.clave, {}); });
        repo.log(repetir ? 'ARCHIVO_ANTICIPOS_COPIA' : 'ARCHIVO_ANTICIPOS', s.clave, empresa + ' · ' + pendientes.length + ' anticipos');
        return ok({ filas: filas, csv: Exportes.aCsv(filas, { decimales: { 5: 2 } }), cantidad: pendientes.length });
      }
    
      function marcarAnticiposPagados(repo, ctx, token, ids) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var cambiados = 0;
        for (var i = 0; i < ids.length; i++) {
          var a = repo.anticipoPorId(ids[i]);
          if (a && Prestaciones.puedePasar(Prestaciones.SIGUIENTE_SOLICITUD, a.estado, 'PAGADA')) {
            cambiarEstado(repo, ctx, a, 'PAGADA', s.clave, {}); cambiados++;
            notificar(repo, ctx, [a.clave], { tipo: 'ANTICIPO_PAGADO', ruta: 'fideicomiso', titulo: 'Tu anticipo de fideicomiso fue pagado', texto: 'Revisa tu cuenta del fideicomiso en el banco.' });
          }
        }
        return ok({ cambiados: cambiados });
      }
    
      /** Cierre del trimestre: CERRADO → ACREDITADO (el trabajador lo ve desde ahí). */
      function cambiarEstadoCierre(repo, ctx, token, anio, trimestre, empresa, nuevo) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var c = repo.cierre(anio, trimestre, empresa);
        if (!c) return err('NO_ENCONTRADO', 'Ese trimestre no tiene aporte cerrado.');
        if (!Prestaciones.puedePasar(Prestaciones.SIGUIENTE_CIERRE, c.estado, nuevo)) {
          return err('TRANSICION', 'No se puede pasar de ' + c.estado + ' a ' + nuevo + '.');
        }
        c.estado = nuevo; c.actualizado = ctx.ahora(); c.por = s.clave;
        repo.guardarCierre(c);
        repo.log('CIERRE_' + nuevo, s.clave, anio + ' T' + trimestre + ' ' + empresa);
        return ok(c);
      }
    
      /* ---------- Fideicomiso · Aportes trimestrales ---------- */
    
      function periodoValido(d) {
        var anio = Number(d && d.anio), trimestre = Number(d && d.trimestre), empresa = d && d.empresa;
        if (!(anio >= 2000 && anio <= 2100) || [1, 2, 3, 4].indexOf(trimestre) === -1 || ['PCA', 'AIV'].indexOf(empresa) === -1) return null;
        return { anio: anio, trimestre: trimestre, empresa: empresa };
      }
    
      function parametrosCalculo(p) {
        var r = {};
        if (Number(p.anioBase) > 0) r.anioBase = Number(p.anioBase);
        if (Number(p.diasMinimosMes) > 0) r.diasMinimosMes = Number(p.diasMinimosMes);
        if (Number(p.diasUtilidades) > 0) r.diasUtilidades = Number(p.diasUtilidades);
        return r;
      }
    
      /** Claves del aporte cerrado del trimestre anterior (o null si no hay: primer aporte en el sistema). */
      function anteriorDe(repo, per) {
        var ant = Aportes.trimestreAnterior(per.anio, per.trimestre);
        var c = repo.cierre(ant.anio, ant.trimestre, per.empresa);
        if (!c || ['CERRADO', 'ACREDITADO'].indexOf(c.estado) === -1) return null;
        return repo.aportesPeriodo(ant.anio, ant.trimestre, per.empresa).map(function (a) { return a.clave; });
      }
    
      function calcularVistaAporte(repo, per, datos) {
        var filas = (datos.filas || []).map(function (f) { return { nombre: String(f.nombre || '').trim(), monto: Number(f.monto), clave: f.clave || '' }; })
          .filter(function (f) { return f.nombre || f.clave; });
        return Aportes.prepararAporte({
          anio: per.anio, trimestre: per.trimestre, empresa: per.empresa, filas: filas, forzados: datos.forzados || {},
          empleados: repo.todosEmpleados(), anterior: anteriorDe(repo, per), parametros: parametrosCalculo(repo.parametros()),
        });
      }
    
      /** Estado del aporte de un período: cerrado o no, y sus líneas guardadas. */
      function estadoAporte(repo, ctx, token, datos) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var per = periodoValido(datos);
        if (!per) return err('VALIDACION', 'Elige año, trimestre y empresa.');
        var c = repo.cierre(per.anio, per.trimestre, per.empresa), lineas = repo.aportesPeriodo(per.anio, per.trimestre, per.empresa);
        var total = Calculo.redondear2(lineas.reduce(function (t, l) { return t + Number(l.total); }, 0));
        return ok({ estado: c ? c.estado : '', actualizado: c ? c.actualizado || 0 : 0, lineas: lineas, totales: { personas: lineas.length, total: total,
          nuevos: lineas.filter(function (l) { return l.nuevo; }).length }, primeraCarga: !anteriorDe(repo, per) });
      }
    
      /** Vista previa con el Excel (no guarda nada). */
      function prepararAporte(repo, ctx, token, datos) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var per = periodoValido(datos);
        if (!per) return err('VALIDACION', 'Elige año, trimestre y empresa.');
        if (!Array.isArray(datos.filas) || !datos.filas.length) return err('VALIDACION', 'El Excel no trae filas con nombre y monto.');
        return ok(calcularVistaAporte(repo, per, datos));
      }
    
      /**
       * Guarda el aporte y lo marca CERRADO. Se recalcula aquí (no se confía en el navegador).
       * No duplica: si el período ya está CERRADO solo se reemplaza con `reemplazar: true` (reapertura explícita);
       * si está ACREDITADO (el banco ya lo procesó) no se toca.
       */
      function cerrarAporte(repo, ctx, token, datos) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var per = periodoValido(datos);
        if (!per) return err('VALIDACION', 'Elige año, trimestre y empresa.');
        var c = repo.cierre(per.anio, per.trimestre, per.empresa);
        if (c && c.estado === 'ACREDITADO') return err('ACREDITADO', 'Este aporte ya fue acreditado por el banco: no se puede cambiar.');
        if (c && c.estado === 'CERRADO' && datos.reemplazar !== true) return err('YA_CERRADO', 'Este aporte ya está cerrado. Para cambiarlo, reábrelo.');
        var v = calcularVistaAporte(repo, per, datos);
        if (!v.listo) return err('VALIDACION', v.sugeridas.length ? 'Resuelve primero los nombres por confirmar.' : 'No hay líneas para guardar.');
        repo.reemplazarAportes(per.anio, per.trimestre, per.empresa, v.lineas.map(function (l) {
          return { clave: l.clave, nombre: l.nombre, anio: per.anio, trimestre: per.trimestre, empresa: per.empresa, total: l.total, monto: l.monto, meses: l.meses,
            diasAdicionales: l.diasAdicionales, adicionalesForzados: l.adicionalesForzados, nuevo: l.nuevo, salarioDiario: l.salarioDiario,
            alicUtilidades: l.alicUtilidades, alicVacaciones: l.alicVacaciones, diasVacaciones: l.diasVacaciones, diasAntiguedad: l.diasAntiguedad };
        }));
        var cierre = Object.assign(c || {}, { anio: per.anio, trimestre: per.trimestre, empresa: per.empresa, estado: 'CERRADO', por: s.clave, actualizado: ctx.ahora() });
        repo.guardarCierre(cierre);
        repo.log(c ? 'APORTE_REEMPLAZADO' : 'APORTE_CERRADO', s.clave, per.anio + ' T' + per.trimestre + ' ' + per.empresa + ' · ' + v.totales.personas + ' personas · ' + v.totales.total);
        return ok({ estado: 'CERRADO', totales: v.totales, retirados: v.retirados });
      }
    
      /** Archivos para el banco de un aporte cerrado: NOMINA APORTES (todos) o NUEVOS (solo nuevos ingresos). TIPO T = 1. */
      function archivoAporte(repo, ctx, token, datos) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var per = periodoValido(datos);
        if (!per) return err('VALIDACION', 'Elige año, trimestre y empresa.');
        var c = repo.cierre(per.anio, per.trimestre, per.empresa);
        if (!c || ['CERRADO', 'ACREDITADO'].indexOf(c.estado) === -1) return err('VALIDACION', 'Primero cierra el aporte.');
        var cfg = repo.empresaConfig(per.empresa);
        var lineas = repo.aportesPeriodo(per.anio, per.trimestre, per.empresa).filter(function (l) { return datos.tipo !== 'NUEVOS' || l.nuevo; });
        if (!lineas.length) return err('VACIO', datos.tipo === 'NUEVOS' ? 'Este aporte no tiene nuevos ingresos.' : 'El aporte está vacío.');
        var items = lineas.map(function (l) {
          var e = repo.empleadoPorClave(l.clave) || { cedulaLetra: l.clave.charAt(0), cedulaNumero: l.clave.slice(1), nombre: l.nombre };
          return { cedulaLetra: e.cedulaLetra, cedulaNumero: e.cedulaNumero, nombre: e.nombre || l.nombre, monto: Number(l.total) };
        });
        var filas = Exportes.filasNomina(items, { fideicomiso: cfg.fideicomiso, tipoT: cfg.tipoTAporte, forma: cfg.forma });
        return ok({ filas: filas, csv: Exportes.aCsv(filas, { decimales: { 5: 2 } }), cantidad: items.length });
      }
    
      /* ---------- Fideicomiso · Cancelaciones (empleados retirados) ---------- */
    
      function fechaTxt(f) { return f ? ('0' + f.d).slice(-2) + '/' + ('0' + f.m).slice(-2) + '/' + f.y : ''; }
    
      /** Retirados con aportes en el sistema que aún no tienen cancelación registrada. */
      function candidatosCancelacion(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var conCancelacion = {}, aportado = {};
        repo.cancelaciones().forEach(function (c) { if (c.estado !== 'ANULADA') conCancelacion[c.clave] = true; });
        repo.todosAportes().forEach(function (a) { aportado[a.clave] = Calculo.redondear2((aportado[a.clave] || 0) + Number(a.total)); });
        return ok(repo.todosEmpleados().filter(function (e) { var k = Empleados.claveCedula(e); return e.estado === 'Inactivo' && aportado[k] != null && !conCancelacion[k]; })
          .map(function (e) { var k = Empleados.claveCedula(e); return { clave: k, nombre: e.nombre, empresa: Empleados.empresaFideicomiso(e), fechaIngreso: fechaTxt(e.fechaIngreso), totalAportado: aportado[k] }; }));
      }
    
      function listarCancelaciones(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        return ok(repo.cancelaciones().sort(function (a, b) { return b.creada - a.creada; }));
      }
    
      /** RRHH registra la cancelación de un retirado: fecha de egreso y, si lo define, el monto a cancelar. */
      function registrarCancelacion(repo, ctx, token, datos) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var e = repo.empleadoPorClave(datos && datos.clave);
        if (!e) return err('NO_ENCONTRADO', 'No encontramos ese empleado.');
        if (e.estado !== 'Inactivo') return err('VALIDACION', 'Solo se cancela el fideicomiso de empleados retirados (inactivos).');
        if (!Vacaciones.esFecha(datos.fechaEgreso)) return err('VALIDACION', 'Indica la fecha de egreso.');
        var monto = datos.monto === '' || datos.monto == null ? '' : Number(datos.monto);
        if (monto !== '' && !(monto >= 0)) return err('VALIDACION', 'El monto a cancelar no es válido.');
        var k = Empleados.claveCedula(e);
        if (repo.cancelaciones().some(function (c) { return c.clave === k && c.estado !== 'ANULADA'; })) return err('VALIDACION', 'Ese empleado ya tiene una cancelación registrada.');
        var c = { id: repo.nuevoIdCancelacion(), clave: k, nombre: e.nombre, empresa: Empleados.empresaFideicomiso(e), fechaIngreso: fechaTxt(e.fechaIngreso),
          fechaEgreso: Vacaciones.corta(datos.fechaEgreso), monto: monto === '' ? '' : Calculo.redondear2(monto), estado: 'PENDIENTE', creada: ctx.ahora(), por: s.clave, actualizada: ctx.ahora() };
        repo.guardarCancelacion(c);
        repo.log('CANCELACION_REGISTRADA', s.clave, k + ' · egreso ' + c.fechaEgreso);
        return ok(c);
      }
    
      /** Archivo de cancelaciones de una empresa con las PENDIENTES; pasan a EN_ARCHIVO. */
      function archivoCancelaciones(repo, ctx, token, empresa) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var lista = repo.cancelaciones().filter(function (c) { return c.empresa === empresa && c.estado === 'PENDIENTE'; });
        if (!lista.length) return err('VACIO', 'No hay cancelaciones pendientes de ' + empresa + '.');
        var filas = [['Cédula (letra)', 'Cédula (número)', 'Nombre', 'Fecha de ingreso', 'Fecha de egreso', 'Monto a cancelar']].concat(lista.map(function (c) {
          return [c.clave.charAt(0), c.clave.slice(1), c.nombre, c.fechaIngreso, c.fechaEgreso, c.monto === '' ? '' : Number(c.monto)];
        }));
        lista.forEach(function (c) { c.estado = 'EN_ARCHIVO'; c.actualizada = ctx.ahora(); repo.guardarCancelacion(c); });
        repo.log('ARCHIVO_CANCELACIONES', s.clave, empresa + ' · ' + lista.length);
        return ok({ filas: filas, csv: Exportes.aCsv(filas, { decimales: { 5: 2 } }), cantidad: lista.length });
      }
    
      /** Cambia el estado de cancelaciones: PROCESADA (el banco la ejecutó) o ANULADA (si se registró por error). */
      function marcarCancelaciones(repo, ctx, token, ids, estado) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var validas = { PROCESADA: ['EN_ARCHIVO'], ANULADA: ['PENDIENTE'] };
        if (!validas[estado]) return err('VALIDACION', 'Estado no válido.');
        var n = 0;
        repo.cancelaciones().forEach(function (c) {
          if ((ids || []).indexOf(c.id) !== -1 && validas[estado].indexOf(c.estado) !== -1) { c.estado = estado; c.actualizada = ctx.ahora(); repo.guardarCancelacion(c); n++; }
        });
        repo.log('CANCELACION_' + estado, s.clave, n + '');
        return ok({ cambiados: n });
      }
    
      /* ---------- Constancia de trabajo ---------- */
    
      var MAX_CONSTANCIAS_MES = 5;
      var MAX_FALLOS_VERIFICAR = 40;
    
      function firmante(p) {
        return {
          nombre: String(p.firmaNombre || 'Lic. Luis Paul Rojas'),
          cargo: String(p.firmaCargo || 'Gerente de Gestión Humana'),
          telefono: String(p.firmaTelefono || '(0412) 205.11.60.'),
          ciudad: String(p.ciudad || 'Caracas'),
        };
      }
    
      /** Vista de una constancia: datos guardados + estado calculado hoy. */
      function vistaConstancia(c, ahora, p) {
        return {
          id: c.id, nombre: c.nombre, cedula: c.cedula, empresa: c.empresa, empresaNombre: Constancia.NOMBRES_EMPRESA[c.empresa] || c.empresa,
          cargo: c.cargo, organizacion: c.organizacion, fechaIngreso: c.fechaIngreso, salario: c.salario,
          emision: c.emision, vence: c.vence, estado: Constancia.estadoConstancia(c, ahora), destinatario: c.destinatario || '',
          firmante: p ? firmante(p) : undefined,
        };
      }
    
      /**
       * El trabajador pide su constancia: se guarda una copia fija de sus datos de hoy (cargo, ingreso, sueldo),
       * con vigencia de 30 días y un código único para el QR. Sale sola, sin aprobación.
       * Solo una a la vez: mientras tenga una VIGENTE no se genera otra (se vuelve a descargar la misma).
       * Cuando vence, o si RRHH la anula, puede generar una nueva.
       */
      /** Destinatario de la constancia: '' = «A quien pueda interesar»; si no, la institución (texto limpio, hasta 120). */
      function limpiarDestinatario(t) { return String(t == null ? '' : t).replace(/[<>{}\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120); }
      function mismoDestinatario(a, b) { var n = function (x) { return Empleados.normalizarNombre(limpiarDestinatario(x)); }; return n(a) === n(b); }
    
      function emitirConstancia(repo, ctx, token, destinatario) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var emp = repo.empleadoPorClave(s.clave);
        if (!emp || emp.estado === 'Inactivo') return err('VALIDACION', 'No encontramos tus datos activos. Consulta con Recursos Humanos.');
        if (!emp.fechaIngreso) return err('VALIDACION', 'Falta tu fecha de ingreso. Consulta con Recursos Humanos.');
        if (!(emp.salarioMensual > 0)) return err('VALIDACION', 'Falta tu salario en el sistema. Consulta con Recursos Humanos.');
        var p = repo.parametros(), ahora = ctx.ahora();
        var max = Number(p.constanciasMaxPorMes) > 0 ? Number(p.constanciasMaxPorMes) : MAX_CONSTANCIAS_MES;
        var propias = repo.constanciasDe(s.clave);
        var dest = limpiarDestinatario(destinatario);
        if (destinatario != null && String(destinatario).trim() && dest.length < 3) return err('VALIDACION', 'Escribe el nombre de la institución a la que va dirigida.');
        // Una vigente por destinatario: con el mismo destinatario se vuelve a descargar la que ya tiene.
        var vigente = propias.filter(function (c) { return Constancia.estadoConstancia(c, ahora) === 'VIGENTE' && mismoDestinatario(c.destinatario, dest); })[0];
        if (vigente) {
          var hasta = Constancia.fechaCaracas(vigente.vence);
          return err('YA_VIGENTE', 'Ya tienes una constancia vigente ' + (dest ? 'dirigida a ' + vigente.destinatario : '«A quien pueda interesar»') + ' hasta el ' + Constancia.fechaCorta(hasta) +
            '. Puedes descargarla de nuevo; podrás generar una nueva a partir del ' + Constancia.fechaCorta(Constancia.sumarDias(hasta, 1)) + '.');
        }
        var recientes = propias.filter(function (c) { return c.emision > ahora - 30 * 86400000; });
        if (recientes.length >= max) return err('LIMITE', 'Ya generaste ' + max + ' constancias este mes. Si necesitas otra, consulta con Recursos Humanos.');
        var c = {
          id: repo.nuevoIdConstancia(), clave: s.clave, nombre: emp.nombre, cedula: emp.cedulaLetra + '-' + emp.cedulaNumero,
          empresa: Empleados.empresaFideicomiso(emp), cargo: emp.puesto, organizacion: emp.organizacion,
          fechaIngreso: Constancia.fechaCorta(emp.fechaIngreso), salario: Calculo.redondear2(emp.salarioMensual),
          emision: ahora, vence: Constancia.vencimiento(ahora), estado: 'VIGENTE', emitidaPor: s.clave, destinatario: dest,
        };
        repo.guardarConstancia(c);
        repo.log('CONSTANCIA_EMITIDA', s.clave, c.id);
        return ok(vistaConstancia(c, ahora, p));
      }
    
      function misConstancias(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var p = repo.parametros(), ahora = ctx.ahora();
        return ok(repo.constanciasDe(s.clave).sort(function (a, b) { return b.emision - a.emision; })
          .slice(0, 20).map(function (c) { return vistaConstancia(c, ahora, p); }));
      }
    
      /**
       * Público (lo abre el QR): confirma si la constancia existe y está vigente.
       * El código es largo y aleatorio; las consultas con códigos inexistentes se limitan.
       */
      function verificarConstancia(repo, ctx, id) {
        id = String(id || '').trim().toUpperCase();
        if (!/^[A-Z0-9]{10,40}$/.test(id)) return err('NO_ENCONTRADO', 'Código de constancia no válido.');
        if (repo.fallos('verificar') >= MAX_FALLOS_VERIFICAR) return err('BLOQUEADO', 'Demasiadas consultas. Intenta de nuevo en unos minutos.');
        var c = repo.constanciaPorId(id);
        if (!c) { repo.registrarFallo('verificar'); return err('NO_ENCONTRADO', 'No existe ninguna constancia con ese código.'); }
        return ok(vistaConstancia(c, ctx.ahora()));
      }
    
      function listarConstancias(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var ahora = ctx.ahora();
        return ok(repo.todasConstancias().sort(function (a, b) { return b.emision - a.emision; })
          .slice(0, 100).map(function (c) { return vistaConstancia(c, ahora); }));
      }
    
      function anularConstancia(repo, ctx, token, id) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var c = repo.constanciaPorId(String(id || '').toUpperCase());
        if (!c) return err('NO_ENCONTRADO', 'No encontramos esa constancia.');
        c.estado = 'ANULADA';
        repo.guardarConstancia(c);
        repo.log('CONSTANCIA_ANULADA', s.clave, c.id);
        return ok(vistaConstancia(c, ctx.ahora()));
      }
    
      /* ---------- Vacaciones ---------- */
    
      var ESTADOS_VAC = { PENDIENTE_JEFE: ['APROBADA_JEFE', 'RECHAZADA', 'CANCELADA'], APROBADA_JEFE: ['REGISTRADA', 'RECHAZADA'], REGISTRADA: [], RECHAZADA: [], CANCELADA: [] };
    
      /** Jefe activo: empleado activo o usuario de RRHH. → { nombre } o null */
      function jefeActivo(repo, clave) {
        if (!clave) return null;
        var e = repo.empleadoPorClave(clave);
        if (e && e.estado !== 'Inactivo') return { nombre: e.nombre };
        var u = usuariosNoEmpleados(repo).filter(function (x) { return x.clave === clave; })[0];
        return u ? { nombre: u.nombre } : null;
      }
    
      function hoyCaracas(ctx) { return Vacaciones.deObjeto(Constancia.fechaCaracas(ctx.ahora())); }
    
      function reglasVac(p) {
        var r = {};
        if (Number(p.vacAnticipacionMin) > 0) r.anticipacionMin = Number(p.vacAnticipacionMin);
        if (Number(p.vacAnticipacionMax) > 0) r.anticipacionMax = Number(p.vacAnticipacionMax);
        if (p.vacAnticipoMax !== undefined && p.vacAnticipoMax !== '' && !isNaN(Number(p.vacAnticipoMax))) r.anticipoMax = Number(p.vacAnticipoMax);   // 0 = no se permite adelantar
        return Object.assign({}, Vacaciones.REGLAS, r);
      }
    
      /** Períodos, solicitudes y saldo de un empleado. */
      function contextoVac(repo, ctx, emp) {
        var clave = Empleados.claveCedula(emp), hoy = hoyCaracas(ctx);
        var periodos = Vacaciones.periodosDeEmpleado(Vacaciones.deObjeto(emp.fechaIngreso), repo.vacPeriodosDe(clave), hoy);
        var solicitudes = repo.vacSolicitudesDe(clave), saldo = Vacaciones.saldo(periodos, solicitudes);
        saldo.anticipo = Vacaciones.periodoAnticipable(Vacaciones.deObjeto(emp.fechaIngreso), periodos, solicitudes, reglasVac(repo.parametros()));
        return { clave: clave, hoy: hoy, periodos: periodos, solicitudes: solicitudes, saldo: saldo };
      }
    
      /** info: clave → { nombre, empresa } (de nombresPorClave). */
      function vistaVac(s, info) {
        var yo = info && info[s.clave] || {}, jefe = info && info[s.jefe] || {};
        return {
          id: s.id, clave: s.clave, nombre: yo.nombre || '', empresa: yo.empresa || 'PCA', inicio: s.inicio, culminacion: s.culminacion, reintegro: s.reintegro,
          dias: s.dias, condicion: s.condicion, imputacion: s.imputacion, estado: s.estado, creada: s.creada,
          jefe: s.jefe, jefeNombre: jefe.nombre || '', motivoRechazo: s.motivoRechazo || '', nomina: s.nomina || '',
          // constancia de aprobación (solo cuando RRHH la registró)
          registrada: s.registrada || 0, numeroConstancia: s.numeroConstancia || '', pendientesDespues: s.pendientesDespues || null,
          planificada: s.planificada || '',   // 'SI' / 'NO' frente a la planificación aprobada ('' si no tenía)
          anticipados: Vacaciones.diasAnticipados(s),   // días adelantados de un período aún no cumplido
        };
      }
    
      function nombresPorClave(repo) {
        var m = {};
        repo.todosEmpleados().forEach(function (e) { m[Empleados.claveCedula(e)] = { nombre: e.nombre, empresa: Empleados.empresaFideicomiso(e) }; });
        usuariosNoEmpleados(repo).forEach(function (u) { if (!m[u.clave]) m[u.clave] = { nombre: u.nombre, empresa: '' }; });
        return m;
      }
    
      function cambiarVac(repo, ctx, sol, nuevo, actor, extra) {
        if ((ESTADOS_VAC[sol.estado] || []).indexOf(nuevo) === -1) return err('TRANSICION', 'La solicitud ya no está pendiente de esa acción.');
        Object.assign(sol, extra || {}, { estado: nuevo, actualizada: ctx.ahora() });
        repo.guardarVacSolicitud(sol);
        repo.log('VACACIONES_' + nuevo, actor, sol.id);
        return ok(vistaVac(sol, nombresPorClave(repo)));
      }
    
      /** Lo que ve el trabajador: saldo por período, sus solicitudes, feriados y reglas para el formulario. */
      function datosVacaciones(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var emp = repo.empleadoPorClave(s.clave);
        if (!emp) return err('NO_ENCONTRADO', 'No encontramos tus datos.');
        var c = contextoVac(repo, ctx, emp), nombres = nombresPorClave(repo);
        var jefe = jefeActivo(repo, emp.jefe);
        return ok({
          hoy: c.hoy, reglas: reglasVac(repo.parametros()), feriados: repo.feriados(), saldo: c.saldo,
          jefe: jefe ? { clave: emp.jefe, nombre: jefe.nombre } : null,
          sinFechaIngreso: !emp.fechaIngreso,
          solicitudes: c.solicitudes.sort(function (a, b) { return b.creada - a.creada; }).map(function (x) { return vistaVac(x, nombres); }),
        });
      }
    
      function solicitarVacaciones(repo, ctx, token, datos) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var emp = repo.empleadoPorClave(s.clave);
        if (!emp || emp.estado === 'Inactivo') return err('VALIDACION', 'No encontramos tus datos activos.');
        var jefe = jefeActivo(repo, emp.jefe);
        var c = contextoVac(repo, ctx, emp), feriados = repo.feriados();
        var v = Vacaciones.validarSolicitud({ inicio: datos && datos.inicio, dias: Number(datos && datos.dias) }, {
          hoy: c.hoy, feriados: feriados, saldo: c.saldo, solicitudes: c.solicitudes,
          tieneJefe: !!jefe, reglas: reglasVac(repo.parametros()),
        });
        if (!v.ok) return err('VALIDACION', v.errores.join(' '));
        if (v.calculo.anticipados && !(datos && datos.aceptaAnticipo)) return err('VALIDACION', 'Confirma que aceptas adelantar ' + v.calculo.anticipados + ' días del período ' + v.calculo.anticipo.periodo + '.');
        var planVigente = planAprobadoDe(repo, c.clave, datos.inicio);
        var sol = {
          planificada: planVigente ? (Planificacion.enPlan({ inicio: datos.inicio, culminacion: v.calculo.culminacion }, planVigente.bloques, feriados) ? 'SI' : 'NO') : '',
          id: repo.nuevoIdVac(), clave: c.clave, inicio: datos.inicio, culminacion: v.calculo.culminacion, reintegro: v.calculo.reintegro,
          dias: Number(datos.dias), condicion: v.calculo.condicion, imputacion: v.calculo.imputacion, estado: 'PENDIENTE_JEFE',
          jefe: emp.jefe, creada: ctx.ahora(), actualizada: ctx.ahora(), decididaJefePor: '', registradaPor: '', nomina: '', motivoRechazo: '',
        };
        repo.guardarVacSolicitud(sol);
        repo.log('VACACIONES_SOLICITADA', c.clave, sol.id + ' · ' + sol.dias + ' días desde ' + sol.inicio);
        notificar(repo, ctx, [emp.jefe], { tipo: 'VACACIONES_POR_APROBAR', ruta: 'equipo', titulo: 'Nueva solicitud de vacaciones por aprobar',
          texto: emp.nombre + ' pide ' + sol.dias + ' día' + (sol.dias === 1 ? '' : 's') + ' desde el ' + fechaCorta(sol.inicio)
            + (v.calculo.anticipados ? ' (' + v.calculo.anticipados + ' anticipados del período ' + v.calculo.anticipo.periodo + ')' : '') + '.' });
        return ok(vistaVac(sol, nombresPorClave(repo)));
      }
    
      function cancelarVacaciones(repo, ctx, token, id) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var sol = repo.vacSolicitudPorId(id);
        if (!sol || sol.clave !== s.clave) return err('NO_ENCONTRADO', 'No encontramos esa solicitud.');
        if (sol.estado !== 'PENDIENTE_JEFE') return err('TRANSICION', 'Solo puedes cancelar una solicitud que tu jefe aún no ha revisado.');
        return cambiarVac(repo, ctx, sol, 'CANCELADA', s.clave);
      }
    
      /** Bandeja del jefe directo: solicitudes de su equipo. */
      function equipoVacaciones(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR', 'RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var mias = clavesDeJefe(s);
        var equipo = repo.todosEmpleados().filter(function (e) { return mias.indexOf(e.jefe) !== -1 && e.estado !== 'Inactivo'; });
        var nombres = nombresPorClave(repo);
        var sols = [].concat.apply([], mias.map(function (c) { return repo.vacSolicitudesPorJefe(c); })).sort(function (a, b) { return a.inicio < b.inicio ? -1 : 1; });
        return ok({
          esJefe: equipo.length > 0, equipo: equipo.length,
          pendientes: sols.filter(function (x) { return x.estado === 'PENDIENTE_JEFE'; }).map(function (x) { return vistaVac(x, nombres); }),
          recientes: sols.filter(function (x) { return x.estado !== 'PENDIENTE_JEFE'; }).sort(function (a, b) { return b.actualizada - a.actualizada; })
            .slice(0, 20).map(function (x) { return vistaVac(x, nombres); }),
        });
      }
    
      function decidirVacacionesJefe(repo, ctx, token, id, aprobar, motivo) {
        var s = leerToken(ctx, token, ['TRABAJADOR', 'RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var sol = repo.vacSolicitudPorId(id);
        if (!sol || clavesDeJefe(s).indexOf(sol.jefe) === -1) return err('NO_ENCONTRADO', 'Esa solicitud no es de tu equipo.');
        if (!aprobar && !String(motivo || '').trim()) return err('VALIDACION', 'Indica el motivo del rechazo.');
        var extra = { decididaJefePor: s.clave, decisionJefe: ctx.ahora(), motivoRechazo: aprobar ? '' : String(motivo).trim() };
        if (aprobar) Object.assign(extra, datosConstanciaVac(repo, ctx, sol));   // la constancia de aprobación sale con el visto bueno del jefe
        var r = cambiarVac(repo, ctx, sol, aprobar ? 'APROBADA_JEFE' : 'RECHAZADA', s.clave, extra);
        if (r.ok) notificar(repo, ctx, [sol.clave], aprobar
          ? { tipo: 'VACACIONES_APROBADAS', ruta: 'vacaciones', titulo: '¡Tu jefe aprobó tus vacaciones!', texto: 'Del ' + fechaCorta(sol.inicio) + ' al ' + fechaCorta(sol.culminacion) + '. Ya puedes descargar tu constancia de aprobación.' }
          : { tipo: 'VACACIONES_RECHAZADAS', ruta: 'vacaciones', titulo: 'Tu solicitud de vacaciones fue rechazada', texto: 'Motivo: ' + extra.motivoRechazo });
        return r;
      }
    
      /** Número de la constancia de aprobación (formato del Excel) y días que quedan por período una vez aplicado este disfrute. */
      function datosConstanciaVac(repo, ctx, sol) {
        var emp = repo.empleadoPorClave(sol.clave);
        if (!emp) return {};
        var c = contextoVac(repo, ctx, emp);
        return {
          numeroConstancia: Vacaciones.numeroConstancia(sol, emp.cedulaLetra, emp.cedulaNumero),
          pendientesDespues: Vacaciones.pendientesTras(c.periodos, c.solicitudes, sol),
        };
      }
    
      /** RRHH: solicitudes por estado (por defecto, las aprobadas por el jefe que faltan por registrar). */
      function bandejaVacaciones(repo, ctx, token, estado) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var nombres = nombresPorClave(repo);
        var activos = repo.todosEmpleados().filter(function (e) { return e.estado !== 'Inactivo'; });
        return ok({
          solicitudes: repo.vacSolicitudesPorEstado(estado || 'APROBADA_JEFE').sort(function (a, b) { return a.inicio < b.inicio ? -1 : 1; })
            .map(function (x) { return vistaVac(x, nombres); }),
          sinJefe: activos.filter(function (e) { return !e.jefe; }).length,
          conCierre: repo.vacClavesConPeriodos().length,
        });
      }
    
      /** RRHH registra con el código de nómina. La constancia ya salió al aprobar el jefe (se completa aquí si faltara). */
      function registrarVacaciones(repo, ctx, token, id, nomina) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var sol = repo.vacSolicitudPorId(id);
        if (!sol) return err('NO_ENCONTRADO', 'No encontramos esa solicitud.');
        var extra = { registradaPor: s.clave, registrada: ctx.ahora(), nomina: String(nomina || '').trim() };
        if (!sol.numeroConstancia) Object.assign(extra, datosConstanciaVac(repo, ctx, sol));
        var r = cambiarVac(repo, ctx, sol, 'REGISTRADA', s.clave, extra);
        if (r.ok) notificar(repo, ctx, [sol.clave], { tipo: 'VACACIONES_REGISTRADAS', ruta: 'vacaciones', titulo: 'Gestión Humana registró tus vacaciones', texto: 'Del ' + fechaCorta(sol.inicio) + ' al ' + fechaCorta(sol.culminacion) + '. Te reintegras el ' + fechaCorta(sol.reintegro) + '.' });
        return r;
      }
    
      function rechazarVacacionesRRHH(repo, ctx, token, id, motivo) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        if (!String(motivo || '').trim()) return err('VALIDACION', 'Indica el motivo del rechazo.');
        var sol = repo.vacSolicitudPorId(id);
        if (!sol) return err('NO_ENCONTRADO', 'No encontramos esa solicitud.');
        var r = cambiarVac(repo, ctx, sol, 'RECHAZADA', s.clave, { motivoRechazo: String(motivo).trim(), registradaPor: s.clave });
        if (r.ok) notificar(repo, ctx, [sol.clave], { tipo: 'VACACIONES_RECHAZADAS', ruta: 'vacaciones', titulo: 'Gestión Humana rechazó tu solicitud de vacaciones', texto: 'Motivo: ' + String(motivo).trim() });
        return r;
      }
    
      /**
       * RRHH importa el «CIERRE DE VACACIONES» (ya mapeado con Vacaciones.mapearCierre en el navegador).
       * Reemplaza los saldos iniciales; informa egresos (en el cierre pero no activos) e ingresos (activos sin cierre).
       */
      function importarCierreVacaciones(repo, ctx, token, personas) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        if (!Array.isArray(personas) || !personas.length) return err('VALIDACION', 'El archivo no trae personas.');
        var filas = [], claves = {}, porNombre = [], sinIdentificar = [];
        var empleados = repo.todosEmpleados().filter(function (e) { return e.estado !== 'Inactivo' && e.cedulaNumero; });
        personas.forEach(function (p) {
          var c = Empleados.parsearCedula(p.cedula), clave = c.numero ? c.letra + c.numero : '';
          if (!clave) {     // fila del cierre sin cédula: se busca al empleado por su nombre exacto
            var n = Empleados.normalizarNombre(p.nombre);
            var hit = empleados.filter(function (e) { return Empleados.normalizarNombre(e.nombre) === n; });
            if (hit.length !== 1) { if (p.nombre) sinIdentificar.push(p.nombre); return; }
            clave = Empleados.claveCedula(hit[0]); porNombre.push(p.nombre);
          }
          claves[clave] = true;
          (p.periodos || []).forEach(function (x) {
            if (!/^\d{4}-\d{4}$/.test(x.periodo)) return;
            filas.push({ clave: clave, periodo: x.periodo, correspondientes: Number(x.correspondientes) || 0, disfrutadosPrevios: Number(x.disfrutadosPrevios) || 0 });
          });
        });
        repo.guardarVacPeriodos(filas);
        var activos = repo.todosEmpleados().filter(function (e) { return e.estado !== 'Inactivo'; });
        var activosPorClave = {};
        activos.forEach(function (e) { activosPorClave[Empleados.claveCedula(e)] = true; });
        var resumen = {
          personas: Object.keys(claves).length, periodos: filas.length,
          noActivos: Object.keys(claves).filter(function (k) { return !activosPorClave[k]; }).length,
          activosSinCierre: activos.filter(function (e) { return !claves[Empleados.claveCedula(e)]; }).length,
        };
        if (porNombre.length) resumen.porNombre = porNombre;
        if (sinIdentificar.length) resumen.sinIdentificar = sinIdentificar;
        repo.log('VACACIONES_CIERRE_IMPORTADO', s.clave, JSON.stringify(resumen));
        return ok(resumen);
      }
    
      /** RRHH consulta el saldo de un empleado. */
      function saldoVacacionesEmpleado(repo, ctx, token, clave) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var emp = repo.empleadoPorClave(clave);
        if (!emp) return err('NO_ENCONTRADO', 'No encontramos ese empleado.');
        var c = contextoVac(repo, ctx, emp);
        return ok({ nombre: emp.nombre, saldo: c.saldo });
      }
    
      /* ---------- Base de empleados (RRHH) ---------- */
    
      /**
       * Recarga del "Detalle de Empleado": actualiza, agrega y conserva las correcciones
       * manuales. filas = salida de Empleados.mapearDetalle().filas
       */
      function cargarEmpleados(repo, ctx, token, filas) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        if (!Array.isArray(filas) || !filas.length) return err('VALIDACION', 'El archivo no trae empleados.');
        if (filas.length > 5000) return err('VALIDACION', 'El archivo trae demasiadas filas.');
        // Filas sin cédula válida no se importan (no podrían entrar ni ser jefes): se informan.
        var sinCedula = [];
        filas = filas.filter(function (f) {
          var c = Empleados.parsearCedula(f.cedula), valida = c.numero && c.numero.length >= 5;
          if (!valida) sinCedula.push(String(f.nombre || '').trim() || '(sin nombre)');
          return valida;
        });
        if (!filas.length) return err('VALIDACION', 'Ninguna fila trae una cédula válida.');
        var existentes = repo.todosEmpleados();
        var r = Empleados.fusionarDetalle(existentes, filas, { inactivar: Empleados.esDetalleCompleto(existentes, filas) });
        var jefes = asignarJefesDelDetalle(r.empleados, filas, usuariosNoEmpleados(repo, r.empleados));
        repo.guardarEmpleados(r.empleados);
        var salarios = registrarSalariosDetalle(repo, ctx, r.empleados);
        if (salarios.aumentos.length && typeof variacionesPorAumento === 'function') variacionesPorAumento(repo, ctx, salarios.aumentos);
        var revisar = r.empleados.filter(function (e) { return e.revisarCedula && e.estado !== 'Inactivo'; })
          .map(function (e) { return { clave: Empleados.claveCedula(e), nombre: e.nombre, motivo: e.motivoRevision }; });
        var sinFecha = r.empleados.filter(function (e) { return !e.fechaIngreso && e.estado !== 'Inactivo'; }).length;
        var activos = r.empleados.filter(function (e) { return e.estado !== 'Inactivo' && !e.fueraNomina; });
        var conNacimiento = activos.filter(function (e) { return e.fechaNacimiento; }).length;
        repo.log('EMPLEADOS_CARGADOS', s.clave, JSON.stringify(r.resumen));
        return ok({ resumen: r.resumen, total: r.empleados.length, revisar: revisar, sinFecha: sinFecha, jefes: jefes, sinCedula: sinCedula, conNacimiento: conNacimiento, activos: activos.length, salarios: { mes: salarios.mes, guardados: salarios.guardados, aumentos: salarios.aumentos } });
      }
    
      /** opciones: { buscar, departamento, sinJefe } */
      /**
       * Columna «JEFE DIRECTO» del detalle (nombre del jefe): se busca entre los empleados y se asigna.
       * Si el archivo no trae la columna, o el jefe de una persona no se encuentra, se conserva el jefe que ya tenía.
       * Devuelve { traeColumna, asignados, sinJefeEnArchivo, noEncontrados: [{ jefe, personas, tipo }] }.
       */
      function asignarJefesDelDetalle(empleados, filas, usuarios) {
        var traeColumna = filas.some(function (f) { return f.jefeNombre; });
        var res = { traeColumna: traeColumna, asignados: 0, sinJefeEnArchivo: 0, noEncontrados: [] };
        if (!traeColumna) return res;
        var porClave = {}, cache = {}, faltan = {};
        empleados.forEach(function (e) { porClave[Empleados.claveCedula(e)] = e; });
        filas.forEach(function (f) {
          var c = Empleados.parsearCedula(f.cedula), e = porClave[c.letra + c.numero];
          if (!e) return;
          if (!f.jefeNombre) { res.sinJefeEnArchivo++; return; }
          var j = cache[f.jefeNombre] || (cache[f.jefeNombre] = Empleados.resolverJefe(f.jefeNombre, empleados, usuarios));
          var clave = Empleados.claveCedula(e);
          if (!j.clave || j.clave === clave || Empleados.creaCicloDeJefes(empleados, clave, j.clave)) {
            var k = Empleados.normalizarNombre(f.jefeNombre);
            (faltan[k] = faltan[k] || { jefe: f.jefeNombre, personas: 0, tipo: j.clave ? 'ciclo' : j.tipo }).personas++;
            return;
          }
          e.jefe = j.clave; res.asignados++;
        });
        res.noEncontrados = Object.keys(faltan).map(function (k) { return faltan[k]; }).sort(function (a, b) { return b.personas - a.personas; });
        return res;
      }
    
      /** Usuarios de RRHH que no son empleados (p. ej. la CEO): pueden ser jefes. → [{ clave:'V123', nombre }] */
      function usuariosNoEmpleados(repo, empleados) {
        var claves = {};
        (empleados || repo.todosEmpleados()).forEach(function (e) { if (e.estado !== 'Inactivo') claves[e.cedulaNumero] = true; });
        return repo.todosUsuarios().filter(function (u) { return !claves[u.cedula] && u.nombre; })
          .map(function (u) { return { clave: 'V' + u.cedula, nombre: u.nombre }; });
      }
    
      /** Claves con las que una sesión puede figurar como jefe (las de RRHH guardan solo los dígitos). */
      function clavesDeJefe(s) { return s.rol === 'TRABAJADOR' ? [s.clave] : ['V' + s.clave, 'E' + s.clave]; }
    
      /** RRHH agrega o corrige un empleado que no está en la nómina. */
      function guardarEmpleadoFueraNomina(repo, ctx, token, datos) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var r = Empleados.empleadoFueraDeNomina(datos || {});
        if (r.errores) return err('VALIDACION', r.errores.join(' '));
        var lista = repo.todosEmpleados(), clave = Empleados.claveCedula(r.empleado);
        var actual = lista.filter(function (e) { return Empleados.claveCedula(e) === clave; })[0];
        if (actual && !actual.fueraNomina && actual.estado !== 'Inactivo') return err('VALIDACION', 'Esa cédula ya está en la nómina (Detalle de Empleado).');
        if (actual) { r.empleado.jefe = actual.jefe || ''; Object.assign(actual, r.empleado); } else lista.push(r.empleado);
        repo.guardarEmpleados(lista);
        repo.log('EMPLEADO_FUERA_NOMINA', s.clave, clave + ' · ' + r.empleado.nombre);
        return ok({ clave: clave, nombre: r.empleado.nombre });
      }
    
      function desactivarEmpleadoFueraNomina(repo, ctx, token, clave) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var lista = repo.todosEmpleados(), e = lista.filter(function (x) { return Empleados.claveCedula(x) === clave; })[0];
        if (!e || !e.fueraNomina) return err('VALIDACION', 'Solo se pueden desactivar aquí los empleados fuera de nómina.');
        e.estado = 'Inactivo';
        repo.guardarEmpleados(lista);
        repo.log('EMPLEADO_FUERA_NOMINA_INACTIVO', s.clave, clave);
        return ok({ clave: clave });
      }
    
      /** Para elegir jefe: usuarios de RRHH que no son empleados. */
      function listarUsuariosJefes(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        return ok(usuariosNoEmpleados(repo));
      }
    
      function listarEmpleados(repo, ctx, token, opciones) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        if (typeof opciones === 'string') opciones = { buscar: opciones };
        opciones = opciones || {};
        var q = Empleados.normalizarNombre(opciones.buscar || '');
        var todos = repo.todosEmpleados(), porClave = {};
        todos.forEach(function (e) { porClave[Empleados.claveCedula(e)] = e; });
        usuariosNoEmpleados(repo, todos).forEach(function (u) { if (!porClave[u.clave]) porClave[u.clave] = { nombre: u.nombre }; });
        var departamentos = {};
        todos.forEach(function (e) { if (e.estado !== 'Inactivo' && e.departamento) departamentos[e.departamento] = true; });
        var lista = todos.filter(function (e) {
          if (opciones.departamento && e.departamento !== opciones.departamento) return false;
          if (opciones.sinJefe && (e.jefe || e.estado === 'Inactivo')) return false;
          return !q || e.nombreNorm.indexOf(q) !== -1 || Empleados.claveCedula(e).indexOf(q.replace(/\s/g, '')) !== -1;
        });
        return ok({
          total: lista.length,
          departamentos: Object.keys(departamentos).sort(),
          empleados: lista.slice(0, 100).map(function (e) {
            var j = e.jefe ? porClave[e.jefe] : null;
            return {
              clave: Empleados.claveCedula(e), nombre: e.nombre, puesto: e.puesto, departamento: e.departamento, estado: e.estado,
              empresaDetalle: e.empresaDetalle, empresaFideicomiso: e.empresaFideicomiso, empresa: Empleados.empresaFideicomiso(e),
              revisarCedula: !!e.revisarCedula, fechaIngreso: e.fechaIngreso ? e.fechaIngreso.d + '/' + e.fechaIngreso.m + '/' + e.fechaIngreso.y : '',
              jefe: e.jefe || '', jefeNombre: j ? j.nombre : '', fueraNomina: !!e.fueraNomina, genero: e.genero || '',
              salarioMensual: e.fueraNomina ? e.salarioMensual : undefined,   // solo para editar a los de fuera de nómina
            };
          }),
        });
      }
    
      /** Asigna (o quita, con '') el jefe directo de uno o varios empleados. */
      function asignarJefe(repo, ctx, token, claves, jefeClave) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        claves = [].concat(claves || []);
        if (!claves.length) return err('VALIDACION', 'Elige a quién asignar el jefe.');
        var lista = repo.todosEmpleados(), por = {};
        lista.forEach(function (e) { por[Empleados.claveCedula(e)] = e; });
        if (jefeClave) {
          var j = por[jefeClave];
          var esUsuario = usuariosNoEmpleados(repo, lista).some(function (u) { return u.clave === jefeClave; });
          if (!esUsuario && (!j || j.estado === 'Inactivo')) return err('VALIDACION', 'El jefe debe ser un empleado activo o un usuario de RRHH.');
        }
        var cambiados = 0, omitidos = [];
        claves.forEach(function (c) {
          var e = por[c];
          if (!e) { omitidos.push(c); return; }
          if (jefeClave && (jefeClave === c || Empleados.creaCicloDeJefes(lista, c, jefeClave))) { omitidos.push(e.nombre + ' (sería su propio jefe)'); return; }
          if ((e.jefe || '') !== (jefeClave || '')) { e.jefe = jefeClave || ''; cambiados++; }
        });
        if (cambiados) repo.guardarEmpleados(lista);
        repo.log('JEFE_ASIGNADO', s.clave, (jefeClave || 'sin jefe') + ' ← ' + claves.length + ' empleados');
        return ok({ cambiados: cambiados, omitidos: omitidos });
      }
    
      /** Asigna el mismo jefe a todos los activos de un departamento (sin tocar al propio jefe). */
      function asignarJefeDepartamento(repo, ctx, token, departamento, jefeClave) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var claves = repo.todosEmpleados().filter(function (e) {
          return e.departamento === departamento && e.estado !== 'Inactivo' && Empleados.claveCedula(e) !== jefeClave;
        }).map(Empleados.claveCedula);
        if (!claves.length) return err('VALIDACION', 'Ese departamento no tiene empleados activos.');
        return asignarJefe(repo, ctx, token, claves, jefeClave);
      }
    
      /** Empresa del fideicomiso editable por empleado ('' vuelve a la regla automática). */
      function fijarEmpresaFideicomiso(repo, ctx, token, clave, empresa) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        if (['', 'AIV', 'PCA'].indexOf(empresa) === -1) return err('VALIDACION', 'Empresa no válida.');
        var lista = repo.todosEmpleados();
        var e = lista.filter(function (x) { return Empleados.claveCedula(x) === clave; })[0];
        if (!e) return err('NO_ENCONTRADO', 'No encontramos ese empleado.');
        e.empresaFideicomiso = empresa;
        repo.guardarEmpleados(lista);
        repo.log('EMPRESA_FIDEICOMISO', s.clave, clave + ' → ' + (empresa || 'automática'));
        return ok({ clave: clave, empresa: Empleados.empresaFideicomiso(e) });
      }
    
      /* ---------- Internas ---------- */
    
      function cambiarEstado(repo, ctx, a, nuevo, actor, extra) {
        if (!Prestaciones.puedePasar(Prestaciones.SIGUIENTE_SOLICITUD, a.estado, nuevo)) {
          return err('TRANSICION', 'La solicitud está ' + a.estado + ' y no puede pasar a ' + nuevo + '.');
        }
        Object.assign(a, extra, { estado: nuevo, decididaPor: actor, actualizada: ctx.ahora() });
        repo.guardarAnticipo(a);
        repo.log('ANTICIPO_' + nuevo, actor, a.id);
        return ok(vistaAnticipo(a));
      }
    
      function vistaAnticipo(a) {
        return { id: a.id, monto: a.monto, motivo: a.motivo, detalle: a.detalle, estado: a.estado, creada: a.creada, motivoRechazo: a.motivoRechazo || '',
          ventana: a.ventana || '', ventanaEtiqueta: Prestaciones.etiquetaVentana(a.ventana) };
      }
    
      function parametrosPrestaciones(p) {
        return p && p.porcentajeAnticipoMax != null ? { porcentajeAnticipoMax: Number(p.porcentajeAnticipoMax) } : {};
      }
    
    
      /* ---------- Notificaciones (campanita y celular) ---------- */
    
      var DIA_MS = 86400000;
      function digitos(clave) { return String(clave || '').replace(/\D/g, ''); }
      function fechaCorta(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(iso || ''); }
      /** Identificador para el servicio de notificaciones al celular: no revela la cédula. */
      function idPush(ctx, clave) { return ctx.firmar('push:' + digitos(clave)).slice(0, 32); }
    
      /**
       * Guarda el aviso (campanita) y lo envía al celular de quienes lo activaron. destinos: claves (V12345678) o '*' (todos).
       * El envío al celular es «mejor esfuerzo»: si falla, el aviso sigue en la campanita.
       */
      function notificar(repo, ctx, destinos, n) {
        var lista = destinos === '*' ? ['*'] : (destinos || []).filter(Boolean);
        if (!lista.length || !repo.agregarNotificaciones) return;
        var ahora = ctx.ahora();
        repo.agregarNotificaciones(lista.map(function (c) {
          return { id: repo.nuevoIdNotificacion(), clave: c, tipo: n.tipo, titulo: n.titulo, texto: n.texto || '', ruta: n.ruta || '', creada: ahora };
        }));
        try { if (repo.enviarPush) return repo.enviarPush(destinos === '*' ? '*' : lista.map(function (c) { return idPush(ctx, c); }), n.titulo, n.texto || '', n.ruta || ''); }
        catch (e) { return { estado: 'ERROR', detalle: String(e && e.message || e) }; }
        return { estado: 'SIN_CONFIGURAR' };
      }
    
      /**
       * Registra en OneSignal la suscripción de avisos de este dispositivo (endpoint y llaves que entrega el navegador).
       * Se hace desde el servidor con la clave de OneSignal: no depende de la librería de OneSignal en el teléfono.
       */
      function registrarDispositivo(repo, ctx, token, datos) {
        var s = leerToken(ctx, token, ['TRABAJADOR', 'RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var d = { endpoint: String(datos && datos.endpoint || ''), p256dh: String(datos && datos.p256dh || ''), auth: String(datos && datos.auth || '') };
        if (!/^https:\/\/[^\s]{10,1000}$/.test(d.endpoint) || !/^[\w-]{20,200}$/.test(d.p256dh) || !/^[\w-]{8,100}$/.test(d.auth)) {
          return err('VALIDACION', 'El dispositivo no entregó una suscripción de avisos válida.');
        }
        if (!repo.registrarSuscripcionPush) return err('SIN_CONFIGURAR', 'Los avisos al celular no están disponibles.');
        var r = repo.registrarSuscripcionPush(idPush(ctx, s.clave), d) || {};
        if (r.estado !== 'REGISTRADO') return err(r.estado || 'ERROR', r.detalle || 'OneSignal no registró el dispositivo.');
        repo.log('AVISOS_DISPOSITIVO', s.clave, r.tipo || '');
        return ok({ estado: 'REGISTRADO', tipo: r.tipo || '' });
      }
    
      /** Cualquier persona se envía a sí misma un aviso de prueba: dice si el celular lo recibirá y, si no, por qué. */
      function avisoDePrueba(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR', 'RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var clave = s.rol === 'TRABAJADOR' ? s.clave : 'V' + digitos(s.clave);
        var r = notificar(repo, ctx, [clave], { tipo: 'PRUEBA', ruta: '', titulo: 'Aviso de prueba del CAC', texto: 'Si ves esto en tu celular, los avisos funcionan.' });
        return ok({ push: r || { estado: 'SIN_CONFIGURAR' } });
      }
    
      /** La última constancia de una persona, si venció (y no fue anulada ni reemplazada). */
      function constanciaVencida(repo, clave, ahora) {
        var ult = repo.constanciasDe(clave).sort(function (a, b) { return b.emision - a.emision; })[0];
        return ult && ult.estado !== 'ANULADA' && ult.vence < ahora ? ult : null;
      }
    
      function misNotificaciones(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR', 'RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var d = digitos(s.clave), ahora = ctx.ahora(), desde = ahora - 60 * DIA_MS;
        var hasta = repo.notificacionesLeidasHasta(d) || 0;
        var items = repo.notificacionesRecientes().filter(function (n) {
          return n.creada >= desde && (n.clave === '*' || digitos(n.clave) === d);
        }).map(function (n) { return { id: n.id, tipo: n.tipo, titulo: n.titulo, texto: n.texto, ruta: n.ruta, creada: n.creada }; });
        (s.rol === 'TRABAJADOR' ? [s.clave] : ['V' + d, 'E' + d]).forEach(function (c) {
          var v = constanciaVencida(repo, c, ahora);
          if (v && v.vence >= desde) items.push({ id: 'VENCE-' + v.id, tipo: 'CONSTANCIA_VENCIDA', titulo: 'Tu constancia de trabajo venció', texto: 'Ya puedes generar una nueva.', ruta: 'constancia', creada: v.vence });
        });
        items.sort(function (a, b) { return b.creada - a.creada; });
        items = items.slice(0, 30);
        return ok({ items: items.map(function (n) { return Object.assign(n, { nueva: n.creada > hasta }); }), noLeidas: items.filter(function (n) { return n.creada > hasta; }).length });
      }
    
      function marcarNotificacionesLeidas(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR', 'RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        repo.marcarNotificacionesLeidas(digitos(s.clave), ctx.ahora());
        return ok({ noLeidas: 0 });
      }
    
      /** Tarea diaria: avisa al celular a quienes se les venció la constancia desde la última revisión. */
      function avisosDiarios(repo, ctx, desde) {
        var ahora = ctx.ahora(), avisadas = {};
        repo.todasConstancias().forEach(function (c) {
          if (c.vence > desde && c.vence <= ahora && !avisadas[c.clave] && constanciaVencida(repo, c.clave, ahora) && constanciaVencida(repo, c.clave, ahora).id === c.id) avisadas[c.clave] = true;
        });
        var claves = Object.keys(avisadas);
        try { if (claves.length && repo.enviarPush) repo.enviarPush(claves.map(function (c) { return idPush(ctx, c); }), 'Tu constancia de trabajo venció', 'Ya puedes generar una nueva en el CAC.', 'constancia'); }
        catch (e) { /* sin celular */ }
        var cel = avisosCelebraciones(repo, ctx);
        return ok({ avisadas: claves.length, cumpleanos: cel.cumpleanos, aniversarios: cel.aniversarios });
      }
    
      /* ---------- Vacaciones: panel de días pendientes (RRHH) ---------- */
    
      /** Datos de ubicación de un empleado para filtrar: empresa, departamento y localidad (la «Organización» del Detalle). */
      function ubicacion(e) {
        return { empresa: Empleados.empresaFideicomiso(e), departamento: e.departamento || 'Sin departamento', localidad: e.organizacion || 'Sin localidad' };
      }
    
      /** Días pendientes por período de todos los empleados activos (el filtro por empresa, departamento o localidad se hace en la pantalla). */
      function panelSaldosVacaciones(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var periodos = {};
        var filas = repo.todosEmpleados().filter(function (e) { return e.estado !== 'Inactivo' && e.cedulaNumero; }).map(function (e) {
          var c = contextoVac(repo, ctx, e);
          var pp = c.saldo.porPeriodo.filter(function (p) { return p.pendientes > 0; });
          pp.forEach(function (p) { periodos[p.periodo] = true; });
          return Object.assign({ clave: c.clave, nombre: e.nombre, sinFechaIngreso: !e.fechaIngreso,
            porPeriodo: pp.map(function (p) { return { periodo: p.periodo, pendientes: p.pendientes }; }), total: c.saldo.total }, ubicacion(e));
        }).sort(function (a, b) { return b.total - a.total || (a.nombre < b.nombre ? -1 : 1); });
        return ok({ filas: filas, periodos: Object.keys(periodos).sort(), hoy: hoyCaracas(ctx) });
      }
    
      /* ---------- Planificación anual de vacaciones ---------- */
    
      function vistaCiclo(c, hoy) {
        return { id: c.id, nombre: c.nombre, desde: c.desde, hasta: c.hasta, abre: c.abre, cierra: c.cierra,
          abierta: c.abre <= hoy && hoy <= c.cierra, vigente: c.desde <= hoy && hoy <= c.hasta };
      }
    
      /** La planificación en curso para el colaborador: la abierta para cargar o, si no, la vigente (la más reciente). */
      function cicloActual(repo, hoy) {
        var lista = repo.vacCiclos().sort(function (a, b) { return a.abre < b.abre ? 1 : -1; });
        return lista.filter(function (c) { return c.abre <= hoy && hoy <= c.cierra; })[0]
          || lista.filter(function (c) { return c.abre <= hoy && hoy <= c.hasta; })[0] || null;
      }
    
      /** Plan aprobado que cubre esa fecha (para marcar si una solicitud está dentro de lo planificado). */
      function planAprobadoDe(repo, clave, fecha) {
        if (!repo.vacCiclos) return null;
        var ciclo = repo.vacCiclos().filter(function (c) { return c.desde <= fecha && fecha <= c.hasta; })[0];
        var plan = ciclo && repo.vacPlan(ciclo.id, clave);
        return plan && plan.estado === 'APROBADA' ? plan : null;
      }
    
      function requeridosDe(repo, ctx, emp, ciclo) {
        var c = contextoVac(repo, ctx, emp);
        return Planificacion.requeridos(c.saldo.total, Vacaciones.deObjeto(emp.fechaIngreso), repo.vacPeriodosDe(c.clave), c.hoy, ciclo.desde, ciclo.hasta);
      }
    
      function vistaPlan(p) {
        return p ? { id: p.id, estado: p.estado, bloques: p.bloques, requeridos: p.requeridos, planificados: p.planificados,
          enviada: p.enviada || 0, decidida: p.decidida || 0, motivo: p.motivo || '', jefe: p.jefe || '' } : null;
      }
    
      /** RRHH abre (o corrige) una planificación: nombre, período a planificar y fechas de apertura y cierre. */
      function guardarPlanificacionVac(repo, ctx, token, datos) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var c = { id: datos && datos.id || '', nombre: String(datos && datos.nombre || '').trim(), desde: String(datos && datos.desde || ''), hasta: String(datos && datos.hasta || ''),
          abre: String(datos && datos.abre || ''), cierra: String(datos && datos.cierra || '') };
        var v = Planificacion.validarCiclo(c);
        if (!v.ok) return err('VALIDACION', v.errores.join(' '));
        var previa = c.id ? repo.vacCiclos().filter(function (x) { return x.id === c.id; })[0] : null;
        if (c.id && !previa) return err('NO_ENCONTRADO', 'No encontramos esa planificación.');
        if (!previa) c.id = repo.nuevoIdCiclo();
        var cruzada = repo.vacCiclos().filter(function (x) { return x.id !== c.id && !(c.hasta < x.desde || c.desde > x.hasta); })[0];
        if (cruzada) return err('VALIDACION', 'Ese período se cruza con «' + cruzada.nombre + '».');
        repo.guardarVacCiclo(Object.assign(previa || {}, c, { por: s.clave, actualizada: ctx.ahora(), creada: previa ? previa.creada : ctx.ahora() }));
        repo.log('PLAN_VAC_CICLO', s.clave, c.id + ' · ' + c.nombre);
        if (!previa) notificar(repo, ctx, '*', { tipo: 'PLAN_VAC_ABIERTA', ruta: 'vacaciones', titulo: 'Carga tu planificación de vacaciones',
          texto: c.nombre + ': del ' + fechaCorta(c.desde) + ' al ' + fechaCorta(c.hasta) + '. Tienes hasta el ' + fechaCorta(c.cierra) + ' para enviarla a tu jefe.' });
        return ok(vistaCiclo(c, hoyCaracas(ctx)));
      }
    
      function listarPlanificacionesVac(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var hoy = hoyCaracas(ctx);
        return ok(repo.vacCiclos().sort(function (a, b) { return a.desde < b.desde ? 1 : -1; }).map(function (c) { return vistaCiclo(c, hoy); }));
      }
    
      /** Lo que ve el colaborador: la planificación en curso, cuántos días debe planificar y su plan. */
      function miPlanificacion(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var hoy = hoyCaracas(ctx), ciclo = cicloActual(repo, hoy);
        if (!ciclo) return ok({ ciclo: null });
        var emp = repo.empleadoPorClave(s.clave);
        if (!emp || emp.estado === 'Inactivo') return err('VALIDACION', 'No encontramos tus datos activos.');
        var plan = repo.vacPlan(ciclo.id, s.clave), vc = vistaCiclo(ciclo, hoy);
        var req = plan && (plan.estado === 'APROBADA' || plan.estado === 'ENVIADA') ? { total: plan.requeridos } : requeridosDe(repo, ctx, emp, ciclo);
        var editable = (!plan || plan.estado === 'BORRADOR' || plan.estado === 'RECHAZADA') && (vc.abierta || (plan && plan.estado === 'RECHAZADA'));
        var cump = plan && plan.estado === 'APROBADA' ? Planificacion.cumplimiento(plan.bloques, repo.vacSolicitudesDe(s.clave), ciclo, repo.feriados(), hoy) : null;
        return ok({ ciclo: vc, requeridos: req.total, pendientes: req.pendientes, nuevos: req.nuevos || [], plan: vistaPlan(plan), editable: editable,
          tieneJefe: !!jefeActivo(repo, emp.jefe), feriados: repo.feriados(), cumplimiento: cump });
      }
    
      /** El colaborador guarda su plan (borrador) o lo envía a su jefe. */
      function guardarMiPlanificacion(repo, ctx, token, datos) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var hoy = hoyCaracas(ctx), ciclo = cicloActual(repo, hoy);
        if (!ciclo) return err('VALIDACION', 'No hay una planificación de vacaciones abierta.');
        var emp = repo.empleadoPorClave(s.clave);
        if (!emp || emp.estado === 'Inactivo') return err('VALIDACION', 'No encontramos tus datos activos.');
        var plan = repo.vacPlan(ciclo.id, s.clave), vc = vistaCiclo(ciclo, hoy);
        if (plan && (plan.estado === 'ENVIADA' || plan.estado === 'APROBADA')) return err('TRANSICION', plan.estado === 'ENVIADA' ? 'Tu planificación ya está con tu jefe.' : 'Tu planificación ya fue aprobada.');
        if (!vc.abierta && !(plan && plan.estado === 'RECHAZADA')) return err('VALIDACION', 'La carga de la planificación cerró el ' + fechaCorta(ciclo.cierra) + '.');
        var enviar = !!(datos && datos.enviar), jefe = jefeActivo(repo, emp.jefe);
        if (enviar && !jefe) return err('VALIDACION', 'No tienes jefe directo asignado. Comunícate con Gestión Humana.');
        var req = requeridosDe(repo, ctx, emp, ciclo), feriados = repo.feriados();
        var v = Planificacion.validarPlan((datos && datos.bloques) || [], ciclo, req, feriados, enviar);
        if (!v.ok) return err('VALIDACION', v.errores.join(' '));
        plan = Object.assign(plan || { id: repo.nuevoIdPlan(), ciclo: ciclo.id, clave: s.clave }, {
          bloques: v.bloques, requeridos: req.total, planificados: v.total, estado: enviar ? 'ENVIADA' : 'BORRADOR',
          enviada: enviar ? ctx.ahora() : 0, motivo: enviar ? '' : (plan && plan.motivo) || '', jefe: emp.jefe || '', actualizada: ctx.ahora(),
        });
        repo.guardarVacPlan(plan);
        repo.log(enviar ? 'PLAN_VAC_ENVIADO' : 'PLAN_VAC_BORRADOR', s.clave, plan.id + ' · ' + v.total + ' días');
        if (enviar) notificar(repo, ctx, [emp.jefe], { tipo: 'PLAN_VAC_POR_APROBAR', ruta: 'equipo', titulo: 'Planificación de vacaciones por aprobar',
          texto: emp.nombre + ' envió su planificación (' + v.total + ' días).' });
        return ok(vistaPlan(plan));
      }
    
      /** Bandeja del jefe: planificaciones de su equipo (por aprobar y el estado de cada persona). */
      function equipoPlanificacion(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR', 'RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var hoy = hoyCaracas(ctx), ciclo = cicloActual(repo, hoy);
        if (!ciclo) return ok({ ciclo: null, pendientes: [], equipo: [] });
        var mias = clavesDeJefe(s);
        var equipo = repo.todosEmpleados().filter(function (e) { return mias.indexOf(e.jefe) !== -1 && e.estado !== 'Inactivo'; });
        var planes = {}; repo.vacPlanes(ciclo.id).forEach(function (p) { planes[p.clave] = p; });
        var filas = equipo.map(function (e) {
          var k = Empleados.claveCedula(e), p = planes[k];
          return { clave: k, nombre: e.nombre, estado: p ? p.estado : 'SIN_CARGAR', plan: vistaPlan(p) };
        }).sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; });
        return ok({ ciclo: vistaCiclo(ciclo, hoy), pendientes: filas.filter(function (f) { return f.estado === 'ENVIADA'; }), equipo: filas });
      }
    
      function decidirPlanificacion(repo, ctx, token, id, aprobar, motivo) {
        var s = leerToken(ctx, token, ['TRABAJADOR', 'RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var plan = repo.vacPlanPorId(id);
        if (!plan || clavesDeJefe(s).indexOf(plan.jefe) === -1) return err('NO_ENCONTRADO', 'Esa planificación no es de tu equipo.');
        if (plan.estado !== 'ENVIADA') return err('TRANSICION', 'Esa planificación ya no está pendiente.');
        if (!aprobar && !String(motivo || '').trim()) return err('VALIDACION', 'Indica el motivo para que la corrija.');
        Object.assign(plan, { estado: aprobar ? 'APROBADA' : 'RECHAZADA', decidida: ctx.ahora(), decididaPor: s.clave, motivo: aprobar ? '' : String(motivo).trim(), actualizada: ctx.ahora() });
        repo.guardarVacPlan(plan);
        repo.log(aprobar ? 'PLAN_VAC_APROBADO' : 'PLAN_VAC_RECHAZADO', s.clave, plan.id);
        notificar(repo, ctx, [plan.clave], aprobar
          ? { tipo: 'PLAN_VAC_APROBADA', ruta: 'vacaciones', titulo: 'Tu jefe aprobó tu planificación de vacaciones', texto: plan.planificados + ' días planificados.' }
          : { tipo: 'PLAN_VAC_RECHAZADA', ruta: 'vacaciones', titulo: 'Tu jefe pidió corregir tu planificación', texto: 'Motivo: ' + plan.motivo });
        return ok(vistaPlan(plan));
      }
    
      /** RRHH: cada empleado activo con el estado de su plan y su cumplimiento (planificado contra disfrutado). */
      function panelPlanificacionVac(repo, ctx, token, cicloId) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var hoy = hoyCaracas(ctx), ciclos = repo.vacCiclos();
        var ciclo = ciclos.filter(function (c) { return c.id === cicloId; })[0] || cicloActual(repo, hoy) || ciclos[0];
        if (!ciclo) return ok({ ciclo: null, filas: [], meses: [] });
        var planes = {}; repo.vacPlanes(ciclo.id).forEach(function (p) { planes[p.clave] = p; });
        var feriados = repo.feriados(), nombres = nombresPorClave(repo);
        var filas = repo.todosEmpleados().filter(function (e) { return e.estado !== 'Inactivo' && e.cedulaNumero; }).map(function (e) {
          var k = Empleados.claveCedula(e), p = planes[k];
          var cump = Planificacion.cumplimiento(p && p.estado === 'APROBADA' ? p.bloques : [], repo.vacSolicitudesDe(k), ciclo, feriados, hoy);
          return Object.assign({ clave: k, nombre: e.nombre, jefeNombre: e.jefe && nombres[e.jefe] ? nombres[e.jefe].nombre : '',
            estado: p ? p.estado : 'SIN_CARGAR', requeridos: p ? p.requeridos : null, cumplimiento: cump }, ubicacion(e));
        }).sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; });
        return ok({ ciclo: vistaCiclo(ciclo, hoy), filas: filas, meses: Planificacion.meses(ciclo.desde, ciclo.hasta), hoy: hoy });
      }
    
      /** RRHH: aviso a quienes aún no han enviado su planificación. */
      function recordarPlanificacionVac(repo, ctx, token, cicloId) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var ciclo = repo.vacCiclos().filter(function (c) { return c.id === cicloId; })[0];
        if (!ciclo) return err('NO_ENCONTRADO', 'No encontramos esa planificación.');
        var listos = {}; repo.vacPlanes(ciclo.id).forEach(function (p) { if (p.estado === 'ENVIADA' || p.estado === 'APROBADA') listos[p.clave] = true; });
        var faltan = repo.todosEmpleados().filter(function (e) { return e.estado !== 'Inactivo' && e.cedulaNumero && !listos[Empleados.claveCedula(e)]; })
          .map(function (e) { return Empleados.claveCedula(e); });
        if (faltan.length) notificar(repo, ctx, faltan, { tipo: 'PLAN_VAC_RECORDATORIO', ruta: 'vacaciones', titulo: 'Falta tu planificación de vacaciones',
          texto: ciclo.nombre + ': envíala a tu jefe antes del ' + fechaCorta(ciclo.cierra) + '.' });
        repo.log('PLAN_VAC_RECORDATORIO', s.clave, ciclo.id + ' · ' + faltan.length);
        return ok({ avisados: faltan.length });
      }
    
      /* ---------- Recibos de pago ---------- */
    
      var MAX_PDF_RECIBO = 3 * 1024 * 1024;   // base64 de una hoja: sobra con 3 MB
    
      function vistaLote(l, recibos) {
        var v = { id: l.id, concepto: l.concepto, empresa: l.empresa, estado: l.estado, creado: l.creado, publicado: l.publicado || 0, total: Number(l.total) || 0 };
        if (recibos) {
          v.cargados = recibos.length;
          v.vistos = recibos.filter(function (r) { return r.visto; }).length;
          v.conformes = recibos.filter(function (r) { return r.conforme; }).length;
        }
        return v;
      }
    
      /** RRHH: asigna las hojas leídas del PDF (cédula y nombre impresos) a los empleados. */
      function asignarRecibos(repo, ctx, token, hojas) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        if (!Array.isArray(hojas) || !hojas.length) return err('VALIDACION', 'El PDF no trae hojas.');
        var emps = repo.todosEmpleados();
        return ok({
          hojas: Recibos.asignarHojas(hojas, emps),
          empleados: emps.filter(function (e) { return e.cedulaNumero; }).map(function (e) {
            return { clave: Empleados.claveCedula(e), nombre: e.nombre, inactivo: e.estado === 'Inactivo' };
          }).sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; }),
        });
      }
    
      function crearLoteRecibos(repo, ctx, token, datos) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var concepto = String(datos && datos.concepto || '').replace(/\s+/g, ' ').trim();
        if (!concepto) return err('VALIDACION', 'Escribe el concepto (por ejemplo, «Nómina 1Q noviembre 2026»).');
        if (concepto.length > 80) return err('VALIDACION', 'El concepto es muy largo (máximo 80 caracteres).');
        var lote = { id: repo.nuevoIdLote(), concepto: concepto, empresa: String(datos.empresa || ''), total: Number(datos.total) || 0,
          estado: 'BORRADOR', creado: ctx.ahora(), por: s.clave, publicado: 0 };
        repo.guardarLote(lote);
        repo.log('RECIBOS_LOTE', s.clave, lote.id + ' · ' + concepto);
        return ok(vistaLote(lote, []));
      }
    
      /** Sube un grupo de hojas (PDF de una página en base64) a un lote en borrador. Repetir el envío no duplica. */
      function subirRecibos(repo, ctx, token, datos) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var lote = repo.lotePorId(datos && datos.lote);
        if (!lote) return err('NO_ENCONTRADO', 'No encontramos esa carga de recibos.');
        if (lote.estado !== 'BORRADOR') return err('TRANSICION', 'Esa carga ya fue publicada.');
        var previos = repo.recibosDeLote(lote.id), hechas = {};
        previos.forEach(function (r) { hechas[r.pagina] = true; });
        var nuevos = [], items = (datos && datos.items) || [];
        for (var i = 0; i < items.length; i++) {
          var it = items[i], pdf = String(it.pdf || '');
          if (hechas[it.pagina]) continue;
          var emp = repo.empleadoPorClave(String(it.clave || ''));
          if (!emp) return err('VALIDACION', 'La hoja ' + it.pagina + ' no tiene un colaborador válido asignado.');
          if (!pdf || pdf.length > MAX_PDF_RECIBO) return err('VALIDACION', 'La hoja ' + it.pagina + ' está vacía o es demasiado grande.');
          var archivo = repo.guardarArchivoRecibo(lote.concepto + ' - ' + Empleados.claveCedula(emp) + ' - hoja ' + it.pagina + '.pdf', pdf);
          nuevos.push({ id: repo.nuevoIdRecibo(), lote: lote.id, clave: Empleados.claveCedula(emp), nombre: emp.nombre, pagina: Number(it.pagina), archivo: archivo, creado: ctx.ahora(), visto: 0, conforme: 0 });
          hechas[it.pagina] = true;
        }
        if (nuevos.length) repo.agregarRecibos(nuevos);
        return ok({ guardados: nuevos.length, cargados: previos.length + nuevos.length });
      }
    
      function publicarLote(repo, ctx, token, id) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var lote = repo.lotePorId(id);
        if (!lote) return err('NO_ENCONTRADO', 'No encontramos esa carga de recibos.');
        if (lote.estado !== 'BORRADOR') return err('TRANSICION', 'Esa carga ya fue publicada.');
        var recibos = repo.recibosDeLote(id);
        if (!recibos.length) return err('VACIO', 'Esta carga no tiene recibos.');
        lote.estado = 'PUBLICADO'; lote.publicado = ctx.ahora();
        repo.guardarLote(lote);
        var claves = {}; recibos.forEach(function (r) { claves[r.clave] = true; });
        notificar(repo, ctx, Object.keys(claves), { tipo: 'RECIBO', ruta: 'recibos', titulo: 'Tienes un recibo de pago nuevo', texto: lote.concepto });
        repo.log('RECIBOS_PUBLICADOS', s.clave, id + ' · ' + recibos.length + ' recibos');
        return ok(vistaLote(lote, recibos));
      }
    
      function eliminarLote(repo, ctx, token, id) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var lote = repo.lotePorId(id);
        if (!lote) return err('NO_ENCONTRADO', 'No encontramos esa carga de recibos.');
        var recibos = repo.recibosDeLote(id);
        if (recibos.some(function (r) { return r.conforme; })) return err('VALIDACION', 'No se puede eliminar: hay colaboradores que ya confirmaron «Recibí conforme».');
        repo.eliminarLote(lote, recibos);
        repo.log('RECIBOS_ELIMINADOS', s.clave, id + ' · ' + lote.concepto);
        return ok({ id: id });
      }
    
      function listarLotes(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var porLote = {};
        repo.todosRecibos().forEach(function (r) { (porLote[r.lote] = porLote[r.lote] || []).push(r); });
        return ok(repo.lotes().sort(function (a, b) { return b.creado - a.creado; }).map(function (l) { return vistaLote(l, porLote[l.id] || []); }));
      }
    
      function detalleLote(repo, ctx, token, id) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var lote = repo.lotePorId(id);
        if (!lote) return err('NO_ENCONTRADO', 'No encontramos esa carga de recibos.');
        var recibos = repo.recibosDeLote(id);
        return ok({ lote: vistaLote(lote, recibos), recibos: recibos.sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; }).map(function (r) {
          return { id: r.id, clave: r.clave, nombre: r.nombre, pagina: r.pagina, visto: r.visto || 0, conforme: r.conforme || 0 };
        }) });
      }
    
      /** RRHH abre el recibo de cualquier persona (no cuenta como visto por el colaborador). */
      function verReciboRRHH(repo, ctx, token, id) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var r = repo.reciboPorId(id), lote = r && repo.lotePorId(r.lote);
        if (!r || !lote) return err('NO_ENCONTRADO', 'No encontramos ese recibo.');
        return ok({ pdf: repo.leerArchivoRecibo(r.archivo), archivo: 'Recibo ' + lote.concepto + ' - ' + r.nombre + '.pdf' });
      }
    
      function misRecibos(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var lotes = {};
        repo.lotes().forEach(function (l) { if (l.estado === 'PUBLICADO') lotes[l.id] = l; });
        return ok(repo.recibosDe(s.clave).filter(function (r) { return lotes[r.lote]; }).map(function (r) {
          var l = lotes[r.lote];
          return { id: r.id, concepto: l.concepto, empresa: l.empresa, publicado: l.publicado, visto: r.visto || 0, conforme: r.conforme || 0 };
        }).sort(function (a, b) { return b.publicado - a.publicado; }));
      }
    
      function reciboPropio(repo, s, id) {
        var r = repo.reciboPorId(id), lote = r && repo.lotePorId(r.lote);
        return r && lote && r.clave === s.clave && lote.estado === 'PUBLICADO' ? { r: r, lote: lote } : null;
      }
    
      /** El colaborador abre su recibo: la primera vez queda la fecha en que lo vio. */
      function verRecibo(repo, ctx, token, id) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var x = reciboPropio(repo, s, id);
        if (!x) return err('NO_ENCONTRADO', 'No encontramos ese recibo.');
        if (!x.r.visto) { x.r.visto = ctx.ahora(); repo.guardarRecibo(x.r); }
        return ok({ pdf: repo.leerArchivoRecibo(x.r.archivo), archivo: 'Recibo ' + x.lote.concepto + '.pdf', visto: x.r.visto, conforme: x.r.conforme || 0 });
      }
    
      /** «Recibí conforme»: el sello de entrega, con fecha y hora. */
      function confirmarRecibo(repo, ctx, token, id) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var x = reciboPropio(repo, s, id);
        if (!x) return err('NO_ENCONTRADO', 'No encontramos ese recibo.');
        if (!x.r.conforme) {
          x.r.visto = x.r.visto || ctx.ahora(); x.r.conforme = ctx.ahora();
          repo.guardarRecibo(x.r);
          repo.log('RECIBO_CONFORME', s.clave, x.r.id + ' · ' + x.lote.concepto);
        }
        return ok({ id: x.r.id, visto: x.r.visto, conforme: x.r.conforme });
      }
    
      /* ---------- Quincena: proceso completo de nómina (detalle, vacaciones, comisiones, cestaticket, complemento) ---------- */
    
      var PASOS_QUINCENA = ['detalle', 'vacaciones', 'comisiones', 'cestaticket', 'complemento'];
    
      function quincenaListar(repo, ctx, token) {
        if (!sesionRRHH(ctx, token)) return err('SESION', 'No autorizado.');
        return ok(repo.omegaQuincenas().map(function (q) {
          var pasos = q.pasos || {};
          return { id: q.id, mes: q.mes, quincena: Number(q.quincena), tasa: q.tasa, creada: q.creada, hechos: PASOS_QUINCENA.filter(function (p) { return pasos[p] && pasos[p].hecho; }).length };
        }).sort(function (a, b) { return a.id < b.id ? 1 : -1; }));
      }
    
      function quincenaVer(repo, ctx, token, id) {
        if (!sesionRRHH(ctx, token)) return err('SESION', 'No autorizado.');
        var q = quincenaOmega(repo, id);
        if (!q) return err('NO_ENCONTRADO', 'No existe esa quincena.');
        var v = vistaQuincena(repo, q, configOmega(repo)), pasos = q.pasos || {};
        var com = pasos.comisiones && pasos.comisiones.nomina ? repo.nominaEspecialPorId(pasos.comisiones.nomina) : null;
        return ok({ id: q.id, mes: q.mes, quincena: Number(q.quincena), tasa: q.tasa, pasos: pasos, orden: PASOS_QUINCENA, lotes: v.lotes, sin1Q: v.sin1Q, tasa1Q: v.tasa1Q,
          comisiones: com ? vistaNominaEsp(com) : null });
      }
    
      function quincenaAbrir(repo, ctx, token, mes, quincena, tasa) {
        var r = omegaAbrirQuincena(repo, ctx, token, mes, quincena, tasa);
        if (!r.ok) return r;
        return quincenaVer(repo, ctx, token, r.data.id);
      }
    
      /** Guarda el estado de un paso (hecho y un resumen corto que se muestra al volver). */
      function quincenaPaso(repo, ctx, token, id, paso, datos) {
        var s = sesionRRHH(ctx, token);
        if (!s) return err('SESION', 'No autorizado.');
        if (PASOS_QUINCENA.indexOf(paso) === -1) return err('VALIDACION', 'Paso desconocido.');
        var q = quincenaOmega(repo, id);
        if (!q) return err('NO_ENCONTRADO', 'No existe esa quincena.');
        q.pasos = q.pasos || {};
        var previo = q.pasos[paso] || {}, d = datos || {};
        var limpio = JSON.parse(JSON.stringify(d.resumen || {}));
        if (JSON.stringify(limpio).length > 20000) return err('VALIDACION', 'El resumen es demasiado grande.');
        q.pasos[paso] = Object.assign({}, previo, limpio, { hecho: d.hecho != null ? !!d.hecho : !!previo.hecho, cuando: ctx.ahora(), por: s.clave });
        q.actualizada = ctx.ahora();
        repo.guardarOmegaQuincena(q);
        return quincenaVer(repo, ctx, token, id);
      }
    
      /** Lo que cambiaría al cargar el detalle: ingresos, egresos y actualizados (sin guardar nada). */
      function previaDetalle(repo, ctx, token, filas) {
        if (!sesionRRHH(ctx, token)) return err('SESION', 'No autorizado.');
        if (!Array.isArray(filas) || !filas.length) return err('VALIDACION', 'El archivo no trae empleados.');
        var validas = filas.filter(function (f) { var c = Empleados.parsearCedula(f.cedula); return c.numero && c.numero.length >= 5; });
        var antes = {}; repo.todosEmpleados().forEach(function (e) { antes[Empleados.claveCedula(e)] = e; });
        var todos = repo.todosEmpleados(), completo = Empleados.esDetalleCompleto(todos, validas);
        var r = Empleados.fusionarDetalle(todos, validas, { inactivar: completo }), fecha = function (f) { return f ? ('0' + f.d).slice(-2) + '/' + ('0' + f.m).slice(-2) + '/' + f.y : ''; };
        var ingresos = [], reingresos = [], egresos = [];
        r.empleados.forEach(function (e) {
          var k = Empleados.claveCedula(e), a = antes[k], x = { clave: k, nombre: e.nombre, organizacion: e.organizacion || '', puesto: e.puesto || '', empresa: Empleados.empresaFideicomiso(e), ingreso: fecha(e.fechaIngreso) };
          if (!a) ingresos.push(x);
          else if (a.estado === 'Inactivo' && e.estado !== 'Inactivo') reingresos.push(x);
          else if (a.estado !== 'Inactivo' && e.estado === 'Inactivo') egresos.push(x);
        });
        return ok({ filas: validas.length, sinCedula: filas.length - validas.length, ingresos: ingresos, reingresos: reingresos, egresos: egresos, actualizados: r.resumen.actualizados, parcial: !completo, noVinieron: r.resumen.noVinieron || 0 });
      }
    
      /** Vacaciones con pago (aprobadas por el jefe o registradas) que se pagan en esta quincena. */
      function vacacionesQuincena(repo, ctx, token, id) {
        if (!sesionRRHH(ctx, token)) return err('SESION', 'No autorizado.');
        var lista = [];
        ['APROBADA_JEFE', 'REGISTRADA'].forEach(function (est) {
          repo.vacSolicitudesPorEstado(est).forEach(function (x) {
            var pagos = (x.imputacion || []).filter(function (i) { return i.pagaPeriodo; });
            var qPago = Omega.quincenaDePagoVacaciones(x.inicio), atrasada = est === 'APROBADA_JEFE' && qPago < id;
            if (!pagos.length || (qPago !== id && !atrasada)) return;
            var e = repo.empleadoPorClave(x.clave) || {};
            lista.push({ id: x.id, clave: x.clave, cedula: e.cedulaNumero || x.clave.slice(1), nombre: e.nombre || x.clave, empresa: e.nombre ? Empleados.empresaFideicomiso(e) : '',
              inicio: x.inicio, culminacion: x.culminacion, reintegro: x.reintegro, dias: x.dias, estado: x.estado, nomina: x.nomina || '', atrasada: atrasada, quincenaPago: qPago,
              periodos: pagos.map(function (i) { return { periodo: i.periodo, dias: i.diasDelPeriodo }; }) });
          });
        });
        lista.sort(function (a, b) { return a.inicio < b.inicio ? -1 : 1; });
        return ok(lista);
      }
    
      /* ---------- Omega Capital: cestaticket y Omega Transferencia por quincena, en 4 lotes ---------- */
    
      function configOmega(repo) {
        var c = repo.omegaConfig() || {}, num = function (k, def) { return c[k] != null && c[k] !== '' && isFinite(Number(c[k])) ? Number(c[k]) : def; };
        var empresas = {};
        Object.keys(Omega.EMPRESAS).forEach(function (e) {
          empresas[e] = { razonSocial: c['razonSocial_' + e] || Omega.EMPRESAS[e].razonSocial, rif: c['rif_' + e] || Omega.EMPRESAS[e].rif };
        });
        return { empresas: empresas, parametros: { cestaticket: num('cestaticket', Omega.PARAMETROS.cestaticket), comision: num('comision', Omega.PARAMETROS.comision),
          iva: num('iva', Omega.PARAMETROS.iva), retencion: num('retencion', Omega.PARAMETROS.retencion) } };
      }
    
      function personasOmega(repo) {
        var sin = repo.omegaSinTarjeta();
        return repo.todosEmpleados().filter(function (e) { return e.estado !== 'Inactivo' && !e.fueraNomina; }).map(function (e) {
          var clave = Empleados.claveCedula(e);
          return { clave: clave, cedula: e.cedulaNumero, nombre: e.nombre, empresa: Empleados.empresaFideicomiso(e), fechaIngreso: e.fechaIngreso, sinTarjeta: !!sin[clave],
            organizacion: e.organizacion || '', puesto: e.puesto || '' };
        });
      }
    
      function quincenaOmega(repo, id) {
        var q = repo.omegaQuincena(id);
        if (!q) return null;
        q.lotes = q.lotes || {}; q.ajustes = q.ajustes || {};
        return q;
      }
    
      /** Lo pagado (validado) en la 1Q del mismo mes, por lote y persona. */
      function pagado1Q(repo, mes) {
        var q1 = quincenaOmega(repo, Omega.idQuincena(mes, 1)), r = {};
        if (!q1) return { existe: false, pagado: r, validados: {} };
        Omega.LOTES.forEach(function (l) {
          if (!q1.lotes[l.id] || q1.lotes[l.id].estado !== 'VALIDADO') return;
          r[l.id] = {}; repo.omegaPagos(q1.id, l.id).forEach(function (x) { r[l.id][x.clave] = Omega.r2(x.montoBs - ((x.detalle && x.detalle.adicionalBs) || 0)); });   // lo adicional de la 1Q no se descuenta
        });
        var val = {}; Omega.LOTES.forEach(function (l) { val[l.id] = !!(q1.lotes[l.id] && q1.lotes[l.id].estado === 'VALIDADO'); });
        return { existe: true, pagado: r, validados: val };
      }
    
      /** Líneas de un lote: guardadas si está validado; si no, calculadas con los datos actuales y los ajustes. */
      function lineasLote(repo, q, loteId, cfg, cache) {
        if (q.lotes[loteId] && q.lotes[loteId].estado === 'VALIDADO') {
          return repo.omegaPagos(q.id, loteId).map(function (x) { return Object.assign({}, x, { excluida: false }); });
        }
        if (!cache.calc) {
          var benef = {}; repo.omegaBeneficios().forEach(function (b) { benef[b.clave] = b; });
          var p1 = Number(q.quincena) === 2 ? pagado1Q(repo, q.mes) : { pagado: {} };
          cache.calc = Omega.lineasQuincena(personasOmega(repo), benef, q.mes, q.quincena, q.tasa, p1.pagado, cfg.parametros, q.tasa1Q);
        }
        var aj = q.ajustes[loteId] || {};
        var vistos = {};
        var lineas = (cache.calc[loteId] || []).map(function (l) {
          vistos[l.clave] = true;
          var a = aj[l.clave] || {}, x = Object.assign({}, l, { excluida: !!a.excluir, calculado: l.montoBs, adicional: Number(a.adicional) || 0, notaAdicional: a.nota || '' });
          // anticipo de la 1Q puesto a mano (2Q): el monto pasa a ser el mes completo a la tasa menos ese anticipo
          if (Number(q.quincena) === 2 && a.anticipo != null) { x.anticipoBs = Omega.r2(a.anticipo); x.anticipoOrigen = 'manual'; x.calculado = x.montoBs = Math.max(0, Omega.r2(l.usd * q.tasa - a.anticipo)); }
          if (a.monto != null && a.monto !== '') { x.montoBs = Omega.r2(a.monto); x.ajustado = true; }
          if (x.adicional) x.montoBs = Omega.r2(x.montoBs + x.adicional);
          return x;
        });
        // personas agregadas a mano en este lote (solo un monto adicional de esta quincena)
        Object.keys(aj).forEach(function (k) {
          var a = aj[k]; if (vistos[k] || !a.agregada) return;
          lineas.push({ clave: k, cedula: a.cedula || k.slice(1), nombre: a.nombre || k, usd: 0, montoBs: Omega.r2(a.adicional), calculado: 0, adicional: Number(a.adicional) || 0,
            notaAdicional: a.nota || '', agregada: true, excluida: !!a.excluir, anticipoBs: 0, dias: 0, detalle: {} });
        });
        return lineas;
      }
    
      function resumenLote(lineas, cfg) {
        var validas = lineas.filter(function (l) { return !l.excluida && l.montoBs > 0; });
        var subtotal = validas.reduce(function (t, l) { return t + l.montoBs; }, 0);
        var avisos = 0, errores = 0;
        lineas.forEach(function (l) { if (l.excluida) return; Omega.revisarLinea(l).forEach(function (a) { if (a.tipo === 'error') errores++; else avisos++; }); });
        return { personas: validas.length, excluidas: lineas.filter(function (l) { return l.excluida; }).length, usd: Omega.r2(validas.reduce(function (t, l) { return t + (Number(l.usd) || 0); }, 0)),
          totales: Omega.totalesOmega(subtotal, cfg.parametros), avisos: avisos, errores: errores };
      }
    
      function vistaQuincena(repo, q, cfg) {
        var cache = {}, p1 = Number(q.quincena) === 2 ? pagado1Q(repo, q.mes) : null;
        return {
          id: q.id, mes: q.mes, quincena: Number(q.quincena), tasa: q.tasa, tasa1Q: Number(q.tasa1Q) || 0, creada: q.creada, por: q.por,
          sin1Q: !!(p1 && !p1.existe),
          lotes: Omega.LOTES.map(function (l) {
            var st = q.lotes[l.id] || {};
            return Object.assign({ id: l.id, nombre: l.nombre, tipo: l.tipo, empresa: l.empresa, estado: st.estado || 'PENDIENTE', validado: st.cuando || 0, validadoPor: st.por || '',
              falta1Q: !!(p1 && p1.existe && !p1.validados[l.id]) }, resumenLote(lineasLote(repo, q, l.id, cfg, cache), cfg));
          }),
        };
      }
    
      function sesionRRHH(ctx, token) { return leerToken(ctx, token, ['RRHH', 'ADMIN']); }
    
      function omegaInicio(repo, ctx, token) {
        if (!sesionRRHH(ctx, token)) return err('SESION', 'No autorizado.');
        var cfg = configOmega(repo), sin = repo.omegaSinTarjeta();
        var activos = {}; personasOmega(repo).forEach(function (p) { activos[p.clave] = true; });
        return ok({
          config: cfg, lotes: Omega.LOTES,
          quincenas: repo.omegaQuincenas().map(function (q) {
            q.lotes = q.lotes || {};
            var val = Omega.LOTES.filter(function (l) { return q.lotes[l.id] && q.lotes[l.id].estado === 'VALIDADO'; }).length;
            return { id: q.id, mes: q.mes, quincena: Number(q.quincena), tasa: q.tasa, validados: val, creada: q.creada };
          }).sort(function (a, b) { return a.id < b.id ? 1 : -1; }),
          beneficiosCargados: repo.omegaBeneficios().length,
          sinTarjeta: Object.keys(sin).filter(function (k) { return activos[k]; }).length,
        });
      }
    
      /* Nuevos beneficiarios de Omega (formato de registro V10.1): quiénes faltan por registrar y sus datos para el TXT */
      var NOMBRE_ARCHIVO_OMEGA = { PCA: 'PROSEIN', AIV: 'AUSTRAL' };
      function registradosOmega(repo, empresa) { try { return JSON.parse(repo.omegaConfig()['registrados_' + empresa] || '{}'); } catch (e) { return {}; } }
      function partirNombre(nombre) {
        var p = String(nombre || '').trim().split(/\s+/);
        if (p.length >= 4) return { nombre1: p[0], nombre2: p.slice(1, p.length - 2).join(' '), apellido1: p[p.length - 2], apellido2: p[p.length - 1] };
        if (p.length === 3) return { nombre1: p[0], nombre2: '', apellido1: p[1], apellido2: p[2] };
        return { nombre1: p[0] || '', nombre2: '', apellido1: p[1] || '', apellido2: '' };
      }
      function omegaNuevosBeneficiarios(repo, ctx, token, empresa) {
        if (!sesionRRHH(ctx, token)) return err('SESION', 'No autorizado.');
        if (!Omega.EMPRESAS[empresa]) return err('VALIDACION', 'Elige la empresa.');
        var cfg = configOmega(repo), c = repo.omegaConfig(), reg = registradosOmega(repo, empresa), sin = repo.omegaSinTarjeta(), hoy = hoyCaracas(ctx);
        var hace60 = Vacaciones.sumarDiasTxt(hoy, -60);
        var personas = repo.todosEmpleados().filter(function (e) { return e.estado !== 'Inactivo' && !e.fueraNomina && Empleados.empresaFideicomiso(e) === empresa; }).map(function (e) {
          var k = Empleados.claveCedula(e), pf = repo.perfil ? repo.perfil(k) : null, dat = (pf && pf.datos) || {}, f = e.fechaIngreso, n = e.fechaNacimiento;
          var ingreso = f ? fechaIso(f) : '';
          return Object.assign({ clave: k, nombre: e.nombre, tipo: e.cedulaLetra || 'V', cedula: e.cedulaNumero, sexo: /^F/i.test(e.genero || '') ? 'F' : /^M/i.test(e.genero || '') ? 'M' : '',
            nacimiento: n ? fechaIso(n) : '', correo: (dat.contacto && dat.contacto.correo) || '', celular: (dat.contacto && dat.contacto.telefono) || '', cuenta: (dat.personales && dat.personales.cuenta) || '',
            ingreso: ingreso, reciente: !!ingreso && ingreso >= hace60, sinTarjeta: !!sin[k], registrado: reg[k] || null }, partirNombre(e.nombre));
        }).sort(function (a, b) { return (b.ingreso || '') < (a.ingreso || '') ? -1 : 1; });
        return ok({ empresa: { id: empresa, nombreArchivo: c['nombreArchivo_' + empresa] || NOMBRE_ARCHIVO_OMEGA[empresa], rif: cfg.empresas[empresa].rif, correo: c.correoBeneficiarios || 'GESTIONHUMANA@PROSEIN.COM' },
          personas: personas });
      }
      /** Después de generar el TXT: quedan marcadas como registradas en Omega (ya no se proponen). */
      function omegaMarcarRegistrados(repo, ctx, token, empresa, claves, archivo, opciones) {
        var s = sesionRRHH(ctx, token);
        if (!s) return err('SESION', 'No autorizado.');
        if (!Omega.EMPRESAS[empresa]) return err('VALIDACION', 'Elige la empresa.');
        var reg = registradosOmega(repo, empresa), cuando = hoyCaracas(ctx), cambio = {};
        (claves || []).slice(0, 500).forEach(function (k) { if (repo.empleadoPorClave(k)) reg[k] = { fecha: cuando, archivo: String(archivo || '').slice(0, 60) }; });
        cambio['registrados_' + empresa] = JSON.stringify(reg);
        if (opciones && opciones.correo) cambio.correoBeneficiarios = String(opciones.correo).trim().toUpperCase().slice(0, 80);
        if (opciones && opciones.nombreArchivo) cambio['nombreArchivo_' + empresa] = String(opciones.nombreArchivo).trim().toUpperCase().slice(0, 40);
        repo.guardarOmegaConfig(cambio);
        repo.log('OMEGA_BENEFICIARIOS', s.clave, empresa + ' · ' + (claves || []).length + ' · ' + archivo);
        return ok({ registrados: (claves || []).length });
      }
    
      function omegaGuardarConfig(repo, ctx, token, d) {
        var s = sesionRRHH(ctx, token);
        if (!s) return err('SESION', 'No autorizado.');
        var c = {};
        Object.keys(Omega.EMPRESAS).forEach(function (e) {
          var x = (d.empresas || {})[e]; if (!x) return;
          if (x.rif != null) {
            var rif = String(x.rif).replace(/[-\s]/g, '').toUpperCase();
            if (rif && !/^[JGVE]\d{9}$/.test(rif)) return (c.error = 'El RIF de ' + e + ' debe ser una letra (J, G, V o E) y 9 dígitos. Ejemplo: J001417710.');
            c['rif_' + e] = rif;
          }
          if (x.razonSocial != null) c['razonSocial_' + e] = String(x.razonSocial).trim();
        });
        if (c.error) return err('VALIDACION', c.error);
        ['cestaticket', 'comision', 'iva', 'retencion'].forEach(function (k) {
          var v = (d.parametros || {})[k]; if (v == null || v === '') return;
          var n = Number(String(v).replace(',', '.')); if (isFinite(n) && n >= 0) c[k] = n;
        });
        repo.guardarOmegaConfig(c);
        repo.log('OMEGA_CONFIG', s.clave, Object.keys(c).join(','));
        return omegaInicio(repo, ctx, token);
      }
    
      /** Personas activas con su marca de tarjeta (para marcar a quién le falta). */
      function omegaTarjetas(repo, ctx, token) {
        if (!sesionRRHH(ctx, token)) return err('SESION', 'No autorizado.');
        var hoy = new Date(ctx.ahora() - 4 * 3600e3), limite = (hoy.getUTCFullYear() * 12 + hoy.getUTCMonth() + 1) - 2;
        return ok(personasOmega(repo).map(function (p) {
          var f = p.fechaIngreso;
          return { clave: p.clave, nombre: p.nombre, empresa: p.empresa, organizacion: p.organizacion, sinTarjeta: p.sinTarjeta,
            ingreso: f ? ('0' + f.d).slice(-2) + '/' + ('0' + f.m).slice(-2) + '/' + f.y : '', reciente: !!(f && f.y * 12 + f.m >= limite) };
        }).sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; }));
      }
    
      function omegaMarcarTarjeta(repo, ctx, token, claves, sinTarjeta) {
        var s = sesionRRHH(ctx, token);
        if (!s) return err('SESION', 'No autorizado.');
        var n = 0;
        (claves || []).forEach(function (c) {
          var e = repo.empleadoPorClave(c);
          if (!e) return;
          repo.marcarOmegaSinTarjeta(Empleados.claveCedula(e), e.nombre, !!sinTarjeta, s.clave, ctx.ahora()); n++;
        });
        return ok({ cambiados: n });
      }
    
      function omegaAbrirQuincena(repo, ctx, token, mes, quincena, tasa) {
        var s = sesionRRHH(ctx, token);
        if (!s) return err('SESION', 'No autorizado.');
        quincena = Number(quincena); tasa = Number(String(tasa == null ? '' : tasa).replace(',', '.'));
        if (!Omega.esMes(mes) || (quincena !== 1 && quincena !== 2)) return err('VALIDACION', 'Elige el mes y la quincena.');
        if (!(tasa > 0)) return err('VALIDACION', 'Escribe la tasa estimada (Bs. por $).');
        var id = Omega.idQuincena(mes, quincena);
        if (repo.omegaQuincena(id)) return err('DUPLICADO', 'Esa quincena ya está abierta.');
        var q = { id: id, mes: mes, quincena: quincena, tasa: Omega.r2(tasa), lotes: {}, ajustes: {}, creada: ctx.ahora(), por: s.clave, actualizada: ctx.ahora() };
        repo.guardarOmegaQuincena(q);
        repo.log('OMEGA_QUINCENA', s.clave, id + ' · tasa ' + q.tasa);
        return omegaQuincena(repo, ctx, token, id);
      }
    
      function omegaQuincena(repo, ctx, token, id) {
        if (!sesionRRHH(ctx, token)) return err('SESION', 'No autorizado.');
        var q = quincenaOmega(repo, id);
        if (!q) return err('NO_ENCONTRADO', 'No existe esa quincena.');
        return ok(vistaQuincena(repo, q, configOmega(repo)));
      }
    
      function omegaCambiarTasa(repo, ctx, token, id, tasa) {
        var s = sesionRRHH(ctx, token);
        if (!s) return err('SESION', 'No autorizado.');
        var q = quincenaOmega(repo, id);
        if (!q) return err('NO_ENCONTRADO', 'No existe esa quincena.');
        if (Object.keys(q.lotes).some(function (k) { return q.lotes[k].estado === 'VALIDADO'; })) return err('VALIDADO', 'Ya hay lotes validados con la tasa actual: reábrelos para cambiarla.');
        tasa = Number(String(tasa).replace(',', '.'));
        if (!(tasa > 0)) return err('VALIDACION', 'Escribe la tasa estimada.');
        q.tasa = Omega.r2(tasa); q.actualizada = ctx.ahora();
        repo.guardarOmegaQuincena(q);
        return omegaQuincena(repo, ctx, token, id);
      }
    
      /**
       * 2.ª quincena cuya 1.ª no se hizo en el CAC: la tasa con la que se pagó el anticipo de la 1Q.
       * Con ella se estima el anticipo de cada persona (50 % del mes en $). 0 o vacío la quita.
       */
      function omegaAnticipo1Q(repo, ctx, token, id, tasa1Q) {
        var s = sesionRRHH(ctx, token);
        if (!s) return err('SESION', 'No autorizado.');
        var q = quincenaOmega(repo, id);
        if (!q) return err('NO_ENCONTRADO', 'No existe esa quincena.');
        if (Number(q.quincena) !== 2) return err('VALIDACION', 'El anticipo de la 1.ª quincena solo se descuenta en la 2.ª.');
        if (Object.keys(q.lotes).some(function (k) { return q.lotes[k].estado === 'VALIDADO'; })) return err('VALIDADO', 'Ya hay lotes validados: reábrelos para cambiar el anticipo.');
        var t = tasa1Q == null || tasa1Q === '' ? 0 : Number(String(tasa1Q).replace(/\./g, '').replace(',', '.'));
        if (!(t >= 0) || !isFinite(t)) return err('VALIDACION', 'Escribe la tasa con la que se pagó la 1.ª quincena.');
        q.tasa1Q = Omega.r2(t); q.actualizada = ctx.ahora();
        repo.guardarOmegaQuincena(q);
        repo.log('OMEGA_ANTICIPO_1Q', s.clave, q.id + ' · tasa ' + q.tasa1Q);
        return omegaQuincena(repo, ctx, token, id);
      }
    
      function omegaEliminarQuincena(repo, ctx, token, id) {
        var s = sesionRRHH(ctx, token);
        if (!s) return err('SESION', 'No autorizado.');
        var q = quincenaOmega(repo, id);
        if (!q) return err('NO_ENCONTRADO', 'No existe esa quincena.');
        if (Object.keys(q.lotes).some(function (k) { return q.lotes[k].estado === 'VALIDADO'; })) return err('VALIDADO', 'Tiene lotes validados: reábrelos antes de eliminarla.');
        repo.eliminarOmegaQuincena(id);
        repo.log('OMEGA_ELIMINAR', s.clave, id);
        return ok({ eliminada: id });
      }
    
      function omegaLote(repo, ctx, token, id, loteId) {
        if (!sesionRRHH(ctx, token)) return err('SESION', 'No autorizado.');
        var q = quincenaOmega(repo, id), l = Omega.lote(loteId);
        if (!q || !l) return err('NO_ENCONTRADO', 'No existe ese lote.');
        var cfg = configOmega(repo), lineas = lineasLote(repo, q, loteId, cfg, {});
        var st = q.lotes[loteId] || {};
        return ok({ quincena: { id: q.id, mes: q.mes, quincena: Number(q.quincena), tasa: q.tasa }, lote: l, estado: st.estado || 'PENDIENTE', validado: st.cuando || 0,
          empresa: cfg.empresas[l.empresa], parametros: cfg.parametros, resumen: resumenLote(lineas, cfg),
          lineas: lineas.map(function (x) { return Object.assign({}, x, { avisos: x.excluida ? [] : Omega.revisarLinea(x) }); }) });
      }
    
      /** Excluye a una persona del lote o cambia su monto en Bs. (cambio: { excluir: bool } o { monto: n | null }). */
      function omegaAjustarLinea(repo, ctx, token, id, loteId, clave, cambio) {
        var s = sesionRRHH(ctx, token);
        if (!s) return err('SESION', 'No autorizado.');
        var q = quincenaOmega(repo, id);
        if (!q || !Omega.lote(loteId)) return err('NO_ENCONTRADO', 'No existe ese lote.');
        if (q.lotes[loteId] && q.lotes[loteId].estado === 'VALIDADO') return err('VALIDADO', 'El lote ya está validado: reábrelo para cambiarlo.');
        var aj = q.ajustes[loteId] = q.ajustes[loteId] || {}, a = aj[clave] = aj[clave] || {};
        if (cambio && cambio.excluir != null) { if (cambio.excluir) a.excluir = true; else delete a.excluir; }
        if (cambio && 'adicional' in cambio) {
          var ad = cambio.adicional == null || cambio.adicional === '' ? 0 : Number(String(cambio.adicional).replace(/\./g, '').replace(',', '.'));
          if (!isFinite(ad)) return err('VALIDACION', 'Monto adicional no válido.');
          if (ad) { a.adicional = Omega.r2(ad); a.nota = String(cambio.nota || a.nota || '').slice(0, 120); } else { delete a.adicional; delete a.nota; }
          if (cambio.agregar) {
            var e = repo.empleadoPorClave(clave);
            if (!e) return err('NO_ENCONTRADO', 'No encontramos a esa persona.');
            a.agregada = true; a.nombre = e.nombre; a.cedula = e.cedulaNumero;
          }
          if (a.agregada && !a.adicional) delete aj[clave];
        }
        if (cambio && 'anticipo' in cambio) {
          if (Number(q.quincena) !== 2) return err('VALIDACION', 'El anticipo solo se descuenta en la 2.ª quincena.');
          var an = cambio.anticipo == null || cambio.anticipo === '' ? null : Number(String(cambio.anticipo).replace(/\./g, '').replace(',', '.'));
          if (an == null) delete a.anticipo; else if (isFinite(an) && an >= 0) { a.anticipo = Omega.r2(an); delete a.monto; } else return err('VALIDACION', 'Anticipo no válido.');
        }
        if (cambio && 'monto' in cambio) {
          var m = cambio.monto == null || cambio.monto === '' ? null : Number(String(cambio.monto).replace(/\./g, '').replace(',', '.'));
          if (m == null) delete a.monto; else if (isFinite(m) && m >= 0) a.monto = Omega.r2(m); else return err('VALIDACION', 'Monto no válido.');
        }
        if (!Object.keys(a).length) delete aj[clave];
        q.actualizada = ctx.ahora();
        repo.guardarOmegaQuincena(q);
        return omegaLote(repo, ctx, token, id, loteId);
      }
    
      /** Valida el lote: congela personas y montos (los de 1Q se descuentan en la 2Q) y permite generar el TXT. */
      function omegaValidarLote(repo, ctx, token, id, loteId) {
        var s = sesionRRHH(ctx, token);
        if (!s) return err('SESION', 'No autorizado.');
        var q = quincenaOmega(repo, id), l = Omega.lote(loteId);
        if (!q || !l) return err('NO_ENCONTRADO', 'No existe ese lote.');
        if (q.lotes[loteId] && q.lotes[loteId].estado === 'VALIDADO') return err('VALIDADO', 'Ese lote ya está validado.');
        if (Number(q.quincena) === 2) {
          var p1 = pagado1Q(repo, q.mes);
          if (p1.existe && !p1.validados[loteId]) return err('VALIDACION', 'Primero valida el lote «' + l.nombre + '» de la 1.ª quincena: la 2.ª descuenta lo pagado allí.');
        }
        var cfg = configOmega(repo), lineas = lineasLote(repo, q, loteId, cfg, {}).filter(function (x) { return !x.excluida && x.montoBs > 0; });
        if (!lineas.length) return err('VACIO', 'El lote no tiene montos para pagar.');
        var errores = lineas.filter(function (x) { return Omega.revisarLinea(x).some(function (a) { return a.tipo === 'error'; }); });
        if (errores.length) return err('VALIDACION', 'Hay ' + errores.length + ' persona(s) con cédula no válida: corrígelas en Empleados o exclúyelas.');
        var ahora = ctx.ahora();
        repo.quitarOmegaPagos(id, loteId);
        repo.agregarOmegaPagos(lineas.map(function (x) {
          return { quincena: id, lote: loteId, clave: x.clave, cedula: x.cedula, nombre: x.nombre, usd: x.usd, montoBs: x.montoBs, anticipoBs: x.anticipoBs || 0,
            dias: x.dias, detalle: Object.assign({}, x.detalle, x.adicional ? { adicionalBs: x.adicional, notaAdicional: x.notaAdicional } : {}), validado: ahora };
        }));
        var total = Omega.r2(lineas.reduce(function (t, x) { return t + x.montoBs; }, 0));
        q.lotes[loteId] = { estado: 'VALIDADO', cuando: ahora, por: s.clave, personas: lineas.length, total: total };
        q.actualizada = ahora;
        repo.guardarOmegaQuincena(q);
        repo.log('OMEGA_VALIDAR', s.clave, id + ' · ' + loteId + ' · ' + lineas.length + ' · ' + total);
        return omegaLote(repo, ctx, token, id, loteId);
      }
    
      function omegaReabrirLote(repo, ctx, token, id, loteId) {
        var s = sesionRRHH(ctx, token);
        if (!s) return err('SESION', 'No autorizado.');
        var q = quincenaOmega(repo, id);
        if (!q || !Omega.lote(loteId)) return err('NO_ENCONTRADO', 'No existe ese lote.');
        if (!q.lotes[loteId] || q.lotes[loteId].estado !== 'VALIDADO') return err('VALIDACION', 'Ese lote no está validado.');
        if (Number(q.quincena) === 1) {
          var q2 = quincenaOmega(repo, Omega.idQuincena(q.mes, 2));
          if (q2 && q2.lotes[loteId] && q2.lotes[loteId].estado === 'VALIDADO') return err('VALIDACION', 'La 2.ª quincena de este lote ya está validada: reábrela primero.');
        }
        repo.quitarOmegaPagos(id, loteId);
        delete q.lotes[loteId]; q.actualizada = ctx.ahora();
        repo.guardarOmegaQuincena(q);
        repo.log('OMEGA_REABRIR', s.clave, id + ' · ' + loteId);
        return omegaLote(repo, ctx, token, id, loteId);
      }
    
      /** Reemplaza la lista de beneficios en $ de Omega Transferencia con las filas del Excel. */
      function omegaImportarBeneficios(repo, ctx, token, filas) {
        var s = sesionRRHH(ctx, token);
        if (!s) return err('SESION', 'No autorizado.');
        if (!filas || !filas.length) return err('VALIDACION', 'El archivo no trae personas.');
        var todos = repo.todosEmpleados(), porNumero = {}, porNombre = {};
        todos.forEach(function (e) {
          var n = String(e.cedulaNumero).replace(/^0+/, '');
          if (!porNumero[n] || porNumero[n].estado === 'Inactivo') porNumero[n] = e;
          porNombre[e.nombreNorm] = porNombre[e.nombreNorm] === undefined ? e : null;
        });
        var lista = [], noEncontrados = [], usados = {}, porNombreN = 0;
        filas.forEach(function (f) {
          var c = Empleados.parsearCedula(f.cedula), e = c.numero ? porNumero[c.numero] : null;
          if (!e) { var d = String(f.cedula).replace(/\D/g, ''); if (d.length === 9) e = porNumero[d.slice(0, 8).replace(/^0+/, '')] || null; }
          if (!e && f.nombre && porNombre[Empleados.normalizarNombre(f.nombre)]) { e = porNombre[Empleados.normalizarNombre(f.nombre)]; porNombreN++; }
          if (!e) { noEncontrados.push({ cedula: String(f.cedula), nombre: f.nombre || '' }); return; }
          var clave = Empleados.claveCedula(e);
          if (usados[clave]) return; usados[clave] = true;
          var b = { clave: clave, nombre: e.nombre, actualizado: ctx.ahora(), por: s.clave };
          Omega.ADICIONALES.forEach(function (k) { b[k] = Omega.r2(Math.max(0, Number(f[k]) || 0)); });
          lista.push(b);
        });
        if (!lista.length) return err('VALIDACION', 'Ninguna cédula del archivo coincide con los empleados cargados.');
        repo.reemplazarOmegaBeneficios(lista);
        repo.log('OMEGA_BENEFICIOS', s.clave, lista.length + ' personas');
        return ok({ cargados: lista.length, porNombre: porNombreN, noEncontrados: noEncontrados });
      }
    
      function omegaBeneficios(repo, ctx, token) {
        if (!sesionRRHH(ctx, token)) return err('SESION', 'No autorizado.');
        return ok(repo.omegaBeneficios().sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; }));
      }
    
      /** Cambia los montos en $ de una persona (montos: { complemento, vehiculo, bono, comisiones }). */
      function omegaEditarBeneficio(repo, ctx, token, clave, montos) {
        var s = sesionRRHH(ctx, token);
        if (!s) return err('SESION', 'No autorizado.');
        var e = repo.empleadoPorClave(clave);
        if (!e) return err('NO_ENCONTRADO', 'No encontramos a esa persona.');
        var k0 = Empleados.claveCedula(e);
        var b = repo.omegaBeneficios().filter(function (x) { return x.clave === k0; })[0] || { clave: k0 };
        Omega.ADICIONALES.forEach(function (k) { if (montos && montos[k] != null && montos[k] !== '') b[k] = Omega.r2(Math.max(0, Number(String(montos[k]).replace(',', '.')) || 0)); else if (b[k] == null) b[k] = 0; });
        b.nombre = e.nombre; b.actualizado = ctx.ahora(); b.por = s.clave;
        repo.guardarOmegaBeneficio(b);
        return ok(b);
      }
    
      /* ---------- Nóminas especiales: el jefe solicita un pago especial y Gestión Humana lo registra en la nómina ---------- */
    
      var MONEDAS_NOMINA = ['Bs.', '$'];
      function vistaNominaEsp(n) {
        return { id: n.id, concepto: n.concepto, moneda: n.moneda, fechaPago: n.fechaPago, observacion: n.observacion, items: n.items, total: n.total, personas: n.personas,
          verificacion: n.verificacion || null, estado: n.estado, solicitadaPor: n.solicitadaPor, solicitadaPorNombre: n.solicitadaPorNombre, solicitada: n.solicitada,
          atendidaPor: n.atendidaPor, atendidaPorNombre: n.atendidaPorNombre, atendida: n.atendida, referencia: n.referencia, motivo: n.motivo };
      }
      function nombreUsuario(repo, clave) {
        var d = digitos(clave), e = repo.empleadoPorClave('V' + d) || repo.empleadoPorClave('E' + d);
        if (e) return e.nombre;
        var u = repo.todosUsuarios().filter(function (x) { return digitos(x.cedula) === d; })[0];
        return u ? u.nombre : d;
      }
    
      /** Solicitud de una nómina de pago especial. datos: { concepto, moneda, fechaPago, observacion, items: [{ clave, monto }] } */
      function solicitarNominaEspecial(repo, ctx, token, datos) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        datos = datos || {};
        var concepto = String(datos.concepto || '').trim().slice(0, 120);
        if (!concepto) return err('VALIDACION', 'Escribe el concepto del pago (por ejemplo, «Bono por cierre de inventario»).');
        var moneda = MONEDAS_NOMINA.indexOf(datos.moneda) !== -1 ? datos.moneda : 'Bs.';
        var fechaPago = /^\d{4}-\d{2}-\d{2}$/.test(String(datos.fechaPago || '')) ? datos.fechaPago : '';
        var vistos = {}, items = [], errores = [];
        var alias = {};
        (datos.items || []).forEach(function (it) {
          var e = it.clave ? repo.empleadoPorClave(it.clave) : null, monto = Math.round((Number(it.monto) || 0) * 100) / 100;
          if (!e && !it.clave && it.cedula) {   // persona que no está en el CAC (la escribe Gestión Humana)
            var ced = Empleados.numeroDeCedulaTexto(it.cedula), nom = String(it.nombre || '').trim().toUpperCase();
            if (!ced || !nom) { errores.push('Falta la cédula o el nombre de una persona escrita a mano.'); return; }
            if (vistos['V' + ced]) { errores.push(nom + ' está repetido.'); return; }
            vistos['V' + ced] = true;
            if (!(monto > 0)) { errores.push('Falta el monto de ' + nom + '.'); return; }
            items.push({ clave: 'V' + ced, cedula: ced, cedulaLetra: 'V', nombre: nom, empresa: '', organizacion: '', monto: monto, manual: true });
            return;
          }
          if (!e) { errores.push('No encontramos a ' + (it.clave || 'una persona') + '.'); return; }
          (it.nombresReporte || []).forEach(function (n) { var k = Comisiones.clave(n); if (k && k !== Comisiones.clave(e.nombre)) alias[k] = Empleados.claveCedula(e); });
          var clave = Empleados.claveCedula(e);
          if (vistos[clave]) { errores.push(e.nombre + ' está repetido.'); return; }
          vistos[clave] = true;
          if (!(monto > 0)) { errores.push('Falta el monto de ' + e.nombre + '.'); return; }
          if (e.estado === 'Inactivo') { errores.push(e.nombre + ' ya no está activo.'); return; }
          items.push({ clave: clave, cedula: e.cedulaNumero, cedulaLetra: e.cedulaLetra, nombre: e.nombre, empresa: Empleados.empresaFideicomiso(e), organizacion: e.organizacion || '', monto: monto });
        });
        if (errores.length) return err('VALIDACION', errores[0]);
        if (!items.length) return err('VALIDACION', 'Agrega al menos una persona con su monto.');
        var n = { id: repo.nuevoIdNominaEsp(), concepto: concepto, moneda: moneda, fechaPago: fechaPago, observacion: String(datos.observacion || '').trim().slice(0, 500),
          items: items, personas: items.length, total: Math.round(items.reduce(function (t, x) { return t + x.monto; }, 0) * 100) / 100,
          estado: 'SOLICITADA', solicitadaPor: s.clave, solicitadaPorNombre: nombreUsuario(repo, s.clave), solicitada: ctx.ahora() };
        repo.guardarNominaEspecial(n);
        if (Object.keys(alias).length && repo.guardarAliasComisiones) repo.guardarAliasComisiones(alias);
        repo.log('NOMINA_ESP_SOLICITUD', s.clave, n.id + ' · ' + n.personas + ' · ' + n.total);
        var destinos = repo.todosUsuarios().map(function (u) { return digitos(u.cedula); }).filter(function (d) { return d && d !== digitos(s.clave); }).map(function (d) { return 'V' + d; });
        notificar(repo, ctx, destinos, { tipo: 'NOMINA_ESPECIAL', titulo: 'Nómina especial por registrar', texto: n.solicitadaPorNombre + ' solicitó «' + concepto + '» para ' + n.personas + ' persona' + (n.personas === 1 ? '' : 's') + '.', ruta: 'nominas' });
        return ok(vistaNominaEsp(n));
      }
    
      function listarNominasEspeciales(repo, ctx, token) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var lista = repo.nominasEspeciales().sort(function (a, b) { return b.solicitada - a.solicitada; }).map(vistaNominaEsp);
        return ok({ yo: digitos(s.clave), solicitudes: lista });
      }
    
      function atenderNominaEspecial(repo, ctx, token, id, estado, extra) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var n = repo.nominaEspecialPorId(id);
        if (!n) return err('NO_ENCONTRADO', 'No existe esa solicitud.');
        if (n.estado !== 'SOLICITADA') return err('TRANSICION', 'Esa solicitud ya fue atendida.');
        if (estado === 'CANCELADA' && digitos(n.solicitadaPor) !== digitos(s.clave)) return err('PERMISO', 'Solo quien la solicitó puede cancelarla.');
        n.estado = estado; n.atendidaPor = s.clave; n.atendidaPorNombre = nombreUsuario(repo, s.clave); n.atendida = ctx.ahora();
        Object.assign(n, extra || {});
        repo.guardarNominaEspecial(n);
        repo.log('NOMINA_ESP_' + estado, s.clave, n.id);
        if (estado !== 'CANCELADA' && digitos(n.solicitadaPor) !== digitos(s.clave)) {
          notificar(repo, ctx, ['V' + digitos(n.solicitadaPor)], estado === 'REGISTRADA'
            ? { tipo: 'NOMINA_ESPECIAL', titulo: 'Nómina especial registrada', texto: '«' + n.concepto + '» quedó registrada en la nómina' + (n.referencia ? ' (' + n.referencia + ')' : '') + '.', ruta: 'nominas' }
            : { tipo: 'NOMINA_ESPECIAL', titulo: 'Nómina especial rechazada', texto: '«' + n.concepto + '»: ' + n.motivo, ruta: 'nominas' });
        }
        return ok(vistaNominaEsp(n));
      }
      /** Empleados (activos e inactivos) y los nombres ya aprendidos, para cruzar el Excel de comisiones en el navegador. */
      function datosCruceNomina(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        return ok({
          empleados: (function () {
            var sin = repo.omegaSinTarjeta ? repo.omegaSinTarjeta() : {};
            return repo.todosEmpleados().map(function (e) {
              var k = Empleados.claveCedula(e), f = e.fechaIngreso;
              return { clave: k, nombre: e.nombre, organizacion: e.organizacion || '', puesto: e.puesto || '', estado: e.estado, empresa: Empleados.empresaFideicomiso(e),
                fueraNomina: !!e.fueraNomina, sinTarjeta: !!sin[k], jefe: e.jefe || '', fechaIngreso: f ? f.y + '-' + ('0' + f.m).slice(-2) + '-' + ('0' + f.d).slice(-2) : '' };
            });
          })(),
          alias: repo.aliasComisiones ? repo.aliasComisiones() : {},
        });
      }
    
      /** Recuerda que un nombre (como viene en un reporte o Excel) es esta persona. */
      function guardarAliasNombre(repo, ctx, token, nombre, claveEmp) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var e = repo.empleadoPorClave(claveEmp), k = Comisiones.clave(nombre);
        if (!e || !k) return err('VALIDACION', 'Datos incompletos.');
        var m = {}; m[k] = Empleados.claveCedula(e);
        repo.guardarAliasComisiones(m);
        return ok({ alias: k, clave: m[k] });
      }
    
      /** Guarda el resultado de comparar la solicitud con el Resumen de Pago (resumen: { ok, mayor, menor, no, archivo, detalle }). */
      function guardarVerificacionNomina(repo, ctx, token, id, resumen) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var n = repo.nominaEspecialPorId(id);
        if (!n) return err('NO_ENCONTRADO', 'No existe esa solicitud.');
        var r = resumen || {}, cuenta = function (k) { return Math.max(0, Math.round(Number(r[k]) || 0)); };
        n.verificacion = { cuando: ctx.ahora(), por: s.clave, archivo: String(r.archivo || '').slice(0, 120), ok: cuenta('ok'), mayor: cuenta('mayor'), menor: cuenta('menor'), no: cuenta('no'),
          detalle: (r.detalle || []).slice(0, 300).map(function (d) { return { clave: String(d.clave || ''), estado: String(d.estado || ''), otras: Math.round((Number(d.otras) || 0) * 100) / 100 }; }) };
        repo.guardarNominaEspecial(n);
        return ok(vistaNominaEsp(n));
      }
    
      function registrarNominaEspecial(repo, ctx, token, id, referencia) {
        return atenderNominaEspecial(repo, ctx, token, id, 'REGISTRADA', { referencia: String(referencia || '').trim().slice(0, 80) });
      }
      function rechazarNominaEspecial(repo, ctx, token, id, motivo) {
        if (!String(motivo || '').trim()) return err('VALIDACION', 'Escribe el motivo.');
        return atenderNominaEspecial(repo, ctx, token, id, 'RECHAZADA', { motivo: String(motivo).trim().slice(0, 300) });
      }
      function cancelarNominaEspecial(repo, ctx, token, id) { return atenderNominaEspecial(repo, ctx, token, id, 'CANCELADA', {}); }
    
      /* ---------- Perfil del trabajador y campañas de actualización de datos ---------- */
    
      function fechaIso(f) { return f ? f.y + '-' + ('0' + f.m).slice(-2) + '-' + ('0' + f.d).slice(-2) : ''; }
      function perfilVacio(clave) { return { clave: clave, datos: {}, confirmadas: {}, actualizado: 0, por: '' }; }
      function activosConCedula(repo) { return repo.todosEmpleados().filter(function (e) { return e.estado !== 'Inactivo' && e.cedulaNumero; }); }
      function personaCampana(e) { return { clave: Empleados.claveCedula(e), empresa: Empleados.empresaFideicomiso(e) }; }
    
      function vistaCampana(c, hoy) {
        return { id: c.id, titulo: c.titulo, mensaje: c.mensaje || '', secciones: c.secciones || [], alcance: c.alcance || { tipo: 'todos' }, hasta: c.hasta,
          estado: c.estado, creada: c.creada, por: c.por || '', orden: c.orden || 0, lanzada: c.lanzada || 0, vigente: c.estado === 'ABIERTA' && hoy <= c.hasta, vencida: c.estado === 'ABIERTA' && hoy > c.hasta };
      }
      /** Secciones que esta persona puede actualizar ahora: las de las campañas abiertas que le tocan. */
      function seccionesAbiertas(repo, emp) {
        var p = personaCampana(emp), m = {};
        repo.campanasDatos().forEach(function (c) { if (c.estado === 'ABIERTA' && Perfil.enAlcance(c, p)) (c.secciones || []).forEach(function (x) { m[x] = true; }); });
        return Object.keys(m);
      }
    
      /** Campañas abiertas que le tocan a esta persona y aún no completa. */
      function pendientesDe(repo, emp, perfil, hoy) {
        var p = personaCampana(emp);
        return repo.campanasDatos().filter(function (c) { return c.estado === 'ABIERTA' && Perfil.enAlcance(c, p) && !Perfil.completo(c, perfil); })
          .sort(function (a, b) { return a.hasta < b.hasta ? -1 : 1; }).map(function (c) { return Object.assign(vistaCampana(c, hoy), { faltan: Perfil.faltantes(perfil.datos, c.secciones) }); });
      }
    
      /** Lo que ve el colaborador en «Mi perfil»: sus datos de nómina (solo lectura), lo que él mantiene y las campañas pendientes. */
      function miPerfil(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var emp = repo.empleadoPorClave(s.clave);
        if (!emp || emp.estado === 'Inactivo') return err('VALIDACION', 'No encontramos tus datos activos.');
        var perfil = repo.perfil(s.clave) || perfilVacio(s.clave), hoy = hoyCaracas(ctx);
        return ok({
          nomina: { nombre: emp.nombre, cedula: s.clave, cargo: emp.puesto || '', departamento: emp.departamento || '', localidad: emp.organizacion || '',
            empresa: Empleados.empresaFideicomiso(emp), fechaIngreso: fechaIso(emp.fechaIngreso) },
          datos: perfil.datos, actualizado: perfil.actualizado || 0, faltan: Perfil.faltantes(perfil.datos), campanas: pendientesDe(repo, emp, perfil, hoy),
        });
      }
    
      /**
       * El colaborador guarda sus datos (se guardan directo, sin aprobación). Solo cambian las secciones enviadas.
       * Queda el registro de qué cambió, y cada campaña abierta que le toca queda confirmada si sus secciones están completas.
       */
      function guardarMiPerfil(repo, ctx, token, entrada) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var emp = repo.empleadoPorClave(s.clave);
        if (!emp || emp.estado === 'Inactivo') return err('VALIDACION', 'No encontramos tus datos activos.');
        // Solo se actualiza lo que pide una campaña abierta: fuera de campaña el perfil no se edita.
        var abiertas = seccionesAbiertas(repo, emp);
        var pedidas = Perfil.SECCIONES.map(function (x) { return x.id; }).filter(function (id) { return entrada && (entrada[id] !== undefined || (id === 'familia' && entrada.sinFamilia !== undefined)); });
        var cerradas = pedidas.filter(function (id) { return abiertas.indexOf(id) === -1; });
        if (!pedidas.length) return err('VALIDACION', 'No hay datos para guardar.');
        if (cerradas.length) return err('CERRADA', 'La actualización de «' + cerradas.map(function (id) { return Perfil.seccion(id).nombre; }).join('», «') + '» no está abierta. Gestión Humana te avisará cuando abra.');
        var n = Perfil.normalizar(entrada || {});
        if (n.errores.length) return err('VALIDACION', n.errores.slice(0, 6).join(' '));
        var perfil = repo.perfil(s.clave) || perfilVacio(s.clave), ahora = ctx.ahora(), hoy = hoyCaracas(ctx);
        var cambios = Perfil.diferencias(perfil.datos, n.datos);
        var datos = Object.assign({}, perfil.datos, n.datos);
        if (n.datos.familia && n.datos.familia.length) datos.sinFamilia = false;
        var confirmadas = Object.assign({}, perfil.confirmadas), nuevas = [], p = personaCampana(emp);
        repo.campanasDatos().forEach(function (c) {
          if (c.estado !== 'ABIERTA' || confirmadas[c.id] || !Perfil.enAlcance(c, p)) return;
          if (!Perfil.faltantes(datos, c.secciones).length) { confirmadas[c.id] = ahora; nuevas.push(c.id); }
        });
        perfil = { clave: s.clave, datos: datos, confirmadas: confirmadas, actualizado: ahora, por: s.clave };
        repo.guardarPerfil(perfil);
        if (cambios.length) repo.agregarCambiosPerfil(cambios.map(function (c) {
          return { cuando: ahora, clave: s.clave, nombre: emp.nombre, seccion: c.seccion, campo: c.nombre, antes: String(c.antes).slice(0, 500), despues: String(c.despues).slice(0, 500) };
        }));
        repo.log('PERFIL_ACTUALIZADO', s.clave, cambios.length + ' cambios' + (nuevas.length ? ' · confirma ' + nuevas.join(',') : ''));
        return ok({ datos: datos, actualizado: ahora, cambios: cambios.length, confirmadas: nuevas, faltan: Perfil.faltantes(datos), campanas: pendientesDe(repo, emp, perfil, hoy) });
      }
    
      /** Valida título, secciones, alcance y fecha límite de una campaña. Devuelve { error } o { c }. hasta es obligatoria si se abre ya. */
      function datosCampana(repo, d, hoy, conFecha) {
        d = d || {};
        var titulo = String(d.titulo || '').trim().slice(0, 100);
        var secciones = (d.secciones || []).filter(function (x) { return Perfil.seccion(x); });
        var a = d.alcance || { tipo: 'todos' }, alcance = { tipo: ['todos', 'empresas', 'personas'].indexOf(a.tipo) !== -1 ? a.tipo : 'todos' };
        if (alcance.tipo === 'empresas') alcance.empresas = (a.empresas || []).filter(function (x) { return x === 'PCA' || x === 'AIV'; });
        if (alcance.tipo === 'personas') alcance.claves = (a.claves || []).filter(function (k) { return repo.empleadoPorClave(k); });
        var hasta = String(d.hasta || '');
        if (!titulo) return { error: 'Escribe un título para la campaña.' };
        if (!secciones.length) return { error: 'Elige al menos una sección para actualizar.' };
        if ((conFecha || hasta) && (!/^\d{4}-\d{2}-\d{2}$/.test(hasta) || hasta < hoy)) return { error: 'La fecha límite debe ser hoy o una fecha futura.' };
        if ((alcance.tipo === 'empresas' && !alcance.empresas.length) || (alcance.tipo === 'personas' && !alcance.claves.length)) return { error: 'Elige a quién va dirigida.' };
        return { c: { titulo: titulo, mensaje: String(d.mensaje || '').trim().slice(0, 500), secciones: secciones, alcance: alcance, hasta: hasta } };
      }
    
      /** Abre la campaña: avisa a cada persona a la que le toca. */
      function lanzar(repo, ctx, s, c) {
        c.estado = 'ABIERTA'; c.lanzada = ctx.ahora();
        repo.guardarCampanaDatos(c);
        var destinos = activosConCedula(repo).filter(function (e) { return Perfil.enAlcance(c, personaCampana(e)); }).map(function (e) { return Empleados.claveCedula(e); });
        notificar(repo, ctx, c.alcance.tipo === 'todos' ? '*' : destinos, { tipo: 'PERFIL_CAMPANA', ruta: 'perfil', titulo: 'Actualiza tus datos: ' + c.titulo,
          texto: (c.mensaje ? c.mensaje + ' ' : '') + 'Tienes hasta el ' + fechaCorta(c.hasta) + '.' });
        repo.log('PERFIL_CAMPANA', s.clave, c.id + ' · ' + c.titulo + ' · ' + destinos.length);
        return ok(Object.assign(vistaCampana(c, hoyCaracas(ctx)), { personas: destinos.length }));
      }
      function campanaPorId(repo, id) { return repo.campanasDatos().filter(function (x) { return x.id === id && x.estado !== 'ELIMINADA'; })[0]; }
      function siguienteOrden(repo) { return repo.campanasDatos().reduce(function (m, c) { return Math.max(m, c.orden || 0); }, 0) + 1; }
    
      /**
       * RRHH crea una campaña: qué secciones, a quién, hasta cuándo y el mensaje.
       * Con d.planificada queda guardada sin avisar (se lanza después); si no, se abre y avisa a cada persona.
       */
      function crearCampanaDatos(repo, ctx, token, d) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var planificada = !!(d && d.planificada), v = datosCampana(repo, d, hoyCaracas(ctx), !planificada);
        if (v.error) return err('VALIDACION', v.error);
        var c = Object.assign(v.c, { id: repo.nuevoIdCampana(), estado: 'PLANIFICADA', creada: ctx.ahora(), por: s.clave, orden: siguienteOrden(repo) });
        if (!planificada) return lanzar(repo, ctx, s, c);
        repo.guardarCampanaDatos(c);
        repo.log('PERFIL_CAMPANA_PLANIFICADA', s.clave, c.id + ' · ' + c.titulo);
        return ok(vistaCampana(c, hoyCaracas(ctx)));
      }
    
      /** Cambia una campaña planificada (todavía no lanzada). */
      function editarCampanaDatos(repo, ctx, token, id, d) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var c = campanaPorId(repo, id);
        if (!c) return err('NO_ENCONTRADO', 'No existe esa campaña.');
        if (c.estado !== 'PLANIFICADA') return err('TRANSICION', 'Esa campaña ya fue lanzada: no se puede cambiar.');
        var v = datosCampana(repo, d, hoyCaracas(ctx), false);
        if (v.error) return err('VALIDACION', v.error);
        Object.assign(c, v.c);
        repo.guardarCampanaDatos(c);
        return ok(vistaCampana(c, hoyCaracas(ctx)));
      }
    
      /** Lanza una campaña planificada con su fecha límite: desde ese momento la ven los colaboradores y les llega el aviso. */
      function lanzarCampanaDatos(repo, ctx, token, id, hasta) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var c = campanaPorId(repo, id);
        if (!c) return err('NO_ENCONTRADO', 'No existe esa campaña.');
        if (c.estado !== 'PLANIFICADA') return err('TRANSICION', 'Esa campaña ya fue lanzada.');
        var v = datosCampana(repo, Object.assign({}, c, { hasta: hasta }), hoyCaracas(ctx), true);
        if (v.error) return err('VALIDACION', v.error);
        c.hasta = v.c.hasta;
        return lanzar(repo, ctx, s, c);
      }
    
      function eliminarCampanaDatos(repo, ctx, token, id) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var c = campanaPorId(repo, id);
        if (!c) return err('NO_ENCONTRADO', 'No existe esa campaña.');
        if (c.estado !== 'PLANIFICADA') return err('TRANSICION', 'Solo se pueden eliminar campañas que no se han lanzado.');
        c.estado = 'ELIMINADA'; repo.guardarCampanaDatos(c);
        repo.log('PERFIL_CAMPANA_ELIMINADA', s.clave, c.id);
        return ok({ id: id });
      }
    
      /** Carga el plan sugerido (4 campañas, una por sección) como campañas planificadas, para todo el personal. */
      function cargarPlanCampanas(repo, ctx, token) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var ya = {}; repo.campanasDatos().forEach(function (c) { if (c.estado !== 'ELIMINADA') ya[c.titulo] = true; });
        var creadas = Perfil.PLAN_CAMPANAS.filter(function (p) { return !ya[p.titulo]; }).map(function (p) {
          var c = { id: repo.nuevoIdCampana(), titulo: p.titulo, mensaje: p.mensaje, secciones: p.secciones.slice(), alcance: { tipo: 'todos' }, hasta: '',
            estado: 'PLANIFICADA', creada: ctx.ahora(), por: s.clave, orden: siguienteOrden(repo) };
          repo.guardarCampanaDatos(c);
          return c.id;
        });
        repo.log('PERFIL_PLAN_CAMPANAS', s.clave, creadas.join(','));
        return ok({ creadas: creadas.length });
      }
    
      /** Avance de cada campaña: cuántas personas le tocan y cuántas la completaron. */
      function listarCampanasDatos(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var hoy = hoyCaracas(ctx), perfiles = {}, gente = activosConCedula(repo);
        repo.perfiles().forEach(function (p) { perfiles[p.clave] = p; });
        return ok(repo.campanasDatos().filter(function (c) { return c.estado !== 'ELIMINADA'; }).sort(function (a, b) {
          var pa = a.estado === 'PLANIFICADA', pb = b.estado === 'PLANIFICADA';
          return pa !== pb ? (pa ? -1 : 1) : pa ? (a.orden || 0) - (b.orden || 0) : (b.lanzada || b.creada) - (a.lanzada || a.creada);
        }).map(function (c) {
          var en = gente.filter(function (e) { return Perfil.enAlcance(c, personaCampana(e)); });
          var listos = en.filter(function (e) { return Perfil.completo(c, perfiles[Empleados.claveCedula(e)]); }).length;
          return Object.assign(vistaCampana(c, hoy), { personas: en.length, completos: listos });
        }));
      }
    
      /** Detalle de una campaña: cada persona, si la completó y qué le falta. */
      function panelCampanaDatos(repo, ctx, token, id) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var c = campanaPorId(repo, id);
        if (!c) return err('NO_ENCONTRADO', 'No existe esa campaña.');
        var perfiles = {}; repo.perfiles().forEach(function (p) { perfiles[p.clave] = p; });
        var filas = activosConCedula(repo).filter(function (e) { return Perfil.enAlcance(c, personaCampana(e)); }).map(function (e) {
          var k = Empleados.claveCedula(e), p = perfiles[k];
          return Object.assign({ clave: k, nombre: e.nombre, completo: Perfil.completo(c, p), confirmada: p && p.confirmadas && p.confirmadas[c.id] || 0,
            faltan: Perfil.faltantes(p && p.datos, c.secciones), actualizado: p ? p.actualizado : 0 }, ubicacion(e));
        }).sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; });
        return ok({ campana: vistaCampana(c, hoyCaracas(ctx)), filas: filas });
      }
    
      function recordarCampanaDatos(repo, ctx, token, id) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var r = panelCampanaDatos(repo, ctx, token, id);
        if (!r.ok) return r;
        if (r.data.campana.estado !== 'ABIERTA') return err('TRANSICION', 'La campaña está cerrada.');
        var faltan = r.data.filas.filter(function (f) { return !f.completo; }).map(function (f) { return f.clave; });
        if (faltan.length) notificar(repo, ctx, faltan, { tipo: 'PERFIL_RECORDATORIO', ruta: 'perfil', titulo: 'Falta que actualices tus datos',
          texto: r.data.campana.titulo + ': tienes hasta el ' + fechaCorta(r.data.campana.hasta) + '.' });
        repo.log('PERFIL_RECORDATORIO', s.clave, id + ' · ' + faltan.length);
        return ok({ avisados: faltan.length });
      }
    
      function cerrarCampanaDatos(repo, ctx, token, id) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var c = repo.campanasDatos().filter(function (x) { return x.id === id; })[0];
        if (!c) return err('NO_ENCONTRADO', 'No existe esa campaña.');
        if (c.estado !== 'ABIERTA') return err('TRANSICION', 'La campaña ya está cerrada.');
        c.estado = 'CERRADA'; c.cerrada = ctx.ahora();
        repo.guardarCampanaDatos(c);
        repo.log('PERFIL_CAMPANA_CERRADA', s.clave, id);
        return ok(vistaCampana(c, hoyCaracas(ctx)));
      }
    
      /** Datos de todo el personal activo (para consultar y exportar a Excel) y los cambios más recientes. */
      function datosPersonal(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var perfiles = {}; repo.perfiles().forEach(function (p) { perfiles[p.clave] = p; });
        var filas = activosConCedula(repo).map(function (e) {
          var k = Empleados.claveCedula(e), p = perfiles[k];
          return Object.assign({ clave: k, nombre: e.nombre, cargo: e.puesto || '', fechaIngreso: fechaIso(e.fechaIngreso), datos: p ? p.datos : {},
            actualizado: p ? p.actualizado : 0, faltan: Perfil.faltantes(p && p.datos) }, ubicacion(e));
        }).sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; });
        var cambios = repo.cambiosPerfil().sort(function (a, b) { return b.cuando - a.cuando; }).slice(0, 300);
        return ok({ filas: filas, cambios: cambios });
      }
    
      /* ---------- Cumpleaños y aniversarios ---------- */
    
      function esBisiesto(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
      /** ¿La fecha f ({y,m,d}) «cae» hoy (texto aaaa-mm-dd)? El 29 de febrero se celebra el 28 en años no bisiestos. */
      function caeHoy(f, hoy) {
        if (!f) return false;
        var y = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7)), d = Number(hoy.slice(8, 10));
        var fd = f.m === 2 && f.d === 29 && !esBisiesto(y) ? 28 : f.d;
        return f.m === m && fd === d;
      }
      function primerNombreDe(nombre) { var p = String(nombre || '').trim().split(/\s+/)[0] || ''; return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase(); }
      function nombreCorto(nombre) {
        var p = String(nombre || '').trim().split(/\s+/), cap = function (x) { return x.charAt(0).toUpperCase() + x.slice(1).toLowerCase(); };
        // «NOMBRE1 NOMBRE2 APELLIDO1 APELLIDO2» → «Nombre1 Apellido1»
        return (p.length >= 4 ? [p[0], p[2]] : p.length === 3 ? [p[0], p[1]] : p).map(cap).join(' ');
      }
      function nombreBonito(nombre) { return String(nombre || '').trim().split(/\s+/).map(function (x) { return x.charAt(0).toUpperCase() + x.slice(1).toLowerCase(); }).join(' '); }
    
      /** Quiénes celebran hoy: { cumpleanos: [emp], aniversarios: [{ emp, anios }] }. Solo activos. */
      function celebracionesDelDia(repo, hoy) {
        var y = Number(hoy.slice(0, 4)), out = { cumpleanos: [], aniversarios: [] };
        activosConCedula(repo).forEach(function (e) {
          if (caeHoy(e.fechaNacimiento, hoy)) out.cumpleanos.push(e);
          if (e.fechaIngreso && caeHoy(e.fechaIngreso, hoy) && y - e.fechaIngreso.y >= 1) out.aniversarios.push({ emp: e, anios: y - e.fechaIngreso.y });
        });
        return out;
      }
    
      /**
       * Avisos de cumpleaños y aniversarios del día (los envía la tarea diaria de la mañana; no se repiten si corre dos veces).
       * Cumpleaños: a la persona, su felicitación; y a todos, quién cumple hoy. Aniversario: solo a la persona.
       */
      function avisosCelebraciones(repo, ctx) {
        if (!repo.agregarNotificaciones) return { cumpleanos: 0, aniversarios: 0 };
        var hoy = hoyCaracas(ctx), c = celebracionesDelDia(repo, hoy), ya = {};
        var inicioDia = ctx.ahora() - 20 * 3600 * 1000;
        (repo.notificacionesRecientes ? repo.notificacionesRecientes() : []).forEach(function (n) {
          if (n.creada >= inicioDia && /^(CUMPLEANOS|ANIVERSARIO)/.test(n.tipo)) ya[n.tipo + ':' + n.clave] = true;
        });
        var cumple = c.cumpleanos.filter(function (e) { return !ya['CUMPLEANOS:' + Empleados.claveCedula(e)]; });
        cumple.forEach(function (e) { notificar(repo, ctx, [Empleados.claveCedula(e)], avisoCumple(e)); });
        if (cumple.length && !ya['CUMPLEANOS_TODOS:*']) {
          var nombres = cumple.map(function (e) { return nombreCorto(e.nombre); });
          var lista = nombres.length === 1 ? nombres[0] : nombres.slice(0, -1).join(', ') + ' y ' + nombres[nombres.length - 1];
          notificar(repo, ctx, '*', { tipo: 'CUMPLEANOS_TODOS', ruta: '', titulo: nombres.length === 1 ? '🎉 Hoy está de cumpleaños ' + lista : '🎉 Hoy están de cumpleaños ' + lista,
            texto: '¡Acompáñanos a felicitar' + (nombres.length === 1 ? 'le' : 'los') + ' en su día!' });
        }
        var aniv = c.aniversarios.filter(function (a) { return !ya['ANIVERSARIO:' + Empleados.claveCedula(a.emp)]; });
        aniv.forEach(function (a) { notificar(repo, ctx, [Empleados.claveCedula(a.emp)], avisoAniversario(a.emp, a.anios)); });
        if (cumple.length || aniv.length) repo.log('CELEBRACIONES', 'SISTEMA', hoy + ' · ' + cumple.length + ' cumpleaños · ' + aniv.length + ' aniversarios');
        return { cumpleanos: cumple.length, aniversarios: aniv.length };
      }
    
      function avisoCumple(e) {
        return { tipo: 'CUMPLEANOS', ruta: 'celebracion', titulo: '🎂 ¡Feliz cumpleaños, ' + primerNombreDe(e.nombre) + '!', texto: 'Hoy todo el Grupo Prosein celebra contigo. ¡Que tengas un gran día!' };
      }
      function avisoAniversario(e, anios) {
        return { tipo: 'ANIVERSARIO', ruta: 'celebracion', titulo: '🎉 ¡Feliz aniversario, ' + primerNombreDe(e.nombre) + '!',
          texto: 'Hoy cumples ' + (anios === 1 ? 'tu primer año' : anios + ' años') + ' en el Grupo Prosein. ¡Gracias por tu compromiso!' };
      }
    
      /**
       * RRHH vuelve a enviar la felicitación de hoy a una persona (campanita y celular). Solo a esa persona:
       * el aviso de cumpleaños «a todos» no se repite.
       */
      function reenviarCelebracion(repo, ctx, token, clave, tipo) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var e = repo.empleadoPorClave(clave), hoy = hoyCaracas(ctx);
        if (!e || e.estado === 'Inactivo') return err('NO_ENCONTRADO', 'No encontramos a esa persona activa.');
        var k = Empleados.claveCedula(e), anios = e.fechaIngreso ? Number(hoy.slice(0, 4)) - e.fechaIngreso.y : 0, r;
        if (tipo === 'CUMPLEANOS') {
          if (!caeHoy(e.fechaNacimiento, hoy)) return err('VALIDACION', 'Hoy no es el cumpleaños de ' + nombreBonito(e.nombre) + '.');
          r = notificar(repo, ctx, [k], avisoCumple(e));
        } else if (tipo === 'ANIVERSARIO') {
          if (!e.fechaIngreso || !caeHoy(e.fechaIngreso, hoy) || anios < 1) return err('VALIDACION', 'Hoy no es el aniversario de ' + nombreBonito(e.nombre) + '.');
          r = notificar(repo, ctx, [k], avisoAniversario(e, anios));
        } else return err('VALIDACION', 'Tipo de celebración no válido.');
        repo.log('CELEBRACION_REENVIADA', s.clave, tipo + ' · ' + k);
        return ok({ nombre: nombreBonito(e.nombre), push: (r && r.estado) || 'SIN_CONFIGURAR' });
      }
    
      /** El colaborador: ¿celebra algo hoy? Para mostrarle su tarjeta en el CAC. */
      function miCelebracion(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var e = repo.empleadoPorClave(s.clave), hoy = hoyCaracas(ctx);
        if (!e || e.estado === 'Inactivo') return ok({ cumpleanos: false, aniversario: 0 });
        var y = Number(hoy.slice(0, 4)), anios = e.fechaIngreso && caeHoy(e.fechaIngreso, hoy) ? y - e.fechaIngreso.y : 0;
        return ok({ nombre: nombreBonito(e.nombre), cumpleanos: caeHoy(e.fechaNacimiento, hoy), aniversario: anios >= 1 ? anios : 0 });
      }
    
      /** RRHH: cumpleaños y aniversarios de un mes (aaaa-mm), para ver quién celebra y descargar las tarjetas. */
      function celebracionesDelMes(repo, ctx, token, mes) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var hoy = hoyCaracas(ctx);
        mes = /^\d{4}-\d{2}$/.test(String(mes || '')) ? mes : hoy.slice(0, 7);
        var y = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7)), filas = [], sinNacimiento = 0;
        var diaDe = function (f) { return f.m === 2 && f.d === 29 && !esBisiesto(y) ? 28 : f.d; };
        activosConCedula(repo).forEach(function (e) {
          var base = Object.assign({ clave: Empleados.claveCedula(e), nombre: nombreBonito(e.nombre), cargo: e.puesto || '' }, ubicacion(e));
          if (!e.fechaNacimiento) sinNacimiento++;
          else if (e.fechaNacimiento.m === m) filas.push(Object.assign({ tipo: 'CUMPLEANOS', dia: diaDe(e.fechaNacimiento) }, base));
          if (e.fechaIngreso && e.fechaIngreso.m === m && y - e.fechaIngreso.y >= 1) filas.push(Object.assign({ tipo: 'ANIVERSARIO', dia: diaDe(e.fechaIngreso), anios: y - e.fechaIngreso.y }, base));
        });
        filas.sort(function (a, b) { return a.dia - b.dia || (a.nombre < b.nombre ? -1 : a.nombre > b.nombre ? 1 : a.tipo < b.tipo ? 1 : -1); });
        return ok({ mes: mes, hoy: hoy, filas: filas, sinNacimiento: sinNacimiento });
      }
    
      /* ---------- Salarios mes a mes y otras asignaciones (para la AR-I y la forma 14-100) ---------- */
    
      var CORTE_RECONVERSION = '2021-09';   // hasta este mes la 14-100 lleva 0,01 (reconversión monetaria de octubre de 2021)
      var SALARIO_RECONVERSION = 0.01;
      function mesTxt(y, m) { return y + '-' + ('0' + m).slice(-2); }
      function mesSiguiente(mes) { var y = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7)) + 1; if (m > 12) { m = 1; y++; } return mesTxt(y, m); }
      function mesValido(t) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(t || '')); }
    
      /**
       * Al cargar el Detalle: guarda el «Salario M.» de cada activo en el mes actual y detecta los aumentos
       * contra el último mes anterior con salario. Devuelve { mes, guardados, aumentos: [{ clave, nombre, antes, ahora }] }.
       */
      function registrarSalariosDetalle(repo, ctx, empleados) {
        if (!repo.salariosMes) return { mes: '', guardados: 0, aumentos: [] };
        var mes = hoyCaracas(ctx).slice(0, 7), previos = {}, ahora = ctx.ahora(), lista = [], aumentos = [];
        repo.salariosMes().forEach(function (s) {
          if (s.mes === mes) { previos[s.clave + '|' + mes] = s; return; }
          if (s.mes < mes && (!previos[s.clave] || s.mes > previos[s.clave].mes)) previos[s.clave] = s;
        });
        empleados.forEach(function (e) {
          if (e.estado === 'Inactivo' || !(Number(e.salarioMensual) > 0)) return;
          var k = Empleados.claveCedula(e), sal = Calculo.redondear2(e.salarioMensual), ya = previos[k + '|' + mes], ant = previos[k];
          if (ya && ya.fuente === 'MANUAL') return;                       // lo corregido a mano no se pisa
          if (!ya || Number(ya.salario) !== sal) lista.push({ clave: k, mes: mes, salario: sal, fuente: 'DETALLE', actualizado: ahora });
          if (ant && sal > Number(ant.salario) + 0.005 && !(ya && Number(ya.salario) >= sal)) aumentos.push({ clave: k, nombre: e.nombre, antes: Number(ant.salario), ahora: sal });
        });
        if (lista.length) repo.guardarSalariosMes(lista);
        return { mes: mes, guardados: lista.length, aumentos: aumentos };
      }
    
      /** Suma de otras asignaciones por mes de una persona: { 'aaaa-mm': Bs. } (las quincenas del mes se suman). */
      function otrasPorMes(repo, clave) {
        var m = {};
        (repo.otrasAsignaciones ? repo.otrasAsignaciones() : []).forEach(function (o) {
          if (o.clave !== clave) return;
          var mes = String(o.periodo).slice(0, 7); m[mes] = Calculo.redondear2((m[mes] || 0) + Number(o.monto || 0));
        });
        return m;
      }
      /** Promedio mensual de otras asignaciones de los últimos n meses con datos. */
      function otrasPromedio(repo, clave, n) {
        var m = otrasPorMes(repo, clave), meses = Object.keys(m).sort().slice(-(n || 6));
        return meses.length ? Calculo.redondear2(meses.reduce(function (t, k) { return t + m[k]; }, 0) / meses.length) : 0;
      }
      /** Último salario mensual conocido (tabla o, si no hay, el del Detalle). */
      function salarioActual(repo, emp) {
        var k = Empleados.claveCedula(emp), ult = null;
        (repo.salariosMes ? repo.salariosMes() : []).forEach(function (s) { if (s.clave === k && (!ult || s.mes > ult.mes)) ult = s; });
        return ult ? Number(ult.salario) : Number(emp.salarioMensual) || 0;
      }
    
      var CAMPOS_IVSS = ['razonSocial', 'numeroIvss', 'direccion', 'representante', 'ciRepresentante', 'telefono', 'correo', 'rif', 'firmante', 'cargoFirmante', 'ciFirmante', 'lugar', 'empresaCac'];
      /** Empresas ante el IVSS (para la 14-100): razón social, N.º patronal, RIF, representante y firmante. */
      function empresasIvss(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        return ok(repo.empresasIvss ? repo.empresasIvss() : []);
      }
      function guardarEmpresasIvss(repo, ctx, token, lista) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var limpia = (lista || []).slice(0, 20).map(function (e) { var o = {}; CAMPOS_IVSS.forEach(function (c) { o[c] = String(e && e[c] != null ? e[c] : '').replace(/\s+/g, ' ').trim().slice(0, 200); }); return o; })
          .filter(function (e) { return e.razonSocial; });
        var mal = limpia.filter(function (e) { return e.numeroIvss && !/^[A-Z]\d{8}$/i.test(e.numeroIvss.replace(/[\s-]/g, '')); })[0];
        if (mal) return err('VALIDACION', 'El N.º de empresa IVSS de «' + mal.razonSocial + '» debe ser una letra y 8 números (ej. D26161204).');
        repo.guardarEmpresasIvss(limpia);
        repo.log('EMPRESAS_IVSS', s.clave, limpia.length + ' empresas');
        return ok(limpia);
      }
    
      /** RRHH: historial de una persona desde su ingreso (salario y otras asignaciones por mes). */
      function historialSalarios(repo, ctx, token, clave, hasta) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var e = repo.empleadoPorClave(clave);
        if (!e) return err('NO_ENCONTRADO', 'No encontramos a esa persona.');
        if (!e.fechaIngreso) return err('VALIDACION', 'Esa persona no tiene fecha de ingreso.');
        var k = Empleados.claveCedula(e), tabla = {};
        repo.salariosMes().forEach(function (s) { if (s.clave === k) tabla[s.mes] = s; });
        var otras = otrasPorMes(repo, k), ini = mesTxt(e.fechaIngreso.y, e.fechaIngreso.m);
        var fin = mesValido(hasta) ? hasta : hoyCaracas(ctx).slice(0, 7), meses = [];
        for (var m = ini; m <= fin && meses.length < 600; m = mesSiguiente(m)) {
          var s = tabla[m], auto = m <= CORTE_RECONVERSION;
          meses.push({ mes: m, salario: s ? Number(s.salario) : auto ? SALARIO_RECONVERSION : null, fuente: s ? s.fuente : auto ? 'RECONVERSION' : '', otras: otras[m] || 0 });
        }
        var f = e.fechaIngreso;
        return ok({ persona: Object.assign({ clave: k, nombre: e.nombre, cedula: e.cedulaNumero, letra: e.cedulaLetra, estado: e.estado, cargo: e.puesto || '',
          fechaIngreso: mesTxt(f.y, f.m) + '-' + ('0' + f.d).slice(-2) }, ubicacion(e)), meses: meses, faltan: meses.filter(function (x) { return x.salario == null; }).length });
      }
    
      /** RRHH: salario de un tramo de meses («desde tal mes hasta tal mes, tanto»), como la macro de la 14-100. */
      function guardarTramoSalario(repo, ctx, token, clave, desde, hasta, monto) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var e = repo.empleadoPorClave(clave);
        if (!e) return err('NO_ENCONTRADO', 'No encontramos a esa persona.');
        if (!mesValido(desde) || !mesValido(hasta) || hasta < desde) return err('VALIDACION', 'Revisa los meses del tramo.');
        var v = Number(String(monto).replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
        if (!(v >= 0) || !isFinite(v)) return err('VALIDACION', 'Escribe el salario mensual del tramo.');
        var k = Empleados.claveCedula(e), lista = [], ahora = ctx.ahora();
        for (var m = desde; m <= hasta && lista.length < 600; m = mesSiguiente(m)) lista.push({ clave: k, mes: m, salario: Calculo.redondear2(v), fuente: 'MANUAL', actualizado: ahora });
        repo.guardarSalariosMes(lista);
        repo.log('SALARIOS_TRAMO', s.clave, k + ' · ' + desde + ' a ' + hasta + ' · ' + v);
        return historialSalarios(repo, ctx, token, clave);
      }
    
      /**
       * RRHH: otras asignaciones de un período leídas del Resumen de Pago (el navegador ya identificó a cada persona).
       * periodo: 'aaaa-mm-1' / 'aaaa-mm-2' (quincena) o 'aaaa-mm' (mes). items: [{ clave, monto }]. Reemplaza lo de esas personas en ese período.
       */
      function guardarOtrasAsignaciones(repo, ctx, token, periodo, items, fuente) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        if (!/^\d{4}-(0[1-9]|1[0-2])(-[12])?$/.test(String(periodo || ''))) return err('VALIDACION', 'Período no válido.');
        var ahora = ctx.ahora(), lista = (items || []).filter(function (x) { return repo.empleadoPorClave(x.clave) && Number(x.monto) >= 0; }).slice(0, 2000)
          .map(function (x) { return { clave: Empleados.claveCedula(repo.empleadoPorClave(x.clave)), periodo: periodo, monto: Calculo.redondear2(x.monto), fuente: String(fuente || '').slice(0, 80), actualizado: ahora }; });
        if (lista.length) repo.guardarOtrasAsignaciones(lista);
        return ok({ periodo: periodo, guardados: lista.length });
      }
    
      /* ---------- Planilla AR-I (retención de ISLR) ---------- */
    
      function vistaAriPeriodo(p, hoy) { return { id: p.id, anio: p.anio, ut: p.ut, hasta: p.hasta, estado: p.estado, creada: p.creada, vencida: p.estado === 'ABIERTA' && hoy > p.hasta }; }
      function vistaAri(a) {
        return { id: a.id, periodo: a.periodo, clave: a.clave, tipo: a.tipo, mes: a.mes || 0, motivo: a.motivo || '', estado: a.estado, solicitada: a.solicitada, entregada: a.entregada || 0,
          datos: a.datos || null, resultado: a.resultado || null };
      }
      function ariPeriodoAbierto(repo, anio) {
        return repo.ariPeriodos().filter(function (p) { return p.estado === 'ABIERTA' && (!anio || p.anio === anio); }).sort(function (a, b) { return b.anio - a.anio; })[0] || null;
      }
      /** Cargas familiares para la AR-I según «Mi perfil»: cónyuge o concubino, hijos y padres registrados. */
      function cargasDelPerfil(repo, clave) {
        var p = repo.perfil ? repo.perfil(clave) : null, fam = (p && p.datos && p.datos.familia) || [];
        return fam.filter(function (f) { return /Hijo|Cónyuge|Concubino|Padre|Madre/.test(f.parentesco || ''); }).length;
      }
      function crearSolicitudesAri(repo, ctx, periodo, claves, tipo, mes, motivo) {
        var ya = {}, ahora = ctx.ahora(), lista = [];
        repo.ariSolicitudes().forEach(function (a) { if (a.periodo === periodo.id && a.estado === 'PENDIENTE') ya[a.clave] = true; });
        claves.forEach(function (k) {
          if (ya[k]) return;
          lista.push({ id: repo.nuevoIdAri(), periodo: periodo.id, clave: k, tipo: tipo, mes: mes || 0, motivo: motivo || '', estado: 'PENDIENTE', solicitada: ahora, entregada: 0, datos: null, resultado: null });
        });
        if (lista.length) repo.guardarAriSolicitudes(lista);
        return lista;
      }
    
      /** RRHH abre la AR-I de un año: se la pide a todos los activos (fecha límite y valor de la U.T.). */
      function abrirAri(repo, ctx, token, d) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        d = d || {};
        var anio = Number(d.anio), ut = Number(String(d.ut || '').replace(',', '.')), hoy = hoyCaracas(ctx);
        if (!(anio >= 2024 && anio <= 2100)) return err('VALIDACION', 'Elige el año gravable.');
        if (!(ut > 0)) return err('VALIDACION', 'Escribe el valor de la unidad tributaria del año.');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.hasta || '')) || d.hasta < hoy) return err('VALIDACION', 'La fecha límite debe ser hoy o una fecha futura.');
        if (repo.ariPeriodos().some(function (p) { return p.anio === anio; })) return err('DUPLICADO', 'La AR-I ' + anio + ' ya está abierta.');
        var p = { id: 'ARI-' + anio, anio: anio, ut: Calculo.redondear2(ut), hasta: d.hasta, estado: 'ABIERTA', creada: ctx.ahora(), por: s.clave };
        repo.guardarAriPeriodo(p);
        var claves = activosConCedula(repo).map(function (e) { return Empleados.claveCedula(e); });
        crearSolicitudesAri(repo, ctx, p, claves, 'INICIAL', 0, '');
        notificar(repo, ctx, claves, { tipo: 'ARI', ruta: 'ari', titulo: 'Llena tu planilla AR-I ' + anio, texto: 'Con ella se calcula la retención del ISLR de tu salario. Tienes hasta el ' + fechaCorta(d.hasta) + '.' });
        repo.log('ARI_ABIERTA', s.clave, p.id + ' · ' + claves.length);
        return ok(Object.assign(vistaAriPeriodo(p, hoy), { personas: claves.length }));
      }
    
      /** RRHH pide la variación de un mes (marzo, junio, septiembre o diciembre) a quienes ya entregaron la AR-I del año. */
      function pedirVariacionAri(repo, ctx, token, periodoId, mes) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var p = repo.ariPeriodos().filter(function (x) { return x.id === periodoId; })[0];
        if (!p || p.estado !== 'ABIERTA') return err('NO_ENCONTRADO', 'Esa AR-I no está abierta.');
        mes = Number(mes);
        if (!Ari.MESES_VARIACION[mes]) return err('VALIDACION', 'La variación es de marzo, junio, septiembre o diciembre.');
        var entregaron = {}; repo.ariSolicitudes().forEach(function (a) { if (a.periodo === p.id && a.estado === 'ENTREGADA') entregaron[a.clave] = true; });
        var claves = activosConCedula(repo).map(function (e) { return Empleados.claveCedula(e); }).filter(function (k) { return entregaron[k]; });
        var nuevas = crearSolicitudesAri(repo, ctx, p, claves, 'VARIACION', mes, 'Variación de ' + Ari.MESES_VARIACION[mes].toLowerCase());
        notificar(repo, ctx, nuevas.map(function (a) { return a.clave; }), { tipo: 'ARI', ruta: 'ari', titulo: 'Actualiza tu planilla AR-I', texto: 'Revisa tu estimación del año para la variación de ' + Ari.MESES_VARIACION[mes].toLowerCase() + '.' });
        repo.log('ARI_VARIACION', s.clave, p.id + ' · ' + mes + ' · ' + nuevas.length);
        return ok({ pedidas: nuevas.length });
      }
    
      /** Al subir el salario (carga del Detalle): pide la variación de la AR-I a quien ya la entregó este año. */
      function variacionesPorAumento(repo, ctx, aumentos) {
        if (!repo.ariPeriodos) return;
        var p = ariPeriodoAbierto(repo, Number(hoyCaracas(ctx).slice(0, 4)));
        if (!p) return;
        var entregaron = {}; repo.ariSolicitudes().forEach(function (a) { if (a.periodo === p.id && a.estado === 'ENTREGADA') entregaron[a.clave] = true; });
        var mes = Number(hoyCaracas(ctx).slice(5, 7));
        aumentos.filter(function (x) { return entregaron[x.clave]; }).forEach(function (x) {
          var n = crearSolicitudesAri(repo, ctx, p, [x.clave], 'VARIACION', mes, 'Aumento de salario: de Bs. ' + x.antes + ' a Bs. ' + x.ahora);
          if (n.length) notificar(repo, ctx, [x.clave], { tipo: 'ARI', ruta: 'ari', titulo: 'Tu salario aumentó: actualiza tu AR-I', texto: 'Revisa tu estimación del año para que la retención del ISLR sea la correcta.' });
        });
      }
    
      /** Lo que ve el colaborador: su AR-I pendiente (con los datos precalculados) y las que ya entregó. */
      function miAri(repo, ctx, token) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var emp = repo.empleadoPorClave(s.clave);
        if (!emp || emp.estado === 'Inactivo') return ok({ pendiente: null, entregadas: [] });
        var hoy = hoyCaracas(ctx), periodos = {}; repo.ariPeriodos().forEach(function (p) { periodos[p.id] = p; });
        var mias = repo.ariSolicitudes().filter(function (a) { return a.clave === s.clave; }).sort(function (a, b) { return b.solicitada - a.solicitada; });
        var pend = mias.filter(function (a) { return a.estado === 'PENDIENTE' && periodos[a.periodo] && periodos[a.periodo].estado === 'ABIERTA'; })[0] || null;
        var entregadas = mias.filter(function (a) { return a.estado === 'ENTREGADA'; });
        var prev = null;
        if (pend) {
          var p = periodos[pend.periodo], f = emp.fechaIngreso, anios = f ? Number(hoy.slice(0, 4)) - f.y - (hoy.slice(5) < ('0' + f.m).slice(-2) + '-' + ('0' + f.d).slice(-2) ? 1 : 0) : 0;
          var param = repo.parametros(), sal = salarioActual(repo, emp), otras = otrasPromedio(repo, s.clave, 6);
          var anterior = entregadas.filter(function (a) { return a.periodo === pend.periodo; })[0];
          var percibido = 0;
          repo.salariosMes().forEach(function (x) { if (x.clave === s.clave && x.mes.slice(0, 4) === String(p.anio) && x.mes < hoy.slice(0, 7)) percibido += Number(x.salario) || 0; });
          Object.keys(otrasPorMes(repo, s.clave)).forEach(function (m) { if (m.slice(0, 4) === String(p.anio) && m < hoy.slice(0, 7)) percibido += otrasPorMes(repo, s.clave)[m]; });
          prev = {
            periodo: vistaAriPeriodo(p, hoy), estimacion: Ari.estimarRemuneracion({ salarioMensual: sal, otrasPromedio: otras, diasUtilidades: param.diasUtilidades, aniosServicio: anios }),
            salarioMensual: sal, otrasPromedio: otras, aniosServicio: anios, cargasPerfil: cargasDelPerfil(repo, s.clave), anterior: anterior ? vistaAri(anterior) : null,
            percibido: Calculo.redondear2(percibido), empresa: Empleados.empresaFideicomiso(emp),
          };
        }
        return ok({ pendiente: pend ? Object.assign(vistaAri(pend), prev) : null, entregadas: entregadas.map(function (a) { return Object.assign(vistaAri(a), { anio: periodos[a.periodo] ? periodos[a.periodo].anio : '' }); }),
          persona: { nombre: emp.nombre, cedula: emp.cedulaNumero, letra: emp.cedulaLetra, empresa: Empleados.empresaFideicomiso(emp) } });
      }
    
      /** El colaborador entrega su AR-I: se calcula y queda guardada con el porcentaje de retención. */
      function enviarAri(repo, ctx, token, id, datos) {
        var s = leerToken(ctx, token, ['TRABAJADOR']);
        if (!s) return err('SESION', 'Tu sesión venció. Entra de nuevo.');
        var a = repo.ariSolicitudes().filter(function (x) { return x.id === id && x.clave === s.clave; })[0];
        if (!a) return err('NO_ENCONTRADO', 'No encontramos esa solicitud de AR-I.');
        if (a.estado !== 'PENDIENTE') return err('TRANSICION', 'Esa AR-I ya fue entregada.');
        var p = repo.ariPeriodos().filter(function (x) { return x.id === a.periodo; })[0];
        if (!p || p.estado !== 'ABIERTA') return err('CERRADA', 'La AR-I ' + (p ? p.anio : '') + ' ya está cerrada.');
        var d = datos || {};
        var num = function (v) { var x = Number(String(v == null ? '' : v).replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isFinite(x) && x >= 0 ? Calculo.redondear2(x) : NaN; };
        var rem = [0, 1, 2, 3].map(function (i) { return num((d.remuneraciones || [])[i] || 0); });
        var des = {}; Ari.DESGRAVAMENES.forEach(function (x) { des[x.id] = d.unico ? 0 : num((d.desgravamenes || {})[x.id] || 0); });
        var cargas = Number(d.cargas), retenidoDeMas = num(d.retenidoDeMas || 0);
        var malos = rem.concat(Object.keys(des).map(function (k) { return des[k]; }), [retenidoDeMas]).some(function (x) { return isNaN(x); });
        if (malos) return err('VALIDACION', 'Revisa los montos: escribe solo números.');
        if (!(rem[0] > 0)) return err('VALIDACION', 'Escribe cuánto estimas cobrar en el año en la empresa.');
        if (!(cargas >= 0 && cargas <= 20 && Math.floor(cargas) === cargas)) return err('VALIDACION', 'Revisa la cantidad de cargas familiares.');
        if (!d.unico && !Object.keys(des).some(function (k) { return des[k] > 0; })) return err('VALIDACION', 'Escribe al menos un desgravamen, o elige el desgravamen único.');
        var variacion = null;
        if (a.tipo === 'VARIACION') {
          var ret = num(d.retenido || 0), per = num(d.percibido || 0);
          if (isNaN(ret) || isNaN(per)) return err('VALIDACION', 'Revisa lo retenido y lo percibido hasta la fecha.');
          variacion = { retenido: ret, percibido: per };
        }
        var calc = { ut: p.ut, remuneraciones: rem, desgravamenes: des, cargas: cargas, retenidoDeMas: retenidoDeMas, variacion: variacion };
        var r = Ari.calcular(calc);
        a.datos = Object.assign({ unico: !!d.unico }, calc); a.resultado = r; a.estado = 'ENTREGADA'; a.entregada = ctx.ahora();
        repo.guardarAriSolicitudes([a]);
        repo.log('ARI_ENTREGADA', s.clave, a.id + ' · ' + (a.tipo === 'VARIACION' ? 'K ' + r.K : 'J ' + r.J) + '%');
        return ok(Object.assign(vistaAri(a), { anio: p.anio }));
      }
    
      function listarAri(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var hoy = hoyCaracas(ctx), sol = repo.ariSolicitudes();
        return ok(repo.ariPeriodos().sort(function (a, b) { return b.anio - a.anio; }).map(function (p) {
          var de = sol.filter(function (a) { return a.periodo === p.id; });
          return Object.assign(vistaAriPeriodo(p, hoy), { entregadas: de.filter(function (a) { return a.estado === 'ENTREGADA'; }).length, pendientes: de.filter(function (a) { return a.estado === 'PENDIENTE'; }).length });
        }));
      }
    
      /** RRHH: cada colaborador con su última AR-I del año (porcentaje vigente) y si tiene una pendiente. */
      function panelAri(repo, ctx, token, periodoId) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        var p = repo.ariPeriodos().filter(function (x) { return x.id === periodoId; })[0];
        if (!p) return err('NO_ENCONTRADO', 'No existe esa AR-I.');
        var por = {}; repo.ariSolicitudes().forEach(function (a) { if (a.periodo === p.id) (por[a.clave] = por[a.clave] || []).push(a); });
        var filas = activosConCedula(repo).map(function (e) {
          var k = Empleados.claveCedula(e), lista = (por[k] || []).sort(function (a, b) { return (b.entregada || 0) - (a.entregada || 0); });
          var ult = lista.filter(function (a) { return a.estado === 'ENTREGADA'; })[0], pend = lista.filter(function (a) { return a.estado === 'PENDIENTE'; })[0];
          var pct = ult ? (ult.tipo === 'VARIACION' && ult.resultado.K != null ? ult.resultado.K : ult.resultado.J) : null;
          return Object.assign({ clave: k, nombre: e.nombre, cedula: e.cedulaNumero, letra: e.cedulaLetra, cargo: e.puesto || '', porcentaje: pct, ultima: ult ? vistaAri(ult) : null,
            pendiente: pend ? { tipo: pend.tipo, mes: pend.mes, motivo: pend.motivo, solicitada: pend.solicitada } : null }, ubicacion(e));
        }).sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; });
        return ok({ periodo: vistaAriPeriodo(p, hoyCaracas(ctx)), filas: filas });
      }
    
      function recordarAri(repo, ctx, token, periodoId) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var r = panelAri(repo, ctx, token, periodoId);
        if (!r.ok) return r;
        var faltan = r.data.filas.filter(function (f) { return f.pendiente; }).map(function (f) { return f.clave; });
        if (faltan.length) notificar(repo, ctx, faltan, { tipo: 'ARI', ruta: 'ari', titulo: 'Falta tu planilla AR-I', texto: 'Llénala en el CAC: toma pocos minutos.' });
        repo.log('ARI_RECORDATORIO', s.clave, periodoId + ' · ' + faltan.length);
        return ok({ avisados: faltan.length });
      }
    
      function cerrarAri(repo, ctx, token, periodoId) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var p = repo.ariPeriodos().filter(function (x) { return x.id === periodoId; })[0];
        if (!p) return err('NO_ENCONTRADO', 'No existe esa AR-I.');
        p.estado = p.estado === 'ABIERTA' ? 'CERRADA' : 'ABIERTA';
        repo.guardarAriPeriodo(p);
        repo.log('ARI_' + p.estado, s.clave, p.id);
        return ok(vistaAriPeriodo(p, hoyCaracas(ctx)));
      }
    
    
      /* ---------- Reportes a la medida (RRHH) ----------
       * Una fila por colaborador con datos de varios módulos; la pantalla elige columnas, filtra y baja el Excel.
       * Las plantillas guardan columnas y filtros con un nombre, compartidas entre el equipo de Gestión Humana.
       */
      function textoFecha(f) { return f ? ('0' + f.d).slice(-2) + '/' + ('0' + f.m).slice(-2) + '/' + f.y : ''; }
      function aniosCumplidos(f, hoy) {
        if (!f) return '';
        var y = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7)), d = Number(hoy.slice(8, 10));
        return y - f.y - (m < f.m || (m === f.m && d < f.d) ? 1 : 0);
      }
      function columnasReporte() {
        var c = [
          ['Colaborador', 'cedula', 'Cédula'], ['Colaborador', 'nombre', 'Nombre y apellido'], ['Colaborador', 'empresa', 'Empresa'],
          ['Colaborador', 'departamento', 'Departamento'], ['Colaborador', 'localidad', 'Localidad'], ['Colaborador', 'puesto', 'Cargo'],
          ['Colaborador', 'estado', 'Estatus'], ['Colaborador', 'fechaIngreso', 'Fecha de ingreso'], ['Colaborador', 'antiguedad', 'Antigüedad (años)', 'numero'],
          ['Colaborador', 'fechaNacimiento', 'Fecha de nacimiento'], ['Colaborador', 'edad', 'Edad', 'numero'], ['Colaborador', 'genero', 'Género'],
          ['Colaborador', 'jefe', 'Jefe directo'], ['Colaborador', 'fueraNomina', 'Fuera de nómina'],
          ['Salario', 'salario', 'Salario mensual', 'monto'],
          ['Vacaciones', 'vacTotal', 'Días pendientes (total)', 'numero'], ['Vacaciones', 'vacProxima', 'Próximas vacaciones aprobadas'],
          ['Vacaciones', 'vacSolicitudesAnio', 'Días aprobados este año', 'numero'],
          ['Fideicomiso', 'fidAportado', 'Total aportado', 'monto'], ['Fideicomiso', 'fidAnticipos', 'Anticipos pagados', 'monto'], ['Fideicomiso', 'fidDisponible', 'Disponible para anticipo', 'monto'],
          ['Constancias', 'constancias', 'Constancias emitidas', 'numero'], ['Constancias', 'constanciaUltima', 'Última constancia'],
        ];
        Perfil.SECCIONES.forEach(function (sec) {
          if (sec.lista) { c.push(['Perfil · ' + sec.nombre, 'fam:total', 'Personas en carga familiar', 'numero'], ['Perfil · ' + sec.nombre, 'fam:hijos', 'Hijos', 'numero'], ['Perfil · ' + sec.nombre, 'fam:detalle', 'Detalle de la carga familiar']); return; }
          sec.campos.forEach(function (f) { c.push(['Perfil · ' + sec.nombre, 'perfil:' + sec.id + '.' + f.id, f.nombre]); });
        });
        c.push(['Perfil · Datos personales y otros', 'perfilActualizado', 'Perfil actualizado el']);
        return c.map(function (x) { return { grupo: x[0], id: x[1], nombre: x[2], tipo: x[3] || 'texto' }; });
      }
    
      function datosReporte(repo, ctx, token, opciones) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        opciones = opciones || {};
        var hoy = hoyCaracas(ctx), anio = hoy.slice(0, 4), p = repo.parametros();
        var todos = repo.todosEmpleados(), nombres = {};
        todos.forEach(function (e) { nombres[Empleados.claveCedula(e)] = e.nombre; });
        var perfiles = {}; (repo.perfiles ? repo.perfiles() : []).forEach(function (x) { perfiles[x.clave] = x; });
        var periodos = {};
        var filas = todos.filter(function (e) { return e.cedulaNumero && (opciones.inactivos || e.estado !== 'Inactivo'); }).map(function (e) {
          var k = Empleados.claveCedula(e), u = ubicacion(e);
          var f = { cedula: e.cedulaLetra + '-' + e.cedulaNumero, nombre: e.nombre, empresa: Constancia.NOMBRES_EMPRESA[u.empresa] || u.empresa, departamento: u.departamento, localidad: u.localidad,
            puesto: e.puesto || '', estado: e.estado || 'Activo', fechaIngreso: textoFecha(e.fechaIngreso), antiguedad: aniosCumplidos(e.fechaIngreso, hoy),
            fechaNacimiento: textoFecha(e.fechaNacimiento), edad: aniosCumplidos(e.fechaNacimiento, hoy), genero: e.genero || '',
            jefe: e.jefe ? (nombres[e.jefe] || e.jefe) : '', fueraNomina: e.fueraNomina ? 'Sí' : 'No', salario: salarioActual(repo, e) || '' };
          var c = contextoVac(repo, ctx, e);
          f.vacTotal = c.saldo.total;
          c.saldo.porPeriodo.forEach(function (x) { if (x.pendientes > 0) { periodos[x.periodo] = true; f['vac:' + x.periodo] = x.pendientes; } });
          var aprobadas = c.solicitudes.filter(function (x) { return ['APROBADA_JEFE', 'REGISTRADA'].indexOf(x.estado) !== -1; });
          var prox = aprobadas.filter(function (x) { return x.inicio >= hoy; }).sort(function (a, b) { return a.inicio < b.inicio ? -1 : 1; })[0];
          f.vacProxima = prox ? fechaCorta(prox.inicio) + ' (' + prox.dias + ' días)' : '';
          f.vacSolicitudesAnio = aprobadas.filter(function (x) { return String(x.inicio).slice(0, 4) === anio; }).reduce(function (t, x) { return t + (Number(x.dias) || 0); }, 0);
          var r = Prestaciones.resumenTrabajador(repo.aportesDe(k), repo.anticiposDe(k), parametrosPrestaciones(p));
          f.fidAportado = r.totalAportado; f.fidAnticipos = r.anticiposPagados; f.fidDisponible = r.disponible;
          var cs = repo.constanciasDe(k).sort(function (a, b) { return b.emision - a.emision; });
          f.constancias = cs.length; f.constanciaUltima = cs.length ? Constancia.fechaCorta(Constancia.fechaCaracas(cs[0].emision)) : '';
          var pf = perfiles[k], d = pf && pf.datos || {};
          Perfil.SECCIONES.forEach(function (sec) {
            if (sec.lista) {
              var fam = d[sec.id] || [];
              f['fam:total'] = fam.length;
              f['fam:hijos'] = fam.filter(function (x) { return /^Hijo/.test(x.parentesco || ''); }).length;
              f['fam:detalle'] = fam.map(function (x) { return (x.nombre || '') + ' (' + (x.parentesco || '') + (x.fechaNacimiento ? ', ' + fechaCorta(x.fechaNacimiento) : '') + ')'; }).join('; ');
              return;
            }
            sec.campos.forEach(function (c2) { var v = (d[sec.id] || {})[c2.id]; f['perfil:' + sec.id + '.' + c2.id] = c2.tipo === 'fecha' && v ? fechaCorta(v) : (v == null ? '' : v); });
          });
          f.perfilActualizado = pf && pf.actualizado ? Constancia.fechaCorta(Constancia.fechaCaracas(pf.actualizado)) : '';
          return f;
        }).sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; });
        var columnas = columnasReporte();
        var i = columnas.map(function (x) { return x.id; }).indexOf('vacProxima');
        Object.keys(periodos).sort().forEach(function (per, j) { columnas.splice(i + j, 0, { grupo: 'Vacaciones', id: 'vac:' + per, nombre: 'Pendientes ' + per, tipo: 'numero' }); });
        return ok({ columnas: columnas, filas: filas, hoy: hoy });
      }
    
      function limpiarPlantilla(x) {
        var cols = (Array.isArray(x.columnas) ? x.columnas : []).map(String).filter(function (c) { return /^[\w:.\-]{1,80}$/.test(c); }).slice(0, 150);
        var fil = {};
        Object.keys(x.filtros || {}).slice(0, 10).forEach(function (k) { if (/^\w{1,30}$/.test(k)) fil[k] = String(x.filtros[k] == null ? '' : x.filtros[k]).slice(0, 120); });
        return { columnas: cols, filtros: fil };
      }
      function listarPlantillasReporte(repo, ctx, token) {
        if (!leerToken(ctx, token, ['RRHH', 'ADMIN'])) return err('SESION', 'No autorizado.');
        return ok(repo.plantillasReporte().filter(function (x) { return x.estado !== 'ELIMINADA'; }).sort(function (a, b) { return a.nombre < b.nombre ? -1 : 1; }));
      }
      function guardarPlantillaReporte(repo, ctx, token, datos) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        datos = datos || {};
        var nombre = String(datos.nombre || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (nombre.length < 3) return err('VALIDACION', 'Ponle un nombre a la plantilla (al menos 3 letras).');
        var limpio = limpiarPlantilla(datos);
        if (!limpio.columnas.length) return err('VALIDACION', 'Marca al menos una columna.');
        var vivas = repo.plantillasReporte().filter(function (x) { return x.estado !== 'ELIMINADA'; });
        var actual = datos.id ? vivas.filter(function (x) { return x.id === datos.id; })[0] : vivas.filter(function (x) { return x.nombre.toLowerCase() === nombre.toLowerCase(); })[0];
        if (datos.id && !actual) return err('NO_ENCONTRADO', 'Esa plantilla ya no existe.');
        var pl = { id: actual ? actual.id : 'REP-' + ctx.ahora().toString(36).toUpperCase() + Math.floor(Math.random() * 1296).toString(36).toUpperCase(),
          nombre: nombre, columnas: limpio.columnas, filtros: limpio.filtros, por: s.clave, actualizada: ctx.ahora(), estado: 'ACTIVA' };
        repo.guardarPlantillaReporte(pl);
        repo.log('REPORTE_PLANTILLA', s.clave, pl.id + ' · ' + nombre);
        return ok(pl);
      }
      function eliminarPlantillaReporte(repo, ctx, token, id) {
        var s = leerToken(ctx, token, ['RRHH', 'ADMIN']);
        if (!s) return err('SESION', 'No autorizado.');
        var pl = repo.plantillasReporte().filter(function (x) { return x.id === id && x.estado !== 'ELIMINADA'; })[0];
        if (!pl) return err('NO_ENCONTRADO', 'Esa plantilla ya no existe.');
        pl.estado = 'ELIMINADA'; pl.actualizada = ctx.ahora();
        repo.guardarPlantillaReporte(pl);
        repo.log('REPORTE_PLANTILLA_ELIMINADA', s.clave, id);
        return ok({ id: id });
      }
    
      var api = {
        datosReporte: datosReporte, listarPlantillasReporte: listarPlantillasReporte, guardarPlantillaReporte: guardarPlantillaReporte, eliminarPlantillaReporte: eliminarPlantillaReporte,
        abrirAri: abrirAri, pedirVariacionAri: pedirVariacionAri, miAri: miAri, enviarAri: enviarAri, listarAri: listarAri, panelAri: panelAri, recordarAri: recordarAri, cerrarAri: cerrarAri,
        historialSalarios: historialSalarios, empresasIvss: empresasIvss, guardarEmpresasIvss: guardarEmpresasIvss, guardarTramoSalario: guardarTramoSalario, guardarOtrasAsignaciones: guardarOtrasAsignaciones,
        avisosCelebraciones: function (repo, ctx) { return ok(avisosCelebraciones(repo, ctx)); }, miCelebracion: miCelebracion, celebracionesDelMes: celebracionesDelMes, reenviarCelebracion: reenviarCelebracion,
        miPerfil: miPerfil, guardarMiPerfil: guardarMiPerfil, crearCampanaDatos: crearCampanaDatos, listarCampanasDatos: listarCampanasDatos,
        panelCampanaDatos: panelCampanaDatos, editarCampanaDatos: editarCampanaDatos, lanzarCampanaDatos: lanzarCampanaDatos, eliminarCampanaDatos: eliminarCampanaDatos, cargarPlanCampanas: cargarPlanCampanas, recordarCampanaDatos: recordarCampanaDatos, cerrarCampanaDatos: cerrarCampanaDatos, datosPersonal: datosPersonal,
        solicitarNominaEspecial: solicitarNominaEspecial, listarNominasEspeciales: listarNominasEspeciales, registrarNominaEspecial: registrarNominaEspecial,
        rechazarNominaEspecial: rechazarNominaEspecial, cancelarNominaEspecial: cancelarNominaEspecial, datosCruceNomina: datosCruceNomina, guardarAliasNombre: guardarAliasNombre, guardarVerificacionNomina: guardarVerificacionNomina,
        quincenaListar: quincenaListar, quincenaVer: quincenaVer, quincenaAbrir: quincenaAbrir, quincenaPaso: quincenaPaso, previaDetalle: previaDetalle, vacacionesQuincena: vacacionesQuincena,
        omegaInicio: omegaInicio, omegaGuardarConfig: omegaGuardarConfig, omegaTarjetas: omegaTarjetas, omegaMarcarTarjeta: omegaMarcarTarjeta,
        omegaAbrirQuincena: omegaAbrirQuincena, omegaQuincena: omegaQuincena, omegaCambiarTasa: omegaCambiarTasa, omegaNuevosBeneficiarios: omegaNuevosBeneficiarios, omegaMarcarRegistrados: omegaMarcarRegistrados, omegaAnticipo1Q: omegaAnticipo1Q, omegaEliminarQuincena: omegaEliminarQuincena,
        omegaLote: omegaLote, omegaAjustarLinea: omegaAjustarLinea, omegaValidarLote: omegaValidarLote, omegaReabrirLote: omegaReabrirLote,
        omegaImportarBeneficios: omegaImportarBeneficios, omegaBeneficios: omegaBeneficios, omegaEditarBeneficio: omegaEditarBeneficio,
        iniciarSesion: iniciarSesion, iniciarSesionAdmin: iniciarSesionAdmin,
        panelSaldosVacaciones: panelSaldosVacaciones, guardarPlanificacionVac: guardarPlanificacionVac, listarPlanificacionesVac: listarPlanificacionesVac,
        miPlanificacion: miPlanificacion, guardarMiPlanificacion: guardarMiPlanificacion, equipoPlanificacion: equipoPlanificacion,
        decidirPlanificacion: decidirPlanificacion, panelPlanificacionVac: panelPlanificacionVac, recordarPlanificacionVac: recordarPlanificacionVac,
        misNotificaciones: misNotificaciones, marcarNotificacionesLeidas: marcarNotificacionesLeidas, avisoDePrueba: avisoDePrueba, registrarDispositivo: registrarDispositivo, avisosDiarios: avisosDiarios, idPush: idPush,
        asignarRecibos: asignarRecibos, crearLoteRecibos: crearLoteRecibos, subirRecibos: subirRecibos, publicarLote: publicarLote, eliminarLote: eliminarLote,
        listarLotes: listarLotes, detalleLote: detalleLote, verReciboRRHH: verReciboRRHH, misRecibos: misRecibos, verRecibo: verRecibo, confirmarRecibo: confirmarRecibo,
        crearPin: crearPin, restablecerPin: restablecerPin, revisarPin: revisarPin,
        miEstadoDeCuenta: miEstadoDeCuenta, solicitarAnticipo: solicitarAnticipo, cancelarAnticipo: cancelarAnticipo,
        estadoAporte: estadoAporte, prepararAporte: prepararAporte, cerrarAporte: cerrarAporte, archivoAporte: archivoAporte,
        candidatosCancelacion: candidatosCancelacion, listarCancelaciones: listarCancelaciones, registrarCancelacion: registrarCancelacion,
        archivoCancelaciones: archivoCancelaciones, marcarCancelaciones: marcarCancelaciones,
        datosAnticipo: datosAnticipo, rechazarAnticipoBanco: rechazarAnticipoBanco,
        listarAperturas: listarAperturas, guardarApertura: guardarApertura, eliminarApertura: eliminarApertura,
        bandejaAnticipos: bandejaAnticipos, decidirAnticipo: decidirAnticipo,
        generarArchivoAnticipos: generarArchivoAnticipos, marcarAnticiposPagados: marcarAnticiposPagados,
        cambiarEstadoCierre: cambiarEstadoCierre, leerToken: leerToken,
        datosVacaciones: datosVacaciones, solicitarVacaciones: solicitarVacaciones, cancelarVacaciones: cancelarVacaciones,
        equipoVacaciones: equipoVacaciones, decidirVacacionesJefe: decidirVacacionesJefe, bandejaVacaciones: bandejaVacaciones,
        registrarVacaciones: registrarVacaciones, rechazarVacacionesRRHH: rechazarVacacionesRRHH,
        importarCierreVacaciones: importarCierreVacaciones, saldoVacacionesEmpleado: saldoVacacionesEmpleado,
        emitirConstancia: emitirConstancia, misConstancias: misConstancias, verificarConstancia: verificarConstancia,
        listarConstancias: listarConstancias, anularConstancia: anularConstancia,
        cargarEmpleados: cargarEmpleados, listarEmpleados: listarEmpleados, guardarEmpleadoFueraNomina: guardarEmpleadoFueraNomina,
        desactivarEmpleadoFueraNomina: desactivarEmpleadoFueraNomina, listarUsuariosJefes: listarUsuariosJefes, asignarJefe: asignarJefe, asignarJefeDepartamento: asignarJefeDepartamento, fijarEmpresaFideicomiso: fijarEmpresaFideicomiso,
      };
      if (typeof module !== 'undefined' && module.exports) module.exports = api;
      else raiz.Servicio = api;
    })(typeof globalThis !== 'undefined' ? globalThis : this);
    return module.exports;
  } catch (e) { ERRORES_CARGA.push('Servicio: ' + (e && e.message)); return undefined; }
})();

// ===== src/api.gs =====
/* ==========================================================
   API de RRHH (Google Apps Script). Recibe POST de texto plano
   con JSON { action, ... } y responde JSON { ok, data | code, message }.
   Toda la lógica está en core/servicio.js; aquí solo se leen
   y escriben las hojas.
   ========================================================== */

// Cambia este número cuando publiques una versión nueva; así se comprueba desde el navegador cuál está activa.
var VERSION = '2026-12-22.1';
var AVISO_CODIGO = 'El proyecto de Apps Script no tiene el código completo. Copia el archivo apps-script/RRHH.gs del repositorio (más de 80 KB y 1.500 líneas; no uses src/api.gs), pégalo como único archivo y publica una nueva versión.';
var MODULOS = ['Calculo', 'Empleados', 'Prestaciones', 'Exportes', 'Constancia', 'Vacaciones', 'Aportes', 'Recibos', 'Planificacion', 'Omega', 'Comisiones', 'Perfil', 'Ari', 'Servicio'];

/** Qué módulos están cargados (se nombran uno a uno: no se busca por texto en el global). */
function modulosCargados_() {
  return {
    Calculo: typeof Calculo !== 'undefined' && !!Calculo, Empleados: typeof Empleados !== 'undefined' && !!Empleados,
    Prestaciones: typeof Prestaciones !== 'undefined' && !!Prestaciones, Exportes: typeof Exportes !== 'undefined' && !!Exportes,
    Constancia: typeof Constancia !== 'undefined' && !!Constancia, Vacaciones: typeof Vacaciones !== 'undefined' && !!Vacaciones,
    Aportes: typeof Aportes !== 'undefined' && !!Aportes, Recibos: typeof Recibos !== 'undefined' && !!Recibos,
    Planificacion: typeof Planificacion !== 'undefined' && !!Planificacion,
    Omega: typeof Omega !== 'undefined' && !!Omega,
    Comisiones: typeof Comisiones !== 'undefined' && !!Comisiones,
    Perfil: typeof Perfil !== 'undefined' && !!Perfil, Ari: typeof Ari !== 'undefined' && !!Ari,
    Servicio: typeof Servicio !== 'undefined' && !!Servicio,
  };
}

var HOJAS = {
  PARAMETROS: ['clave', 'valor'],
  EMPRESAS: ['empresa', 'fideicomiso', 'tipoTAporte', 'tipoTAnticipo', 'forma'],
  EMPLEADOS: ['cedulaLetra', 'cedulaNumero', 'nombre', 'organizacion', 'departamento', 'puesto', 'estado', 'fechaIngreso', 'empresaDetalle', 'empresaFideicomiso', 'revisarCedula', 'editados', 'motivoRevision', 'jefe', 'salarioMensual', 'genero', 'fueraNomina', 'fechaNacimiento'],
  APORTES: ['clave', 'anio', 'trimestre', 'empresa', 'total', 'monto', 'meses', 'diasAdicionales', 'adicionalesForzados', 'nuevo',
    'nombre', 'salarioDiario', 'alicUtilidades', 'alicVacaciones', 'diasVacaciones', 'diasAntiguedad'],
  CANCELACIONES: ['id', 'clave', 'nombre', 'empresa', 'fechaIngreso', 'fechaEgreso', 'monto', 'estado', 'creada', 'por', 'actualizada'],
  CIERRES: ['anio', 'trimestre', 'empresa', 'estado', 'por', 'actualizado'],
  ANTICIPOS: ['id', 'clave', 'monto', 'motivo', 'detalle', 'estado', 'creada', 'actualizada', 'decididaPor', 'motivoRechazo', 'ventana', 'acepto'],
  CONSTANCIAS: ['id', 'clave', 'nombre', 'cedula', 'empresa', 'cargo', 'organizacion', 'fechaIngreso', 'salario', 'emision', 'vence', 'estado', 'emitidaPor', 'destinatario'],
  APERTURAS_ANTICIPO: ['id', 'clave', 'inicio', 'fin', 'por', 'actualizada'],
  FERIADOS: ['fecha', 'motivo'],
  VAC_PERIODOS: ['clave', 'periodo', 'correspondientes', 'disfrutadosPrevios'],
  VAC_SOLICITUDES: ['id', 'clave', 'inicio', 'culminacion', 'reintegro', 'dias', 'condicion', 'imputacion', 'estado', 'jefe', 'creada', 'actualizada',
    'decididaJefePor', 'decisionJefe', 'registradaPor', 'registrada', 'nomina', 'motivoRechazo', 'numeroConstancia', 'pendientesDespues', 'planificada'],
  VAC_CICLOS: ['id', 'nombre', 'desde', 'hasta', 'abre', 'cierra', 'creada', 'por', 'actualizada'],
  VAC_PLANES: ['id', 'ciclo', 'clave', 'estado', 'bloques', 'requeridos', 'planificados', 'jefe', 'enviada', 'decidida', 'decididaPor', 'motivo', 'actualizada'],
  USUARIOS: ['cedula', 'sal', 'hash', 'rol', 'nombre'],
  NOTIFICACIONES: ['id', 'clave', 'tipo', 'titulo', 'texto', 'ruta', 'creada'],
  NOTIF_LECTURAS: ['clave', 'hasta'],
  RECIBOS_LOTES: ['id', 'concepto', 'empresa', 'total', 'estado', 'creado', 'por', 'publicado'],
  PUSH_DISPOSITIVOS: ['pushId', 'suscripcion', 'tipo', 'creado'],
  RECIBOS: ['id', 'lote', 'clave', 'nombre', 'pagina', 'archivo', 'creado', 'visto', 'conforme'],
  PINES: ['clave', 'sal', 'hash', 'creado'],
  OMEGA_BENEFICIOS: ['clave', 'nombre', 'complemento', 'vehiculo', 'bono', 'comisiones', 'actualizado', 'por'],
  NOMINAS_ESPECIALES: ['id', 'concepto', 'moneda', 'fechaPago', 'observacion', 'items', 'personas', 'total', 'estado', 'solicitadaPor', 'solicitadaPorNombre', 'solicitada',
    'atendidaPor', 'atendidaPorNombre', 'atendida', 'referencia', 'motivo', 'verificacion'],
  ALIAS_COMISIONES: ['alias', 'clave', 'actualizado'],
  OMEGA_SIN_TARJETA: ['clave', 'nombre', 'desde', 'por'],
  OMEGA_CONFIG: ['clave', 'valor'],
  OMEGA_QUINCENAS: ['id', 'mes', 'quincena', 'tasa', 'lotes', 'ajustes', 'creada', 'por', 'actualizada', 'pasos', 'tasa1Q'],
  OMEGA_PAGOS: ['quincena', 'lote', 'clave', 'cedula', 'nombre', 'usd', 'montoBs', 'anticipoBs', 'dias', 'detalle', 'validado'],
  PERFILES: ['clave', 'datos', 'confirmadas', 'actualizado', 'por'],
  CAMBIOS_PERFIL: ['cuando', 'clave', 'nombre', 'seccion', 'campo', 'antes', 'despues'],
  CAMPANAS_DATOS: ['id', 'titulo', 'estado', 'creada', 'por', 'cerrada', 'detalle'],
  SALARIOS_MES: ['clave', 'mes', 'salario', 'fuente', 'actualizado'],
  ARI_PERIODOS: ['id', 'anio', 'ut', 'hasta', 'estado', 'creada', 'por'],
  ARI_SOLICITUDES: ['id', 'periodo', 'clave', 'tipo', 'mes', 'motivo', 'estado', 'solicitada', 'entregada', 'datos', 'resultado'],
  REPORTES: ['id', 'nombre', 'columnas', 'filtros', 'por', 'actualizada', 'estado'],
  EMPRESAS_IVSS: ['razonSocial', 'numeroIvss', 'direccion', 'representante', 'ciRepresentante', 'telefono', 'correo', 'rif', 'firmante', 'cargoFirmante', 'ciFirmante', 'lugar', 'empresaCac'],
  OTRAS_ASIG: ['clave', 'periodo', 'monto', 'fuente', 'actualizado'],
  LOG: ['cuando', 'accion', 'actor', 'detalle'],
};

/**
 * Personal de Recursos Humanos que se crea al configurar las hojas. Todavía NO tienen clave:
 * cada uno la pone desde el menú RRHH → «2 · Poner o cambiar clave». Para agregar a otra persona,
 * añádela aquí (cédula sin letra ni verificador) y ejecuta «1 · Configurar hojas».
 */
var USUARIOS_RRHH_INICIALES = [
  { cedula: '30580323', nombre: 'Samuel Herrera', rol: 'ADMIN' },
  { cedula: '7952013', nombre: 'Luis Paul Rojas', rol: 'ADMIN' },
  { cedula: '6291577', nombre: 'JOHANNA RODRIGUEZ', rol: 'ADMIN' },   // CEO: no es empleada; es jefa de varios
];

/**
 * Empleados activos que no están en la nómina (no vienen en el Detalle de Empleado). Se crean al configurar si no existen;
 * después se editan en el sitio (Empleados → «Fuera de nómina»). Datos del cierre de vacaciones.
 */
var EMPLEADOS_FUERA_NOMINA_INICIALES = [
  { cedula: 'V085423904', nombre: 'MARIA TERESA CENCI', empresa: 'AIV', fechaIngreso: '08/10/1987' },
  { cedula: 'E810535060', nombre: 'DANILO KOENIG', empresa: 'PCA', fechaIngreso: '09/09/2008' },
];

// Feriados nacionales de Venezuela de 2026 a 2030 (Carnaval y Semana Santa se calculan con la fecha de Pascua).
// La lista 2026 de RRHH quedó igual: 12 de octubre (no 10/12) y con 5 y 24 de julio.
var FERIADOS_DESDE = 2026, FERIADOS_HASTA = 2030;
function feriadosIniciales_() {
  var l = [];
  for (var y = FERIADOS_DESDE; y <= FERIADOS_HASTA; y++) l = l.concat(Vacaciones.feriadosVenezuela(y));
  return l;
}

var RUTAS_TRABAJADOR = {
  datosAnticipo: function (repo, ctx, d) { return Servicio.datosAnticipo(repo, ctx, d.token); },
  datosVacaciones: function (repo, ctx, d) { return Servicio.datosVacaciones(repo, ctx, d.token); },
  solicitarVacaciones: function (repo, ctx, d) { return Servicio.solicitarVacaciones(repo, ctx, d.token, d); },
  cancelarVacaciones: function (repo, ctx, d) { return Servicio.cancelarVacaciones(repo, ctx, d.token, d.id); },
  equipoVacaciones: function (repo, ctx, d) { return Servicio.equipoVacaciones(repo, ctx, d.token); },
  decidirVacacionesJefe: function (repo, ctx, d) { return Servicio.decidirVacacionesJefe(repo, ctx, d.token, d.id, !!d.aprobar, d.motivo); },
  emitirConstancia: function (repo, ctx, d) { return Servicio.emitirConstancia(repo, ctx, d.token, d.destinatario); },
  misConstancias: function (repo, ctx, d) { return Servicio.misConstancias(repo, ctx, d.token); },
  verificarConstancia: function (repo, ctx, d) { return Servicio.verificarConstancia(repo, ctx, d.id); },   // pública (QR)
  login: function (repo, ctx, d) { return Servicio.iniciarSesion(repo, ctx, d.cedula, d.pin); },
  crearPin: function (repo, ctx, d) { return Servicio.crearPin(repo, ctx, d.cedula, d.pin, d.confirmacion); },
  estadoDeCuenta: function (repo, ctx, d) { return Servicio.miEstadoDeCuenta(repo, ctx, d.token); },
  solicitarAnticipo: function (repo, ctx, d) { return Servicio.solicitarAnticipo(repo, ctx, d.token, d); },
  cancelarAnticipo: function (repo, ctx, d) { return Servicio.cancelarAnticipo(repo, ctx, d.token, d.id); },
  misNotificaciones: function (repo, ctx, d) { return Servicio.misNotificaciones(repo, ctx, d.token); },
  miPlanificacion: function (repo, ctx, d) { return Servicio.miPlanificacion(repo, ctx, d.token); },
  guardarMiPlanificacion: function (repo, ctx, d) { return Servicio.guardarMiPlanificacion(repo, ctx, d.token, d); },
  equipoPlanificacion: function (repo, ctx, d) { return Servicio.equipoPlanificacion(repo, ctx, d.token); },
  decidirPlanificacion: function (repo, ctx, d) { return Servicio.decidirPlanificacion(repo, ctx, d.token, d.id, !!d.aprobar, d.motivo); },
  avisoDePrueba: function (repo, ctx, d) { return Servicio.avisoDePrueba(repo, ctx, d.token); },
  registrarDispositivo: function (repo, ctx, d) { return Servicio.registrarDispositivo(repo, ctx, d.token, d); },
  marcarNotificacionesLeidas: function (repo, ctx, d) { return Servicio.marcarNotificacionesLeidas(repo, ctx, d.token); },
  misRecibos: function (repo, ctx, d) { return Servicio.misRecibos(repo, ctx, d.token); },
  verRecibo: function (repo, ctx, d) { return Servicio.verRecibo(repo, ctx, d.token, d.id); },
  confirmarRecibo: function (repo, ctx, d) { return Servicio.confirmarRecibo(repo, ctx, d.token, d.id); },
};

var RUTAS_RRHH = {
  asignarRecibos: function (repo, ctx, d) { return Servicio.asignarRecibos(repo, ctx, d.token, d.hojas); },
  crearLoteRecibos: function (repo, ctx, d) { return Servicio.crearLoteRecibos(repo, ctx, d.token, d); },
  subirRecibos: function (repo, ctx, d) { return Servicio.subirRecibos(repo, ctx, d.token, d); },
  publicarLote: function (repo, ctx, d) { return Servicio.publicarLote(repo, ctx, d.token, d.id); },
  eliminarLote: function (repo, ctx, d) { return Servicio.eliminarLote(repo, ctx, d.token, d.id); },
  listarLotes: function (repo, ctx, d) { return Servicio.listarLotes(repo, ctx, d.token); },
  detalleLote: function (repo, ctx, d) { return Servicio.detalleLote(repo, ctx, d.token, d.id); },
  verReciboRRHH: function (repo, ctx, d) { return Servicio.verReciboRRHH(repo, ctx, d.token, d.id); },
  restablecerPin: function (repo, ctx, d) { return Servicio.restablecerPin(repo, ctx, d.token, d.clave); },
  guardarEmpleadoFueraNomina: function (repo, ctx, d) { return Servicio.guardarEmpleadoFueraNomina(repo, ctx, d.token, d); },
  desactivarEmpleadoFueraNomina: function (repo, ctx, d) { return Servicio.desactivarEmpleadoFueraNomina(repo, ctx, d.token, d.clave); },
  listarUsuariosJefes: function (repo, ctx, d) { return Servicio.listarUsuariosJefes(repo, ctx, d.token); },
  estadoAporte: function (repo, ctx, d) { return Servicio.estadoAporte(repo, ctx, d.token, d); },
  prepararAporte: function (repo, ctx, d) { return Servicio.prepararAporte(repo, ctx, d.token, d); },
  cerrarAporte: function (repo, ctx, d) { return Servicio.cerrarAporte(repo, ctx, d.token, d); },
  archivoAporte: function (repo, ctx, d) { return Servicio.archivoAporte(repo, ctx, d.token, d); },
  candidatosCancelacion: function (repo, ctx, d) { return Servicio.candidatosCancelacion(repo, ctx, d.token); },
  listarCancelaciones: function (repo, ctx, d) { return Servicio.listarCancelaciones(repo, ctx, d.token); },
  registrarCancelacion: function (repo, ctx, d) { return Servicio.registrarCancelacion(repo, ctx, d.token, d); },
  archivoCancelaciones: function (repo, ctx, d) { return Servicio.archivoCancelaciones(repo, ctx, d.token, d.empresa); },
  marcarCancelaciones: function (repo, ctx, d) { return Servicio.marcarCancelaciones(repo, ctx, d.token, d.ids || [], d.estado); },
  listarAperturas: function (repo, ctx, d) { return Servicio.listarAperturas(repo, ctx, d.token); },
  guardarApertura: function (repo, ctx, d) { return Servicio.guardarApertura(repo, ctx, d.token, d); },
  eliminarApertura: function (repo, ctx, d) { return Servicio.eliminarApertura(repo, ctx, d.token, d.id); },
  rechazarAnticipoBanco: function (repo, ctx, d) { return Servicio.rechazarAnticipoBanco(repo, ctx, d.token, d.id, d.motivo); },
  bandejaVacaciones: function (repo, ctx, d) { return Servicio.bandejaVacaciones(repo, ctx, d.token, d.estado); },
  registrarVacaciones: function (repo, ctx, d) { return Servicio.registrarVacaciones(repo, ctx, d.token, d.id, d.nomina); },
  rechazarVacacionesRRHH: function (repo, ctx, d) { return Servicio.rechazarVacacionesRRHH(repo, ctx, d.token, d.id, d.motivo); },
  importarCierreVacaciones: function (repo, ctx, d) { return Servicio.importarCierreVacaciones(repo, ctx, d.token, d.personas); },
  panelSaldosVacaciones: function (repo, ctx, d) { return Servicio.panelSaldosVacaciones(repo, ctx, d.token); },
  guardarPlanificacionVac: function (repo, ctx, d) { return Servicio.guardarPlanificacionVac(repo, ctx, d.token, d); },
  listarPlanificacionesVac: function (repo, ctx, d) { return Servicio.listarPlanificacionesVac(repo, ctx, d.token); },
  panelPlanificacionVac: function (repo, ctx, d) { return Servicio.panelPlanificacionVac(repo, ctx, d.token, d.ciclo); },
  recordarPlanificacionVac: function (repo, ctx, d) { return Servicio.recordarPlanificacionVac(repo, ctx, d.token, d.ciclo); },
  solicitarNominaEspecial: function (repo, ctx, d) { return Servicio.solicitarNominaEspecial(repo, ctx, d.token, d); },
  listarNominasEspeciales: function (repo, ctx, d) { return Servicio.listarNominasEspeciales(repo, ctx, d.token); },
  registrarNominaEspecial: function (repo, ctx, d) { return Servicio.registrarNominaEspecial(repo, ctx, d.token, d.id, d.referencia); },
  rechazarNominaEspecial: function (repo, ctx, d) { return Servicio.rechazarNominaEspecial(repo, ctx, d.token, d.id, d.motivo); },
  cancelarNominaEspecial: function (repo, ctx, d) { return Servicio.cancelarNominaEspecial(repo, ctx, d.token, d.id); },
  datosCruceNomina: function (repo, ctx, d) { return Servicio.datosCruceNomina(repo, ctx, d.token); },
  abrirAri: function (repo, ctx, d) { return Servicio.abrirAri(repo, ctx, d.token, d); },
  pedirVariacionAri: function (repo, ctx, d) { return Servicio.pedirVariacionAri(repo, ctx, d.token, d.periodo, d.mes); },
  miAri: function (repo, ctx, d) { return Servicio.miAri(repo, ctx, d.token); },
  enviarAri: function (repo, ctx, d) { return Servicio.enviarAri(repo, ctx, d.token, d.id, d.datos); },
  listarAri: function (repo, ctx, d) { return Servicio.listarAri(repo, ctx, d.token); },
  panelAri: function (repo, ctx, d) { return Servicio.panelAri(repo, ctx, d.token, d.periodo); },
  recordarAri: function (repo, ctx, d) { return Servicio.recordarAri(repo, ctx, d.token, d.periodo); },
  cerrarAri: function (repo, ctx, d) { return Servicio.cerrarAri(repo, ctx, d.token, d.periodo); },
  datosReporte: function (repo, ctx, d) { return Servicio.datosReporte(repo, ctx, d.token, { inactivos: !!d.inactivos }); },
  listarPlantillasReporte: function (repo, ctx, d) { return Servicio.listarPlantillasReporte(repo, ctx, d.token); },
  guardarPlantillaReporte: function (repo, ctx, d) { return Servicio.guardarPlantillaReporte(repo, ctx, d.token, d.plantilla); },
  eliminarPlantillaReporte: function (repo, ctx, d) { return Servicio.eliminarPlantillaReporte(repo, ctx, d.token, d.id); },
  empresasIvss: function (repo, ctx, d) { return Servicio.empresasIvss(repo, ctx, d.token); },
  guardarEmpresasIvss: function (repo, ctx, d) { return Servicio.guardarEmpresasIvss(repo, ctx, d.token, d.empresas); },
  historialSalarios: function (repo, ctx, d) { return Servicio.historialSalarios(repo, ctx, d.token, d.clave, d.hasta); },
  guardarTramoSalario: function (repo, ctx, d) { return Servicio.guardarTramoSalario(repo, ctx, d.token, d.clave, d.desde, d.hasta, d.monto); },
  guardarOtrasAsignaciones: function (repo, ctx, d) { return Servicio.guardarOtrasAsignaciones(repo, ctx, d.token, d.periodo, d.items, d.fuente); },
  miCelebracion: function (repo, ctx, d) { return Servicio.miCelebracion(repo, ctx, d.token); },
  reenviarCelebracion: function (repo, ctx, d) { return Servicio.reenviarCelebracion(repo, ctx, d.token, d.clave, d.tipo); },
  celebracionesDelMes: function (repo, ctx, d) { return Servicio.celebracionesDelMes(repo, ctx, d.token, d.mes); },
  miPerfil: function (repo, ctx, d) { return Servicio.miPerfil(repo, ctx, d.token); },
  guardarMiPerfil: function (repo, ctx, d) { return Servicio.guardarMiPerfil(repo, ctx, d.token, d.datos); },
  crearCampanaDatos: function (repo, ctx, d) { return Servicio.crearCampanaDatos(repo, ctx, d.token, d); },
  listarCampanasDatos: function (repo, ctx, d) { return Servicio.listarCampanasDatos(repo, ctx, d.token); },
  panelCampanaDatos: function (repo, ctx, d) { return Servicio.panelCampanaDatos(repo, ctx, d.token, d.id); },
  recordarCampanaDatos: function (repo, ctx, d) { return Servicio.recordarCampanaDatos(repo, ctx, d.token, d.id); },
  cerrarCampanaDatos: function (repo, ctx, d) { return Servicio.cerrarCampanaDatos(repo, ctx, d.token, d.id); },
  editarCampanaDatos: function (repo, ctx, d) { return Servicio.editarCampanaDatos(repo, ctx, d.token, d.id, d); },
  lanzarCampanaDatos: function (repo, ctx, d) { return Servicio.lanzarCampanaDatos(repo, ctx, d.token, d.id, d.hasta); },
  eliminarCampanaDatos: function (repo, ctx, d) { return Servicio.eliminarCampanaDatos(repo, ctx, d.token, d.id); },
  cargarPlanCampanas: function (repo, ctx, d) { return Servicio.cargarPlanCampanas(repo, ctx, d.token); },
  datosPersonal: function (repo, ctx, d) { return Servicio.datosPersonal(repo, ctx, d.token); },
  guardarAliasNombre: function (repo, ctx, d) { return Servicio.guardarAliasNombre(repo, ctx, d.token, d.nombre, d.clave); },
  guardarVerificacionNomina: function (repo, ctx, d) { return Servicio.guardarVerificacionNomina(repo, ctx, d.token, d.id, d.resumen); },
  quincenaListar: function (repo, ctx, d) { return Servicio.quincenaListar(repo, ctx, d.token); },
  quincenaVer: function (repo, ctx, d) { return Servicio.quincenaVer(repo, ctx, d.token, d.id); },
  quincenaAbrir: function (repo, ctx, d) { return Servicio.quincenaAbrir(repo, ctx, d.token, d.mes, d.quincena, d.tasa); },
  quincenaPaso: function (repo, ctx, d) { return Servicio.quincenaPaso(repo, ctx, d.token, d.id, d.paso, d); },
  previaDetalle: function (repo, ctx, d) { return Servicio.previaDetalle(repo, ctx, d.token, d.filas); },
  vacacionesQuincena: function (repo, ctx, d) { return Servicio.vacacionesQuincena(repo, ctx, d.token, d.id); },
  omegaInicio: function (repo, ctx, d) { return Servicio.omegaInicio(repo, ctx, d.token); },
  omegaGuardarConfig: function (repo, ctx, d) { return Servicio.omegaGuardarConfig(repo, ctx, d.token, d); },
  omegaTarjetas: function (repo, ctx, d) { return Servicio.omegaTarjetas(repo, ctx, d.token); },
  omegaMarcarTarjeta: function (repo, ctx, d) { return Servicio.omegaMarcarTarjeta(repo, ctx, d.token, d.claves, !!d.sinTarjeta); },
  omegaAbrirQuincena: function (repo, ctx, d) { return Servicio.omegaAbrirQuincena(repo, ctx, d.token, d.mes, d.quincena, d.tasa); },
  omegaQuincena: function (repo, ctx, d) { return Servicio.omegaQuincena(repo, ctx, d.token, d.id); },
  omegaNuevosBeneficiarios: function (repo, ctx, d) { return Servicio.omegaNuevosBeneficiarios(repo, ctx, d.token, d.empresa); },
  omegaMarcarRegistrados: function (repo, ctx, d) { return Servicio.omegaMarcarRegistrados(repo, ctx, d.token, d.empresa, d.claves, d.archivo, d); },
  omegaCambiarTasa: function (repo, ctx, d) { return Servicio.omegaCambiarTasa(repo, ctx, d.token, d.id, d.tasa); },
  omegaAnticipo1Q: function (repo, ctx, d) { return Servicio.omegaAnticipo1Q(repo, ctx, d.token, d.id, d.tasa1Q); },
  omegaEliminarQuincena: function (repo, ctx, d) { return Servicio.omegaEliminarQuincena(repo, ctx, d.token, d.id); },
  omegaLote: function (repo, ctx, d) { return Servicio.omegaLote(repo, ctx, d.token, d.id, d.lote); },
  omegaAjustarLinea: function (repo, ctx, d) { return Servicio.omegaAjustarLinea(repo, ctx, d.token, d.id, d.lote, d.clave, d.cambio); },
  omegaValidarLote: function (repo, ctx, d) { return Servicio.omegaValidarLote(repo, ctx, d.token, d.id, d.lote); },
  omegaReabrirLote: function (repo, ctx, d) { return Servicio.omegaReabrirLote(repo, ctx, d.token, d.id, d.lote); },
  omegaImportarBeneficios: function (repo, ctx, d) { return Servicio.omegaImportarBeneficios(repo, ctx, d.token, d.filas); },
  omegaBeneficios: function (repo, ctx, d) { return Servicio.omegaBeneficios(repo, ctx, d.token); },
  omegaEditarBeneficio: function (repo, ctx, d) { return Servicio.omegaEditarBeneficio(repo, ctx, d.token, d.clave, d.montos); },
  saldoVacacionesEmpleado: function (repo, ctx, d) { return Servicio.saldoVacacionesEmpleado(repo, ctx, d.token, d.clave); },
  listarConstancias: function (repo, ctx, d) { return Servicio.listarConstancias(repo, ctx, d.token); },
  anularConstancia: function (repo, ctx, d) { return Servicio.anularConstancia(repo, ctx, d.token, d.id); },
  loginAdmin: function (repo, ctx, d) { return Servicio.iniciarSesionAdmin(repo, ctx, d.cedula, d.clave); },
  bandejaAnticipos: function (repo, ctx, d) { return Servicio.bandejaAnticipos(repo, ctx, d.token, d.estado); },
  decidirAnticipo: function (repo, ctx, d) { return Servicio.decidirAnticipo(repo, ctx, d.token, d.id, !!d.aprobar, d.motivoRechazo); },
  archivoAnticipos: function (repo, ctx, d) { return Servicio.generarArchivoAnticipos(repo, ctx, d.token, d.empresa, !!d.repetir); },
  pagarAnticipos: function (repo, ctx, d) { return Servicio.marcarAnticiposPagados(repo, ctx, d.token, d.ids || []); },
  cargarEmpleados: function (repo, ctx, d) { return Servicio.cargarEmpleados(repo, ctx, d.token, d.filas); },
  listarEmpleados: function (repo, ctx, d) { return Servicio.listarEmpleados(repo, ctx, d.token, { buscar: d.buscar, departamento: d.departamento, sinJefe: !!d.sinJefe }); },
  asignarJefe: function (repo, ctx, d) { return Servicio.asignarJefe(repo, ctx, d.token, d.claves, d.jefe); },
  asignarJefeDepartamento: function (repo, ctx, d) { return Servicio.asignarJefeDepartamento(repo, ctx, d.token, d.departamento, d.jefe); },
  fijarEmpresa: function (repo, ctx, d) { return Servicio.fijarEmpresaFideicomiso(repo, ctx, d.token, d.clave, d.empresa); },
  estadoCierre: function (repo, ctx, d) {
    return Servicio.cambiarEstadoCierre(repo, ctx, d.token, Number(d.anio), Number(d.trimestre), d.empresa, d.estado);
  },
};

/**
 * Acciones que solo leen: no esperan el bloqueo (varias personas consultan a la vez sin hacer fila).
 * Las que escriben se hacen de una en una para no pisarse.
 */
var LECTURAS = {
  varias: 1, login: 1, loginAdmin: 1, estadoDeCuenta: 1, datosAnticipo: 1, listarAperturas: 1,
  estadoAporte: 1, prepararAporte: 1, archivoAporte: 1, candidatosCancelacion: 1, listarCancelaciones: 1, misConstancias: 1, verificarConstancia: 1, datosVacaciones: 1, equipoVacaciones: 1,
  bandejaAnticipos: 1, bandejaVacaciones: 1, listarEmpleados: 1, listarConstancias: 1, listarUsuariosJefes: 1, saldoVacacionesEmpleado: 1,
  misNotificaciones: 1, datosReporte: 1, listarPlantillasReporte: 1, historialSalarios: 1, empresasIvss: 1, omegaNuevosBeneficiarios: 1, miAri: 1, listarAri: 1, panelAri: 1, miCelebracion: 1, celebracionesDelMes: 1, miPerfil: 1, listarCampanasDatos: 1, panelCampanaDatos: 1, datosPersonal: 1, misRecibos: 1, panelSaldosVacaciones: 1, listarPlanificacionesVac: 1, panelPlanificacionVac: 1, listarNominasEspeciales: 1, datosCruceNomina: 1, quincenaListar: 1, quincenaVer: 1, previaDetalle: 1, vacacionesQuincena: 1, omegaInicio: 1, omegaTarjetas: 1, omegaQuincena: 1, omegaLote: 1, omegaBeneficios: 1, miPlanificacion: 1, equipoPlanificacion: 1, asignarRecibos: 1, listarLotes: 1, detalleLote: 1, verReciboRRHH: 1,
  // Guarda los PDF en Drive (lento) sin hacer esperar a los demás; solo bloquea un instante al anotar las filas.
  subirRecibos: 1,
};

/**
 * Varias consultas en una sola petición: cada llamada a Google cuesta ~1 s solo en arrancar, y así las hojas
 * se leen una vez para todas. Solo acepta consultas (nunca acciones que guardan). Cada una responde por su cuenta:
 * si una falla, las demás llegan igual.
 */
var VARIAS_MAXIMO = 12;
function variasConsultas_(d) {
  var pedidos = Array.isArray(d.pedidos) ? d.pedidos.slice(0, VARIAS_MAXIMO) : [];
  var repo = crearRepo_(), ctx = crearCtx_();
  return { ok: true, data: pedidos.map(function (p) {
    p = p || {};
    var ruta = LECTURAS[p.action] && p.action !== 'subirRecibos' && !/^login/.test(p.action) && (RUTAS_TRABAJADOR[p.action] || RUTAS_RRHH[p.action]);
    if (!ruta) return { ok: false, code: 'ACCION', message: 'Acción no permitida en una consulta múltiple.' };
    var datos = Object.assign({}, p.datos || {});
    if (!('token' in datos)) datos.token = d.token;
    try { return ruta(repo, ctx, datos); } catch (err) {
      console.error(err && err.stack || err); registrarError_(err);
      return { ok: false, code: 'SERVER', message: /^Falta /.test(String(err && err.message)) ? err.message : 'Error del servidor. Intenta de nuevo.' };
    }
  }) };
}

function doPost(e) {
  var lock = LockService.getScriptLock(), bloqueado = false;
  memo_ = {}; constanciasCache = null; ingresosEmpleados_ = null;   // en Google cada petición empieza de cero; así también en el simulador
  try {
    var d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!LECTURAS[d.action]) {
      if (!lock.tryLock(15000)) return salida_({ ok: false, code: 'OCUPADO', message: 'Hay muchas solicitudes guardándose en este momento. Intenta de nuevo en unos segundos.' });
      bloqueado = true;
    }
    // Filtro básico: el sitio envía este token. No es un secreto (va en config.js), solo frena visitas al azar.
    var esperado = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
    if (esperado && d.api_token !== esperado) return salida_({ ok: false, code: 'TOKEN', message: 'Acceso no autorizado.' });
    var cargados = modulosCargados_(), sinCargar = MODULOS.filter(function (k) { return !cargados[k]; });
    if (sinCargar.length) throw new Error('Falta código en Apps Script (' + sinCargar.join(', ') + '). ' + AVISO_CODIGO);
    if (d.action === 'varias') return salida_(variasConsultas_(d));
    var ruta = RUTAS_TRABAJADOR[d.action] || RUTAS_RRHH[d.action];
    if (!ruta) return salida_({ ok: false, code: 'ACCION', message: 'Acción desconocida.' });
    return salida_(ruta(crearRepo_(), crearCtx_(), d));
  } catch (err) {
    console.error(err && err.stack || err);
    // Los errores de puesta en marcha ("Falta la hoja…", "Falta la propiedad…") se muestran tal cual para poder corregirlos.
    var falta = err && /^Falta /.test(String(err.message));
    var sinCodigo = err && err.name === 'ReferenceError';   // falta pegar o publicar algún módulo
    registrarError_(err);
    return salida_({ ok: false, code: 'SERVER', message: falta ? err.message
      : sinCodigo ? 'Falta código en Apps Script (' + err.message + '). ' + AVISO_CODIGO
      : 'Error del servidor. Intenta de nuevo.' });
  } finally {
    if (bloqueado) try { lock.releaseLock(); } catch (x) { /* sin bloqueo */ }
  }
}

/** Abrir la URL /exec en el navegador muestra qué versión está publicada y si todos los módulos cargaron. */
function doGet() {
  var m = modulosCargados_(), completo = MODULOS.every(function (k) { return m[k]; });
  var erroresCarga = typeof ERRORES_CARGA !== 'undefined' ? ERRORES_CARGA : ['Este no es el archivo RRHH.gs: falta el código de los módulos'];
  return salida_({ ok: true, data: 'API de RRHH activa', version: VERSION, modulosCompletos: completo, modulos: m, erroresCarga: erroresCarga, aviso: completo ? '' : AVISO_CODIGO });
}

/** Guarda el error en la hoja LOG para poder consultarlo desde «Diagnóstico». */
function registrarError_(err) {
  try { hoja_('LOG').appendRow([new Date(), 'ERROR', '', String(err && (err.stack || err.message || err)).slice(0, 500)]); } catch (x) { /* sin hoja */ }
}

function salida_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Contexto: reloj, firma y hash ---------- */

function crearCtx_() {
  var secreto = PropertiesService.getScriptProperties().getProperty('SECRETO');
  if (!secreto) throw new Error('Falta la propiedad SECRETO. Ejecuta configurarInicial().');
  return {
    ahora: function () { return Date.now(); },
    firmar: function (s) { return hex_(Utilities.computeHmacSha256Signature(s, secreto)); },
    base64: function (s) { return Utilities.base64EncodeWebSafe(s, Utilities.Charset.UTF_8); },
    desbase64: function (s) { return Utilities.newBlob(Utilities.base64DecodeWebSafe(s)).getDataAsString(); },
    hash: function (clave, sal) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sal + clave, Utilities.Charset.UTF_8)); },
  };
}

function hex_(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

/* ---------- Repositorio sobre Google Sheets ---------- */

function hoja_(nombre) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var h = ss.getSheetByName(nombre);
  if (!h) throw new Error('Falta la hoja ' + nombre + '. Ejecuta configurarInicial().');
  return h;
}

/* ---------- Lecturas rápidas ----------
 * 1) Memoria por petición: cada hoja se lee una sola vez aunque el código la pida varias veces.
 * 2) Caché de Google (CacheService, hasta 6 h) para las hojas que cambian poco. Se borra al escribir en ellas
 *    desde el sistema, al editarlas a mano (onEdit) y con el menú RRHH → «Refrescar datos».
 */
var CACHEABLES = { EMPLEADOS: 1, USUARIOS: 1, PARAMETROS: 1, FERIADOS: 1, EMPRESAS: 1, VAC_PERIODOS: 1, APERTURAS_ANTICIPO: 1 };
var CACHE_SEGUNDOS = 21600, CACHE_TROZO = 90000;
var memo_ = {};

function valores_(nombre) {
  if (memo_[nombre]) return memo_[nombre];
  var vals = CACHEABLES[nombre] ? leerCache_(nombre) : null;
  if (!vals) {
    var pre = CACHEABLES[nombre] ? prefijoCache_(nombre) : '';   // versión ANTES de leer: si alguien escribe mientras, esta copia queda en una versión vieja que nadie usa
    vals = hoja_(nombre).getDataRange().getValues();
    if (CACHEABLES[nombre]) guardarCache_(pre, vals);
  }
  return (memo_[nombre] = vals);
}

function leerCache_(nombre) {
  try {
    var c = CacheService.getScriptCache(), pre = prefijoCache_(nombre), partes = Number(c.get(pre + 'partes'));
    if (!partes) return null;
    var txt = '';
    for (var i = 0; i < partes; i++) { var p = c.get(pre + i); if (p == null) return null; txt += p; }
    return JSON.parse(txt);
  } catch (e) { return null; }
}

/** Cada hoja tiene un número de versión en la caché; escribir en ella lo cambia y así nunca se usa una copia vieja. */
function prefijoCache_(nombre) {
  if (!memo_['v:' + nombre]) {
    var v = null;
    try { v = CacheService.getScriptCache().get('ver:' + nombre); } catch (e) { /* sin caché */ }
    memo_['v:' + nombre] = v || '0';
  }
  return 'hoja:' + nombre + ':' + memo_['v:' + nombre] + ':';
}

function guardarCache_(pre, vals) {
  try {
    var txt = JSON.stringify(vals, function (k, v) {
      var o = this[k];
      return o instanceof Date ? Utilities.formatDate(o, 'America/Caracas', "yyyy-MM-dd'T'HH:mm:ss") : v;
    });
    if (txt.length > CACHE_TROZO * 50) return;   // demasiado grande: se lee siempre de la hoja
    var c = CacheService.getScriptCache(), n = Math.ceil(txt.length / CACHE_TROZO) || 1;
    for (var i = 0; i < n; i++) c.put(pre + i, txt.slice(i * CACHE_TROZO, (i + 1) * CACHE_TROZO), CACHE_SEGUNDOS);
    c.put(pre + 'partes', String(n), CACHE_SEGUNDOS);
  } catch (e) { /* sin caché: no pasa nada, se lee de la hoja */ }
}

function invalidar_(nombre) {
  delete memo_[nombre]; delete memo_['v:' + nombre];
  if (CACHEABLES[nombre]) try { CacheService.getScriptCache().put('ver:' + nombre, String(Date.now()) + Math.floor(Math.random() * 1000), CACHE_SEGUNDOS); } catch (e) { /* sin caché */ }
}

function invalidarTodo_() { Object.keys(HOJAS).forEach(invalidar_); memo_ = {}; }

/** Al editar la hoja a mano, el sistema deja de usar la copia guardada de esa pestaña. */
function onEdit(e) {
  try { invalidar_(e.range.getSheet().getName()); } catch (x) { /* sin evento */ }
}

/** Menú RRHH → «Refrescar datos»: por si se cambió la hoja de otra forma (por ejemplo, pegando datos desde otro archivo). */
function refrescarDatos() {
  invalidarTodo_();
  SpreadsheetApp.getUi().alert('Listo', 'El sistema volverá a leer todas las hojas.', SpreadsheetApp.getUi().ButtonSet.OK);
}

function leer_(nombre) {
  var vals = valores_(nombre);
  // encabezado vacío (columna nueva en una hoja ya creada): se toma el nombre que le toca por posición
  var cab = (vals[0] || []).map(function (h, j) { return String(h || '').trim() || (HOJAS[nombre] && HOJAS[nombre][j]) || ''; }), filas = [];
  for (var i = 1; i < vals.length; i++) {
    var o = { _fila: i + 1 };
    for (var j = 0; j < cab.length; j++) o[cab[j]] = vals[i][j];
    filas.push(o);
  }
  return filas;
}

function escribirFila_(nombre, obj) {
  var h = hoja_(nombre), cab = HOJAS[nombre];
  var fila = cab.map(function (c) { return obj[c] == null ? '' : obj[c]; });
  if (obj._fila) h.getRange(obj._fila, 1, 1, cab.length).setValues([fila]);
  else { h.appendRow(fila); obj._fila = h.getLastRow(); }
  invalidar_(nombre);
}

function texto_(v) { return v == null ? '' : String(v); }

function empleado_(f) {
  var editados = [];
  try { editados = f.editados ? JSON.parse(f.editados) : []; } catch (e) { /* vacío */ }
  return {
    cedulaLetra: texto_(f.cedulaLetra), cedulaNumero: texto_(f.cedulaNumero), nombre: texto_(f.nombre),
    organizacion: texto_(f.organizacion), departamento: texto_(f.departamento), puesto: texto_(f.puesto),
    estado: texto_(f.estado) || 'Activo', fechaIngreso: Calculo.aFecha(f.fechaIngreso), fechaNacimiento: f.fechaNacimiento ? Calculo.aFecha(f.fechaNacimiento) : null,
    empresaDetalle: texto_(f.empresaDetalle) || 'PCA', empresaFideicomiso: texto_(f.empresaFideicomiso),
    revisarCedula: f.revisarCedula === true || f.revisarCedula === 'TRUE', motivoRevision: texto_(f.motivoRevision),
    salarioMensual: Empleados.numeroDeMonto(f.salarioMensual), genero: texto_(f.genero),
    fueraNomina: f.fueraNomina === true || f.fueraNomina === 'TRUE' || f.fueraNomina === 'true', jefe: texto_(f.jefe), editados: editados, nombreNorm: Empleados.normalizarNombre(f.nombre),
  };
}

function fechaTexto_(f) {
  return f ? ('0' + f.d).slice(-2) + '/' + ('0' + f.m).slice(-2) + '/' + f.y : '';
}

function anticipo_(f) {
  return {
    _fila: f._fila, id: texto_(f.id), clave: texto_(f.clave), monto: Number(f.monto), motivo: texto_(f.motivo),
    detalle: texto_(f.detalle), estado: texto_(f.estado), creada: Number(f.creada) || 0, actualizada: Number(f.actualizada) || 0,
    decididaPor: texto_(f.decididaPor), motivoRechazo: texto_(f.motivoRechazo), ventana: texto_(f.ventana), acepto: Number(f.acepto) || 0,
  };
}

/** Fecha de la hoja (Date o texto) → 'AAAA-MM-DD' en hora de Caracas. */
function fechaIso_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'America/Caracas', 'yyyy-MM-dd');
  var t = texto_(v).trim(), m;
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return t.slice(0, 10);
}

function aporte_(f) {
  return {
    clave: texto_(f.clave), nombre: texto_(f.nombre), anio: Number(f.anio), trimestre: Number(f.trimestre), empresa: texto_(f.empresa), total: Number(f.total) || 0,
    monto: Number(f.monto) || 0, meses: Number(f.meses) || 0, diasAdicionales: Number(f.diasAdicionales) || 0,
    adicionalesForzados: f.adicionalesForzados === true || f.adicionalesForzados === 'TRUE' || f.adicionalesForzados === 'true',
    nuevo: f.nuevo === true || f.nuevo === 'TRUE' || f.nuevo === 'true', salarioDiario: Number(f.salarioDiario) || 0, alicUtilidades: Number(f.alicUtilidades) || 0,
    alicVacaciones: Number(f.alicVacaciones) || 0, diasVacaciones: Number(f.diasVacaciones) || 0, diasAntiguedad: Number(f.diasAntiguedad) || 0,
  };
}

function vacSolicitud_(f) {
  var imp = [], pend = null;
  try { imp = f.imputacion ? JSON.parse(f.imputacion) : []; } catch (e) { /* vacía */ }
  try { pend = f.pendientesDespues ? JSON.parse(f.pendientesDespues) : null; } catch (e) { /* vacío */ }
  return {
    _fila: f._fila, id: texto_(f.id), clave: texto_(f.clave), inicio: fechaIso_(f.inicio), culminacion: fechaIso_(f.culminacion),
    reintegro: fechaIso_(f.reintegro), dias: Number(f.dias) || 0, condicion: texto_(f.condicion), imputacion: imp, estado: texto_(f.estado),
    jefe: texto_(f.jefe), creada: Number(f.creada) || 0, actualizada: Number(f.actualizada) || 0, decididaJefePor: texto_(f.decididaJefePor),
    decisionJefe: Number(f.decisionJefe) || 0, registradaPor: texto_(f.registradaPor), registrada: Number(f.registrada) || 0,
    nomina: texto_(f.nomina), motivoRechazo: texto_(f.motivoRechazo), numeroConstancia: texto_(f.numeroConstancia), pendientesDespues: pend, planificada: texto_(f.planificada),
  };
}

/**
 * Fecha de ingreso guardada en la constancia, siempre como «dd/mm/aaaa». Si Sheets la convirtió en fecha (filas
 * guardadas antes de dejar la columna como texto), se toma la del empleado: así no se cuela un cambio de día y mes.
 */
var ingresosEmpleados_ = null;
function fechaIngresoConstancia_(f) {
  var t = texto_(f.fechaIngreso).trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(t)) return t;
  if (!ingresosEmpleados_) {
    ingresosEmpleados_ = {};
    leer_('EMPLEADOS').forEach(function (e) { var x = empleado_(e); if (x.fechaIngreso) ingresosEmpleados_[x.cedulaLetra + x.cedulaNumero] = fechaTexto_(x.fechaIngreso); });
  }
  if (ingresosEmpleados_[texto_(f.clave)]) return ingresosEmpleados_[texto_(f.clave)];
  return f.fechaIngreso instanceof Date ? Utilities.formatDate(f.fechaIngreso, 'America/Caracas', 'dd/MM/yyyy') : t;
}

var constanciasCache = null;
function constancias_() {
  return constanciasCache || (constanciasCache = leer_('CONSTANCIAS').map(function (f) {
    return {
      _fila: f._fila, id: texto_(f.id), clave: texto_(f.clave), nombre: texto_(f.nombre), cedula: texto_(f.cedula), empresa: texto_(f.empresa),
      cargo: texto_(f.cargo), organizacion: texto_(f.organizacion), fechaIngreso: fechaIngresoConstancia_(f), salario: Number(f.salario),
      emision: Number(f.emision), vence: Number(f.vence), estado: texto_(f.estado) || 'VIGENTE', emitidaPor: texto_(f.emitidaPor), destinatario: texto_(f.destinatario),
    };
  }));
}

function crearRepo_() {
  var cache = CacheService.getScriptCache();
  var anticipos = null, cierres = null;
  function anticiposTodos() { return anticipos || (anticipos = leer_('ANTICIPOS').map(anticipo_)); }
  function cierresTodos() { return cierres || (cierres = leer_('CIERRES')); }

  return {
    parametros: function () {
      var p = {};
      leer_('PARAMETROS').forEach(function (f) { p[f.clave] = f.valor; });
      return p;
    },
    feriados: function () { return leer_('FERIADOS').map(function (f) { return fechaIso_(f.fecha); }).filter(function (f) { return /^\d{4}-\d{2}-\d{2}$/.test(f); }); },
    vacPeriodosDe: function (clave) {
      return leer_('VAC_PERIODOS').filter(function (f) { return texto_(f.clave) === clave; }).map(function (f) {
        return { periodo: texto_(f.periodo), correspondientes: Number(f.correspondientes) || 0, disfrutadosPrevios: Number(f.disfrutadosPrevios) || 0 };
      });
    },
    vacClavesConPeriodos: function () {
      var v = {}; leer_('VAC_PERIODOS').forEach(function (f) { v[texto_(f.clave)] = true; }); return Object.keys(v);
    },
    /** Reemplaza toda la hoja VAC_PERIODOS de una vez (importación del cierre). */
    guardarVacPeriodos: function (filas) {
      var h = hoja_('VAC_PERIODOS'), cab = HOJAS.VAC_PERIODOS, ultima = h.getLastRow();
      h.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold');   // columnas nuevas (p. ej. fechaNacimiento) en hojas ya creadas
      if (ultima > 1) h.getRange(2, 1, ultima - 1, cab.length).clearContent();
      invalidar_('VAC_PERIODOS');
      if (!filas.length) return;
      var r = h.getRange(2, 1, filas.length, cab.length);
      h.getRange(2, 1, filas.length, 2).setNumberFormat('@');
      r.setValues(filas.map(function (f) { return [f.clave, f.periodo, f.correspondientes, f.disfrutadosPrevios]; }));
      invalidar_('VAC_PERIODOS');
    },
    vacSolicitudesDe: function (clave) { return leer_('VAC_SOLICITUDES').map(vacSolicitud_).filter(function (s) { return s.clave === clave; }); },
    vacSolicitudesPorJefe: function (clave) { return leer_('VAC_SOLICITUDES').map(vacSolicitud_).filter(function (s) { return s.jefe === clave; }); },
    vacSolicitudesPorEstado: function (estado) { return leer_('VAC_SOLICITUDES').map(vacSolicitud_).filter(function (s) { return s.estado === estado; }); },
    vacSolicitudPorId: function (id) { return leer_('VAC_SOLICITUDES').map(vacSolicitud_).filter(function (s) { return s.id === id; })[0] || null; },
    guardarVacSolicitud: function (s) {
      var copia = Object.assign({}, s, { imputacion: JSON.stringify(s.imputacion || []), pendientesDespues: s.pendientesDespues ? JSON.stringify(s.pendientesDespues) : '' });
      if (!copia._fila) {
        var h = hoja_('VAC_SOLICITUDES');
        h.getRange(h.getLastRow() + 1, 1, 1, 6).setNumberFormat('@');   // id, clave y fechas como texto
        h.getRange(h.getLastRow() + 1, HOJAS.VAC_SOLICITUDES.indexOf('numeroConstancia') + 1).setNumberFormat('@');
      }
      escribirFila_('VAC_SOLICITUDES', copia);
      s._fila = copia._fila;
    },
    nuevoIdVac: function () { return 'VAC-' + Utilities.getUuid().slice(0, 8).toUpperCase(); },
    constanciasDe: function (clave) { return constancias_().filter(function (c) { return c.clave === clave; }); },
    constanciaPorId: function (id) { return constancias_().filter(function (c) { return c.id === id; })[0] || null; },
    todasConstancias: function () { return constancias_(); },
    guardarConstancia: function (c) {
      // la fecha de ingreso como texto: si no, Sheets la convierte en fecha (y puede cambiar día por mes)
      var h = hoja_('CONSTANCIAS'), col = HOJAS.CONSTANCIAS.indexOf('fechaIngreso') + 1;
      h.getRange(c._fila || h.getLastRow() + 1, col).setNumberFormat('@');
      escribirFila_('CONSTANCIAS', c); constanciasCache = null;
    },
    /** Código largo y aleatorio: va dentro del QR y no se puede adivinar. */
    nuevoIdConstancia: function () { return Utilities.getUuid().replace(/-/g, '').slice(0, 16).toUpperCase(); },
    todosEmpleados: function () { return leer_('EMPLEADOS').map(empleado_); },
    /** Reescribe toda la hoja EMPLEADOS de una vez (mucho más rápido que fila por fila). */
    guardarEmpleados: function (lista) {
      var h = hoja_('EMPLEADOS'), cab = HOJAS.EMPLEADOS;
      var ultima = h.getLastRow();
      if (ultima > 1) h.getRange(2, 1, ultima - 1, cab.length).clearContent();
      invalidar_('EMPLEADOS');
      if (!lista.length) return;
      var filas = lista.map(function (e) {
        return [e.cedulaLetra, String(e.cedulaNumero), e.nombre, e.organizacion, e.departamento, e.puesto, e.estado, fechaTexto_(e.fechaIngreso),
          e.empresaDetalle, e.empresaFideicomiso || '', !!e.revisarCedula, JSON.stringify(e.editados || []), e.motivoRevision || '', e.jefe || '', e.salarioMensual == null ? '' : e.salarioMensual, e.genero || '', !!e.fueraNomina, fechaTexto_(e.fechaNacimiento)];
      });
      var rango = h.getRange(2, 1, filas.length, cab.length);
      rango.setNumberFormat('@');   // cédulas y fechas como texto: Sheets no les quita ceros ni las convierte
      rango.setValues(filas);
      invalidar_('EMPLEADOS');
    },
    empleadoPorClave: function (clave) {
      var filas = leer_('EMPLEADOS');
      for (var i = 0; i < filas.length; i++) {
        if (texto_(filas[i].cedulaLetra) + texto_(filas[i].cedulaNumero) === clave) return empleado_(filas[i]);
      }
      return null;
    },
    aportesDe: function (clave) {
      return leer_('APORTES').filter(function (a) { return texto_(a.clave) === clave; }).map(function (a) {
        var c = cierresTodos().filter(function (x) {
          return Number(x.anio) === Number(a.anio) && Number(x.trimestre) === Number(a.trimestre) && x.empresa === a.empresa;
        })[0];
        return { anio: Number(a.anio), trimestre: Number(a.trimestre), empresa: a.empresa, total: Number(a.total), estadoCierre: c ? c.estado : 'ABIERTO' };
      });
    },
    anticiposDe: function (clave) { return anticiposTodos().filter(function (a) { return a.clave === clave; }); },
    anticipoPorId: function (id) { return anticiposTodos().filter(function (a) { return a.id === id; })[0] || null; },
    todosAnticipos: function () { return anticiposTodos(); },
    todosAportes: function () { return leer_('APORTES').map(aporte_); },
    aportesPeriodo: function (anio, trimestre, empresa) {
      return leer_('APORTES').map(aporte_).filter(function (a) { return a.anio === anio && a.trimestre === trimestre && a.empresa === empresa; });
    },
    /** Reemplaza las líneas de un período (no duplica): reescribe la hoja sin las del período y agrega las nuevas. */
    reemplazarAportes: function (anio, trimestre, empresa, filas) {
      var h = hoja_('APORTES'), cab = HOJAS.APORTES;
      var resto = leer_('APORTES').filter(function (a) { return !(Number(a.anio) === anio && Number(a.trimestre) === trimestre && a.empresa === empresa); });
      var todas = resto.map(function (a) { return cab.map(function (c) { return a[c] == null ? '' : a[c]; }); })
        .concat(filas.map(function (f) { return cab.map(function (c) { return f[c] == null ? '' : f[c]; }); }));
      var ultima = h.getLastRow();
      if (ultima > 1) h.getRange(2, 1, ultima - 1, cab.length).clearContent();
      if (todas.length) { h.getRange(2, 1, todas.length, 1).setNumberFormat('@'); h.getRange(2, 1, todas.length, cab.length).setValues(todas); }
      invalidar_('APORTES');
    },
    cancelaciones: function () {
      return leer_('CANCELACIONES').map(function (f) {
        return { _fila: f._fila, id: texto_(f.id), clave: texto_(f.clave), nombre: texto_(f.nombre), empresa: texto_(f.empresa), fechaIngreso: texto_(f.fechaIngreso),
          fechaEgreso: texto_(f.fechaEgreso), monto: f.monto === '' ? '' : Number(f.monto), estado: texto_(f.estado), creada: Number(f.creada) || 0, por: texto_(f.por), actualizada: Number(f.actualizada) || 0 };
      }).filter(function (c) { return c.id; });
    },
    guardarCancelacion: function (c) {
      if (!c._fila) { var h = hoja_('CANCELACIONES'); h.getRange(h.getLastRow() + 1, 1, 1, 6).setNumberFormat('@'); }
      escribirFila_('CANCELACIONES', c);
    },
    nuevoIdCancelacion: function () { return 'CAN-' + Utilities.getUuid().slice(0, 8).toUpperCase(); },
    aperturasAnticipo: function () {
      return leer_('APERTURAS_ANTICIPO').map(function (f) {
        return { _fila: f._fila, id: texto_(f.id), clave: texto_(f.clave), inicio: fechaIso_(f.inicio), fin: fechaIso_(f.fin), por: texto_(f.por), actualizada: Number(f.actualizada) || 0 };
      }).filter(function (c) { return c.id; });
    },
    guardarAperturaAnticipo: function (c) {
      if (!c._fila) { var h = hoja_('APERTURAS_ANTICIPO'); h.getRange(h.getLastRow() + 1, 1, 1, 4).setNumberFormat('@'); }
      escribirFila_('APERTURAS_ANTICIPO', c);
    },
    /* ---- PIN de los colaboradores (hoja PINES: solo la huella con sal, nunca el PIN) ---- */
    pinDe: function (clave) {
      asegurarHojaPines_();
      var f = leer_('PINES').filter(function (x) { return texto_(x.clave) === clave; })[0];
      return f && texto_(f.hash) ? { sal: texto_(f.sal), hash: texto_(f.hash) } : null;
    },
    guardarPin: function (clave, d) {
      asegurarHojaPines_();
      var f = leer_('PINES').filter(function (x) { return texto_(x.clave) === clave; })[0];
      if (!f) { var h = hoja_('PINES'); h.getRange(h.getLastRow() + 1, 1, 1, 3).setNumberFormat('@'); }
      escribirFila_('PINES', { _fila: f ? f._fila : 0, clave: clave, sal: d.sal, hash: d.hash, creado: d.creado });
    },
    borrarPin: function (clave) {
      asegurarHojaPines_();
      var f = leer_('PINES').filter(function (x) { return texto_(x.clave) === clave; })[0];
      if (f) { hoja_('PINES').deleteRow(f._fila); invalidar_('PINES'); }
    },
    eliminarAperturaAnticipo: function (id) {
      var f = leer_('APERTURAS_ANTICIPO').filter(function (x) { return texto_(x.id) === id; })[0];
      if (f) { hoja_('APERTURAS_ANTICIPO').deleteRow(f._fila); invalidar_('APERTURAS_ANTICIPO'); }
    },
    nuevoIdApertura: function () { return 'AP-' + Utilities.getUuid().slice(0, 8).toUpperCase(); },
    anticiposPorEstado: function (estado) { return anticiposTodos().filter(function (a) { return a.estado === estado; }); },
    guardarAnticipo: function (a) {
      escribirFila_('ANTICIPOS', a);
      if (anticipos && anticipos.indexOf(a) === -1) anticipos.push(a);
    },
    cierre: function (anio, trimestre, empresa) {
      return cierresTodos().filter(function (c) {
        return Number(c.anio) === anio && Number(c.trimestre) === trimestre && c.empresa === empresa;
      })[0] || null;
    },
    guardarCierre: function (c) { escribirFila_('CIERRES', c); },
    empresaConfig: function (empresa) {
      var f = leer_('EMPRESAS').filter(function (x) { return x.empresa === empresa; })[0];
      return f ? { fideicomiso: f.fideicomiso, tipoTAporte: f.tipoTAporte, tipoTAnticipo: f.tipoTAnticipo, forma: f.forma } : null;
    },
    todosUsuarios: function () {
      return leer_('USUARIOS').map(function (u) { return { cedula: texto_(u.cedula), nombre: texto_(u.nombre), rol: texto_(u.rol) }; });
    },
    usuario: function (cedula) {
      var f = leer_('USUARIOS').filter(function (u) { return texto_(u.cedula) === cedula; })[0];
      return f ? { sal: texto_(f.sal), hash: texto_(f.hash), rol: texto_(f.rol), nombre: texto_(f.nombre) } : null;
    },
    fallos: function (k) { return Number(cache.get('fallo:' + k)) || 0; },
    registrarFallo: function (k) { cache.put('fallo:' + k, String((Number(cache.get('fallo:' + k)) || 0) + 1), 900); },
    nuevoId: function () { return 'ANT-' + Utilities.getUuid().slice(0, 8).toUpperCase(); },
    log: function (accion, actor, detalle) {
      hoja_('LOG').appendRow([new Date(), accion, actor, detalle]);
    },

    /* ---- Notificaciones ---- */
    agregarNotificaciones: function (lista) { agregarFilas_('NOTIFICACIONES', lista); },
    nuevoIdNotificacion: function () { return 'N-' + Utilities.getUuid().slice(0, 13).toUpperCase(); },
    /** Solo las últimas 3.000 filas: la campanita muestra los avisos de los últimos 60 días. */
    notificacionesRecientes: function () {
      var h = hoja_('NOTIFICACIONES'), ultima = h.getLastRow(), cab = HOJAS.NOTIFICACIONES;
      if (ultima < 2) return [];
      var desde = Math.max(2, ultima - 2999);
      return h.getRange(desde, 1, ultima - desde + 1, cab.length).getValues().map(function (f) {
        return { id: texto_(f[0]), clave: texto_(f[1]), tipo: texto_(f[2]), titulo: texto_(f[3]), texto: texto_(f[4]), ruta: texto_(f[5]), creada: Number(f[6]) || 0 };
      });
    },
    notificacionesLeidasHasta: function (d) {
      var f = leer_('NOTIF_LECTURAS').filter(function (x) { return texto_(x.clave) === d; })[0];
      return f ? Number(f.hasta) || 0 : 0;
    },
    marcarNotificacionesLeidas: function (d, t) {
      var f = leer_('NOTIF_LECTURAS').filter(function (x) { return texto_(x.clave) === d; })[0];
      if (!f) { var h = hoja_('NOTIF_LECTURAS'); h.getRange(h.getLastRow() + 1, 1).setNumberFormat('@'); }
      escribirFila_('NOTIF_LECTURAS', { _fila: f ? f._fila : 0, clave: d, hasta: t });
    },
    enviarPush: enviarPush_,
    registrarSuscripcionPush: registrarSuscripcionPush_,

    /* ---- Planificación de vacaciones ---- */
    vacCiclos: function () {
      asegurarHoja_('VAC_CICLOS'); asegurarHoja_('VAC_PLANES');   // por si aún no se corrió «Configurar hojas»
      return leer_('VAC_CICLOS').filter(function (f) { return texto_(f.id); }).map(function (f) {
        return { _fila: f._fila, id: texto_(f.id), nombre: texto_(f.nombre), desde: fechaIso_(f.desde), hasta: fechaIso_(f.hasta), abre: fechaIso_(f.abre),
          cierra: fechaIso_(f.cierra), creada: Number(f.creada) || 0, por: texto_(f.por), actualizada: Number(f.actualizada) || 0 };
      });
    },
    guardarVacCiclo: function (c) {
      if (!c._fila) { var h = hoja_('VAC_CICLOS'); h.getRange(h.getLastRow() + 1, 1, 1, 6).setNumberFormat('@'); }
      else hoja_('VAC_CICLOS').getRange(c._fila, 1, 1, 6).setNumberFormat('@');
      escribirFila_('VAC_CICLOS', c);
    },
    nuevoIdCiclo: function () { return 'PVC-' + Utilities.getUuid().slice(0, 8).toUpperCase(); },
    vacPlanes: function (ciclo) { return leer_('VAC_PLANES').map(plan_).filter(function (p) { return p.ciclo === ciclo; }); },
    vacPlan: function (ciclo, clave) { return leer_('VAC_PLANES').map(plan_).filter(function (p) { return p.ciclo === ciclo && p.clave === clave; })[0] || null; },
    vacPlanPorId: function (id) { return leer_('VAC_PLANES').map(plan_).filter(function (p) { return p.id === id; })[0] || null; },
    guardarVacPlan: function (p) {
      var copia = Object.assign({}, p, { bloques: JSON.stringify(p.bloques || []) });
      if (!copia._fila) { var h = hoja_('VAC_PLANES'); h.getRange(h.getLastRow() + 1, 1, 1, 3).setNumberFormat('@'); }
      escribirFila_('VAC_PLANES', copia);
      p._fila = copia._fila;
    },
    nuevoIdPlan: function () { return 'PLN-' + Utilities.getUuid().slice(0, 8).toUpperCase(); },

    /* ---- Recibos de pago ---- */
    nuevoIdLote: function () { return 'LOT-' + Utilities.getUuid().slice(0, 8).toUpperCase(); },
    nuevoIdRecibo: function () { return 'REC-' + Utilities.getUuid().slice(0, 13).toUpperCase(); },
    lotes: function () { return leer_('RECIBOS_LOTES').map(lote_).filter(function (l) { return l.id; }); },
    lotePorId: function (id) { return leer_('RECIBOS_LOTES').map(lote_).filter(function (l) { return l.id === id; })[0] || null; },
    guardarLote: function (l) { escribirFila_('RECIBOS_LOTES', l); },
    todosRecibos: function () { return leer_('RECIBOS').map(recibo_).filter(function (r) { return r.id; }); },
    recibosDeLote: function (id) { return leer_('RECIBOS').map(recibo_).filter(function (r) { return r.lote === id; }); },
    recibosDe: function (clave) { return leer_('RECIBOS').map(recibo_).filter(function (r) { return r.clave === clave; }); },
    reciboPorId: function (id) { return leer_('RECIBOS').map(recibo_).filter(function (r) { return r.id === id; })[0] || null; },
    agregarRecibos: function (lista) {
      var lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try { agregarFilas_('RECIBOS', lista); } finally { lock.releaseLock(); }
    },
    guardarRecibo: function (r) { escribirFila_('RECIBOS', r); },
    guardarArchivoRecibo: function (nombre, b64) {
      var blob = Utilities.newBlob(Utilities.base64Decode(b64), 'application/pdf', nombre);
      return carpetaRecibos_().createFile(blob).getId();
    },
    leerArchivoRecibo: function (id) { return Utilities.base64Encode(DriveApp.getFileById(id).getBlob().getBytes()); },
    /* ---- Omega Capital ---- */
    omegaBeneficios: function () {
      asegurarHoja_('OMEGA_BENEFICIOS');
      return leer_('OMEGA_BENEFICIOS').filter(function (f) { return texto_(f.clave); }).map(function (f) {
        return { _fila: f._fila, clave: texto_(f.clave), nombre: texto_(f.nombre), complemento: Number(f.complemento) || 0, vehiculo: Number(f.vehiculo) || 0,
          bono: Number(f.bono) || 0, comisiones: Number(f.comisiones) || 0, actualizado: Number(f.actualizado) || 0, por: texto_(f.por) };
      });
    },
    reemplazarOmegaBeneficios: function (lista) {
      asegurarHoja_('OMEGA_BENEFICIOS');
      quitarFilas_('OMEGA_BENEFICIOS', function () { return true; });
      agregarFilas_('OMEGA_BENEFICIOS', lista);
    },
    guardarOmegaBeneficio: function (b) {
      asegurarHoja_('OMEGA_BENEFICIOS');
      var ya = leer_('OMEGA_BENEFICIOS').filter(function (f) { return texto_(f.clave) === b.clave; })[0];
      var copia = Object.assign({}, b); delete copia._fila; if (ya) copia._fila = ya._fila;
      escribirFila_('OMEGA_BENEFICIOS', copia);
    },
    nominasEspeciales: function () { asegurarHoja_('NOMINAS_ESPECIALES'); return leer_('NOMINAS_ESPECIALES').filter(function (f) { return texto_(f.id); }).map(nominaEsp_); },
    nominaEspecialPorId: function (id) {
      asegurarHoja_('NOMINAS_ESPECIALES');
      var f = leer_('NOMINAS_ESPECIALES').filter(function (x) { return texto_(x.id) === id; })[0];
      return f ? nominaEsp_(f) : null;
    },
    guardarNominaEspecial: function (n) {
      asegurarHoja_('NOMINAS_ESPECIALES');
      var copia = Object.assign({}, n, { items: JSON.stringify(n.items || []), verificacion: n.verificacion ? JSON.stringify(n.verificacion) : '' });
      if (!copia._fila) { var h = hoja_('NOMINAS_ESPECIALES'); h.getRange(h.getLastRow() + 1, 1, 1, 4).setNumberFormat('@'); }
      escribirFila_('NOMINAS_ESPECIALES', copia);
      n._fila = copia._fila;
    },
    aliasComisiones: function () {
      asegurarHoja_('ALIAS_COMISIONES');
      var m = {}; leer_('ALIAS_COMISIONES').forEach(function (f) { if (texto_(f.alias)) m[texto_(f.alias)] = texto_(f.clave); });
      return m;
    },
    guardarAliasComisiones: function (mapa) {
      asegurarHoja_('ALIAS_COMISIONES');
      var filas = leer_('ALIAS_COMISIONES'), ahora = Date.now();
      Object.keys(mapa).forEach(function (k) {
        var ya = filas.filter(function (f) { return texto_(f.alias) === k; })[0];
        escribirFila_('ALIAS_COMISIONES', { _fila: ya ? ya._fila : undefined, alias: k, clave: mapa[k], actualizado: ahora });
      });
    },
    ariPeriodos: function () {
      asegurarHoja_('ARI_PERIODOS');
      return leer_('ARI_PERIODOS').filter(function (f) { return texto_(f.id); }).map(function (f) {
        return { id: texto_(f.id), anio: Number(f.anio) || 0, ut: Number(f.ut) || 0, hasta: fechaIsoTexto_(f.hasta), estado: texto_(f.estado), creada: Number(f.creada) || 0, por: texto_(f.por) };
      });
    },
    guardarAriPeriodo: function (p) { asegurarHoja_('ARI_PERIODOS'); upsert_('ARI_PERIODOS', [p], function (x) { return x.id; }, function (f) { return texto_(f.id); }); },
    ariSolicitudes: function () {
      asegurarHoja_('ARI_SOLICITUDES');
      return leer_('ARI_SOLICITUDES').filter(function (f) { return texto_(f.id); }).map(function (f) {
        return { id: texto_(f.id), periodo: texto_(f.periodo), clave: texto_(f.clave), tipo: texto_(f.tipo), mes: Number(f.mes) || 0, motivo: texto_(f.motivo), estado: texto_(f.estado),
          solicitada: Number(f.solicitada) || 0, entregada: Number(f.entregada) || 0, datos: jsonSeguro_(f.datos, null), resultado: jsonSeguro_(f.resultado, null) };
      });
    },
    guardarAriSolicitudes: function (lista) {
      asegurarHoja_('ARI_SOLICITUDES');
      upsert_('ARI_SOLICITUDES', lista.map(function (a) { return Object.assign({}, a, { datos: a.datos ? JSON.stringify(a.datos) : '', resultado: a.resultado ? JSON.stringify(a.resultado) : '' }); }),
        function (x) { return x.id; }, function (f) { return texto_(f.id); });
    },
    nuevoIdAri: function () { return 'AR-' + Utilities.getUuid().slice(0, 8).toUpperCase(); },
    plantillasReporte: function () {
      asegurarHoja_('REPORTES');
      return leer_('REPORTES').filter(function (f) { return texto_(f.id); }).map(function (f) {
        return { id: texto_(f.id), nombre: texto_(f.nombre), columnas: jsonSeguro_(f.columnas, []), filtros: jsonSeguro_(f.filtros, {}), por: texto_(f.por), actualizada: Number(f.actualizada) || 0, estado: texto_(f.estado) || 'ACTIVA' };
      });
    },
    guardarPlantillaReporte: function (pl) {
      asegurarHoja_('REPORTES');
      upsert_('REPORTES', [Object.assign({}, pl, { columnas: JSON.stringify(pl.columnas), filtros: JSON.stringify(pl.filtros) })], function (x) { return x.id; }, function (f) { return texto_(f.id); });
    },
    empresasIvss: function () { asegurarHoja_('EMPRESAS_IVSS'); return leer_('EMPRESAS_IVSS').filter(function (f) { return texto_(f.razonSocial); }).map(function (f) { var o = {}; HOJAS.EMPRESAS_IVSS.forEach(function (c) { o[c] = texto_(f[c]); }); return o; }); },
    guardarEmpresasIvss: function (lista) {
      asegurarHoja_('EMPRESAS_IVSS');
      var h = hoja_('EMPRESAS_IVSS'), cab = HOJAS.EMPRESAS_IVSS, u = h.getLastRow();
      if (u > 1) h.getRange(2, 1, u - 1, cab.length).clearContent();
      if (lista.length) { var r = h.getRange(2, 1, lista.length, cab.length); r.setNumberFormat('@'); r.setValues(lista.map(function (e) { return cab.map(function (c) { return e[c] || ''; }); })); }
      invalidar_('EMPRESAS_IVSS');
    },
    salariosMes: function () {
      asegurarHoja_('SALARIOS_MES');
      return leer_('SALARIOS_MES').filter(function (f) { return texto_(f.clave); }).map(function (f) {
        return { clave: texto_(f.clave), mes: mesTexto_(f.mes), salario: Number(f.salario) || 0, fuente: texto_(f.fuente), actualizado: Number(f.actualizado) || 0 };
      });
    },
    guardarSalariosMes: function (lista) { asegurarHoja_('SALARIOS_MES'); upsert_('SALARIOS_MES', lista, function (x) { return x.clave + '|' + x.mes; }, function (f) { return texto_(f.clave) + '|' + mesTexto_(f.mes); }); },
    otrasAsignaciones: function () {
      asegurarHoja_('OTRAS_ASIG');
      return leer_('OTRAS_ASIG').filter(function (f) { return texto_(f.clave); }).map(function (f) {
        return { clave: texto_(f.clave), periodo: periodoTexto_(f.periodo), monto: Number(f.monto) || 0, fuente: texto_(f.fuente), actualizado: Number(f.actualizado) || 0 };
      });
    },
    guardarOtrasAsignaciones: function (lista) { asegurarHoja_('OTRAS_ASIG'); upsert_('OTRAS_ASIG', lista, function (x) { return x.clave + '|' + x.periodo; }, function (f) { return texto_(f.clave) + '|' + periodoTexto_(f.periodo); }); },
    perfiles: function () { asegurarHoja_('PERFILES'); return leer_('PERFILES').filter(function (f) { return texto_(f.clave); }).map(perfil_); },
    perfil: function (clave) {
      asegurarHoja_('PERFILES');
      var f = leer_('PERFILES').filter(function (x) { return texto_(x.clave) === clave; })[0];
      return f ? perfil_(f) : null;
    },
    guardarPerfil: function (p) {
      asegurarHoja_('PERFILES');
      var ya = leer_('PERFILES').filter(function (x) { return texto_(x.clave) === p.clave; })[0];
      escribirFila_('PERFILES', { _fila: ya ? ya._fila : undefined, clave: p.clave, datos: JSON.stringify(p.datos || {}), confirmadas: JSON.stringify(p.confirmadas || {}), actualizado: p.actualizado, por: p.por });
    },
    cambiosPerfil: function () {
      asegurarHoja_('CAMBIOS_PERFIL');
      return leer_('CAMBIOS_PERFIL').filter(function (f) { return texto_(f.clave); }).map(function (f) {
        return { cuando: Number(f.cuando) || 0, clave: texto_(f.clave), nombre: texto_(f.nombre), seccion: texto_(f.seccion), campo: texto_(f.campo), antes: texto_(f.antes), despues: texto_(f.despues) };
      });
    },
    agregarCambiosPerfil: function (lista) { asegurarHoja_('CAMBIOS_PERFIL'); agregarFilas_('CAMBIOS_PERFIL', lista); },
    campanasDatos: function () { asegurarHoja_('CAMPANAS_DATOS'); return leer_('CAMPANAS_DATOS').filter(function (f) { return texto_(f.id); }).map(campana_); },
    guardarCampanaDatos: function (c) {
      asegurarHoja_('CAMPANAS_DATOS');
      var ya = leer_('CAMPANAS_DATOS').filter(function (x) { return texto_(x.id) === c.id; })[0];
      escribirFila_('CAMPANAS_DATOS', { _fila: ya ? ya._fila : undefined, id: c.id, titulo: c.titulo, estado: c.estado, creada: c.creada, por: c.por, cerrada: c.cerrada || '',
        detalle: JSON.stringify({ mensaje: c.mensaje, secciones: c.secciones, alcance: c.alcance, hasta: c.hasta, orden: c.orden || 0, lanzada: c.lanzada || 0 }) });
    },
    nuevoIdCampana: function () { return 'CD-' + Utilities.getUuid().slice(0, 8).toUpperCase(); },
    nuevoIdNominaEsp: function () { return 'NE-' + Utilities.getUuid().slice(0, 8).toUpperCase(); },
    omegaSinTarjeta: function () {
      asegurarHoja_('OMEGA_SIN_TARJETA');
      var r = {}; leer_('OMEGA_SIN_TARJETA').forEach(function (f) { if (texto_(f.clave)) r[texto_(f.clave)] = { nombre: texto_(f.nombre), desde: Number(f.desde) || 0, por: texto_(f.por) }; });
      return r;
    },
    marcarOmegaSinTarjeta: function (clave, nombre, sin, por, cuando) {
      asegurarHoja_('OMEGA_SIN_TARJETA');
      var ya = leer_('OMEGA_SIN_TARJETA').filter(function (f) { return texto_(f.clave) === clave; })[0];
      if (sin && !ya) agregarFilas_('OMEGA_SIN_TARJETA', [{ clave: clave, nombre: nombre, desde: cuando, por: por }]);
      if (!sin && ya) quitarFilas_('OMEGA_SIN_TARJETA', function (f) { return texto_(f.clave) === clave; });
    },
    omegaConfig: function () {
      asegurarHoja_('OMEGA_CONFIG');
      var r = {}; leer_('OMEGA_CONFIG').forEach(function (f) { if (texto_(f.clave)) r[texto_(f.clave)] = f.valor; });
      return r;
    },
    guardarOmegaConfig: function (c) {
      asegurarHoja_('OMEGA_CONFIG');
      var filas = leer_('OMEGA_CONFIG');
      Object.keys(c).forEach(function (k) {
        var ya = filas.filter(function (f) { return texto_(f.clave) === k; })[0];
        escribirFila_('OMEGA_CONFIG', { _fila: ya ? ya._fila : undefined, clave: k, valor: c[k] });
      });
    },
    omegaQuincenas: function () { asegurarHoja_('OMEGA_QUINCENAS'); return leer_('OMEGA_QUINCENAS').filter(function (f) { return texto_(f.id); }).map(omegaQuincena_); },
    omegaQuincena: function (id) {
      asegurarHoja_('OMEGA_QUINCENAS');
      var f = leer_('OMEGA_QUINCENAS').filter(function (x) { return idQuincena_(x) === id; })[0];
      return f ? omegaQuincena_(f) : null;
    },
    guardarOmegaQuincena: function (q) {
      asegurarHoja_('OMEGA_QUINCENAS');
      var ya = leer_('OMEGA_QUINCENAS').filter(function (x) { return idQuincena_(x) === q.id; })[0];
      var copia = Object.assign({}, q, { lotes: JSON.stringify(q.lotes || {}), ajustes: JSON.stringify(q.ajustes || {}), pasos: JSON.stringify(q.pasos || {}), _fila: ya ? ya._fila : undefined });
      var h = hoja_('OMEGA_QUINCENAS');
      // «2026-11-1» y «2026-11» los convierte Sheets en fecha si la celda no es de texto
      h.getRange(copia._fila || h.getLastRow() + 1, 1, 1, 2).setNumberFormat('@');
      escribirFila_('OMEGA_QUINCENAS', copia);
    },
    eliminarOmegaQuincena: function (id) {
      quitarFilas_('OMEGA_QUINCENAS', function (f) { return idQuincena_(f) === id; });
      quitarFilas_('OMEGA_PAGOS', function (f) { return texto_(f.quincena) === id; });
    },
    omegaPagos: function (q, lote) {
      asegurarHoja_('OMEGA_PAGOS');
      return leer_('OMEGA_PAGOS').filter(function (f) { return texto_(f.quincena) === q && texto_(f.lote) === lote; }).map(function (f) {
        var det = {}; try { det = f.detalle ? JSON.parse(f.detalle) : {}; } catch (e) { /* vacío */ }
        return { quincena: q, lote: lote, clave: texto_(f.clave), cedula: texto_(f.cedula), nombre: texto_(f.nombre), usd: Number(f.usd) || 0, montoBs: Number(f.montoBs) || 0,
          anticipoBs: Number(f.anticipoBs) || 0, dias: Number(f.dias) || 0, detalle: det, validado: Number(f.validado) || 0 };
      });
    },
    agregarOmegaPagos: function (lista) {
      asegurarHoja_('OMEGA_PAGOS');
      agregarFilas_('OMEGA_PAGOS', lista.map(function (x) { return Object.assign({}, x, { detalle: JSON.stringify(x.detalle || {}) }); }));
    },
    quitarOmegaPagos: function (q, lote) {
      asegurarHoja_('OMEGA_PAGOS');
      quitarFilas_('OMEGA_PAGOS', function (f) { return texto_(f.quincena) === q && texto_(f.lote) === lote; });
    },
    eliminarLote: function (lote, recibos) {
      recibos.forEach(function (r) { try { DriveApp.getFileById(r.archivo).setTrashed(true); } catch (e) { /* ya no estaba */ } });
      var ids = {}; recibos.forEach(function (r) { ids[r.id] = true; });
      quitarFilas_('RECIBOS', function (f) { return ids[texto_(f.id)]; });
      quitarFilas_('RECIBOS_LOTES', function (f) { return texto_(f.id) === lote.id; });
    },
  };
}

function plan_(f) {
  var b = [];
  try { b = f.bloques ? JSON.parse(f.bloques) : []; } catch (e) { /* vacío */ }
  return { _fila: f._fila, id: texto_(f.id), ciclo: texto_(f.ciclo), clave: texto_(f.clave), estado: texto_(f.estado), bloques: b,
    requeridos: Number(f.requeridos) || 0, planificados: Number(f.planificados) || 0, jefe: texto_(f.jefe), enviada: Number(f.enviada) || 0,
    decidida: Number(f.decidida) || 0, decididaPor: texto_(f.decididaPor), motivo: texto_(f.motivo), actualizada: Number(f.actualizada) || 0 };
}

/** Agrega o reemplaza filas por su clave, de una sola escritura (todo como texto: Sheets no convierte los meses en fechas). */
function upsert_(nombre, lista, claveNueva, claveFila) {
  var cab = HOJAS[nombre], filas = leer_(nombre), idx = {};
  filas.forEach(function (f, i) { idx[claveFila(f)] = i; });
  var datos = filas.map(function (f) { return cab.map(function (c) { return f[c] == null ? '' : String(f[c] instanceof Date ? (c === 'mes' ? mesTexto_(f[c]) : periodoTexto_(f[c])) : f[c]); }); });
  lista.forEach(function (x) {
    var fila = cab.map(function (c) { return x[c] == null ? '' : String(x[c]); }), k = claveNueva(x);
    if (k in idx) datos[idx[k]] = fila; else { idx[k] = datos.length; datos.push(fila); }
  });
  var h = hoja_(nombre);
  h.getRange(1, 1, 1, cab.length).setValues([cab]);
  if (datos.length) { var r = h.getRange(2, 1, datos.length, cab.length); r.setNumberFormat('@'); r.setValues(datos); }
  invalidar_(nombre);
}
/** «aaaa-mm-dd» aunque Sheets lo haya convertido en fecha. */
function fechaIsoTexto_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'America/Caracas', 'yyyy-MM-dd');
  return texto_(v);
}
/** «aaaa-mm» o «aaaa-mm-q» aunque Sheets lo haya convertido en fecha. */
function periodoTexto_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'America/Caracas', 'yyyy-MM');
  return texto_(v);
}

function jsonSeguro_(t, def) { try { return t ? JSON.parse(t) : def; } catch (e) { return def; } }
function perfil_(f) {
  return { clave: texto_(f.clave), datos: jsonSeguro_(f.datos, {}), confirmadas: jsonSeguro_(f.confirmadas, {}), actualizado: Number(f.actualizado) || 0, por: texto_(f.por) };
}
function campana_(f) {
  var d = jsonSeguro_(f.detalle, {});
  return { id: texto_(f.id), titulo: texto_(f.titulo), estado: texto_(f.estado), creada: Number(f.creada) || 0, por: texto_(f.por), cerrada: Number(f.cerrada) || 0,
    mensaje: d.mensaje || '', secciones: d.secciones || [], alcance: d.alcance || { tipo: 'todos' }, hasta: d.hasta || '', orden: Number(d.orden) || 0, lanzada: Number(d.lanzada) || 0 };
}

function nominaEsp_(f) {
  var it = []; try { it = f.items ? JSON.parse(f.items) : []; } catch (e) { /* vacío */ }
  return { _fila: f._fila, id: texto_(f.id), concepto: texto_(f.concepto), moneda: texto_(f.moneda) || 'Bs.', fechaPago: texto_(f.fechaPago), observacion: texto_(f.observacion),
    items: it, personas: Number(f.personas) || it.length, total: Number(f.total) || 0, estado: texto_(f.estado), solicitadaPor: texto_(f.solicitadaPor),
    solicitadaPorNombre: texto_(f.solicitadaPorNombre), solicitada: Number(f.solicitada) || 0, atendidaPor: texto_(f.atendidaPor), atendidaPorNombre: texto_(f.atendidaPorNombre),
    atendida: Number(f.atendida) || 0, referencia: texto_(f.referencia), motivo: texto_(f.motivo), verificacion: (function () { try { return f.verificacion ? JSON.parse(f.verificacion) : null; } catch (e) { return null; } })() };
}

/** Mes «2026-11» de una celda (texto, o fecha si Sheets la convirtió). */
function mesTexto_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, 'America/Caracas', 'yyyy-MM');
  var m = /^(\d{4})-(\d{1,2})/.exec(texto_(v));
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) : texto_(v);
}
/** Id de una quincena («2026-11-1») aunque la celda se haya convertido en fecha. */
function idQuincena_(f) {
  var t = texto_(f.id);
  if (/^\d{4}-\d{2}-[12]$/.test(t)) return t;
  var mes = mesTexto_(f.mes), q = Number(f.quincena);
  return /^\d{4}-\d{2}$/.test(mes) && (q === 1 || q === 2) ? mes + '-' + q : t;
}

function omegaQuincena_(f) {
  var j = function (v) { try { return v ? JSON.parse(v) : {}; } catch (e) { return {}; } };
  return { _fila: f._fila, id: idQuincena_(f), mes: mesTexto_(f.mes), quincena: Number(f.quincena) || 0, tasa: Number(f.tasa) || 0, lotes: j(f.lotes), ajustes: j(f.ajustes), pasos: j(f.pasos),
    creada: Number(f.creada) || 0, por: texto_(f.por), actualizada: Number(f.actualizada) || 0, tasa1Q: Number(f.tasa1Q) || 0 };
}

function lote_(f) {
  return { _fila: f._fila, id: texto_(f.id), concepto: texto_(f.concepto), empresa: texto_(f.empresa), total: Number(f.total) || 0, estado: texto_(f.estado),
    creado: Number(f.creado) || 0, por: texto_(f.por), publicado: Number(f.publicado) || 0 };
}

function recibo_(f) {
  return { _fila: f._fila, id: texto_(f.id), lote: texto_(f.lote), clave: texto_(f.clave), nombre: texto_(f.nombre), pagina: Number(f.pagina) || 0,
    archivo: texto_(f.archivo), creado: Number(f.creado) || 0, visto: Number(f.visto) || 0, conforme: Number(f.conforme) || 0 };
}

/** Agrega varias filas de una vez (mucho más rápido que appendRow una por una). */
function agregarFilas_(nombre, lista) {
  if (!lista.length) return;
  var h = hoja_(nombre), cab = HOJAS[nombre], desde = h.getLastRow() + 1;
  var r = h.getRange(desde, 1, lista.length, cab.length);
  r.setNumberFormat('@');
  r.setValues(lista.map(function (o) { return cab.map(function (c) { return o[c] == null ? '' : String(o[c]); }); }));
  invalidar_(nombre);
}

/** Reescribe la hoja sin las filas que cumplen la condición. */
function quitarFilas_(nombre, condicion) {
  var h = hoja_(nombre), cab = HOJAS[nombre];
  var quedan = leer_(nombre).filter(function (f) { return !condicion(f); }).map(function (f) { return cab.map(function (c) { return f[c] == null ? '' : f[c]; }); });
  var ultima = h.getLastRow();
  if (ultima > 1) h.getRange(2, 1, ultima - 1, cab.length).clearContent();
  if (quedan.length) { var r = h.getRange(2, 1, quedan.length, cab.length); r.setNumberFormat('@'); r.setValues(quedan); }
  invalidar_(nombre);
}

/** Carpeta de Drive donde se guardan los recibos (privada: solo la ve la cuenta dueña del Apps Script). */
function carpetaRecibos_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('RECIBOS_CARPETA');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* la borraron: se crea otra */ } }
  var c = DriveApp.createFolder('CAC · Recibos de pago');
  props.setProperty('RECIBOS_CARPETA', c.getId());
  return c;
}

/**
 * Notificación al celular con OneSignal (si está configurado en el menú RRHH). destinos: identificadores de
 * notificación (no cédulas) o '*' para todos los que activaron los avisos. Si falla, no interrumpe nada.
 */
/** Datos de OneSignal guardados en la hoja, limpios (sin espacios ni comillas). Sin ellos o mal escritos: { error }. */
function configOneSignal_() {
  var props = PropertiesService.getScriptProperties();
  var appId = String(props.getProperty('ONESIGNAL_APP_ID') || '').replace(/[\s'"]/g, '');
  var clave = String(props.getProperty('ONESIGNAL_API_KEY') || '').replace(/[\s'"]/g, '');
  if (!appId || !clave) return { error: 'Falta configurar OneSignal en la hoja (menú RRHH → «3 · Notificaciones al celular»).' };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(appId)) {
    return { error: 'El App ID de OneSignal guardado en la hoja no es válido (debe verse como 97b880ba-f53c-4cb8-…). Vuelve a ponerlo en el menú RRHH → «3».' };
  }
  if (!/^os_v2_[a-z0-9_]{20,}$/i.test(clave)) {
    return { error: 'La REST API Key de OneSignal guardada en la hoja no es válida: debe empezar con «os_v2_app_» (no uses el «Key ID»). Vuelve a ponerla en el menú RRHH → «3».' };
  }
  return { appId: appId, clave: clave, sitio: props.getProperty('CAC_URL') || '' };
}

function pedirOneSignal_(cfg, ruta, cuerpo) {
  var r = UrlFetchApp.fetch('https://api.onesignal.com' + ruta, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Key ' + cfg.clave }, payload: JSON.stringify(cuerpo),
  });
  var texto = r.getContentText(), j = {};
  try { j = JSON.parse(texto); } catch (x) { /* no es JSON */ }
  return { codigo: r.getResponseCode(), json: j, texto: texto };
}
function errorOneSignal_(r) {
  var e = r.json && r.json.errors;
  var txt = e && e.join ? e.map(function (x) { return typeof x === 'string' ? x : (x.title || JSON.stringify(x)); }).join(' ') : r.texto;
  if (r.codigo === 401 || r.codigo === 403) return 'OneSignal no aceptó la REST API Key guardada en la hoja (HTTP ' + r.codigo + '). Crea una nueva en OneSignal (Settings → Keys & IDs → Add key) y ponla en el menú RRHH → «3».';
  return 'HTTP ' + r.codigo + ' · ' + String(txt).slice(0, 200);
}

/**
 * Registra en OneSignal la suscripción de avisos de un dispositivo (la crea el navegador con la clave pública de la app).
 * externalId: identificador de la persona (no es su cédula). El tipo sale del servicio de avisos del dispositivo.
 */
function registrarSuscripcionPush_(externalId, d) {
  var cfg = configOneSignal_();
  if (cfg.error) return { estado: 'SIN_CONFIGURAR', detalle: cfg.error };
  var host = String(d.endpoint).replace(/^https:\/\/([^/]+).*$/, '$1');
  var tipo = /push\.apple\.com$/.test(host) ? 'SafariPush' : /mozilla\.com$/.test(host) ? 'FirefoxPush' : 'ChromePush';
  // OneSignal guarda las llaves en base64 estándar (con + / =); el navegador las entrega en base64url. Si no se
  // convierten, la suscripción queda creada pero OneSignal no le puede enviar (0 destinatarios).
  var b64 = function (x) { x = String(x || '').replace(/-/g, '+').replace(/_/g, '/'); return x + '===='.slice(0, (4 - x.length % 4) % 4); };
  var sub = { type: tipo, token: d.endpoint, enabled: true, notification_types: 1, web_auth: b64(d.auth), web_p256: b64(d.p256dh), sdk: '160700' };
  try {
    var r = pedirOneSignal_(cfg, '/apps/' + cfg.appId + '/users', { identity: { external_id: externalId }, subscriptions: [sub] });
    if (r.codigo === 409) r = pedirOneSignal_(cfg, '/apps/' + cfg.appId + '/users/by/external_id/' + encodeURIComponent(externalId) + '/subscriptions', { subscription: sub });
    if (r.codigo >= 300) { registrarError_(new Error('OneSignal suscripción ' + errorOneSignal_(r))); return { estado: 'ERROR', detalle: errorOneSignal_(r) }; }
    // número de suscripción del dispositivo: los avisos se envían directo a él (más seguro que por usuario)
    var subs = (r.json && r.json.subscriptions) || (r.json && r.json.subscription ? [r.json.subscription] : []);
    var hecha = subs.filter(function (x) { return x && x.token === d.endpoint; })[0] || subs[0];
    if (hecha && hecha.id) guardarDispositivo_(externalId, hecha.id, tipo);
    return { estado: 'REGISTRADO', tipo: tipo };
  } catch (e) { registrarError_(e); return { estado: 'ERROR', detalle: String(e && e.message || e).slice(0, 200) }; }
}

/** Crea la hoja si aún no existe (para no exigir «Configurar hojas» al actualizar). */
function asegurarHoja_(nombre) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getSheetByName(nombre)) return;
  var h = ss.insertSheet(nombre);
  h.getRange(1, 1, 1, HOJAS[nombre].length).setValues([HOJAS[nombre]]).setFontWeight('bold');
  h.setFrozenRows(1);
}

/** Guarda (o mueve a esta persona) el número de suscripción de un dispositivo. */
function guardarDispositivo_(pushId, suscripcion, tipo) {
  asegurarHoja_('PUSH_DISPOSITIVOS');
  quitarFilas_('PUSH_DISPOSITIVOS', function (f) { return texto_(f.suscripcion) === suscripcion; });
  agregarFilas_('PUSH_DISPOSITIVOS', [{ pushId: pushId, suscripcion: suscripcion, tipo: tipo, creado: Date.now() }]);
}

/** Números de suscripción de los dispositivos de esas personas. */
function suscripcionesDe_(pushIds) {
  asegurarHoja_('PUSH_DISPOSITIVOS');
  var quien = {}; pushIds.forEach(function (p) { quien[p] = true; });
  return leer_('PUSH_DISPOSITIVOS').filter(function (f) { return quien[texto_(f.pushId)]; }).map(function (f) { return texto_(f.suscripcion); });
}

function enviarPush_(destinos, titulo, texto, ruta) {
  var cfg = configOneSignal_();
  if (cfg.error) return { estado: 'SIN_CONFIGURAR', detalle: cfg.error };
  var appId = cfg.appId, clave = cfg.clave;
  if (!destinos || !destinos.length) return { estado: 'SIN_DESTINATARIOS' };
  var sitio = cfg.sitio;
  var cuerpo = { app_id: appId, target_channel: 'push', headings: { en: titulo, es: titulo }, contents: { en: texto || titulo, es: texto || titulo } };
  if (sitio) cuerpo.url = sitio.replace(/\/?$/, '/') + (ruta ? '#/' + ruta : '');
  var subs = [];
  if (destinos === '*') cuerpo.included_segments = ['Total Subscriptions'];
  else {
    subs = suscripcionesDe_(destinos);
    if (!subs.length) return { estado: 'SIN_DESTINATARIOS', detalle: 'Ninguna de esas personas tiene los avisos activos en un dispositivo.' };
    delete cuerpo.target_channel;
    cuerpo.include_subscription_ids = subs;
  }
  try {
    var r = UrlFetchApp.fetch('https://api.onesignal.com/notifications?c=push', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Key ' + clave }, payload: JSON.stringify(cuerpo),
    });
    var texto = r.getContentText(), j = {};
    try { j = JSON.parse(texto); } catch (x) { /* no es JSON */ }
    if (r.getResponseCode() >= 300) {
      registrarError_(new Error('OneSignal ' + r.getResponseCode() + ': ' + texto.slice(0, 300)));
      return { estado: 'ERROR', detalle: errorOneSignal_({ codigo: r.getResponseCode(), json: j, texto: texto }) };
    }
    // dispositivos que OneSignal ya no acepta (la persona quitó el permiso o borró el CAC): se olvidan
    var invalidos = (j.errors && (j.errors.invalid_player_ids || j.errors.invalid_subscription_ids)) || [];
    if (invalidos.length) {
      var malos = {}; invalidos.forEach(function (x) { malos[x] = true; });
      quitarFilas_('PUSH_DISPOSITIVOS', function (f) { return malos[texto_(f.suscripcion)]; });
    }
    // sin id, o todos inválidos: nadie de los destinatarios puede recibirlo
    if (!j.id || (subs.length && invalidos.length >= subs.length)) {
      return { estado: 'SIN_DESTINATARIOS', detalle: 'OneSignal no tiene un dispositivo válido para recibirlo. Vuelve a activar los avisos.' };
    }
    return { estado: 'ENVIADO', id: j.id };
  } catch (e) { registrarError_(e); return { estado: 'ERROR', detalle: String(e && e.message || e).slice(0, 200) }; }
}

/** Tarea diaria de las 7 a. m. (la instala «Configurar hojas»): constancias vencidas, cumpleaños y aniversarios del día. */
function avisosDiarios() {
  var props = PropertiesService.getScriptProperties(), ahora = Date.now();
  var desde = Number(props.getProperty('AVISOS_DESDE')) || ahora - 86400000;
  memo_ = {}; constanciasCache = null;
  Servicio.avisosDiarios(crearRepo_(), crearCtx_(), desde);
  props.setProperty('AVISOS_DESDE', String(ahora));
}

/** Menú → envía ya los avisos de cumpleaños y aniversarios de hoy (los que no se hayan enviado). */
function enviarAvisosDeHoy() {
  memo_ = {};
  var r = Servicio.avisosCelebraciones(crearRepo_(), crearCtx_()).data;
  SpreadsheetApp.getUi().alert('Avisos de hoy', r.cumpleanos + ' cumpleaños y ' + r.aniversarios + ' aniversarios avisados ahora.\n(Los que ya se habían enviado hoy no se repiten.)', SpreadsheetApp.getUi().ButtonSet.OK);
}

function instalarTareaDiaria_() {
  try {
    var ya = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'avisosDiarios'; });
    if (!ya) ScriptApp.newTrigger('avisosDiarios').timeBased().everyDays(1).atHour(7).create();
  } catch (e) { /* sin permiso para tareas: los avisos siguen en la campanita */ }
}

/** Menú RRHH → «3 · Notificaciones al celular»: datos de la app de OneSignal. */
function configurarNotificaciones() {
  var ui = SpreadsheetApp.getUi(), props = PropertiesService.getScriptProperties();
  var pedir = function (titulo, texto, prop) {
    var r = ui.prompt(titulo, texto + (props.getProperty(prop) ? '\n\n(Ya hay uno guardado. Deja en blanco para no cambiarlo.)' : ''), ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return false;
    var v = String(r.getResponseText() || '').trim();
    if (v) props.setProperty(prop, v);
    return true;
  };
  if (!pedir('OneSignal · App ID', 'App ID de OneSignal (Settings → Keys & IDs):', 'ONESIGNAL_APP_ID')) return;
  if (!pedir('OneSignal · REST API Key', 'REST API Key de OneSignal (Settings → Keys & IDs):', 'ONESIGNAL_API_KEY')) return;
  if (!pedir('Dirección del CAC', 'Dirección del sitio, por ejemplo https://cac.onrender.com', 'CAC_URL')) return;
  instalarTareaDiaria_();
  ui.alert('Listo', 'Las notificaciones al celular quedaron configuradas.', ui.ButtonSet.OK);
}

/** La hoja PINES se crea sola (para no exigir «Configurar hojas» al actualizar). */
function asegurarHojaPines_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getSheetByName('PINES')) return;
  var h = ss.insertSheet('PINES');
  h.getRange(1, 1, 1, HOJAS.PINES.length).setValues([HOJAS.PINES]).setFontWeight('bold');
  h.setFrozenRows(1);
}

/* ---------- Puesta en marcha (se ejecutan desde el editor) ---------- */

/** Crea las hojas con sus encabezados, los parámetros y la clave secreta. Se puede repetir sin dañar datos. */
function configurarInicial() {
  invalidarTodo_();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HOJAS).forEach(function (nombre) {
    var h = ss.getSheetByName(nombre) || ss.insertSheet(nombre);
    h.getRange(1, 1, 1, HOJAS[nombre].length).setValues([HOJAS[nombre]]).setFontWeight('bold');
    h.setFrozenRows(1);
  });
  var sem = function (nombre, filas) {
    var h = ss.getSheetByName(nombre);
    if (h.getLastRow() <= 1) h.getRange(2, 1, filas.length, filas[0].length).setValues(filas);
  };
  sem('PARAMETROS', [['anioBase', 2025], ['diasMinimosMes', 1], ['diasUtilidades', 120], ['porcentajeAnticipoMax', 0.75]]);
  // Parámetros nuevos: se agregan solo si no existen, sin tocar los que ya editaste.
  var hp = ss.getSheetByName('PARAMETROS'), existentes = {};
  hp.getDataRange().getValues().forEach(function (f) { existentes[String(f[0])] = true; });
  [['firmaNombre', 'Lic. Luis Paul Rojas'], ['firmaCargo', 'Gerente de Gestión Humana'], ['firmaTelefono', '(0412) 205.11.60.'], ['ciudad', 'Caracas'], ['constanciasMaxPorMes', 5],
   ['vacAnticipacionMin', 15], ['vacAnticipacionMax', 20]]
    .forEach(function (f) { if (!existentes[f[0]]) hp.appendRow(f); });
  sem('EMPRESAS', [['PCA', 5847, 1, 5, 'A'], ['AIV', 5847, 1, 5, 'A']]);
  // Feriados nacionales 2026-2030: se agregan los que falten (no se tocan los que RRHH ya tenga o haya agregado)
  if (typeof Vacaciones !== 'undefined' && Vacaciones) {
    var hf = ss.getSheetByName('FERIADOS'), hay = {};
    leer_('FERIADOS').forEach(function (f) { hay[fechaIso_(f.fecha)] = true; });
    var faltan = feriadosIniciales_().filter(function (f) { return !hay[f[0]]; });
    if (faltan.length) {
      var desde = hf.getLastRow() + 1;
      hf.getRange(desde, 1, faltan.length, 1).setNumberFormat('@');
      hf.getRange(desde, 1, faltan.length, 2).setValues(faltan);
      invalidar_('FERIADOS');
    }
  }
  // Empleados fuera de nómina iniciales (si los módulos están cargados)
  if (typeof Empleados !== 'undefined' && Empleados) {
    var repo = crearRepo_(), lista = repo.todosEmpleados(), hay = {}, nuevos = 0;
    lista.forEach(function (e) { hay[Empleados.claveCedula(e)] = true; });
    EMPLEADOS_FUERA_NOMINA_INICIALES.forEach(function (d) {
      var r = Empleados.empleadoFueraDeNomina(d);
      if (r.empleado && !hay[Empleados.claveCedula(r.empleado)]) { lista.push(r.empleado); nuevos++; }
    });
    if (nuevos) repo.guardarEmpleados(lista);
  }
  // Usuarios de RRHH iniciales (sin clave todavía; no pueden entrar hasta ponerla)
  var existentes_ = {};
  leer_('USUARIOS').forEach(function (u) { existentes_[texto_(u.cedula)] = u; });
  USUARIOS_RRHH_INICIALES.forEach(function (u) {
    var ya = existentes_[u.cedula];
    if (!ya) escribirFila_('USUARIOS', { cedula: u.cedula, sal: '', hash: '', rol: u.rol, nombre: u.nombre });
    else if (!texto_(ya.nombre)) { ya.nombre = u.nombre; escribirFila_('USUARIOS', ya); }
  });
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SECRETO')) props.setProperty('SECRETO', Utilities.getUuid() + Utilities.getUuid());
  if (!props.getProperty('API_TOKEN')) props.setProperty('API_TOKEN', 'RRHH2026');
  ['EMPLEADOS', 'APORTES', 'USUARIOS'].forEach(function (n) {
    // cédulas y claves como texto, para que Sheets no les quite ceros ni letras
    ss.getSheetByName(n).getRange(2, 1, 1000, n === 'EMPLEADOS' ? 2 : 1).setNumberFormat('@');
  });
  instalarTareaDiaria_();
  invalidarTodo_();
}

/* ---------- Menú «RRHH» dentro de la hoja ---------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('RRHH')
    .addItem('1 · Configurar hojas y usuarios', 'configurarInicial')
    .addItem('2 · Poner o cambiar clave de RRHH', 'ponerClaveRRHH')
    .addItem('3 · Notificaciones al celular (OneSignal)', 'configurarNotificaciones')
    .addItem('Enviar avisos de hoy (cumpleaños y aniversarios)', 'enviarAvisosDeHoy')
    .addItem('Refrescar datos', 'refrescarDatos')
    .addItem('Diagnóstico', 'diagnostico')
    .addToUi();
}

/** Avisa con claridad si falta pegar algún archivo del sistema (en vez de un error técnico). */
function requerirModulos_() {
  var m = modulosCargados_(), faltan = MODULOS.filter(function (k) { return !m[k]; });
  if (faltan.length) {
    SpreadsheetApp.getUi().alert('Falta código en Apps Script',
      'No se encontró: ' + faltan.join(', ') + '.\n\n' + AVISO_CODIGO,
      SpreadsheetApp.getUi().ButtonSet.OK);
    throw new Error('Faltan módulos: ' + faltan.join(', '));
  }
}

/**
 * Pone o cambia la clave de una persona de RRHH. Muestra el nombre para confirmar.
 * La clave no queda escrita en ningún sitio, solo su huella. Solo quien edita esta hoja puede hacerlo.
 */
function ponerClaveRRHH() {
  var ui = SpreadsheetApp.getUi();
  requerirModulos_();
  configurarInicial();
  var usuarios = leer_('USUARIOS');
  var lista = usuarios.map(function (u, i) {
    return (i + 1) + ') ' + texto_(u.cedula) + ' · ' + (texto_(u.nombre) || '—') + (texto_(u.hash) ? '' : '  (sin clave)');
  }).join('\n');
  var c = ui.prompt('Clave de RRHH', 'Escribe el número de la lista (por ejemplo 1) o la cédula de la persona.\nPara crear un usuario nuevo, escribe su cédula.\n\n' + lista, ui.ButtonSet.OK_CANCEL);
  if (c.getSelectedButton() !== ui.Button.OK) return;
  var resp = String(c.getResponseText() || '').trim();
  var pos = /^\d{1,3}$/.test(resp) ? Number(resp) : 0;   // número de la lista
  var cedula = pos >= 1 && pos <= usuarios.length ? texto_(usuarios[pos - 1].cedula) : Empleados.numeroDeCedulaTexto(resp);
  if (!cedula) { ui.alert('No entendí «' + resp + '». Escribe el número de la lista (1, 2, 3…) o la cédula completa, solo números.'); return; }
  var existente = leer_('USUARIOS').filter(function (u) { return texto_(u.cedula) === cedula; })[0];
  var emp = crearRepo_().empleadoPorClave('V' + cedula) || crearRepo_().empleadoPorClave('E' + cedula);
  var quien = (existente && texto_(existente.nombre)) || (emp && emp.nombre) || '(no está en la lista de empleados todavía)';
  var rol = existente ? texto_(existente.rol) : '';
  if (!existente) {
    if (ui.alert('Persona nueva', quien + '\nCédula ' + cedula + '\n\nNo es un usuario de RRHH todavía. ¿Crearla?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    rol = ui.alert('Rol', '¿Administrador? Sí = ADMIN (todo). No = RRHH.', ui.ButtonSet.YES_NO) === ui.Button.YES ? 'ADMIN' : 'RRHH';
    if (!emp) {   // no es empleado (p. ej. la CEO): su nombre sirve para mostrarlo y para encontrarlo como jefe en el detalle
      var nn = ui.prompt('Nombre', 'Nombre y apellido de la persona (como aparece en la columna JEFE DIRECTO):', ui.ButtonSet.OK_CANCEL);
      if (nn.getSelectedButton() !== ui.Button.OK || !nn.getResponseText().trim()) return;
      quien = nn.getResponseText().trim().replace(/\s+/g, ' ').toUpperCase();
    }
  } else if (ui.alert('Confirmar', quien + '\nCédula ' + cedula + ' · ' + rol + '\n\n¿Poner o cambiar su clave?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var k = ui.prompt('Clave', 'Clave de ' + quien + ' (mínimo 8 caracteres). Se pedirá cada vez que entre:', ui.ButtonSet.OK_CANCEL);
  if (k.getSelectedButton() !== ui.Button.OK) return;
  var clave = k.getResponseText();
  if (clave.length < 8) { ui.alert('La clave debe tener al menos 8 caracteres.'); return; }
  guardarUsuario_(cedula, clave, rol, (existente && texto_(existente.nombre)) || (emp && emp.nombre) || (/^\(/.test(quien) ? '' : quien));
  ui.alert('Listo', 'Clave guardada para ' + quien + '.\nAl escribir su cédula en el sitio, el sistema le pedirá la clave.', ui.ButtonSet.OK);
}

function guardarUsuario_(cedula, clave, rol, nombre) {
  var sal = Utilities.getUuid();
  var existente = leer_('USUARIOS').filter(function (u) { return texto_(u.cedula) === cedula; })[0];
  escribirFila_('USUARIOS', { _fila: existente ? existente._fila : 0, cedula: cedula, sal: sal, hash: crearCtx_().hash(clave, sal), rol: rol, nombre: nombre || (existente ? texto_(existente.nombre) : '') });
}

/** Revisa que todo esté en su sitio y lo muestra en pantalla. */
function diagnostico() {
  var ui = SpreadsheetApp.getUi(), l = [], ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HOJAS).forEach(function (n) {
    var h = ss.getSheetByName(n);
    l.push((h ? '✔ ' : '✘ FALTA ') + 'hoja ' + n + (h ? ' (' + Math.max(0, h.getLastRow() - 1) + ' filas)' : ''));
  });
  var pr = PropertiesService.getScriptProperties();
  l.push((pr.getProperty('SECRETO') ? '✔ ' : '✘ FALTA ') + 'clave secreta');
  l.push((pr.getProperty('API_TOKEN') ? '✔ ' : '✘ FALTA ') + 'token de la API');
  l.push((pr.getProperty('ONESIGNAL_APP_ID') && pr.getProperty('ONESIGNAL_API_KEY') ? '✔ ' : '· (opcional) sin ') + 'notificaciones al celular (OneSignal)');
  var cargados = modulosCargados_();
  MODULOS.forEach(function (m) { l.push((cargados[m] ? '✔ ' : '✘ FALTA ') + 'módulo ' + m); });
  l.push('Versión del código: ' + VERSION);
  try {
    var act = leer_('EMPLEADOS').filter(function (f) { return texto_(f.estado) !== 'Inactivo' && texto_(f.cedulaNumero); });
    var conNac = act.filter(function (f) { return texto_(f.fechaNacimiento); }).length;
    l.push((conNac ? '✔ ' : '· ') + 'fecha de nacimiento (cumpleaños): ' + conNac + ' de ' + act.length + ' empleados activos' + (conNac ? '' : ' — vuelve a cargar el Detalle de empleado en el CAC'));
  } catch (e) { /* sin EMPLEADOS */ }
  try {
    var errores = leer_('LOG').filter(function (f) { return f.accion === 'ERROR'; }).slice(-3).map(function (f) { return '· ' + texto_(f.detalle).split('\n')[0]; });
    if (errores.length) l.push('Últimos errores:\n' + errores.join('\n'));
  } catch (e) { /* sin LOG */ }
  var faltas = l.filter(function (x) { return x.indexOf('✘') === 0; }).length;
  ui.alert(faltas ? 'Hay ' + faltas + ' cosas por corregir' : 'Todo en orden', l.join('\n') + (faltas ? '\n\nEjecuta «1 · Configurar hojas» y revisa que pegaste todos los archivos.' : ''), ui.ButtonSet.OK);
}
