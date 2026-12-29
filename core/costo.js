/* ==========================================================
   Módulo 5 · Costo laboral. Funciones puras.
   Una fila por colaborador (llave: cédula) con todos los conceptos
   del manuscrito, en dólares y en montos MENSUALES.

   Qué es salarial, cuánto vale cada porcentaje y los días de ley
   no están escritos aquí: vienen de la hoja de conceptos
   (COSTO_CONCEPTOS) y de la de parámetros (COSTO_PARAMETROS).
   Aquí solo están los valores con que se siembran esas hojas.
   ========================================================== */
(function (raiz) {
  'use strict';

  function dependencia(r, n) { return new Proxy({}, { get: function (_, k) { return r[n][k]; } }); }
  var Calculo = (typeof require === 'function' && typeof module !== 'undefined') ? require('./calculo.js') : dependencia(raiz, 'Calculo');

  /* ---------- Parámetros generales (hoja COSTO_PARAMETROS) ---------- */
  var PARAMETROS = {
    tasa: 0,                    // Bs por $: convierte lo que el CAC guarda en Bs (salario, comisiones en Bs, jornadas)
    mesReferencia: '',          // 'AAAA-MM': de qué mes se toman las nóminas especiales (comisiones Bs, jornadas)
    fechaCorte: '',             // 'AAAA-MM-DD': antigüedad, edad y liquidación estimada se calculan a esta fecha
    diasPorMes: 30,
    diasUtilidades: 120,
    utilidadesMesPago: 0,       // 0 = alícuota mensual (120 ÷ 12); 1-12 = se pagan completas ese mes (11 = noviembre)
    vacacionesBase: 15, vacacionesMaximo: 30,      // 15 días hábiles + 1 por año, hasta 30
    bonoVacacionalBase: 15, bonoVacacionalMaximo: 30,
    diasPrestacionesMes: 5,     // garantía: 15 días por trimestre
    diasAdicionalesPorAnio: 2, diasAdicionalesMaximo: 30,
    diasRetroactivoPorAnio: 30, // liquidación: 30 días por año o fracción mayor de 6 meses
    palabraGerente: 'gerente',  // cargos que contienen esta palabra reciben los conceptos «GERENTES»
    canalesComisionSalarial: 'TIENDA', // canales cuyas comisiones salariales (SI en CONCEPTOS) sí entran al salario; vacío = todos
  };

  var DESCRIPCION_PARAMETROS = {
    tasa: 'Tasa Bs/$ para convertir los montos que el CAC guarda en Bs',
    mesReferencia: 'Mes (AAAA-MM) del que se toman comisiones en Bs y jornadas especiales',
    fechaCorte: 'Fecha (AAAA-MM-DD) a la que se calculan antigüedad, edad y liquidación',
    diasPorMes: 'Días del mes comercial',
    diasUtilidades: 'Días de utilidades por año',
    utilidadesMesPago: 'Mes en que se pagan las utilidades (0 = alícuota mensual)',
    vacacionesBase: 'Días de vacaciones al cumplir el primer año',
    vacacionesMaximo: 'Tope de días de vacaciones',
    bonoVacacionalBase: 'Días de bono vacacional al cumplir el primer año',
    bonoVacacionalMaximo: 'Tope de días de bono vacacional',
    diasPrestacionesMes: 'Días de garantía de prestaciones por mes (15 por trimestre)',
    diasAdicionalesPorAnio: 'Días adicionales de prestaciones por año desde el segundo año',
    diasAdicionalesMaximo: 'Tope de días adicionales por año',
    diasRetroactivoPorAnio: 'Días por año para el cálculo retroactivo de la liquidación',
    palabraGerente: 'Palabra del cargo que identifica a los gerentes',
  };

  /* ---------- Catálogo de conceptos (hoja COSTO_CONCEPTOS) ----------
   * tipo:
   *   MONTO       monto en $ por persona. salarial SI/NO decide si entra al salario normal.
   *               periodicidad MENSUAL | TRIMESTRAL | ANUAL: el costo se lleva a mes.
   *               valor: monto por defecto para quien no tenga uno propio; aplicaA: TODOS | GERENTES | MUJERES | INDIVIDUAL.
   *   PORCENTAJE  aporte patronal: valor (0,12 = 12 %) × base (SALARIAL = salario normal; REMUNERACION = remuneración total).
   * grupo: REMUNERACION (pago al trabajador), BENEFICIO (costo de la empresa), LEY (aporte), LIQUIDACION.
   */
  function m(clave, col, nombre, grupo, salarial, periodicidad, aplicaA, origen) {
    return { clave: clave, col: col, nombre: nombre, tipo: 'MONTO', grupo: grupo, salarial: salarial, periodicidad: periodicidad,
      valor: 0, base: '', aplicaA: aplicaA || 'INDIVIDUAL', origen: origen || 'Carga manual', nota: '' };
  }
  function pct(clave, col, nombre, valor, base, nota) {
    return { clave: clave, col: col, nombre: nombre, tipo: 'PORCENTAJE', grupo: 'LEY', salarial: '', periodicidad: 'MENSUAL',
      valor: valor, base: base, aplicaA: 'TODOS', origen: 'Configuración', nota: nota || '' };
  }

  var CONCEPTOS = [
    m('salario', '14', 'Salario', 'REMUNERACION', 'SI', 'MENSUAL', 'INDIVIDUAL', 'CAC · EMPLEADOS.salarioMensual (Bs ÷ tasa)'),
    m('cestaticket', '15', 'Cestaticket', 'REMUNERACION', 'NO', 'MENSUAL', 'TODOS', 'CAC · OMEGA_CONFIG.cestaticket'),
    m('bonoEspecial', '16', 'Bono especial en $', 'REMUNERACION', 'NO', 'MENSUAL', 'INDIVIDUAL', 'Cuadro de HC (bono especial en $); si no está, CAC · OMEGA_BENEFICIOS.bono'),
    m('bonificacionEspecialBs', '16b', 'Bonificación especial en Bs', 'REMUNERACION', 'NO', 'MENSUAL', 'INDIVIDUAL', 'Carga manual en Bs (÷ tasa)'),
    m('complementoAlimentacion', '17', 'Complemento alimentación', 'REMUNERACION', 'NO', 'MENSUAL', 'INDIVIDUAL', 'CAC · OMEGA_BENEFICIOS.complemento'),
    m('comisionesBs', '18a', 'Comisiones en Bs', 'REMUNERACION', 'SI', 'MENSUAL', 'INDIVIDUAL', 'CAC · NOMINAS_ESPECIALES de comisiones del mes de referencia (Bs ÷ tasa)'),
    m('comisionesUsd', '18b', 'Comisiones en $', 'REMUNERACION', 'NO', 'MENSUAL', 'INDIVIDUAL', 'CAC · OMEGA_BENEFICIOS.comisiones'),
    m('ayudaVehiculo', '19', 'Ayuda uso de vehículo', 'REMUNERACION', 'NO', 'MENSUAL', 'INDIVIDUAL', 'CAC · OMEGA_BENEFICIOS.vehiculo'),
    m('jornadaEspecial', '20', 'Jornada especial', 'REMUNERACION', 'NO', 'MENSUAL', 'INDIVIDUAL', 'CAC · NOMINAS_ESPECIALES de jornadas del mes de referencia (Bs ÷ tasa)'),
    m('bonificacionTrimestral', '21', 'Bonificación trimestral', 'REMUNERACION', 'NO', 'TRIMESTRAL'),
    m('bonificacionAnual', '53', 'Bonificación anual', 'REMUNERACION', 'SI', 'ANUAL'),
    m('estacionamiento', '—', 'Estacionamiento', 'REMUNERACION', 'NO', 'MENSUAL'),

    m('polizaSaludGerentes', '32', 'Póliza de salud gerentes', 'BENEFICIO', 'NO', 'ANUAL', 'GERENTES', 'Configuración (monto anual por gerente) o carga manual'),
    m('polizaVehiculoGerentes', '33', 'Póliza de vehículo gerentes', 'BENEFICIO', 'NO', 'ANUAL', 'GERENTES', 'Configuración (monto anual por gerente) o carga manual'),
    m('comboAlimentos', '34', 'Combo de alimentos', 'BENEFICIO', 'NO', 'MENSUAL', 'TODOS', 'Configuración o carga manual'),
    m('beca', '35', 'Beca colaborador', 'BENEFICIO', 'NO', 'MENSUAL'),
    m('ayudaEscolar', '36', 'Ayuda escolar', 'BENEFICIO', 'NO', 'MENSUAL'),
    m('utilesEscolares', '37', 'Útiles escolares', 'BENEFICIO', 'NO', 'ANUAL'),
    m('juguetes', '38', 'Juguetes', 'BENEFICIO', 'NO', 'ANUAL'),
    m('bonoAniosServicio', '39', 'Bono años de servicio', 'BENEFICIO', 'NO', 'ANUAL'),
    m('formacion', '40', 'Formación', 'BENEFICIO', 'NO', 'ANUAL', 'TODOS', 'Configuración o carga manual'),
    m('uniformes', '41', 'Uniformes', 'BENEFICIO', 'NO', 'ANUAL', 'TODOS', 'Configuración o carga manual'),
    m('botasSeguridad', '42', 'Botas de seguridad', 'BENEFICIO', 'NO', 'ANUAL'),
    m('examenMedico', '43', 'Examen médico anual', 'BENEFICIO', 'NO', 'ANUAL', 'TODOS', 'Configuración o carga manual'),
    m('fiestaInfantil', '44', 'Fiesta infantil', 'BENEFICIO', 'NO', 'ANUAL'),
    m('diaMadre', '45', 'Día de la Madre', 'BENEFICIO', 'NO', 'ANUAL', 'MUJERES', 'Configuración (monto por trabajadora) o carga manual'),
    m('inicioNavidad', '46', 'Día inicio de la Navidad', 'BENEFICIO', 'NO', 'ANUAL', 'TODOS', 'Configuración o carga manual'),
    m('almuerzoNavideno', '47', 'Almuerzo navideño', 'BENEFICIO', 'NO', 'ANUAL', 'TODOS', 'Configuración o carga manual'),
    m('almuerzoGerencial', '48', 'Almuerzo gerencial', 'BENEFICIO', 'NO', 'ANUAL', 'GERENTES', 'Configuración (monto por gerente) o carga manual'),
    m('polizaSalud', '55', 'Póliza de salud', 'BENEFICIO', 'NO', 'ANUAL', 'TODOS', 'Configuración (monto anual por persona) o carga manual'),

    pct('ivss', '27', 'IVSS', 0.12, 'SALARIAL', 'Porcentaje del manuscrito; verificar tope de salarios mínimos'),
    pct('inces', '28', 'INCES', 0.02, 'SALARIAL'),
    pct('banavih', '29', 'BANAVIH', 0.02, 'SALARIAL'),
    pct('pensiones', '56', 'Ley de Pensiones', 0.09, 'REMUNERACION', 'La ley grava salario y bonificaciones'),
    pct('fona', '57', 'FONA', 0.01, 'REMUNERACION', 'Por ley se calcula sobre la utilidad de la empresa; aquí se reparte por nómina'),
    pct('ciencia', '58', 'Ley de Ciencia (LOCTI)', 0.005, 'REMUNERACION', 'Por ley se calcula sobre los ingresos brutos; aquí se reparte por nómina'),
    pct('deporte', '59', 'Ley del Deporte', 0.01, 'REMUNERACION', 'Por ley se calcula sobre la utilidad de la empresa; aquí se reparte por nómina'),

    m('liquidacion', '51', 'Liquidación', 'LIQUIDACION', 'NO', 'MENSUAL'),
    m('complementoLiquidacion', '52', 'Complemento liquidación', 'LIQUIDACION', 'NO', 'MENSUAL'),
  ];

  /* ---------- Columnas de la base, en el orden del manuscrito ---------- */
  function c(col, clave, nombre, tipo) { return { col: col, clave: clave, nombre: nombre, tipo: tipo }; }
  var COLUMNAS = [
    c('1', 'empresa', 'Empresa', 'DATO'), c('2', 'localidad', 'Localidad', 'DATO'), c('3', 'direccion', 'Dirección', 'DATO'),
    c('4', 'gerencia', 'Gerencia', 'DATO'), c('5', 'codigo', 'Código', 'DATO'), c('6', 'cedula', 'C.I.', 'DATO'),
    c('7', 'nombre', 'Nombre', 'DATO'), c('8', 'cargo', 'Cargo', 'DATO'), c('8b', 'nivel', 'Nivel del cargo', 'DATO'),
    c('9', 'fechaIngreso', 'Fecha de ingreso', 'DATO'), c('10', 'sexo', 'Sexo', 'DATO'), c('11', 'antiguedad', 'Antigüedad (años)', 'CALCULO'),
    c('12', 'fechaNacimiento', 'Fecha de nacimiento', 'DATO'), c('13', 'edad', 'Edad', 'CALCULO'),
  ].concat(
    CONCEPTOS.filter(function (x) { return x.grupo === 'REMUNERACION' && ['bonificacionAnual'].indexOf(x.clave) === -1; })
      .map(function (x) { return c(x.col, x.clave, x.nombre, 'MONTO'); }),
    [
      c('', 'salarioNormal', 'Salario normal (conceptos salariales)', 'CALCULO'),
      c('22', 'alicVacaciones', 'Alícuota vacaciones', 'CALCULO'), c('23', 'alicBonoVacacional', 'Alícuota bono vacacional', 'CALCULO'),
      c('24', 'salarioIntegral', 'Salario integral', 'CALCULO'), c('25', 'alicUtilidades', 'Utilidades (pago en su mes o alícuota)', 'CALCULO'),
      c('26', 'alicPrestaciones', 'Alícuota prestaciones sociales', 'CALCULO'),
      c('27', 'ivss', 'IVSS', 'CALCULO'), c('28', 'inces', 'INCES', 'CALCULO'), c('29', 'banavih', 'BANAVIH', 'CALCULO'),
      c('30', 'remuneracionEmpleado', 'Remuneración total empleado', 'CALCULO'),
      c('31', 'totalEmpresa', 'Remuneración total empresa', 'CALCULO'),
    ],
    CONCEPTOS.filter(function (x) { return x.grupo === 'BENEFICIO' && x.clave !== 'polizaSalud'; })
      .map(function (x) { return c(x.col, x.clave, x.nombre, 'MONTO'); }),
    [
      c('49', 'costoRenuncia', 'Costo renuncia (estimado)', 'CALCULO'), c('50', 'costoDespido', 'Costo despido (estimado)', 'CALCULO'),
      c('51', 'liquidacion', 'Liquidación', 'MONTO'), c('52', 'complementoLiquidacion', 'Complemento liquidación', 'MONTO'),
      c('53', 'bonificacionAnual', 'Bonificación anual', 'MONTO'), c('55', 'polizaSalud', 'Póliza de salud', 'MONTO'),
      c('56', 'pensiones', 'Ley de Pensiones', 'CALCULO'), c('57', 'fona', 'FONA', 'CALCULO'),
      c('58', 'ciencia', 'Ley de Ciencia (LOCTI)', 'CALCULO'), c('59', 'deporte', 'Ley del Deporte', 'CALCULO'),
      c('', 'totalBeneficios', 'Total beneficios', 'CALCULO'), c('', 'totalLeyes', 'Total aportes de ley', 'CALCULO'),
      c('', 'costoMensual', 'Costo total mensual', 'CALCULO'), c('', 'costoAnual', 'Costo total anual', 'CALCULO'),
    ]
  );

  var MESES_POR_PERIODO = { MENSUAL: 1, TRIMESTRAL: 3, ANUAL: 12 };
  var r2 = function (n) { return Calculo.redondear2(n); };
  function num(v) { var n = Number(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; }
  function si(v) { return /^(si|sí|s|true|1|x)$/i.test(String(v == null ? '' : v).trim()); }

  /** Completa una lista de conceptos (por ejemplo, filas de la hoja) con los valores del catálogo. */
  function normalizarConceptos(lista) {
    var porClave = {};
    (lista || []).forEach(function (f) { if (f && f.clave) porClave[String(f.clave).trim()] = f; });
    return CONCEPTOS.map(function (base) {
      var f = porClave[base.clave], x = Object.assign({}, base);
      if (!f) return x;
      if (f.nombre) x.nombre = String(f.nombre);
      if (base.tipo === 'MONTO') {
        if (f.salarial != null && f.salarial !== '') x.salarial = si(f.salarial) ? 'SI' : 'NO';
        if (MESES_POR_PERIODO[String(f.periodicidad || '').toUpperCase()]) x.periodicidad = String(f.periodicidad).toUpperCase();
        if (/^(TODOS|GERENTES|MUJERES|INDIVIDUAL)$/i.test(String(f.aplicaA || ''))) x.aplicaA = String(f.aplicaA).toUpperCase();
      } else if (/^(SALARIAL|REMUNERACION)$/i.test(String(f.base || ''))) x.base = String(f.base).toUpperCase();
      else if (String(f.base || '') !== '' && isFinite(Number(f.base))) x.base = String(Number(f.base)); // monto fijo en $ (p. ej. Pensiones: 9 % de 240)
      if (f.valor !== '' && f.valor != null) x.valor = num(f.valor);
      return x;
    });
  }

  function normalizarParametros(p) {
    var x = Object.assign({}, PARAMETROS);
    Object.keys(p || {}).forEach(function (k) {
      if (!(k in PARAMETROS) || p[k] === '' || p[k] == null) return;
      x[k] = typeof PARAMETROS[k] === 'number' ? num(p[k]) : String(p[k]);
    });
    return x;
  }

  /** Meses completos entre dos fechas {y,m,d}. */
  function mesesEntre(a, b) {
    var meses = (b.y - a.y) * 12 + (b.m - a.m);
    if (b.d < a.d) meses--;
    return Math.max(0, meses);
  }

  function diaSiguiente(f) {
    var d = new Date(Date.UTC(f.y, f.m - 1, f.d + 1));
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
  }

  /* Comisiones: solo son salariales para los canales de la lista (p. ej. TIENDA). Sin canal en la persona, manda CONCEPTOS. */
  var COMISIONES = { comisionesBs: true, comisionesUsd: true };
  function normCanal(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim(); }
  function fueraDeCanal(persona, p) {
    var canal = normCanal(persona.canalComisiones), lista = normCanal(p.canalesComisionSalarial);
    if (!canal || !lista) return false;
    return lista.split(/\s*,\s*/).indexOf(canal) === -1;
  }

  function aplica(concepto, persona, p) {
    if (concepto.aplicaA === 'TODOS') return true;
    if (concepto.aplicaA === 'GERENTES') return String(persona.cargo || '').toLowerCase().indexOf(String(p.palabraGerente).toLowerCase()) !== -1;
    if (concepto.aplicaA === 'MUJERES') return /^f/i.test(String(persona.sexo || ''));
    return false;
  }

  /**
   * Costo de un colaborador.
   * persona: { clave, cedula, nombre, empresa, localidad, direccion, gerencia, codigo, cargo, nivel, fechaIngreso, sexo, fechaNacimiento }
   * montos:  { claveConcepto: monto en $ en la periodicidad del concepto } (lo propio de la persona; si falta, se usa el valor por defecto)
   * Devuelve una fila con todas las COLUMNAS en $ mensuales y un objeto «origen» que dice de dónde salió cada monto.
   */
  function calcularColaborador(persona, montos, conceptos, parametros) {
    var p = normalizarParametros(parametros);
    var cs = conceptos && conceptos.length && conceptos[0].tipo ? conceptos : normalizarConceptos(conceptos);
    montos = montos || {};
    var fila = {}, origen = {};
    ['empresa', 'localidad', 'direccion', 'gerencia', 'codigo', 'cedula', 'nombre', 'cargo', 'nivel', 'fechaIngreso', 'sexo', 'fechaNacimiento']
      .forEach(function (k) { fila[k] = persona[k] == null ? '' : persona[k]; });
    fila.clave = persona.clave || persona.cedula;

    var corte = Calculo.aFecha(p.fechaCorte), ingreso = Calculo.aFecha(persona.fechaIngreso), nac = Calculo.aFecha(persona.fechaNacimiento);
    // Meses completos al cierre de la fecha de corte (igual que DATEDIF(ingreso; corte + 1; "m") en el Excel)
    var corte1 = corte ? diaSiguiente(corte) : null;
    var mesesServicio = corte1 && ingreso ? mesesEntre(ingreso, corte1) : 0;
    var anios = Math.floor(mesesServicio / 12);
    fila.antiguedad = r2(mesesServicio / 12);
    fila.edad = corte && nac ? Math.floor(mesesEntre(nac, corte) / 12) : '';

    var salarioNormal = 0, remuneracion = 0, beneficios = 0;
    cs.forEach(function (k) {
      if (k.tipo !== 'MONTO') return;
      var propio = montos[k.clave], monto;
      if (propio !== undefined && propio !== null && propio !== '') { monto = num(propio); origen[k.clave] = 'propio'; }
      else if (k.valor && aplica(k, persona, p)) { monto = k.valor; origen[k.clave] = 'configuracion'; }
      else { monto = 0; origen[k.clave] = 'sin dato'; }
      var mensual = monto / MESES_POR_PERIODO[k.periodicidad];
      fila[k.clave] = r2(mensual);
      if (k.grupo === 'REMUNERACION') {
        remuneracion += mensual;
        if (k.salarial === 'SI' && !(COMISIONES[k.clave] && fueraDeCanal(persona, p))) salarioNormal += mensual;
      } else if (k.grupo === 'BENEFICIO') {
        beneficios += mensual;
        if (k.salarial === 'SI') salarioNormal += mensual;
      }
    });

    var diasVac = Math.min(p.vacacionesMaximo, p.vacacionesBase + anios);
    var diasBV = Math.min(p.bonoVacacionalMaximo, p.bonoVacacionalBase + anios);
    var adicionalesAnio = anios >= 2 ? Math.min(p.diasAdicionalesMaximo, p.diasAdicionalesPorAnio * (anios - 1)) : 0;
    var diario = salarioNormal / p.diasPorMes;
    var integralDiario = diario + diario * diasBV / 360 + diario * p.diasUtilidades / 360;

    fila.diasVacaciones = diasVac; fila.diasBonoVacacional = diasBV;
    fila.salarioNormal = r2(salarioNormal);
    fila.alicVacaciones = r2(diario * diasVac / 12);
    fila.alicBonoVacacional = r2(diario * diasBV / 12);
    if (p.utilidadesMesPago > 0) {
      // Pago completo en el mes de pago: los días de utilidades, proporcionales a los meses trabajados en el año
      var enero = corte ? { y: corte.y, m: 1, d: 1 } : null;
      var desdeU = ingreso && enero && (ingreso.y > enero.y || (ingreso.y === enero.y && (ingreso.m > 1 || ingreso.d > 1))) ? ingreso : enero;
      var fraccion = desdeU ? Math.min(1, Math.max(0, mesesEntre(desdeU, { y: corte.y + 1, m: 1, d: 1 })) / 12) : 1;
      fila.alicUtilidades = corte && corte.m === p.utilidadesMesPago ? r2(diario * p.diasUtilidades * fraccion) : 0;
    } else {
      fila.alicUtilidades = r2(diario * p.diasUtilidades / 12);
    }
    fila.salarioIntegral = r2(integralDiario * p.diasPorMes);
    fila.alicPrestaciones = r2(integralDiario * (p.diasPrestacionesMes + adicionalesAnio / 12));

    var bases = { SALARIAL: salarioNormal, REMUNERACION: remuneracion }, leyes = 0, parafiscales = 0;
    cs.forEach(function (k) {
      if (k.tipo !== 'PORCENTAJE') return;
      var fija = k.base !== '' && k.base != null && isFinite(Number(k.base));
      var v = (fija ? Number(k.base) : (bases[k.base] || 0)) * k.valor;
      fila[k.clave] = r2(v);
      if (['ivss', 'inces', 'banavih'].indexOf(k.clave) !== -1) parafiscales += v; else leyes += v;
    });

    var alicuotas = fila.alicVacaciones + fila.alicBonoVacacional + fila.alicUtilidades + fila.alicPrestaciones;
    fila.remuneracionEmpleado = r2(remuneracion);
    fila.totalEmpresa = r2(remuneracion + alicuotas + parafiscales);
    fila.totalBeneficios = r2(beneficios);
    fila.totalLeyes = r2(leyes);
    fila.costoMensual = r2(fila.totalEmpresa + beneficios + leyes);
    fila.costoAnual = r2(fila.costoMensual * 12);

    // Liquidación estimada a la fecha de corte (no entra en el costo mensual)
    var aniosLiq = anios + (mesesServicio % 12 > 6 ? 1 : 0);
    var prestaciones = p.diasRetroactivoPorAnio * aniosLiq * integralDiario;
    var inicioAnio = corte ? { y: corte.y, m: 1, d: 1 } : null;
    var desde = ingreso && inicioAnio && (ingreso.y > inicioAnio.y || (ingreso.y === inicioAnio.y && (ingreso.m > 1 || ingreso.d > 1))) ? ingreso : inicioAnio;
    var mesesAniv = mesesServicio % 12, mesesAnio = corte1 && desde ? mesesEntre(desde, corte1) : 0;
    var fraccionadas = (diasVac + diasBV) * mesesAniv / 12 * diario + p.diasUtilidades * Math.max(0, mesesAnio) / 12 * diario;
    fila.costoRenuncia = r2(prestaciones + fraccionadas);
    fila.costoDespido = r2(prestaciones * 2 + fraccionadas);

    fila.origen = origen;
    return fila;
  }

  /* ---------- Desde las hojas del CAC ---------- */

  function mesDe(v) {
    if (v == null || v === '') return '';
    var n = Number(v), d;
    if (isFinite(n) && n > 1e11) d = new Date(n);
    else if (v instanceof Date) d = v;
    else {
      var f = Calculo.aFecha(v);
      if (f) return f.y + '-' + ('0' + f.m).slice(-2);
      var r = /^\w{3} (\w{3}) \d{2} (\d{4})/.exec(String(v));   // «Wed Dec 02 2026 00:00:00 GMT-0400»
      var i = r ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(r[1]) : -1;
      return i === -1 ? '' : r[2] + '-' + ('0' + (i + 1)).slice(-2);
    }
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2);
  }

  /** Clasifica una nómina especial por su concepto. */
  function tipoNominaEspecial(concepto) {
    var t = String(concepto || '').toLowerCase();
    if (t.indexOf('comisi') !== -1) return 'comisionesBs';
    if (t.indexOf('jornada') !== -1) return 'jornadaEspecial';
    return '';
  }

  /**
   * Arma la base a partir de las hojas del CAC.
   * d: { empleados, beneficios (OMEGA_BENEFICIOS), omegaConfig {cestaticket}, nominasEspeciales, datos (COSTO_DATOS: {clave, campo, valor}),
   *      razonSocial {PCA: '...'} }
   * Solo activos que están en nómina. Devuelve { filas, faltantes, parametros, conceptos }.
   */
  function armarBase(d, conceptos, parametros) {
    var p = normalizarParametros(parametros), cs = normalizarConceptos(conceptos);
    var tasa = p.tasa > 0 ? p.tasa : 0;

    var benef = {}; (d.beneficios || []).forEach(function (b) { benef[String(b.clave)] = b; });
    var variable = {};
    (d.nominasEspeciales || []).forEach(function (n) {
      var tipo = tipoNominaEspecial(n.concepto);
      if (!tipo || /CANCELADA|RECHAZADA/i.test(String(n.estado || ''))) return;
      if (p.mesReferencia && mesDe(n.fechaPago || n.solicitada) !== p.mesReferencia) return;
      var items = n.items; if (typeof items === 'string') { try { items = JSON.parse(items); } catch (e) { items = []; } }
      var enBs = !/\$|usd/i.test(String(n.moneda || 'Bs'));
      (items || []).forEach(function (it) {
        var k = String(it.clave || ''), v = num(it.monto);
        if (enBs) v = tasa ? v / tasa : 0;
        variable[k] = variable[k] || {};
        variable[k][tipo] = (variable[k][tipo] || 0) + v;
      });
    });
    var manual = {};
    // COSTO_DATOS: una fila por persona con una columna por campo (o filas {clave, campo, valor}); las celdas vacías no cuentan
    (d.datos || []).forEach(function (x) {
      var k = String(x.clave || '').trim(); if (!k) return;
      var dest = manual[k] = manual[k] || {};
      if (x.campo) { dest[String(x.campo).trim()] = x.valor; return; }
      Object.keys(x).forEach(function (campo) {
        if (campo === 'clave' || campo === 'nombre' || x[campo] === '' || x[campo] == null) return;
        dest[campo] = x[campo];
      });
    });
    var cesta = d.omegaConfig && d.omegaConfig.cestaticket != null ? num(d.omegaConfig.cestaticket) : null;

    var filas = [];
    (d.empleados || []).forEach(function (e) {
      if (String(e.estado) !== 'Activo' || String(e.fueraNomina) === 'true') return;
      var clave = String(e.cedulaLetra || 'V') + String(e.cedulaNumero), b = benef[clave] || {}, v = variable[clave] || {}, man = manual[clave] || {};
      var persona = {
        clave: clave, cedula: clave, nombre: e.nombre, empresa: (d.razonSocial || {})[e.empresaDetalle] || e.empresaDetalle || '',
        localidad: e.organizacion || '', gerencia: e.departamento || '', direccion: man.direccion || '', codigo: man.codigo || '',
        cargo: e.puesto || '', nivel: man.nivel || '', fechaIngreso: e.fechaIngreso, sexo: e.genero || '', fechaNacimiento: e.fechaNacimiento,
      };
      var montos = {};
      if (e.salarioMensual !== '' && e.salarioMensual != null && tasa) montos.salario = num(e.salarioMensual) / tasa;
      if (cesta != null) montos.cestaticket = cesta;
      if (benef[clave]) {
        montos.complementoAlimentacion = num(b.complemento); montos.ayudaVehiculo = num(b.vehiculo);
        montos.bonoEspecial = num(b.bono); montos.comisionesUsd = num(b.comisiones);
      }
      if (v.comisionesBs) montos.comisionesBs = v.comisionesBs;
      if (v.jornadaEspecial) montos.jornadaEspecial = v.jornadaEspecial;
      Object.keys(man).forEach(function (campo) {
        if (cs.some(function (k) { return k.clave === campo; })) montos[campo] = man[campo];
      });
      filas.push(calcularColaborador(persona, montos, cs, p));
    });

    var faltantes = cs.filter(function (k) { return k.tipo === 'MONTO'; }).map(function (k) {
      var con = filas.filter(function (f) { return f.origen[k.clave] !== 'sin dato' && f[k.clave] !== 0; }).length;
      return { clave: k.clave, col: k.col, nombre: k.nombre, conDato: con, sinDato: filas.length - con, origen: k.origen };
    });
    return { filas: filas, faltantes: faltantes, parametros: p, conceptos: cs };
  }

  /** Columnas de la hoja COSTO_DATOS: datos de la ficha que el CAC no tiene y conceptos que se cargan a mano. */
  var CAMPOS_MANUALES = ['direccion', 'codigo', 'nivel'].concat(
    CONCEPTOS.filter(function (k) { return k.tipo === 'MONTO' && k.origen.indexOf('CAC') !== 0; }).map(function (k) { return k.clave; }));

  var api = {
    CAMPOS_MANUALES: CAMPOS_MANUALES,
    PARAMETROS: PARAMETROS, DESCRIPCION_PARAMETROS: DESCRIPCION_PARAMETROS, CONCEPTOS: CONCEPTOS, COLUMNAS: COLUMNAS,
    normalizarConceptos: normalizarConceptos, normalizarParametros: normalizarParametros,
    calcularColaborador: calcularColaborador, armarBase: armarBase, tipoNominaEspecial: tipoNominaEspecial, mesDe: mesDe,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.Costo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
