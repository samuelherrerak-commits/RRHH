// Reportes a la medida: datos de varios módulos por colaborador y plantillas guardadas.
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../core/servicio.js');
const { crearRepo, crearCtx } = require('./memoria.js');

function escenario() {
  const repo = crearRepo([
    { cedula: 'V123456789', nombre: 'Ana Prosein', organizacion: 'PROSEIN CENTRAL', departamento: 'Ventas', fechaInicio: '01/01/2020', puesto: 'Asesor Comercial', salarioMensual: 500 },
    { cedula: 'V234567891', nombre: 'Beto Austral', organizacion: 'AUSTRAL IMPORT DE VENEZUELA C.A', fechaInicio: '01/01/2021' },
    { cedula: 'V345678901', nombre: 'Ya Egresado', organizacion: 'PROSEIN CENTRAL', fechaInicio: '01/02/2024', estado: 'Inactive' },
  ]);
  const ctx = crearCtx(Date.UTC(2026, 11, 7, 15));
  repo.st.usuarios['30580323'] = { sal: 'x', hash: ctx.hash('yo', 'x'), rol: 'RRHH', nombre: 'Samuel Herrera' };
  return { repo, ctx, rrhh: S.iniciarSesionAdmin(repo, ctx, '30580323', 'yo').data.token, entrar: (c) => S.iniciarSesion(repo, ctx, c).data.token };
}

test('una fila por colaborador activo con datos de varios módulos', () => {
  const { repo, ctx, rrhh, entrar } = escenario();
  const ana = entrar('12345678');
  S.guardarMiPerfil && repo.guardarPerfil && repo.guardarPerfil({ clave: 'V12345678', datos: { contacto: { telefono: '0414-1234567' }, familia: [{ nombre: 'Luis', parentesco: 'Hijo(a)', fechaNacimiento: '2015-03-02' }] }, confirmadas: {}, actualizado: ctx.ahora(), por: 'V12345678' });
  S.emitirConstancia(repo, ctx, ana);
  const r = S.datosReporte(repo, ctx, rrhh);
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.data.filas.map((f) => f.nombre), ['Ana Prosein', 'Beto Austral'], 'sin los inactivos');
  const a = r.data.filas[0];
  assert.equal(a.cedula, 'V-12345678');
  assert.equal(a.fechaIngreso, '01/01/2020');
  assert.equal(a.antiguedad, 6);
  assert.equal(a.departamento, 'Ventas');
  assert.equal(a.constancias, 1);
  assert.ok(a.vacTotal > 0, 'días pendientes calculados');
  assert.ok(r.data.columnas.some((c) => c.id.startsWith('vac:')), 'una columna por período con días pendientes');
  if (repo.guardarPerfil) { assert.equal(a['perfil:contacto.telefono'], '0414-1234567'); assert.equal(a['fam:hijos'], 1); }
  const ids = new Set(r.data.columnas.map((c) => c.id));
  for (const f of r.data.filas) for (const k of Object.keys(f)) assert.ok(ids.has(k), 'columna sin describir: ' + k);
  assert.equal(S.datosReporte(repo, ctx, rrhh, { inactivos: true }).data.filas.length, 3);
  assert.equal(S.datosReporte(repo, ctx, ana).code, 'SESION', 'un colaborador no puede verlo');
});

test('plantillas: guardar, reemplazar por nombre, listar y eliminar', () => {
  const { repo, ctx, rrhh } = escenario();
  assert.equal(S.guardarPlantillaReporte(repo, ctx, rrhh, { nombre: 'x', columnas: ['nombre'] }).code, 'VALIDACION');
  assert.equal(S.guardarPlantillaReporte(repo, ctx, rrhh, { nombre: 'Tallas', columnas: [] }).code, 'VALIDACION');
  const a = S.guardarPlantillaReporte(repo, ctx, rrhh, { nombre: 'Tallas', columnas: ['nombre', 'perfil:personales.camisa', '<script>'], filtros: { empresa: 'PCA' } }).data;
  assert.deepEqual(a.columnas, ['nombre', 'perfil:personales.camisa']);
  const b = S.guardarPlantillaReporte(repo, ctx, rrhh, { nombre: 'tallas', columnas: ['nombre'] }).data;
  assert.equal(b.id, a.id, 'el mismo nombre reemplaza la plantilla');
  S.guardarPlantillaReporte(repo, ctx, rrhh, { nombre: 'Antigüedad', columnas: ['nombre', 'antiguedad'] });
  assert.deepEqual(S.listarPlantillasReporte(repo, ctx, rrhh).data.map((x) => x.nombre), ['Antigüedad', 'tallas']);
  assert.equal(S.eliminarPlantillaReporte(repo, ctx, rrhh, a.id).ok, true);
  assert.deepEqual(S.listarPlantillasReporte(repo, ctx, rrhh).data.map((x) => x.nombre), ['Antigüedad']);
});
