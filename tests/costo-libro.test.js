const test = require('node:test');
const assert = require('node:assert/strict');
const Libro = require('../costo/libro.js');

const CAB = ['Código', 'C.I.', 'Nombre', 'Empresa', 'Localidad', 'Dirección', 'Gerencia', 'Cargo', 'Nivel del cargo', 'Fecha de ingreso', 'Sexo',
  'Meses de servicio', 'Fecha de nacimiento', 'Salario (Bs)', 'Salario', 'Cestaticket', 'Complemento alimentación', 'Comisiones (Bs)', 'Beca colaborador', 'COSTO TOTAL DEL MES'];
function hojaMes(corte, filas) {
  return [['COSTO LABORAL'], ['Fecha de corte', '', corte], ['Tasa Bs/$', '', 100], [], [], [], CAB].concat(filas);
}
function libroDePrueba() {
  const ana = ['GP-0001', 'V1', 'ANA', 'Prosein', 'Caracas', '', 'Ventas', 'Vendedora', '', '2020-03-15', 'Femenino', 999, '1990-01-01', 10000, 999, 40, 200, 5000, 0, 999];
  const luis = ['GP-0002', 'V2', 'LUIS', 'Austral', 'Valencia', '', 'Logística', 'Chofer', '', '2026-12-01', 'Masculino', 999, '', 5000, 999, 40, 100, 0, 100, 999];
  return {
    nombresHojas: ['LEEME', 'ENERO', 'FEBRERO', 'PARAMETROS', 'CONCEPTOS', 'HIJOS'],
    hojas: { HIJOS: [{ 'C.I. trabajador': 'V1', 'Útiles (SI/NO)': 'SI', 'Juguete (SI/NO)': 'SI' }, { 'C.I. trabajador': 'V1', 'Útiles (SI/NO)': 'SI', 'Juguete (SI/NO)': 'NO' }] },
    crudas: {
      ENERO: hojaMes('2027-01-31', [ana, luis]),
      FEBRERO: hojaMes('2027-02-28', [ana]),
      PARAMETROS: [['Parámetro'], ['diasMes', 30], ['diasUtilidades', 120], ['combo', 20], ['precioUtiles', 35], ['precioJuguete', 50], ['modoAnuales', 'MES DE PAGO'], ['mesUtiles', 6], ['mesJuguetes', 1],
        ['ivss', 'IVSS', 0.12, 'SALARIAL'], ['pensiones', 'Ley de Pensiones', 0.09, 'REMUNERACION']],
      CONCEPTOS: [['Clave', 'Concepto', 'Salarial'], ['salario', 'Salario', 'SI'], ['comisionesBs', 'Comisiones en Bs', 'SI'], ['complementoAlimentacion', 'Complemento', 'NO']],
    },
  };
}

test('lee los meses del libro, los parámetros y los hijos', () => {
  const info = Libro.leerLibro(libroDePrueba());
  assert.deepEqual(info.meses.map((m) => [m.nombre, m.corte, m.tasa, m.entradas.length]), [['Enero', '2027-01-31', 100, 2], ['Febrero', '2027-02-28', 100, 1]]);
  assert.equal(info.parametros.diasUtilidades, 120);
  assert.equal(info.libro.mesJuguetes, 1);
  assert.deepEqual(info.aportes.pensiones, { valor: 0.09, base: 'REMUNERACION' });
  assert.equal(info.salariales.complementoAlimentacion, 'NO');
  assert.deepEqual(info.hijos.V1, { utiles: 2, juguetes: 1, total: 2 });
  assert.equal(info.meses[0].entradas[0].montos.salarioBs, 10000);
});

test('recalcula el mes: Bs a $, combo, juguetes en su mes y aportes del libro', () => {
  const info = Libro.leerLibro(libroDePrueba());
  const [ana, luis] = Libro.calcularMes(info, info.meses[0]);
  assert.equal(ana.salario, 100);            // 10.000 Bs / 100
  assert.equal(ana.comisionesBs, 50);
  assert.equal(ana.salarioNormal, 150);       // salario + comisiones (complemento no es salarial)
  assert.equal(ana.comboAlimentos, 20);
  assert.equal(ana.juguetes, 50);             // un hijo con juguete, pagado en enero
  assert.equal(ana.utilesEscolares, 0);       // útiles en junio
  assert.equal(ana.ivss, 18);                 // 12 % de 150
  assert.equal(ana.pensiones, Math.round(0.09 * (100 + 40 + 200 + 50) * 100) / 100);
  assert.equal(ana.antiguedad, 6.83);         // 82 meses al 31/01/2027
  assert.equal(luis.beca, 100);
  assert.equal(luis.edad, '');
});

test('simula aumento, cambio de salarial, salidas e ingresos', () => {
  const info = Libro.leerLibro(libroDePrueba());
  const mes = info.meses[0];
  const base = Libro.calcularMes(info, mes);
  const r = Libro.simular(info, mes, {
    aumento: { pct: 10, sobre: 'salario' }, alcance: ['V1'], salariales: { complementoAlimentacion: 'SI' },
    egresos: { claves: ['V2'], tipo: 'despido' }, ingresos: [{ cantidad: 2, salarioBs: 5000, complemento: 50 }],
  });
  assert.equal(r.escenario.length, 3);
  const ana = r.escenario.find((f) => f.clave === 'V1');
  assert.equal(ana.salario, 110);
  assert.equal(ana.salarioNormal, 110 + 50 + 200);
  assert.ok(ana.costoMensual > base[0].costoMensual);
  assert.equal(r.egresados.length, 1);
  assert.equal(r.costoUnico, base[1].costoDespido);
  const nuevos = r.escenario.filter((f) => f.simulado);
  assert.equal(nuevos.length, 2);
  assert.equal(nuevos[0].salario, 50);
  assert.equal(nuevos[0].antiguedad, 0);
  // sin escenario, base y escenario son lo mismo
  const sin = Libro.simular(info, mes, null);
  assert.equal(sin.escenario, sin.base);
  assert.equal(sin.costoUnico, 0);
});

test('la tasa del escenario cambia solo lo que se paga en Bs', () => {
  const info = Libro.leerLibro(libroDePrueba());
  const r = Libro.simular(info, info.meses[0], { tasa: 200 });
  const ana = r.escenario[0];
  assert.equal(ana.salario, 50);
  assert.equal(ana.complementoAlimentacion, 200);
});
