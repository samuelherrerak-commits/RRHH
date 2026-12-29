/* ==========================================================
   Libro mensual de costo laboral (Costo_Laboral_AAAA.xlsx) → filas
   calculadas con core/costo.js, y escenarios «¿qué pasa si…?».
   Funciones puras: reciben lo que devuelve LectorXlsx.leerExcel.
   ========================================================== */
(function (raiz) {
  'use strict';

  function dependencia(r, n) { return new Proxy({}, { get: function (_, k) { return r[n][k]; } }); }
  var enNode = typeof require === 'function' && typeof module !== 'undefined';
  var Costo = enNode ? require('../core/costo.js') : dependencia(raiz, 'Costo');
  var Calculo = enNode ? require('../core/calculo.js') : dependencia(raiz, 'Calculo');

  var MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

  /* Encabezados de la hoja del mes que son datos que se cargan (lo demás es fórmula y se recalcula aquí). */
  var ENTRADAS = {
    'Código': 'codigo', 'C.I.': 'cedula', 'Nombre': 'nombre', 'Empresa': 'empresa', 'Localidad': 'localidad', 'Dirección': 'direccion',
    'Gerencia': 'gerencia', 'Cargo': 'cargo', 'Nivel del cargo': 'nivel', 'Canal de comisiones': 'canalComisiones', 'Fecha de ingreso': 'fechaIngreso', 'Sexo': 'sexo',
    'Fecha de nacimiento': 'fechaNacimiento',
    'Salario (Bs)': 'salarioBs', 'Cestaticket': 'cestaticket', 'Bono especial': 'bonoEspecial', 'Bono especial en $': 'bonoEspecial', 'Bonificación especial (Bs)': 'bonificacionEspecialBsBs', 'Complemento alimentación': 'complementoAlimentacion',
    'Comisiones (Bs)': 'comisionesBsBs', 'Comisiones en $': 'comisionesUsd', 'Ayuda uso de vehículo': 'ayudaVehiculo', 'Jornada especial (Bs)': 'jornadaBs',
    'Bonificación trimestral': 'bonificacionTrimestral', 'Bonificación anual': 'bonificacionAnual', 'Estacionamiento': 'estacionamiento',
    'Póliza de salud gerentes': 'polizaSaludGerentes', 'Póliza de vehículo gerentes': 'polizaVehiculoGerentes', 'Beca colaborador': 'beca',
    'Ayuda escolar': 'ayudaEscolar', 'Bono años de servicio': 'bonoAniosServicio', 'Formación': 'formacion', 'Uniformes': 'uniformes',
    'Botas de seguridad': 'botasSeguridad', 'Examen médico anual': 'examenMedico', 'Fiesta infantil': 'fiestaInfantil', 'Día de la Madre': 'diaMadre',
    'Día inicio de la Navidad': 'inicioNavidad', 'Almuerzo navideño': 'almuerzoNavideno', 'Almuerzo gerencial': 'almuerzoGerencial',
    'Póliza de salud': 'polizaSalud', 'Liquidación': 'liquidacion', 'Liquidación pagada': 'liquidacion', 'Complemento liquidación': 'complementoLiquidacion',
  };
  var PERSONA = ['codigo', 'cedula', 'nombre', 'empresa', 'localidad', 'direccion', 'gerencia', 'cargo', 'nivel', 'fechaIngreso', 'sexo', 'fechaNacimiento', 'canalComisiones'];
  var EN_BS = { salarioBs: 'salario', comisionesBsBs: 'comisionesBs', jornadaBs: 'jornadaEspecial', bonificacionEspecialBsBs: 'bonificacionEspecialBs' };

  /* PARAMETROS del libro → parámetros del motor */
  var PARAM_MOTOR = {
    diasMes: 'diasPorMes', diasUtilidades: 'diasUtilidades', vacBase: 'vacacionesBase', vacMax: 'vacacionesMaximo',
    bvBase: 'bonoVacacionalBase', bvMax: 'bonoVacacionalMaximo', prestMes: 'diasPrestacionesMes', adicAnio: 'diasAdicionalesPorAnio',
    adicMax: 'diasAdicionalesMaximo', retroAnio: 'diasRetroactivoPorAnio',
  };
  var PARAM_LIBRO = { combo: 20, precioUtiles: 35, precioJuguete: 50, modoAnuales: 'MES DE PAGO', mesUtiles: 6, mesJuguetes: 11, modoUtilidades: 'MES DE PAGO', mesUtilidades: 11, mesesBonoAnual: 0, mesBonoAnual: 12, canalesComisionSalarial: 'TIENDA' };

  function num(v) { var n = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; }
  function texto(v) { return v == null ? '' : String(v).trim(); }
  function normal(s) { return texto(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase(); }

  /**
   * libro: resultado de LectorXlsx.leerExcel (con «crudas»).
   * Devuelve { meses: [{ nombre, numero, anio, corte, tasa, entradas: [{ persona, montos }] }], parametros, libro (precios y modo), salariales, aportes, hijos }.
   */
  function leerLibro(libro) {
    var crudas = libro.crudas || {};
    var info = { meses: [], parametros: {}, libro: Object.assign({}, PARAM_LIBRO), salariales: {}, aportes: {}, hijos: {}, avisos: [] };

    (crudas.PARAMETROS || []).forEach(function (f) {
      var k = texto(f[0]);
      if (PARAM_MOTOR[k] && f[1] !== '' && f[1] != null) info.parametros[PARAM_MOTOR[k]] = num(f[1]);
      else if (k in PARAM_LIBRO && f[1] !== '' && f[1] != null) info.libro[k] = typeof PARAM_LIBRO[k] === 'number' ? num(f[1]) : texto(f[1]).toUpperCase();
      else if (Costo.CONCEPTOS.some(function (c) { return c.tipo === 'PORCENTAJE' && c.clave === k; }) && f[2] !== '' && f[2] != null) {
        var bt = texto(f[3]);
        info.aportes[k] = { valor: num(f[2]), base: /REMUN/i.test(bt) ? 'REMUNERACION' : (bt !== '' && isFinite(Number(bt.replace(',', '.'))) ? String(num(bt)) : 'SALARIAL') };
      }
    });
    (crudas.CONCEPTOS || []).forEach(function (f) {
      var k = texto(f[0]);
      if (Costo.CONCEPTOS.some(function (c) { return c.clave === k; }) && /^(SI|SÍ|NO)$/i.test(texto(f[2]))) info.salariales[k] = /^S/i.test(texto(f[2])) ? 'SI' : 'NO';
    });
    ((libro.hojas || {}).HIJOS || []).forEach(function (h) {
      var k = texto(h['C.I. trabajador']); if (!k) return;
      var x = info.hijos[k] = info.hijos[k] || { utiles: 0, juguetes: 0, total: 0 };
      x.total++;
      if (/^S/i.test(texto(h['Útiles (SI/NO)']))) x.utiles++;
      if (/^S/i.test(texto(h['Juguete (SI/NO)']))) x.juguetes++;
    });

    // Montos globales del presupuesto: totales por concepto y empresa (GRUPO = todo el grupo), un monto por mes
    info.globales = [];
    var mg = crudas.MONTOS_GLOBALES || [];
    var cabG = mg.findIndex(function (f) { return f && f.indexOf('Clave') !== -1 && f.indexOf('Empresa') !== -1; });
    if (cabG !== -1) {
      var h = mg[cabG], cMes = MESES.map(function (m) { return h.findIndex(function (x) { return normal(x) === m; }); });
      for (var g = cabG + 1; g < mg.length; g++) {
        var fg = mg[g] || [], cl = texto(fg[h.indexOf('Clave')]);
        if (!cl || /^TOTAL/i.test(cl)) continue;
        info.globales.push({ clave: cl, nombre: texto(fg[h.indexOf('Concepto')]) || cl, empresa: texto(fg[h.indexOf('Empresa')]) || 'GRUPO',
          nota: texto(fg[h.indexOf('Nota')]), montos: cMes.map(function (j) { return j === -1 ? 0 : num(fg[j]); }) });
      }
    }

    (libro.nombresHojas || Object.keys(crudas)).forEach(function (nombre) {
      var n = MESES.indexOf(normal(nombre).split(/\s+/)[0]);
      if (n === -1 || !crudas[nombre]) return;
      var filas = crudas[nombre], corte = null, tasa = 0, cab = -1;
      for (var i = 0; i < Math.min(filas.length, 20); i++) {
        var f = filas[i] || [], et = normal(f[0]);
        if (et.indexOf('FECHA DE CORTE') === 0) corte = Calculo.aFecha(f[2]);
        if (et.indexOf('TASA') === 0) tasa = num(f[2]);
        if (f.indexOf('C.I.') !== -1 && f.indexOf('Nombre') !== -1) { cab = i; break; }
      }
      if (cab === -1) { info.avisos.push('La hoja ' + nombre + ' no tiene la fila de encabezados (C.I., Nombre…).'); return; }
      if (!corte) { info.avisos.push('La hoja ' + nombre + ' no tiene la fecha de corte en C2.'); return; }
      var col = {};
      filas[cab].forEach(function (h, j) { if (ENTRADAS[texto(h)] && !(ENTRADAS[texto(h)] in col)) col[ENTRADAS[texto(h)]] = j; });
      var entradas = [];
      for (var r = cab + 1; r < filas.length; r++) {
        var fila = filas[r] || [];
        var ced = texto(fila[col.cedula]);
        if (!ced) continue;
        var persona = {}, montos = {};
        PERSONA.forEach(function (k) { persona[k] = col[k] == null ? '' : texto(fila[col[k]]); });
        persona.clave = ced;
        Object.keys(col).forEach(function (k) { if (PERSONA.indexOf(k) === -1) montos[k] = num(fila[col[k]]); });
        entradas.push({ persona: persona, montos: montos });
      }
      info.meses.push({ nombre: MESES[n].charAt(0) + MESES[n].slice(1).toLowerCase(), numero: n + 1, anio: corte.y,
        corte: corte.y + '-' + ('0' + corte.m).slice(-2) + '-' + ('0' + corte.d).slice(-2), tasa: tasa, entradas: entradas });
    });
    info.meses.sort(function (a, b) { return a.anio - b.anio || a.numero - b.numero; });
    return info;
  }

  /** Conceptos del motor para un mes del libro: todo es lo pagado en el mes (MENSUAL), con el SI/NO y los aportes del libro. */
  function conceptosDelLibro(info, esc) {
    esc = esc || {};
    return Costo.normalizarConceptos(Costo.CONCEPTOS.map(function (c) {
      if (c.tipo === 'PORCENTAJE') {
        var a = info.aportes[c.clave] || {}, ov = (esc.aportes || {})[c.clave];
        return { clave: c.clave, valor: ov != null && ov !== '' ? num(ov) : (a.valor != null ? a.valor : c.valor), base: a.base || c.base };
      }
      var s = (esc.salariales || {})[c.clave] || info.salariales[c.clave] || c.salarial;
      return { clave: c.clave, periodicidad: 'MENSUAL', valor: 0, aplicaA: 'INDIVIDUAL', salarial: s };
    }));
  }

  /** Montos en $ del mes para el motor (convierte Bs con la tasa y agrega combo, útiles y juguetes según PARAMETROS). */
  function montosDelMes(entrada, mes, info, tasa) {
    var m = {}, lb = info.libro, x = entrada.montos;
    Object.keys(x).forEach(function (k) {
      if (EN_BS[k]) m[EN_BS[k]] = tasa ? x[k] / tasa : 0;
      else m[k] = x[k];
    });
    m.comboAlimentos = lb.combo;
    var h = info.hijos[entrada.persona.clave] || { utiles: 0, juguetes: 0 };
    var anual = function (monto, mesPago) { return lb.modoAnuales === 'PRORRATEO' ? monto / 12 : (mes.numero === mesPago ? monto : 0); };
    m.utilesEscolares = anual(h.utiles * lb.precioUtiles, lb.mesUtiles);
    m.juguetes = anual(h.juguetes * lb.precioJuguete, lb.mesJuguetes);
    // Bonificación anual: N meses de salario en el mes de pago (si el libro lo define en PARAMETROS)
    if (num(lb.mesesBonoAnual) > 0) m.bonificacionAnual = mes.numero === num(lb.mesBonoAnual) ? num(lb.mesesBonoAnual) * (m.salario || 0) : 0;
    return m;
  }

  function completar(f, conceptos) {
    var s = 0, ns = 0;
    conceptos.forEach(function (k) {
      if (k.tipo === 'MONTO' && k.grupo === 'REMUNERACION') { if (k.salarial === 'SI') s += f[k.clave]; else ns += f[k.clave]; }
    });
    f.remSalarial = s; f.remNoSalarial = ns;
    f.alicuotas = f.alicVacaciones + f.alicBonoVacacional + f.alicUtilidades + f.alicPrestaciones;
    f.parafiscales = f.ivss + f.inces + f.banavih;
    return f;
  }

  /** Filas calculadas de un mes del libro, sin cambios. */
  function calcularMes(info, mes) { return simular(info, mes, null).escenario; }

  /**
   * Escenario «¿qué pasa si…?» sobre un mes. esc (todo opcional):
   *   alcance: [claves] a las que se aplican aumento, monto fijo y bono (vacío o null = todos)
   *   aumento: { pct: 10, sobre: 'salario' | 'salarial' | 'complemento' | 'remuneracion' }
   *   montoFijo: { concepto: 'complementoAlimentacion', monto: 20 }   ($ por persona al mes)
   *   tasa: Bs por $ (reemplaza la del mes)
   *   salariales: { concepto: 'SI' | 'NO' } · aportes: { ivss: 0.09 }
   *   egresos: { claves: [...], tipo: 'renuncia' | 'despido' }
   *   ingresos: [{ cantidad, empresa, gerencia, cargo, salarioBs, complemento, cestaticket }]
   * Devuelve { base, escenario, egresados, costoUnico }.
   */
  function simular(info, mes, esc) {
    var lbu = info.libro || PARAM_LIBRO;
    var p = Object.assign({}, info.parametros, { fechaCorte: mes.corte, tasa: mes.tasa,
      utilidadesMesPago: normal(lbu.modoUtilidades) === 'ALICUOTA' ? 0 : num(lbu.mesUtilidades),
      canalesComisionSalarial: lbu.canalesComisionSalarial == null ? 'TIENDA' : texto(lbu.canalesComisionSalarial) });
    var cBase = conceptosDelLibro(info), base = mes.entradas.map(function (e) {
      return completar(Costo.calcularColaborador(e.persona, montosDelMes(e, mes, info, mes.tasa), cBase, p), cBase);
    });
    if (!esc) return { base: base, escenario: base, egresados: [], costoUnico: 0 };

    var cEsc = conceptosDelLibro(info, esc), tasa = num(esc.tasa) > 0 ? num(esc.tasa) : mes.tasa;
    var pEsc = Object.assign({}, p, { tasa: tasa });
    var alcance = esc.alcance && esc.alcance.length ? new Set(esc.alcance) : null;
    var fuera = new Set((esc.egresos && esc.egresos.claves) || []);
    var salarial = {}; cEsc.forEach(function (k) { salarial[k.clave] = k.salarial === 'SI' && k.grupo === 'REMUNERACION'; });
    var remun = Costo.CONCEPTOS.filter(function (k) { return k.grupo === 'REMUNERACION'; }).map(function (k) { return k.clave; });

    var entradas = mes.entradas.filter(function (e) { return !fuera.has(e.persona.clave); });
    (esc.ingresos || []).forEach(function (g, gi) {
      for (var i = 0; i < Math.max(0, Math.floor(num(g.cantidad))); i++) {
        entradas.push({
          persona: { clave: 'NUEVO-' + (gi + 1) + '-' + (i + 1), cedula: 'NUEVO-' + (gi + 1) + '-' + (i + 1), codigo: '(nuevo)', nombre: 'Ingreso simulado ' + (gi + 1) + '.' + (i + 1),
            empresa: g.empresa || '(simulado)', localidad: g.localidad || '(simulado)', gerencia: g.gerencia || '(simulado)', cargo: g.cargo || '(simulado)',
            direccion: '', nivel: '', sexo: '', fechaIngreso: mes.corte, fechaNacimiento: '', simulado: true },
          montos: { salarioBs: num(g.salarioBs), complementoAlimentacion: num(g.complemento), cestaticket: g.cestaticket === '' || g.cestaticket == null ? 40 : num(g.cestaticket) },
        });
      }
    });

    var escenario = entradas.map(function (e) {
      var m = montosDelMes(e, mes, info, tasa);
      if (!alcance || alcance.has(e.persona.clave)) {
        var a = esc.aumento || {}, f = 1 + num(a.pct) / 100;
        if (num(a.pct)) {
          var cuales = a.sobre === 'complemento' ? ['complementoAlimentacion'] : a.sobre === 'salarial' ? remun.filter(function (k) { return salarial[k]; })
            : a.sobre === 'remuneracion' ? remun : ['salario'];
          cuales.forEach(function (k) { if (m[k]) m[k] *= f; });
        }
        var mf = esc.montoFijo || {};
        if (mf.concepto && num(mf.monto)) m[mf.concepto] = (m[mf.concepto] || 0) + num(mf.monto);
      }
      var fila = completar(Costo.calcularColaborador(e.persona, m, cEsc, pEsc), cEsc);
      if (e.persona.simulado) fila.simulado = true;
      return fila;
    });

    var egresados = base.filter(function (f) { return fuera.has(f.clave); });
    var tipo = esc.egresos && esc.egresos.tipo === 'despido' ? 'costoDespido' : 'costoRenuncia';
    var costoUnico = egresados.reduce(function (s, f) { return s + f[tipo]; }, 0);
    return { base: base, escenario: escenario, egresados: egresados, costoUnico: Calculo.redondear2(costoUnico) };
  }

  /* ---------------- Base de datos (Supabase, esquema cl) ---------------- */
  function fechaISO(v) {
    var f = Calculo.aFecha(v);
    return f ? f.y + '-' + ('0' + f.m).slice(-2) + '-' + ('0' + f.d).slice(-2) : '';
  }

  /**
   * Libro de Excel (LectorXlsx.leerExcel) → datos para cl.importar(anio, tipo, datos).
   * Solo lo que se carga: lo calculado no se guarda. Los montos en cero no se mandan.
   */
  function aTablas(libro) {
    var info = leerLibro(libro), crudas = libro.crudas || {};
    var parametros = {};
    (crudas.PARAMETROS || []).forEach(function (f) {
      var k = texto(f[0]);
      if ((PARAM_MOTOR[k] || k in PARAM_LIBRO) && f[1] !== '' && f[1] != null) parametros[k] = texto(f[1]);
    });
    var conceptos = [];
    Object.keys(info.salariales).forEach(function (k) { conceptos.push({ clave: k, salarial: info.salariales[k] === 'SI', porcentaje: null, base: null }); });
    Object.keys(info.aportes).forEach(function (k) { conceptos.push({ clave: k, salarial: null, porcentaje: info.aportes[k].valor, base: info.aportes[k].base }); });
    var hijos = ((libro.hojas || {}).HIJOS || []).map(function (h) {
      return { cedula: texto(h['C.I. trabajador']), nombre: texto(h['Hijo']), fechaNacimiento: fechaISO(h['Fecha de nacimiento']),
        utiles: /^S/i.test(texto(h['Útiles (SI/NO)'])), juguete: /^S/i.test(texto(h['Juguete (SI/NO)'])),
        nota: texto(h['Trabajador (en la lista)']) && !texto(h['C.I. trabajador']) ? 'Padre o madre sin cruzar: ' + texto(h['Trabajador (en la lista)']) : '' };
    });
    var meses = info.meses.map(function (m) {
      return { numero: m.numero, corte: m.corte, tasa: m.tasa, entradas: m.entradas.map(function (e) {
        var p = {};
        PERSONA.forEach(function (k) { p[k] = e.persona[k]; });
        p.fechaIngreso = fechaISO(p.fechaIngreso); p.fechaNacimiento = fechaISO(p.fechaNacimiento);
        var montos = {};
        Object.keys(e.montos).forEach(function (k) { if (e.montos[k]) montos[k] = e.montos[k]; });
        return { persona: p, montos: montos };
      }) };
    });
    var anio = info.meses.length ? info.meses[0].anio : null;
    return { anio: anio, datos: { parametros: parametros, conceptos: conceptos, globales: info.globales, hijos: hijos, meses: meses }, avisos: info.avisos };
  }

  /** Lo que devuelve cl.libro(anio, tipo) → la misma forma que leerLibro, para calcularMes y el tablero. */
  function desdeTablas(bd) {
    var info = { meses: [], parametros: {}, libro: Object.assign({}, PARAM_LIBRO), salariales: {}, aportes: {}, hijos: {}, globales: [], avisos: [] };
    if (!bd) return info;
    var anio = bd.libro ? Number(bd.libro.anio) : null;
    Object.keys(bd.parametros || {}).forEach(function (k) {
      var v = bd.parametros[k];
      if (PARAM_MOTOR[k]) info.parametros[PARAM_MOTOR[k]] = num(v);
      else if (k in PARAM_LIBRO) info.libro[k] = typeof PARAM_LIBRO[k] === 'number' ? num(v) : texto(v).toUpperCase();
    });
    (bd.conceptos || []).forEach(function (c) {
      if (c.porcentaje != null) info.aportes[c.clave] = { valor: num(c.porcentaje), base: c.base || 'SALARIAL' };
      else if (c.salarial != null) info.salariales[c.clave] = c.salarial ? 'SI' : 'NO';
    });
    (bd.hijos || []).forEach(function (h) {
      var x = info.hijos[h.cedula] = info.hijos[h.cedula] || { utiles: 0, juguetes: 0, total: 0 };
      x.total++; if (h.utiles) x.utiles++; if (h.juguete) x.juguetes++;
    });
    info.globales = (bd.globales || []).map(function (g) {
      return { clave: g.clave, nombre: g.nombre || g.clave, empresa: g.empresa || 'GRUPO', nota: g.nota || '', montos: (g.montos || []).map(num) };
    });
    (bd.meses || []).forEach(function (m) {
      var n = Number(m.numero);
      info.meses.push({ nombre: MESES[n - 1].charAt(0) + MESES[n - 1].slice(1).toLowerCase(), numero: n, anio: anio || Number(String(m.corte).slice(0, 4)),
        corte: String(m.corte).slice(0, 10), tasa: num(m.tasa), entradas: (m.entradas || []).map(function (e) {
          var persona = {};
          PERSONA.forEach(function (k) { persona[k] = texto(e.persona[k]); });
          persona.sexo = /^F/i.test(persona.sexo) ? 'Femenino' : /^M/i.test(persona.sexo) ? 'Masculino' : persona.sexo;
          persona.clave = persona.cedula;
          var montos = {};
          Object.keys(ENTRADAS).forEach(function (h) { var k = ENTRADAS[h]; if (PERSONA.indexOf(k) === -1) montos[k] = 0; });
          Object.keys(e.montos || {}).forEach(function (k) { montos[k] = num(e.montos[k]); });
          return { persona: persona, montos: montos };
        }) });
    });
    info.meses.sort(function (a, b) { return a.anio - b.anio || a.numero - b.numero; });
    return info;
  }

  var api = { MESES: MESES, ENTRADAS: ENTRADAS, leerLibro: leerLibro, conceptosDelLibro: conceptosDelLibro, montosDelMes: montosDelMes, calcularMes: calcularMes, simular: simular, aTablas: aTablas, desdeTablas: desdeTablas };
  if (enNode && module.exports) module.exports = api;
  else raiz.Libro = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
