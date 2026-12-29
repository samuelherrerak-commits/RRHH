const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core/costo.js');

const P = { fechaCorte: '2026-12-14', tasa: 100 };
const persona = { clave: 'V1', cedula: 'V1', nombre: 'Ana', cargo: 'Analista', sexo: 'Femenino', fechaIngreso: '14/12/2022', fechaNacimiento: '01/01/1990' };

test('antigüedad, edad y días de vacaciones y bono vacacional (15 + 1 por año, tope 30)', () => {
  const f = C.calcularColaborador(persona, { salario: 300 }, null, P);
  assert.equal(f.antiguedad, 4);
  assert.equal(f.edad, 36);
  assert.equal(f.diasVacaciones, 19);
  assert.equal(f.diasBonoVacacional, 19);
  const viejo = C.calcularColaborador({ ...persona, fechaIngreso: '01/01/1990' }, { salario: 300 }, null, P);
  assert.equal(viejo.diasVacaciones, 30);
});

test('solo los conceptos marcados SI entran al salario normal y a las alícuotas', () => {
  const montos = { salario: 300, complementoAlimentacion: 200, cestaticket: 40 };
  const f = C.calcularColaborador(persona, montos, null, P);
  assert.equal(f.salarioNormal, 300);
  assert.equal(f.remuneracionEmpleado, 540);
  assert.equal(f.alicUtilidades, 100);                 // 10 $/día × 120 / 12
  assert.equal(f.alicVacaciones, 15.83);               // 10 × 19 / 12
  assert.equal(f.ivss, 36);                            // 12 % de 300
  assert.equal(f.pensiones, 48.6);                     // 9 % de 540

  const conceptos = [{ clave: 'complementoAlimentacion', salarial: 'Sí' }];
  const g = C.calcularColaborador(persona, montos, conceptos, P);
  assert.equal(g.salarioNormal, 500);
  assert.equal(g.alicUtilidades, 166.67);
  assert.equal(g.ivss, 60);
});

test('salario integral, prestaciones y totales', () => {
  const f = C.calcularColaborador(persona, { salario: 360 }, null, P);
  // diario 12; integral = 12 + 12×19/360 + 12×120/360 = 16.6333
  assert.equal(f.salarioIntegral, 499);
  // 5 días al mes + 2×(4−1)=6 adicionales al año → 5.5 días/mes
  assert.equal(f.alicPrestaciones, 91.48);
  const alic = f.alicVacaciones + f.alicBonoVacacional + f.alicUtilidades + f.alicPrestaciones;
  assert.ok(Math.abs(f.totalEmpresa - (360 + alic + f.ivss + f.inces + f.banavih)) < 0.02);
  assert.ok(Math.abs(f.costoMensual - (f.totalEmpresa + f.totalBeneficios + f.totalLeyes)) < 0.02);
  assert.equal(f.costoAnual, Math.round(f.costoMensual * 1200) / 100);
});

test('periodicidad: anual y trimestral se llevan a mes', () => {
  const f = C.calcularColaborador(persona, { bonificacionTrimestral: 300, uniformes: 120 }, null, P);
  assert.equal(f.bonificacionTrimestral, 100);
  assert.equal(f.uniformes, 10);
  assert.equal(f.totalBeneficios, 10);
});

test('valor por defecto según a quién aplica (todos, gerentes, mujeres)', () => {
  const cs = [{ clave: 'polizaSaludGerentes', valor: 1200 }, { clave: 'diaMadre', valor: 24 }, { clave: 'examenMedico', valor: 60 }];
  const ana = C.calcularColaborador(persona, {}, cs, P);
  assert.equal(ana.polizaSaludGerentes, 0);
  assert.equal(ana.diaMadre, 2);
  assert.equal(ana.examenMedico, 5);
  const gerente = C.calcularColaborador({ ...persona, sexo: 'Masculino', cargo: 'Gerente Comercial' }, { examenMedico: 0 }, cs, P);
  assert.equal(gerente.polizaSaludGerentes, 100);
  assert.equal(gerente.diaMadre, 0);
  assert.equal(gerente.examenMedico, 0);              // lo propio manda sobre el valor por defecto
  assert.equal(gerente.origen.examenMedico, 'propio');
});

test('liquidación estimada: despido suma la indemnización igual a las prestaciones', () => {
  const f = C.calcularColaborador(persona, { salario: 360 }, null, P);
  assert.ok(f.costoRenuncia > 0);
  const prest = 30 * 4 * (12 + 12 * 19 / 360 + 12 * 120 / 360);
  assert.ok(Math.abs(f.costoDespido - f.costoRenuncia - prest) < 0.02);
});

test('armarBase toma los datos del CAC y convierte Bs a $ con la tasa', () => {
  const d = {
    empleados: [
      { cedulaLetra: 'V', cedulaNumero: '1', nombre: 'Ana', estado: 'Activo', fueraNomina: 'false', empresaDetalle: 'PCA', organizacion: 'SUCURSAL X',
        departamento: 'Ventas', puesto: 'Asesor', fechaIngreso: '14/12/2022', genero: 'Femenino', fechaNacimiento: '01/01/1990', salarioMensual: 9500 },
      { cedulaLetra: 'V', cedulaNumero: '2', nombre: 'Ido', estado: 'Inactivo', empresaDetalle: 'PCA', salarioMensual: 9500 },
    ],
    beneficios: [{ clave: 'V1', complemento: '300', vehiculo: '0', bono: '0', comisiones: '50' }],
    omegaConfig: { cestaticket: 40 },
    nominasEspeciales: [
      { concepto: 'Pago de Comisiones en Bs.', moneda: 'Bs.', estado: 'REGISTRADA', solicitada: Date.UTC(2026, 10, 15), items: JSON.stringify([{ clave: 'V1', monto: 5000 }]) },
      { concepto: 'Comisiones', moneda: 'Bs.', estado: 'CANCELADA', solicitada: Date.UTC(2026, 10, 15), items: [{ clave: 'V1', monto: 99999 }] },
      { concepto: 'Jornadas Especiales', moneda: 'Bs.', estado: 'REGISTRADA', solicitada: Date.UTC(2026, 9, 15), items: [{ clave: 'V1', monto: 99999 }] },
    ],
    datos: [{ clave: 'V1', campo: 'direccion', valor: 'Comercial' }, { clave: 'V1', campo: 'uniformes', valor: 60 }],
    razonSocial: { PCA: 'PROSEIN' },
  };
  const r = C.armarBase(d, null, { ...P, mesReferencia: '2026-11' });
  assert.equal(r.filas.length, 1);
  const f = r.filas[0];
  assert.equal(f.empresa, 'PROSEIN');
  assert.equal(f.direccion, 'Comercial');
  assert.equal(f.salario, 95);
  assert.equal(f.comisionesBs, 50);
  assert.equal(f.jornadaEspecial, 0);
  assert.equal(f.cestaticket, 40);
  assert.equal(f.complementoAlimentacion, 300);
  assert.equal(f.uniformes, 5);
  assert.equal(f.salarioNormal, 145);
  const falt = r.faltantes.find((x) => x.clave === 'beca');
  assert.equal(falt.sinDato, 1);
});

test('las columnas no repiten clave y cubren el manuscrito sin CAJA', () => {
  const claves = C.COLUMNAS.map((x) => x.clave);
  assert.equal(new Set(claves).size, claves.length);
  assert.ok(!claves.includes('caja'));
  for (const n of ['1', '14', '24', '31', '34', '48', '49', '53', '57', '59']) assert.ok(C.COLUMNAS.some((x) => x.col === n), 'falta la columna ' + n);
});

test('COSTO_DATOS con una columna por campo: las celdas vacías no pisan nada', () => {
  const d = {
    empleados: [{ cedulaLetra: 'V', cedulaNumero: '1', nombre: 'Ana', estado: 'Activo', puesto: 'Gerente Comercial', fechaIngreso: '14/12/2022', salarioMensual: 0 }],
    datos: [{ clave: 'V1', nombre: 'Ana', nivel: 'N3', codigo: '', polizaSaludGerentes: 2400, uniformes: '' }],
  };
  const f = C.armarBase(d, [{ clave: 'uniformes', valor: 120 }], P).filas[0];
  assert.equal(f.nivel, 'N3');
  assert.equal(f.polizaSaludGerentes, 200);
  assert.equal(f.uniformes, 10);
  assert.ok(C.CAMPOS_MANUALES.includes('beca') && !C.CAMPOS_MANUALES.includes('salario'));
});

test('mes de una nómina especial con fecha de pago escrita como Date de Apps Script', () => {
  assert.equal(C.mesDe('Wed Dec 02 2026 00:00:00 GMT-0400 (hora de Venezuela)'), '2026-12');
  assert.equal(C.mesDe('2026-12-09'), '2026-12');
  assert.equal(C.tipoNominaEspecial('Pago de jornada Especial Almacen Boleita'), 'jornadaEspecial');
});

test('utilidades: completas en el mes de pago, proporcionales si entró en el año', () => {
  const base = { ...P, utilidadesMesPago: 11 };
  const nov = C.calcularColaborador(persona, {}, null, { ...base, fechaCorte: '2027-11-30' });
  const oct = C.calcularColaborador(persona, {}, null, { ...base, fechaCorte: '2027-10-31' });
  const alic = C.calcularColaborador(persona, {}, null, { ...P, fechaCorte: '2027-11-30' });
  assert.equal(oct.alicUtilidades, 0);
  assert.ok(Math.abs(nov.alicUtilidades - alic.alicUtilidades * 12) < 0.05);
  assert.equal(nov.salarioIntegral, alic.salarioIntegral);
  const nuevo = C.calcularColaborador({ ...persona, fechaIngreso: '2027-07-01' }, {}, null, { ...base, fechaCorte: '2027-11-30' });
  assert.ok(Math.abs(nuevo.alicUtilidades - alic.alicUtilidades * 6) < 0.05);
});

test('aporte con base fija en $ (Pensiones: 9 % de 240)', () => {
  const cs = C.normalizarConceptos([{ clave: 'pensiones', valor: 0.09, base: '240' }]);
  const f = C.calcularColaborador(persona, { salario: 1000 }, cs, P);
  assert.equal(f.pensiones, 21.6);
});

test('libro desde la base (cl.libro) → misma forma que el Excel', () => {
  const Libro = require('../costo/libro.js');
  const bd = {
    libro: { anio: 2027, tipo: 'presupuesto', nombre: 'Presupuesto 2027' },
    parametros: { diasMes: '30', combo: '20', modoUtilidades: 'MES DE PAGO' },
    conceptos: [{ clave: 'salario', salarial: true, porcentaje: null, base: null }, { clave: 'pensiones', salarial: null, porcentaje: 0.09, base: '240' }],
    hijos: [{ cedula: 'V1', utiles: true, juguete: false }],
    globales: [{ clave: 'formacion', nombre: 'Formación', empresa: 'GRUPO', nota: null, montos: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }],
    meses: [{ numero: 1, corte: '2027-01-31', tasa: 950, entradas: [{ persona: { cedula: 'V1', codigo: 'GP-0001', nombre: 'UNO', sexo: 'F', empresa: 'Prosein', fechaIngreso: '2020-01-01', fechaNacimiento: null }, montos: { salarioBs: 9500 } }] }],
  };
  const info = Libro.desdeTablas(bd);
  assert.equal(info.meses.length, 1);
  assert.equal(info.meses[0].nombre, 'Enero');
  assert.equal(info.meses[0].anio, 2027);
  const e = info.meses[0].entradas[0];
  assert.equal(e.persona.sexo, 'Femenino');
  assert.equal(e.persona.fechaNacimiento, '');
  assert.equal(e.montos.salarioBs, 9500);
  assert.equal(e.montos.cestaticket, 0);
  assert.deepEqual(info.aportes.pensiones, { valor: 0.09, base: '240' });
  assert.equal(info.salariales.salario, 'SI');
  assert.equal(info.hijos.V1.utiles, 1);
  assert.equal(info.globales[0].montos[11], 12);
  const filas = Libro.calcularMes(info, info.meses[0]);
  assert.equal(filas[0].salario, 10);
  assert.equal(filas[0].pensiones, 21.6);
});

test('comisiones: solo son salariales las del canal tienda, y las de $ nunca', () => {
  const montos = { salario: 300, comisionesBs: 200, comisionesUsd: 500 };
  const tienda = C.calcularColaborador({ ...persona, canalComisiones: 'Tienda' }, montos, null, P);
  assert.equal(tienda.salarioNormal, 500);             // salario + comisiones en Bs
  const corp = C.calcularColaborador({ ...persona, canalComisiones: 'CORPORATIVO' }, montos, null, P);
  assert.equal(corp.salarioNormal, 300);               // sus comisiones no tienen impacto salarial
  assert.equal(corp.remuneracionEmpleado, 1000);       // pero sí se pagan
  const sinCanal = C.calcularColaborador(persona, montos, null, P);
  assert.equal(sinCanal.salarioNormal, 500);           // sin canal manda CONCEPTOS
  const dos = C.calcularColaborador({ ...persona, canalComisiones: 'DISTRIBUIDORES' }, montos, null, { ...P, canalesComisionSalarial: 'TIENDA, DISTRIBUIDORES' });
  assert.equal(dos.salarioNormal, 500);
});
