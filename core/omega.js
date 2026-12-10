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
        var nom = col.nombre != null ? String(row[col.nombre] || '').trim() : '';
        if (ced.length < 5) { if (!nom || !/[a-z]{2,}\s+[a-z]{2,}/i.test(nom)) continue; ced = ''; }   // sin cédula: se busca por nombre al cargar
        var o = { cedula: ced, nombre: nom };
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
