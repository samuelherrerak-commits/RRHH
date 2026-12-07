/* ==========================================================
   API de RRHH (Google Apps Script). Recibe POST de texto plano
   con JSON { action, ... } y responde JSON { ok, data | code, message }.
   Toda la lógica está en core/servicio.js; aquí solo se leen
   y escriben las hojas.
   ========================================================== */

// Cambia este número cuando publiques una versión nueva; así se comprueba desde el navegador cuál está activa.
var VERSION = '2026-12-07.1';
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
