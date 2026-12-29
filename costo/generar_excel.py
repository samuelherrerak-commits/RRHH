"""Genera el libro de costo laboral con una hoja por mes, con fórmulas.

Uso:
  python3 -I costo/generar_excel.py --cac cac.json --hijos NINOS.xlsx --ayuda AE1.xlsx AE2.xlsx \
      --anio 2027 --mes 1 --tasa 950 --variables 2026-11 --salida Costo_Laboral_2027.xlsx

cac.json: hojas del Excel del CAC ya leídas (EMPLEADOS, OMEGA_BENEFICIOS, OMEGA_CONFIG, NOMINAS_ESPECIALES).
Los datos de entrada quedan como valores; edad, antigüedad, alícuotas, aportes, liquidación y totales son fórmulas.
"""
import argparse, calendar, datetime, difflib, json, re, sys, unicodedata
from openpyxl import Workbook, load_workbook
from openpyxl.comments import Comment
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.datavalidation import DataValidation

MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE']
CARACAS = datetime.timezone(datetime.timedelta(hours=-4))

# ---------------------------------------------------------------- parámetros
PARAMETROS = [
    ('diasMes', 30, 'Días del mes comercial'),
    ('diasUtilidades', 120, 'Días de utilidades por año'),
    ('vacBase', 15, 'Días de vacaciones al cumplir el primer año (hábiles)'),
    ('vacMax', 30, 'Tope de días de vacaciones'),
    ('bvBase', 15, 'Días de bono vacacional al cumplir el primer año'),
    ('bvMax', 30, 'Tope de días de bono vacacional'),
    ('prestMes', 5, 'Días de garantía de prestaciones por mes (15 por trimestre)'),
    ('adicAnio', 2, 'Días adicionales de prestaciones por año, desde el segundo año'),
    ('adicMax', 30, 'Tope de días adicionales por año'),
    ('retroAnio', 30, 'Días por año para el retroactivo de la liquidación'),
    ('combo', 20, 'Combo de alimentos: $ por persona al mes'),
    ('precioUtiles', 35, 'Útiles escolares: $ por hijo al año'),
    ('precioJuguete', 50, 'Juguetes: $ por hijo al año'),
    ('modoAnuales', 'MES DE PAGO', 'Útiles y juguetes: MES DE PAGO (completo en el mes de compra) o PRORRATEO (÷12 cada mes)'),
    ('mesUtiles', 6, 'Mes en que se compran los útiles (junio)'),
    ('mesJuguetes', 11, 'Mes en que se compran los juguetes (noviembre)'),
    ('modoUtilidades', 'MES DE PAGO', 'Utilidades: MES DE PAGO (los 120 días completos en el mes de pago) o ALÍCUOTA (120 ÷ 12 cada mes)'),
    ('mesUtilidades', 11, 'Mes en que se pagan las utilidades (noviembre)'),
    ('mesesBonoAnual', 2, 'Bonificación anual: meses de salario (para todo el personal)'),
    ('mesBonoAnual', 12, 'Mes en que se paga la bonificación anual (diciembre)'),
    ('canalesComisionSalarial', 'TIENDA', 'Canales cuyas comisiones en Bs tienen impacto salarial (separados por coma). Las comisiones en $ nunca lo tienen'),
]
APORTES = [  # clave, nombre, porcentaje, base, nota
    ('ivss', 'IVSS', 0.12, 'SALARIAL', 'Porcentaje del manuscrito'),
    ('inces', 'INCES', 0.02, 'SALARIAL', ''),
    ('banavih', 'BANAVIH', 0.02, 'SALARIAL', ''),
    ('pensiones', 'Ley de Pensiones', 0.09, 240, '9 % sobre un monto fijo de $240 por persona (base en $)'),
    ('fona', 'FONA', 0.01, 'REMUNERACION', 'Por ley es sobre la utilidad de la empresa; aquí se reparte por nómina'),
    ('ciencia', 'Ley de Ciencia (LOCTI)', 0.005, 'REMUNERACION', 'Por ley es sobre los ingresos brutos; aquí se reparte por nómina'),
    ('deporte', 'Ley del Deporte', 0.01, 'REMUNERACION', 'Por ley es sobre la utilidad de la empresa; aquí se reparte por nómina'),
]
# conceptos de pago: clave, nombre, salarial por defecto
CONCEPTOS = [
    ('salario', 'Salario', 'SI'), ('cestaticket', 'Cestaticket', 'NO'), ('bonoEspecial', 'Bono especial en $', 'NO'),
    ('bonificacionEspecialBs', 'Bonificación especial en Bs', 'NO'),
    ('complementoAlimentacion', 'Complemento alimentación', 'NO'), ('comisionesBs', 'Comisiones en Bs', 'SI'),
    ('comisionesUsd', 'Comisiones en $', 'NO'), ('ayudaVehiculo', 'Ayuda uso de vehículo', 'NO'),
    ('jornadaEspecial', 'Jornada especial', 'NO'), ('bonificacionTrimestral', 'Bonificación trimestral', 'NO'),
    ('bonificacionAnual', 'Bonificación anual', 'SI'), ('estacionamiento', 'Estacionamiento', 'NO'),
]

# ---------------------------------------------------------------- columnas de la hoja del mes
# (clave, col. del manuscrito, encabezado, tipo, formato, fórmula)
#   tipo: D dato · V monto que se carga · F fórmula · B monto en Bs que se carga
#   en la fórmula, {x} es la celda de la columna x en la misma fila; P_x es un parámetro con nombre
F_SALARIAL = None  # se arma después: necesita las letras de las columnas
COLUMNAS = [
    # identificación
    ('codigo', '5', 'Código', 'D', '@', None),
    ('cedula', '6', 'C.I.', 'D', '@', None),
    ('nombre', '7', 'Nombre', 'D', '@', None),
    ('empresa', '1', 'Empresa', 'D', '@', None),
    ('localidad', '2', 'Localidad', 'D', '@', None),
    ('direccion', '3', 'Dirección', 'D', '@', None),
    ('gerencia', '4', 'Gerencia', 'D', '@', None),
    ('cargo', '8', 'Cargo', 'D', '@', None),
    ('nivel', '8b', 'Nivel del cargo', 'D', '@', None),
    ('canalComisiones', '', 'Canal de comisiones', 'D', '@', None),
    # resumen
    ('costoTotal', '', 'COSTO TOTAL DEL MES', 'F', 'M', '{remuneracionEmpleado}+{totalAlicuotas}+{totalLeyes}+{totalBeneficios}'),
    ('remuneracionEmpleado', '30', 'Remuneración total empleado', 'F', 'M', 'REMUNERACION'),
    ('factorCarga', '', 'Factor de carga (costo ÷ lo que recibe)', 'F', '0.00', 'IFERROR({costoTotal}/{remuneracionEmpleado},0)'),
    # tiempo y datos personales
    ('fechaIngreso', '9', 'Fecha de ingreso', 'D', 'DD/MM/YYYY', None),
    ('meses', '', 'Meses de servicio', 'F', '0', 'IF({fechaIngreso}="","",DATEDIF({fechaIngreso},CORTE+1,"m"))'),
    ('antiguedad', '11', 'Antigüedad (años)', 'F', '0.00', 'IF({meses}="","",{meses}/12)'),
    ('fechaNacimiento', '12', 'Fecha de nacimiento', 'D', 'DD/MM/YYYY', None),
    ('edad', '13', 'Edad', 'F', '0', 'IF({fechaNacimiento}="","",DATEDIF({fechaNacimiento},CORTE,"y"))'),
    ('sexo', '10', 'Sexo', 'D', '@', None),
    # pagos fijos
    ('salarioBs', '', 'Salario (Bs)', 'B', '#,##0.00', None),
    ('salario', '14', 'Salario', 'F', 'M', 'IFERROR({salarioBs}/TASA,0)'),
    ('cestaticket', '15', 'Cestaticket', 'V', 'M', None),
    ('complementoAlimentacion', '17', 'Complemento alimentación', 'V', 'M', None),
    ('ayudaVehiculo', '19', 'Ayuda uso de vehículo', 'V', 'M', None),
    ('estacionamiento', '—', 'Estacionamiento', 'V', 'M', None),
    # pagos variables
    ('comisionesBsBs', '', 'Comisiones (Bs)', 'B', '#,##0.00', None),
    ('comisionesBs', '18a', 'Comisiones en Bs (en $)', 'F', 'M', 'IFERROR({comisionesBsBs}/TASA,0)'),
    ('comisionesUsd', '18b', 'Comisiones en $', 'V', 'M', None),
    ('bonificacionEspecialBsBs', '', 'Bonificación especial (Bs)', 'B', '#,##0.00', None),
    ('bonificacionEspecialBs', '16b', 'Bonificación especial en Bs (en $)', 'F', 'M', 'IFERROR({bonificacionEspecialBsBs}/TASA,0)'),
    ('bonoEspecial', '16', 'Bono especial en $', 'V', 'M', None),
    ('jornadaBs', '', 'Jornada especial (Bs)', 'B', '#,##0.00', None),
    ('jornadaEspecial', '20', 'Jornada especial (en $)', 'F', 'M', 'IFERROR({jornadaBs}/TASA,0)'),
    ('bonificacionTrimestral', '21', 'Bonificación trimestral', 'V', 'M', None),
    ('bonificacionAnual', '53', 'Bonificación anual', 'F', 'M', 'IF(MONTH(CORTE)=P_mesBonoAnual,P_mesesBonoAnual*{salario},0)'),
    # base salarial
    ('salarial', '', 'Cobrado con impacto salarial', 'F', 'M', 'SALARIAL'),
    ('diasVacaciones', '', 'Días de vacaciones', 'F', '0', 'IF({meses}="",0,MIN(P_vacMax,P_vacBase+INT({meses}/12)))'),
    ('diasBonoVacacional', '', 'Días de bono vacacional', 'F', '0', 'IF({meses}="",0,MIN(P_bvMax,P_bvBase+INT({meses}/12)))'),
    ('salarioIntegral', '24', 'Salario integral', 'F', 'M', '{salarial}+{alicBonoVacacional}+P_diasUtilidades/12*{salarial}/P_diasMes'),
    # alícuotas
    ('alicVacaciones', '22', 'Alícuota vacaciones', 'F', 'M', '{diasVacaciones}/12*{salarial}/P_diasMes'),
    ('alicBonoVacacional', '23', 'Alícuota bono vacacional', 'F', 'M', '{diasBonoVacacional}/12*{salarial}/P_diasMes'),
    ('alicUtilidades', '25', 'Utilidades', 'F', 'M',
     'IF(P_modoUtilidades="ALÍCUOTA",P_diasUtilidades/12*{salarial}/P_diasMes,IF(MONTH(CORTE)=P_mesUtilidades,'
     'P_diasUtilidades*{salarial}/P_diasMes*IF({fechaIngreso}="",1,MIN(1,DATEDIF(MAX({fechaIngreso},DATE(YEAR(CORTE),1,1)),DATE(YEAR(CORTE)+1,1,1),"m")/12)),0))'),
    ('alicPrestaciones', '26', 'Alícuota prestaciones sociales', 'F', 'M',
     '{salarioIntegral}/P_diasMes*(P_prestMes+IF(N({meses})>=24,MIN(P_adicMax,P_adicAnio*(INT({meses}/12)-1)),0)/12)'),
    ('totalAlicuotas', '', 'Total alícuotas', 'F', 'M', '{alicVacaciones}+{alicBonoVacacional}+{alicUtilidades}+{alicPrestaciones}'),
    # aportes de ley
    ('ivss', '27', 'IVSS', 'F', 'M', 'APORTE:ivss'),
    ('inces', '28', 'INCES', 'F', 'M', 'APORTE:inces'),
    ('banavih', '29', 'BANAVIH', 'F', 'M', 'APORTE:banavih'),
    ('pensiones', '56', 'Ley de Pensiones', 'F', 'M', 'APORTE:pensiones'),
    ('fona', '57', 'FONA', 'F', 'M', 'APORTE:fona'),
    ('ciencia', '58', 'Ley de Ciencia (LOCTI)', 'F', 'M', 'APORTE:ciencia'),
    ('deporte', '59', 'Ley del Deporte', 'F', 'M', 'APORTE:deporte'),
    ('totalLeyes', '', 'Total aportes de ley', 'F', 'M', '{ivss}+{inces}+{banavih}+{pensiones}+{fona}+{ciencia}+{deporte}'),
    # beneficios
    ('comboAlimentos', '34', 'Combo de alimentos', 'F', 'M', 'P_combo'),
    ('polizaSalud', '55', 'Póliza de salud', 'V', 'M', None),
    ('polizaSaludGerentes', '32', 'Póliza de salud gerentes', 'V', 'M', None),
    ('polizaVehiculoGerentes', '33', 'Póliza de vehículo gerentes', 'V', 'M', None),
    ('examenMedico', '43', 'Examen médico anual', 'V', 'M', None),
    ('beca', '35', 'Beca colaborador', 'V', 'M', None),
    ('ayudaEscolar', '36', 'Ayuda escolar', 'V', 'M', None),
    ('hijosUtiles', '', 'Hijos con útiles', 'F', '0', 'COUNTIFS(HIJOS!$A:$A,{cedula},HIJOS!$I:$I,"SI")'),
    ('utilesEscolares', '37', 'Útiles escolares', 'F', 'M', 'ANUAL:{hijosUtiles}*P_precioUtiles:P_mesUtiles'),
    ('hijosJuguete', '', 'Hijos con juguete', 'F', '0', 'COUNTIFS(HIJOS!$A:$A,{cedula},HIJOS!$J:$J,"SI")'),
    ('juguetes', '38', 'Juguetes', 'F', 'M', 'ANUAL:{hijosJuguete}*P_precioJuguete:P_mesJuguetes'),
    ('fiestaInfantil', '44', 'Fiesta infantil', 'V', 'M', None),
    ('uniformes', '41', 'Uniformes', 'V', 'M', None),
    ('botasSeguridad', '42', 'Botas de seguridad', 'V', 'M', None),
    ('formacion', '40', 'Formación', 'V', 'M', None),
    ('diaMadre', '45', 'Día de la Madre', 'V', 'M', None),
    ('inicioNavidad', '46', 'Día inicio de la Navidad', 'V', 'M', None),
    ('almuerzoNavideno', '47', 'Almuerzo navideño', 'V', 'M', None),
    ('almuerzoGerencial', '48', 'Almuerzo gerencial', 'V', 'M', None),
    ('bonoAniosServicio', '39', 'Bono años de servicio', 'V', 'M', None),
    ('totalBeneficios', '', 'Total beneficios', 'F', 'M', 'SUMA:comboAlimentos..bonoAniosServicio'),
    # liquidación
    ('prestacionesRetro', '', 'Prestaciones (retroactivo)', 'F', 'M',
     'P_retroAnio*(INT(N({meses})/12)+IF(MOD(N({meses}),12)>6,1,0))*{salarioIntegral}/P_diasMes'),
    ('costoRenuncia', '49', 'Costo renuncia', 'F', 'M',
     '{prestacionesRetro}+({diasVacaciones}+{diasBonoVacacional})*MOD(N({meses}),12)/12*{salarial}/P_diasMes'
     '+IF({fechaIngreso}="",0,P_diasUtilidades*DATEDIF(MAX({fechaIngreso},DATE(YEAR(CORTE),1,1)),CORTE+1,"m")/12*{salarial}/P_diasMes)'),
    ('costoDespido', '50', 'Costo despido', 'F', 'M', '{costoRenuncia}+{prestacionesRetro}'),
    ('liquidacion', '51', 'Liquidación pagada', 'V', 'M', None),
    ('complementoLiquidacion', '52', 'Complemento liquidación', 'V', 'M', None),
]
# bloques (primera columna de cada uno → nombre); se pintan en la fila 5
GRUPOS = [('codigo', 'IDENTIFICACIÓN'), ('costoTotal', 'RESUMEN'), ('fechaIngreso', 'TIEMPO Y DATOS PERSONALES'),
          ('salarioBs', 'PAGOS FIJOS'), ('comisionesBsBs', 'PAGOS VARIABLES'), ('salarial', 'BASE SALARIAL'),
          ('alicVacaciones', 'ALÍCUOTAS'), ('ivss', 'APORTES DE LEY'), ('comboAlimentos', 'BENEFICIOS'), ('prestacionesRetro', 'LIQUIDACIÓN')]
COLOR_GRUPO = ['1F4E79', 'C00000', '2F5597', '833C0B', 'C55A11', '7F6000', '595959', '3A3838', '375623', '7030A0']
REMUNERACION = ['salario', 'cestaticket', 'complementoAlimentacion', 'ayudaVehiculo', 'estacionamiento', 'comisionesBs', 'comisionesUsd',
                'bonificacionEspecialBs', 'bonoEspecial', 'jornadaEspecial', 'bonificacionTrimestral', 'bonificacionAnual']

FILA_NUM, FILA_FLAG, FILA_CAB, FILA_TOT, FILA0 = 5, 6, 7, 4, 8

AZUL, GRIS, NARANJA, VERDE = '1F4E79', '595959', 'C55A11', '375623'
FILL = {k: PatternFill('solid', fgColor=v) for k, v in {'D': AZUL, 'V': NARANJA, 'B': NARANJA, 'F': GRIS}.items()}
BLANCO = Font(bold=True, color='FFFFFF')
FORMATO_M = '#,##0.00'


def norm(s):
    s = unicodedata.normalize('NFKD', str(s or '')).encode('ascii', 'ignore').decode().upper().replace('.', '')
    return re.sub(r'\s+', ' ', s).strip()


def sim(a, b):
    return difflib.SequenceMatcher(None, a, b).ratio()


class Cruce:
    """Encuentra al colaborador del CAC a partir de un nombre escrito a mano (corto, con errores o con más nombres)."""

    def __init__(self, emps):
        self.emps = [(e, norm(e['nombre']).split()) for e in emps]

    def buscar(self, nombre, empresa=None):
        t = norm(nombre).split()
        if len(t) == 1:   # solo el nombre de pila: vale si hay una sola persona con ese nombre en la empresa
            uno = [e for e, et in self.emps if t[0] in et and (not empresa or e['empresaDetalle'] == empresa)]
            return (uno[0], 'aproximado (solo el nombre)') if len(uno) == 1 else (None, 'no está en el CAC')
        cand = []
        for e, et in self.emps:
            corto, largo = (t, et) if len(t) <= len(et) else (et, t)
            if len(corto) < 2:
                continue
            sc = sorted(max(sim(a, b) for b in largo) for a in corto)
            # todos los nombres del más corto aparecen en el otro; con 4 o más se tolera uno distinto
            ok = sc[0] >= 0.75 or (len(corto) >= 4 and sc[1] >= 0.9)
            if ok:
                puntaje = sum(sc) / len(sc) if sc[0] >= 0.75 else sum(sc[1:]) / (len(sc) - 1) - 0.01
                cand.append((puntaje, e))
        cand.sort(key=lambda x: -x[0])
        if empresa:
            cand = [x for x in cand if x[1]['empresaDetalle'] == empresa] or cand
        if not cand:
            return None, 'no está en el CAC'
        if len(cand) > 1 and cand[0][0] - cand[1][0] < 0.03:
            return None, 'varios posibles: ' + ', '.join(x[1]['nombre'] for x in cand[:3])
        return cand[0][1], 'exacto' if cand[0][0] >= 0.999 else 'aproximado'


def fecha(v):
    if v in (None, ''):
        return None
    if isinstance(v, (datetime.date, datetime.datetime)):
        return datetime.date(v.year, v.month, v.day)
    m = re.match(r'^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$', str(v).strip())
    if m:
        return datetime.date(int(m[3]), int(m[2]), int(m[1]))
    m = re.match(r'^(\d{4})-(\d{2})-(\d{2})', str(v).strip())
    return datetime.date(int(m[1]), int(m[2]), int(m[3])) if m else None


def mes_de(n):
    v = n.get('fechaPago') or n.get('solicitada')
    if v in (None, ''):
        return ''
    try:
        x = float(v)
        if x > 1e11:
            d = datetime.datetime.fromtimestamp(x / 1000, CARACAS)
            return '%04d-%02d' % (d.year, d.month)
    except (TypeError, ValueError):
        pass
    f = fecha(v)
    if f:
        return '%04d-%02d' % (f.year, f.month)
    m = re.match(r'^\w{3} (\w{3}) \d{2} (\d{4})', str(v))
    meses = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    return '%s-%02d' % (m[2], meses.index(m[1]) + 1) if m and m[1] in meses else ''


def variables_bs(nominas, mes):
    """Comisiones en Bs y jornadas especiales del mes, por clave, en Bs (sin canceladas ni rechazadas)."""
    out = {}
    for n in nominas:
        t = str(n.get('concepto') or '').lower()
        tipo = 'comisionesBsBs' if 'comisi' in t else 'jornadaBs' if 'jornada' in t else None
        if not tipo or re.search('CANCELADA|RECHAZADA', str(n.get('estado') or ''), re.I) or mes_de(n) != mes:
            continue
        if re.search(r'\$|usd', str(n.get('moneda') or 'Bs'), re.I):
            continue
        items = n.get('items') or []
        if isinstance(items, str):
            items = json.loads(items)
        for it in items:
            k = str(it.get('clave') or '')
            out.setdefault(k, {}).setdefault(tipo, 0)
            out[k][tipo] += float(it.get('monto') or 0)
    return out


def leer_hijos(ruta, cruce):
    wb = load_workbook(ruta, data_only=True)
    ws = wb['HIJOS']
    filas = list(ws.iter_rows(values_only=True))
    cab = [norm(x) for x in filas[0]]
    i = {k: cab.index(k) for k in ['EMPRESA', 'LOCALIDAD', 'TRABAJADOR', 'HIJO', 'FECHA DE NACIMIENTO', 'GENERO', 'NIVEL DE EDUCACION', 'KIT UTILES', 'JUGUETE']}
    vistos, out = {}, []
    for r in filas[1:]:
        trab = r[i['TRABAJADOR']]
        if not trab:
            continue
        emp = 'AIV' if 'AUSTRAL' in norm(r[i['EMPRESA']]) else 'PCA'
        if (trab, emp) not in vistos:
            vistos[(trab, emp)] = cruce.buscar(trab, emp)
        e, como = vistos[(trab, emp)]
        out.append({
            'cedula': e['clave'] if e else '', 'trabajadorCAC': e['nombre'] if e else '', 'trabajador': str(trab).strip(),
            'empresa': r[i['EMPRESA']], 'localidad': r[i['LOCALIDAD']], 'hijo': (r[i['HIJO']] or '').strip() if isinstance(r[i['HIJO']], str) else r[i['HIJO']],
            'nacimiento': fecha(r[i['FECHA DE NACIMIENTO']]), 'genero': r[i['GENERO']], 'kit': r[i['KIT UTILES']] or r[i['NIVEL DE EDUCACION']],
            'utiles': 'SI' if r[i['KIT UTILES']] else 'NO', 'juguete': 'SI' if str(r[i['JUGUETE']] or '').strip().lower() == 'juguete' else 'NO',
            'cruce': como,
        })
    return out


def leer_ayuda(rutas, cruce):
    out = []
    for ruta in rutas:
        ws = load_workbook(ruta, data_only=True).active
        cab = None
        for r in ws.iter_rows(values_only=True):
            if cab is None:
                if r and any(norm(x) == 'EMPLEADO BENEFICIARIO' for x in r):
                    cab = [norm(x) for x in r]
                continue
            fila = dict(zip(cab, r))
            nombre, monto = fila.get('EMPLEADO BENEFICIARIO'), fila.get('MONTO APROBADO $')
            if not nombre or not isinstance(monto, (int, float)):
                if fila.get('SOCIEDAD') and str(fila.get('SOCIEDAD')).strip().upper().startswith('FORMA'):
                    break
                continue
            emp = 'AIV' if 'AUSTRAL' in norm(fila.get('SOCIEDAD')) else 'PCA'
            e, como = cruce.buscar(nombre, emp)
            out.append({'cedula': e['clave'] if e else '', 'trabajadorCAC': e['nombre'] if e else '', 'trabajador': str(nombre).strip(),
                        'empresa': fila.get('SOCIEDAD'), 'colegio': (fila.get('CODIGO') or '').strip() if isinstance(fila.get('CODIGO'), str) else fila.get('CODIGO'),
                        'monto': monto, 'cruce': como, 'origen': ruta.split('/')[-1]})
    return out


def cedula_rif(v):
    """V326950480 (RIF: ceros a la izquierda y dígito verificador) o V-32.695.048 → V32695048."""
    s = re.sub(r'[^0-9A-Za-z]', '', str(v or '')).upper()
    if not s:
        return ''
    letra, dig = (s[0], s[1:]) if s[0].isalpha() else ('V', s)
    if not dig.isdigit():
        return ''
    if len(dig) == 9:
        dig = dig[:-1]
    return letra + str(int(dig))


def leer_cuadro(ruta, cruce, emps):
    """Del cuadro de HC toma solo el bono especial en $ y el nivel del cargo, por cédula (o por nombre si la cédula no cuadra)."""
    wb = load_workbook(ruta, data_only=True, read_only=True)
    por_clave = {e['clave']: e for e in emps}
    out = {}
    for ws in wb.worksheets:
        filas = list(ws.iter_rows(values_only=True))
        cab = next((i for i, f in enumerate(filas[:15]) if f and 'Cédula' in [str(x).strip() for x in f if x]), None)
        if cab is None:
            continue
        h = [str(x).strip() if x else '' for x in filas[cab]]
        ic, inom, iniv = h.index('Cédula'), next(i for i, x in enumerate(h) if x.startswith('Nombre')), h.index('Nivel del Cargo')
        ibono = next(i for i, x in enumerate(h) if x.lower().startswith('bono especial'))
        for f in filas[cab + 1:]:
            if not f or not f[inom] or not str(f[inom]).strip():
                continue
            e = por_clave.get(cedula_rif(f[ic]))
            if not e:
                e, _ = cruce.buscar(str(f[inom]))
            if not e:
                continue
            try:
                bono = float(f[ibono] or 0)
            except (TypeError, ValueError):
                bono = 0.0
            nivel = f[iniv]
            out[e['clave']] = {'bono': bono, 'nivel': None if nivel in (None, '') else str(nivel)}
        break
    return out


def rango_meses(texto):
    """'1-12' o '1,2,3' → [1, 2, …]"""
    out = []
    for parte in str(texto).split(','):
        a, _, b = parte.partition('-')
        out += list(range(int(a), int(b or a) + 1))
    return sorted(set(out))


# Libro de PRUEBA: quién cobra qué, por CARGO (no por departamento), para que se parezca a la realidad.
# (patrón del cargo, moneda, mínimo y máximo de la comisión del mes en $)
COMISION_POR_CARGO = [
    (r'^ASESOR COMERCIAL', 'BS', 180, 420),             # tiendas: comisión por venta, en Bs
    (r'^EJECUTIVO DE VENTAS$', 'BS', 250, 450),
    (r'^JEFE DE SALA', 'BS', 150, 280),
    (r'^EJECUTIVO DE VENTAS CORPORATIVAS', 'USD', 300, 800),
    (r'^EJECUTIVO DE VENTAS AUSTRAL', 'USD', 300, 800),  # al mayor
    (r'^COORDINADOR DE VENTAS EXTERNAS', 'USD', 400, 700),
    (r'^GERENTE DE VENTAS CORPORATIVAS', 'USD', 500, 1000),
]
# cargos operativos que hacen jornadas especiales (inventarios, despachos, guardias)
JORNADA_POR_CARGO = r'^(AYUDANTE|MONTACARGUISTA|CHOFER|ENCARGADO DE ALMACEN|ASISTENTE DE SEGURIDAD|OPERARIA DE MANTENIMIENTO|ASISTENTE DE MANTENIMIENTO|SUPERVISOR DE ALMACEN)'


def datos_prueba(emps, meses, args):
    """Montos FICTICIOS para probar el tablero: comisiones solo a los cargos de venta, jornadas a los cargos operativos,
    bonificación trimestral a jefes y gerentes, tasa que sube cada mes y algunas salidas en el año."""
    import random
    rnd = random.Random(args.prueba)
    estacion = [0.85, 0.8, 0.95, 0.9, 1.0, 1.05, 0.95, 1.0, 1.1, 1.05, 1.2, 1.6]       # tiendas: picos en noviembre y diciembre
    estacion_corp = [0.9, 0.95, 1.05, 1.0, 1.0, 1.05, 0.95, 0.95, 1.05, 1.05, 1.1, 1.15]  # ventas corporativas y al mayor
    prob_jornada = [0.6, 0.35, 0.35, 0.35, 0.35, 0.4, 0.35, 0.35, 0.4, 0.4, 0.65, 0.75]   # inventario en enero, temporada al cierre
    tasas = {m: round(args.tasa * 1.032 ** (m - 1), 2) for m in meses}
    tienda, ventas, jornada, jefes = {}, {}, set(), set()
    for e in emps:
        p, k = re.sub(r'\s+', ' ', norm(e.get('puesto'))).strip(), e['clave']
        if re.search(r'GERENTE|GERENDE|JEFE|DIRECTOR|COORDINADOR', p):
            jefes.add(k)
        for patron, moneda, lo, hi in COMISION_POR_CARGO:
            if re.search(patron, p):
                (tienda if moneda == 'BS' else ventas)[k] = rnd.uniform(lo, hi)
                break
        if re.search(JORNADA_POR_CARGO, p):
            jornada.add(k)
    candidatos = [e['clave'] for e in emps if e['clave'] not in jefes]
    salidas = {k: rnd.randint(3, 11) for k in rnd.sample(candidatos, min(6, len(candidatos)))}
    extra, fuera = {}, {}
    for m in meses:
        f, tasa = estacion[m - 1], tasas[m]
        x = extra.setdefault(m, {})
        fuera[m] = {k for k, sale in salidas.items() if m > sale}
        for k, base in tienda.items():
            x.setdefault(k, {})['comisionesBsBs'] = round(base * f * rnd.uniform(0.85, 1.15) * tasa, 2)
        for k, base in ventas.items():
            x.setdefault(k, {})['comisionesUsd'] = round(base * estacion_corp[m - 1] * rnd.uniform(0.8, 1.2), 2)
        for k in jornada:
            if rnd.random() < prob_jornada[m - 1]:
                x.setdefault(k, {})['jornadaBs'] = round(rnd.uniform(25, 90) * tasa, 2)
        if m % 3 == 0:
            for k in jefes:
                x.setdefault(k, {})['bonificacionTrimestral'] = round(rnd.uniform(100, 300) / 10) * 10
    return {'tasas': tasas, 'extra': extra, 'fuera': fuera, 'salidas': salidas,
            'resumen': {'tienda': len(tienda), 'ventas': len(ventas), 'jornada': len(jornada), 'jefes': len(jefes)}}


# ---------------------------------------------------------------- montos globales del presupuesto
# Montos completos por concepto (no por persona). Empresa GRUPO = todo el grupo. (clave, concepto, {mes: monto}, nota)
GLOBALES_FIJOS = [
    ('examenesPreempleo', 'Exámenes de preempleo', {m: 300 for m in range(1, 13)}, '$300 al mes'),
    ('formacion', 'Formación', {m: 150000 / 12 for m in range(1, 13)}, '$150.000 al año, repartido en 12 meses'),
    ('diaMadre', 'Día de la Madre', {5: 3500}, 'Mayo'),
    ('placasReconocimiento', 'Placas de reconocimiento', {10: 1500}, 'Octubre'),
    ('inicioNavidad', 'Día inicio de la Navidad', {12: 4000}, 'Diciembre'),
    ('fiestaInfantil', 'Fiesta infantil', {12: 3000}, 'Diciembre'),
    ('almuerzoNavideno', 'Almuerzo navideño', {12: 6000}, 'Diciembre'),
    ('almuerzoGerencial', 'Almuerzo gerencial', {12: 1500}, 'Diciembre'),
]
PRECIO_EXAMEN, PRECIO_UNIFORME, PRECIO_BOTAS = 60, 200, 120
BOTAS_CARGOS = r'^(AYUDANTE DE ALMACEN|AYUDANTE PRINCIPAL|CHOFER|MONTACARGUISTA|JEFE DE ALMACEN)'
TRIMESTRES = (3, 6, 9, 12)


def leer_faltantes(ruta, emps, cruce):
    """Archivo MONTOS_FALTANTES: jornadas especiales por empresa y mes, y bonificación trimestral por persona."""
    wb = load_workbook(ruta, data_only=True)
    out = {'jornada': {}, 'trimestral': {}, 'sin_cruce': []}
    if 'JORNADA ESPECIAL' in wb.sheetnames:
        ws = wb['JORNADA ESPECIAL']
        filas = [[c.value for c in r] for r in ws.iter_rows()]
        cab = next((f for f in filas if any(norm(v) == 'AUSTRAL' for v in f)), None)
        if cab:
            cols = {norm(v): j for j, v in enumerate(cab) if norm(v) in ('AUSTRAL', 'PROSEIN')}
            for f in filas:
                mes = next((MESES.index(norm(v)) + 1 for v in f if norm(v) in MESES), None)
                if mes:
                    for emp, j in cols.items():
                        out['jornada'].setdefault(emp.capitalize(), {})[mes] = float(f[j] or 0)
    if 'BONIFICACION TRIMESTRAL' in wb.sheetnames:
        for r in wb['BONIFICACION TRIMESTRAL'].iter_rows(values_only=True):
            nombre = next((v for v in r if isinstance(v, str) and v.strip()), None)
            monto = next((v for v in r if isinstance(v, (int, float))), None)
            if not nombre or monto is None:
                continue
            t = norm(nombre).split()
            cand = [e for e in emps if all(x in norm(e['nombre']).split() for x in t)]
            e = cand[0] if len(cand) == 1 else cruce.buscar(nombre)[0]
            if e:
                out['trimestral'][e['clave']] = float(monto)
            else:
                out['sin_cruce'].append(nombre)
    return out


def montos_globales(emps, razon, falt, rnd=None):
    """Filas de la hoja MONTOS_GLOBALES. Con rnd (libro de prueba) los montos varían ±15 % y las jornadas van por persona."""
    emp = lambda e: razon.get(e['empresaDetalle'], e['empresaDetalle'])
    empresas = sorted({emp(e) for e in emps})
    filas = []
    if falt and rnd is None:
        for e_, meses in sorted(falt['jornada'].items()):
            filas.append(('jornadaEspecial', 'Jornada especial', e_, meses, 'Monto total del mes en $ (archivo de montos faltantes)'))
    for e_ in empresas:
        gente = [e for e in emps if emp(e) == e_]
        n = len(gente)
        botas = [e for e in gente if re.search(BOTAS_CARGOS, norm(e.get('puesto'))) or 'SERVICIOS GENERALES' in norm(e.get('departamento'))
                 or (e_ == 'Austral' and 'LOGISTICA' in norm(e.get('departamento')))]
        filas.append(('examenMedico', 'Examen médico anual', e_, {m: PRECIO_EXAMEN * n / 12 for m in range(1, 13)}, '$%d × %d personas al año, repartido en 12 meses' % (PRECIO_EXAMEN, n)))
        filas.append(('uniformes', 'Uniformes', e_, {6: PRECIO_UNIFORME * n}, '$%d × %d personas (junio)' % (PRECIO_UNIFORME, n)))
        filas.append(('botasSeguridad', 'Botas de seguridad', e_, {1: PRECIO_BOTAS * len(botas)},
                      '$%d × %d personas: almacén, choferes, montacargas%s y servicios generales (enero; confirmar mes)' % (PRECIO_BOTAS, len(botas), ', logística de Guarenas' if e_ == 'Austral' else '')))
    for clave, nombre, meses, nota in GLOBALES_FIJOS:
        filas.append((clave, nombre, 'GRUPO', meses, nota))
    if rnd is not None:
        filas = [(c, n, e, {m: round(v * rnd.uniform(0.85, 1.15), 2) for m, v in ms.items()}, 'Ficticio: ' + nota) for c, n, e, ms, nota in filas]
    return filas


def hoja_globales(ws, filas, prueba=False):
    ws['A1'] = 'MONTOS GLOBALES · totales por concepto y empresa, no por persona' + ('   ·   DATOS FICTICIOS DE PRUEBA' if prueba else '')
    ws['A1'].font = Font(bold=True, size=14)
    ws['A2'] = ('Se suman al costo del mes de la empresa (GRUPO = todo el grupo; el tablero lo reparte entre las empresas según su número de personas). '
                'Edita los montos de cada mes; para agregar un concepto, agrega una fila.')
    ws['A2'].font = Font(italic=True, color='606060')
    cab = ['Clave', 'Concepto', 'Empresa', 'Nota'] + MESES + ['TOTAL AÑO']
    cabecera(ws, 3, cab, [FILL['D']] * 4 + [PatternFill('solid', fgColor='C65911')] * 12 + [FILL['D']])
    for i, (clave, nombre, empresa, meses, nota) in enumerate(filas):
        r = 4 + i
        for j, v in enumerate([clave, nombre, empresa, nota], 1):
            ws.cell(r, j, v)
        for m in range(1, 13):
            c = ws.cell(r, 4 + m, round(meses.get(m, 0), 2))
            c.number_format = FORMATO_M
            c.fill = PatternFill('solid', fgColor='FCE4D6')
        c = ws.cell(r, 17, '=SUM(E%d:P%d)' % (r, r))
        c.number_format, c.font = FORMATO_M, Font(bold=True)
    tot = 4 + len(filas)
    ws.cell(tot, 1, 'TOTAL').font = Font(bold=True)
    for j in range(5, 18):
        L = get_column_letter(j)
        c = ws.cell(tot, j, '=SUM(%s4:%s%d)' % (L, L, tot - 1))
        c.number_format, c.font = FORMATO_M, Font(bold=True)
    dv = DataValidation(type='list', formula1='"GRUPO,Austral,Prosein"', showErrorMessage=False)
    ws.add_data_validation(dv)
    dv.add('C4:C%d' % (tot + 20))
    for k, w in zip('ABCD', [22, 28, 10, 60]):
        ws.column_dimensions[k].width = w
    for j in range(5, 18):
        ws.column_dimensions[get_column_letter(j)].width = 12
    ws.freeze_panes = 'E4'
    return tot


def hoja_resumen(ws, meses, fila_total_globales):
    ws['A1'] = 'RESUMEN DEL AÑO · costo de las personas + montos globales'
    ws['A1'].font = Font(bold=True, size=14)
    cabecera(ws, 3, ['Mes', 'Personas', 'Costo de las personas', 'Montos globales', 'Costo total del mes'])
    L = get_column_letter([c[0] for c in COLUMNAS].index('costoTotal') + 1)
    for i, m in enumerate(meses):
        r = 4 + i
        h = "'%s'" % MESES[m - 1]
        ws.cell(r, 1, MESES[m - 1].capitalize())
        ws.cell(r, 2, '=COUNTA(%s!B%d:B2000)' % (h, FILA0))
        ws.cell(r, 3, '=SUM(%s!%s%d:%s2000)' % (h, L, FILA0, L))
        ws.cell(r, 4, '=MONTOS_GLOBALES!%s%d' % (get_column_letter(4 + m), fila_total_globales) if fila_total_globales else 0)
        ws.cell(r, 5, '=C%d+D%d' % (r, r))
        for j in (3, 4, 5):
            ws.cell(r, j).number_format = FORMATO_M
    t = 4 + len(meses)
    ws.cell(t, 1, 'TOTAL AÑO').font = Font(bold=True)
    for j in (3, 4, 5):
        L2 = get_column_letter(j)
        c = ws.cell(t, j, '=SUM(%s4:%s%d)' % (L2, L2, t - 1))
        c.number_format, c.font = FORMATO_M, Font(bold=True)
    for k, w in zip('ABCDE', [14, 10, 22, 18, 20]):
        ws.column_dimensions[k].width = w


def construir(args):
    cac = json.load(open(args.cac))
    emps = [e for e in cac['empleados'] if e.get('estado') == 'Activo' and str(e.get('fueraNomina')) != 'true']
    for e in emps:
        e['clave'] = str(e.get('cedulaLetra') or 'V') + str(e['cedulaNumero'])
    cruce = Cruce(emps)
    razon = {}
    for k, v in (cac.get('razonSocial') or {}).items():
        p = (str(v or k).split() or [k])[0]
        razon[k] = p[:1].upper() + p[1:].lower()
    benef = {str(b['clave']): b for b in cac.get('beneficios', [])}
    cesta = float((cac.get('omegaConfig') or {}).get('cestaticket') or 0)
    variables = variables_bs(cac.get('nominasEspeciales', []), args.variables) if args.variables else {}
    hijos = leer_hijos(args.hijos, cruce) if args.hijos else []
    cuadro = leer_cuadro(args.cuadro, cruce, emps) if args.cuadro else {}
    ayuda = leer_ayuda(args.ayuda or [], cruce)
    ayuda_por = {}
    for a in ayuda:
        if a['cedula']:
            ayuda_por[a['cedula']] = ayuda_por.get(a['cedula'], 0) + a['monto']
    becas = {}
    for b in args.beca or []:
        nombre, monto = b.rsplit('=', 1)
        e, _ = cruce.buscar(nombre)
        if not e:
            sys.exit('Beca: no encuentro a ' + nombre)
        becas[e['clave']] = float(monto)

    # código: del más antiguo al más reciente (empate: cédula)
    def orden(e):
        f = fecha(e.get('fechaIngreso')) or datetime.date(9999, 1, 1)
        return (f, int(re.sub(r'\D', '', str(e['cedulaNumero'])) or 0))
    emps.sort(key=orden)
    for i, e in enumerate(emps, 1):
        e['codigo'] = 'GP-%04d' % i

    wb = Workbook()
    hoja_leeme(wb.active, args)
    hoja_parametros(wb.create_sheet('PARAMETROS'))
    hoja_conceptos(wb.create_sheet('CONCEPTOS'))
    hoja_personal(wb.create_sheet('PERSONAL'), emps, razon)
    meses = rango_meses(args.meses) if args.meses else [args.mes]
    prueba = datos_prueba(emps, meses, args) if args.prueba is not None else None
    falt = leer_faltantes(args.globales, emps, cruce) if args.globales else None
    if falt and falt['sin_cruce']:
        print('Bonificación trimestral sin cruce:', falt['sin_cruce'], file=sys.stderr)
    extra_base = {}
    if falt and prueba:   # el libro de prueba imita el presupuesto: trimestral solo a quien la cobra y jornadas cerca del total del mes
        import random
        rj = random.Random(args.prueba + 1)
        emp_de = {e['clave']: razon.get(e['empresaDetalle'], e['empresaDetalle']) for e in emps}
        for m, x in prueba['extra'].items():
            for k in list(x):
                x[k].pop('bonificacionTrimestral', None)
            if m in TRIMESTRES:
                for k, v in falt['trimestral'].items():
                    x.setdefault(k, {})['bonificacionTrimestral'] = v
            for empresa, meses_j in falt['jornada'].items():
                quienes = [k for k in x if 'jornadaBs' in x[k] and emp_de.get(k) == empresa]
                total = sum(x[k]['jornadaBs'] for k in quienes)
                meta = meses_j.get(m, 0) * rj.uniform(0.9, 1.15) * prueba['tasas'][m]
                for k in quienes:
                    x[k]['jornadaBs'] = round(x[k]['jornadaBs'] * meta / total, 2) if total else 0
    if falt and not prueba:   # bonificación trimestral por persona en marzo, junio, septiembre y diciembre
        for m in TRIMESTRES:
            extra_base[m] = {k: {'bonificacionTrimestral': v} for k, v in falt['trimestral'].items()}
    for m in meses:
        tasa = prueba['tasas'][m] if prueba else args.tasa
        lista = [e for e in emps if not prueba or e['clave'] not in prueba['fuera'].get(m, set())]
        hoja_mes(wb.create_sheet(MESES[m - 1]), lista, razon, benef, cesta, variables if m == meses[0] else {}, ayuda_por, becas, args, cuadro,
                 mes=m, tasa=tasa, extra=prueba['extra'].get(m) if prueba else extra_base.get(m))
    fila_glob = None
    if falt:
        import random
        filas_g = montos_globales(emps, razon, falt, random.Random(args.prueba) if prueba else None)
        fila_glob = hoja_globales(wb.create_sheet('MONTOS_GLOBALES'), filas_g, prueba is not None)
    hoja_resumen(wb.create_sheet('RESUMEN'), meses, fila_glob)
    hoja_hijos(wb.create_sheet('HIJOS'), hijos)
    hoja_ayuda(wb.create_sheet('AYUDA_ESCOLAR'), ayuda)
    for i, (clave, *_rest) in enumerate(PARAMETROS):
        wb.defined_names['P_' + clave] = DefinedName('P_' + clave, attr_text='PARAMETROS!$B$%d' % (i + 3))
    fila0 = len(PARAMETROS) + 6
    for j, (clave, *_rest) in enumerate(APORTES):
        wb.defined_names['P_' + clave] = DefinedName('P_' + clave, attr_text='PARAMETROS!$C$%d' % (fila0 + j))
        wb.defined_names['P_' + clave + '_base'] = DefinedName('P_' + clave + '_base', attr_text='PARAMETROS!$D$%d' % (fila0 + j))
    primeras = ['LEEME', 'RESUMEN'] + (['MONTOS_GLOBALES'] if fila_glob else [])
    orden = primeras + [MESES[m - 1] for m in meses] + [n for n in wb.sheetnames if n not in primeras and n not in [MESES[m - 1] for m in meses]]
    wb._sheets = [wb[n] for n in orden]
    wb.active = len(primeras)
    wb.save(args.salida)
    return {'hijos': hijos, 'ayuda': ayuda, 'emps': emps, 'becas': becas, 'cuadro': cuadro, 'prueba': prueba, 'faltantes': falt}


def cabecera(ws, fila, valores, relleno=None):
    for j, v in enumerate(valores, 1):
        c = ws.cell(fila, j, v)
        c.font = BLANCO
        c.fill = relleno[j - 1] if isinstance(relleno, list) else (relleno or FILL['D'])
        c.alignment = Alignment(wrap_text=True, vertical='center')


def hoja_leeme(ws, args):
    ws.title = 'LEEME'
    t = [
        'COSTO LABORAL · una hoja por mes · montos en dólares',
        '',
        'Cómo está armado',
        '· Cada hoja de mes (ENERO, FEBRERO…) tiene una fila por colaborador. Arriba están la fecha de corte (último día del mes) y la tasa Bs/$ de ese mes.',
        '· Encabezado azul = dato del colaborador · naranja = monto que se carga · gris = fórmula (no se escribe encima).',
        '· La fila 6 dice, para cada concepto de pago, si es salarial (1) o no (0). Sale de la hoja CONCEPTOS: ahí se cambia el SI/NO.',
        '· «Cobrado con impacto salarial» = suma de los conceptos del mes marcados SI. Las comisiones solo cuentan si el «Canal de comisiones» de la persona está en PARAMETROS (canalesComisionSalarial, hoy TIENDA).',
        '· Alícuotas: días que le corresponden según su fecha de ingreso ÷ 12 × lo cobrado con impacto salarial ÷ 30.',
        '  Vacaciones y bono vacacional: 15 días + 1 por año cumplido, hasta 30. Utilidades: 120 días × lo cobrado con impacto salarial ÷ 30, pagadas completas en noviembre (proporcionales para quien entró en el año); en PARAMETROS se puede cambiar a ALÍCUOTA (÷ 12 cada mes). El salario integral siempre usa la alícuota.',
        '· Salario integral = lo cobrado con impacto salarial + alícuota de bono vacacional + alícuota de utilidades.',
        '· Prestaciones del mes = salario integral ÷ 30 × (5 días + días adicionales del año ÷ 12).',
        '· Aportes (IVSS, INCES, BANAVIH, Pensiones, FONA, Ciencia, Deporte) = porcentaje × base, ambos en PARAMETROS.',
        '· Renuncia = 30 días × años (fracción de más de 6 meses cuenta como año) × integral diario + vacaciones y bono vacacional fraccionados',
        '  + utilidades fraccionadas del año, todo con lo cobrado con impacto salarial del mes. Despido = renuncia + indemnización (igual a las prestaciones).',
        '· Útiles y juguetes salen de la hoja HIJOS (columna SI/NO) × precio por hijo de PARAMETROS.',
        '',
        'Cómo se usa',
        '1. Cada hoja de mes ya está armada, con su fecha de corte (C2). Cambia la tasa (C3) del mes si hace falta.',
        '2. Llena los montos naranja de ese mes. Edad, antigüedad, días, alícuotas, aportes y liquidación se recalculan solos.',
        '3. Las columnas van en bloques (fila 5): identificación, resumen, tiempo, pagos fijos, pagos variables, base salarial, alícuotas, aportes, beneficios y liquidación.',
        '',
        ('ATENCIÓN: LIBRO DE PRUEBA. Comisiones, jornadas, bonificación trimestral, tasa y salidas son FICTICIAS, solo para probar el tablero.'
         if args.prueba is not None else 'De dónde salieron los datos de %d' % args.anio),
        '· Colaboradores, salario en Bs, cestaticket, complemento, vehículo, bono y comisiones en $: CAC.',
        '· Comisiones en Bs y jornadas especiales: se cargan a mano cada mes (columnas naranja en Bs).',
        '· Ayuda escolar: solicitudes de pago de diciembre 2026 (Prosein y Austral). Combo de alimentos: $20 a todos. Beca: Samuel Herrera $100 al mes.',
        '· Útiles ($35 por hijo) se compran en junio y juguetes ($50 por hijo) en noviembre: en los demás meses salen en 0 (ver PARAMETROS).',
        '· Hijos: lista de Prosein y Austral con útiles y juguetes. Los padres que no se encontraron en el CAC quedan sin cédula en HIJOS.',
        '· Código GP: del más antiguo al más reciente según la fecha de ingreso; si dos ingresaron el mismo día, va primero la cédula menor.',
    ]
    for x in t:
        ws.append([x])
    ws['A1'].font = Font(bold=True, size=14)
    for r in (3, 17, 22):
        ws.cell(r, 1).font = Font(bold=True)
    ws.column_dimensions['A'].width = 150


def hoja_parametros(ws):
    ws.append(['PARÁMETROS GENERALES'])
    ws['A1'].font = Font(bold=True, size=12)
    cabecera(ws, 2, ['Parámetro', 'Valor', 'Descripción'], [FILL['D'], PatternFill('solid', fgColor=VERDE), FILL['D']])
    for clave, valor, desc in PARAMETROS:
        ws.append([clave, valor, desc])
    dv = DataValidation(type='list', formula1='"PRORRATEO,MES DE PAGO"')
    ws.add_data_validation(dv)
    dv.add('B%d' % (3 + [p[0] for p in PARAMETROS].index('modoAnuales')))
    dvu = DataValidation(type='list', formula1='"ALÍCUOTA,MES DE PAGO"')
    ws.add_data_validation(dvu)
    dvu.add('B%d' % (3 + [p[0] for p in PARAMETROS].index('modoUtilidades')))
    f0 = len(PARAMETROS) + 4
    ws.cell(f0, 1, 'APORTES DE LEY').font = Font(bold=True, size=12)
    cabecera(ws, f0 + 1, ['Clave', 'Aporte', 'Porcentaje', 'Base', 'Nota'], [FILL['D'], FILL['D'], PatternFill('solid', fgColor=VERDE), PatternFill('solid', fgColor=VERDE), FILL['D']])
    for j, (clave, nombre, pct, base, nota) in enumerate(APORTES):
        r = f0 + 2 + j
        for k, v in enumerate([clave, nombre, pct, base, nota], 1):
            ws.cell(r, k, v)
        ws.cell(r, 3).number_format = '0.0%'
    dv2 = DataValidation(type='list', formula1='"SALARIAL,REMUNERACION"', showErrorMessage=False)
    ws.add_data_validation(dv2)
    dv2.add('D%d:D%d' % (f0 + 2, f0 + 1 + len(APORTES)))
    ws.cell(f0 + 2 + len(APORTES), 1, 'Base SALARIAL = lo cobrado con impacto salarial · REMUNERACION = remuneración total del empleado · un número = monto fijo en $ por persona').font = Font(italic=True)
    for k, w in zip('ABCDE', [18, 22, 12, 16, 80]):
        ws.column_dimensions[k].width = w


def hoja_conceptos(ws):
    ws.append(['CONCEPTOS DE PAGO · ¿tienen impacto salarial?'])
    ws['A1'].font = Font(bold=True, size=12)
    cabecera(ws, 2, ['Clave', 'Concepto', 'Salarial (SI/NO)'], [FILL['D'], FILL['D'], PatternFill('solid', fgColor=VERDE)])
    for clave, nombre, s in CONCEPTOS:
        ws.append([clave, nombre, s])
    dv = DataValidation(type='list', formula1='"SI,NO"')
    ws.add_data_validation(dv)
    dv.add('C3:C%d' % (2 + len(CONCEPTOS)))
    for k, w in zip('ABC', [26, 30, 16]):
        ws.column_dimensions[k].width = w


def hoja_personal(ws, emps, razon):
    ws.append(['REGISTRO DE CÓDIGOS · un código por persona, no se reutiliza'])
    ws['A1'].font = Font(bold=True, size=12)
    cabecera(ws, 2, ['Código', 'C.I.', 'Nombre', 'Empresa', 'Fecha de ingreso', 'Estado'])
    for e in emps:
        ws.append([e['codigo'], e['clave'], e['nombre'], razon.get(e['empresaDetalle'], e['empresaDetalle']), fecha(e.get('fechaIngreso')), 'Activo'])
        ws.cell(ws.max_row, 5).number_format = 'DD/MM/YYYY'
    for k, w in zip('ABCDEF', [10, 12, 42, 12, 14, 10]):
        ws.column_dimensions[k].width = w
    ws.freeze_panes = 'A3'
    ws.auto_filter.ref = 'A2:F%d' % ws.max_row


def hoja_mes(ws, emps, razon, benef, cesta, variables, ayuda_por, becas, args, cuadro=None, mes=None, tasa=None, extra=None):
    mes = mes or args.mes
    tasa = tasa or args.tasa
    extra = extra or {}
    letra = {c[0]: get_column_letter(j) for j, c in enumerate(COLUMNAS, 1)}
    ultimo = calendar.monthrange(args.anio, mes)[1]
    ws['A1'] = 'COSTO LABORAL · %s %d' % (MESES[mes - 1], args.anio) + ('   ·   DATOS FICTICIOS DE PRUEBA' if args.prueba is not None else '')
    ws['A1'].font = Font(bold=True, size=14)
    ws['A2'], ws['C2'] = 'Fecha de corte', datetime.date(args.anio, mes, ultimo)
    ws['A3'], ws['C3'] = 'Tasa Bs/$', tasa
    ws['C2'].number_format = 'DD/MM/YYYY'
    for c in ('C2', 'C3'):
        ws[c].fill = PatternFill('solid', fgColor='FCE4D6')
        ws[c].font = Font(bold=True)
    n = len(emps)
    fin = FILA0 + n - 1
    ultimo_pago = REMUNERACION[-1]
    flags = '$%s$%d:$%s$%d' % (letra['salario'], FILA_FLAG, letra[ultimo_pago], FILA_FLAG)

    def formula(clave, plantilla, r):
        if plantilla == 'SALARIAL':
            canal = '%s%d' % (letra['canalComisiones'], r)
            fuera = 'AND(TRIM(%s)<>"",ISERROR(SEARCH(","&UPPER(TRIM(%s))&",",","&UPPER(SUBSTITUTE(P_canalesComisionSalarial,", ",","))&",")))' % (canal, canal)
            com = '%s%d*%s$%d+%s%d*%s$%d' % (letra['comisionesBs'], r, letra['comisionesBs'], FILA_FLAG, letra['comisionesUsd'], r, letra['comisionesUsd'], FILA_FLAG)
            return '=SUMPRODUCT(%s,%s%d:%s%d)-IF(%s,%s,0)' % (flags, letra['salario'], r, letra[ultimo_pago], r, fuera, com)
        if plantilla == 'REMUNERACION':
            return '=' + '+'.join('%s%d' % (letra[k], r) for k in REMUNERACION)
        if plantilla.startswith('APORTE:'):
            a = plantilla[7:]
            return '=IF(ISNUMBER(P_%s_base),P_%s_base,IF(P_%s_base="SALARIAL",%s%d,%s%d))*P_%s' % (a, a, a, letra['salarial'], r, letra['remuneracionEmpleado'], r, a)
        if plantilla.startswith('SUMA:'):   # suma los montos ($) entre dos columnas, sin las de cantidades
            a, b = plantilla[5:].split('..')
            claves = [c[0] for c in COLUMNAS]
            tramo = [c for c in COLUMNAS[claves.index(a):claves.index(b) + 1] if c[4] == 'M']
            return '=' + '+'.join('%s%d' % (letra[c[0]], r) for c in tramo)
        if plantilla.startswith('ANUAL:'):
            monto, mes = plantilla[6:].rsplit(':', 1)
            monto = re.sub(r'\{(\w+)\}', lambda m: '%s%d' % (letra[m[1]], r), monto)
            return '=IF(P_modoAnuales="PRORRATEO",%s/12,IF(MONTH($C$2)=%s,%s,0))' % (monto, mes, monto)
        f = re.sub(r'\{(\w+)\}', lambda m: '%s%d' % (letra[m[1]], r), plantilla)
        return '=' + f.replace('CORTE', '$C$2').replace('TASA', '$C$3')

    # fila de totales (SUBTOTAL respeta los filtros), números del manuscrito, banderas salariales y encabezados
    ws.cell(FILA_TOT, 1, 'TOTAL (filas visibles)').font = Font(bold=True)
    for j, (clave, num, cab, tipo, fmt, plantilla) in enumerate(COLUMNAS, 1):
        L = get_column_letter(j)
        if fmt == 'M' or tipo == 'B':
            c = ws.cell(FILA_TOT, j, '=SUBTOTAL(9,%s%d:%s%d)' % (L, FILA0, L, fin))
            c.number_format = FORMATO_M
            c.font = Font(bold=True)
        if clave in REMUNERACION:
            fila_c = 3 + [x[0] for x in CONCEPTOS].index(clave)
            c = ws.cell(FILA_FLAG, j, '=IF(CONCEPTOS!$C$%d="SI",1,0)' % fila_c)
            c.alignment = Alignment(horizontal='center')
            c.fill = PatternFill('solid', fgColor='E2EFDA')
    ws.cell(FILA_FLAG, 1, '¿Salarial? (1 = sí, sale de CONCEPTOS)').font = Font(italic=True, color='808080')
    cabecera(ws, FILA_CAB, [c[2] for c in COLUMNAS], [FILL[c[3]] for c in COLUMNAS])
    ws.row_dimensions[FILA_CAB].height = 48
    claves = [c[0] for c in COLUMNAS]
    for g, (inicio, nombre) in enumerate(GRUPOS):
        a = claves.index(inicio) + 1
        b = claves.index(GRUPOS[g + 1][0]) if g + 1 < len(GRUPOS) else len(COLUMNAS)
        c = ws.cell(FILA_NUM, a, nombre)
        c.font, c.alignment = BLANCO, Alignment(horizontal='center', vertical='center')
        for j in range(a, b + 1):
            ws.cell(FILA_NUM, j).fill = PatternFill('solid', fgColor=COLOR_GRUPO[g])
        if b > a:
            ws.merge_cells(start_row=FILA_NUM, start_column=a, end_row=FILA_NUM, end_column=b)

    for i, e in enumerate(emps):
        r = FILA0 + i
        k = e['clave']
        b = benef.get(k, {})
        v = variables.get(k, {})
        cu = (cuadro or {}).get(k)
        num = lambda x: float(x) if x not in (None, '') else 0.0
        datos = {
            'codigo': e['codigo'], 'cedula': k, 'nombre': e['nombre'], 'empresa': razon.get(e['empresaDetalle'], e['empresaDetalle']),
            'localidad': e.get('organizacion') or '', 'direccion': None, 'gerencia': e.get('departamento') or '', 'cargo': e.get('puesto') or '',
            'nivel': cu['nivel'] if cu else None, 'fechaIngreso': fecha(e.get('fechaIngreso')), 'sexo': e.get('genero') or '', 'fechaNacimiento': fecha(e.get('fechaNacimiento')),
            'salarioBs': num(e.get('salarioMensual')) if e.get('salarioMensual') not in (None, '') else None,
            'cestaticket': cesta, 'bonoEspecial': cu['bono'] if cu else num(b.get('bono')), 'complementoAlimentacion': num(b.get('complemento')),
            'comisionesBsBs': round(v.get('comisionesBsBs', 0), 2), 'comisionesUsd': num(b.get('comisiones')), 'ayudaVehiculo': num(b.get('vehiculo')),
            'jornadaBs': round(v.get('jornadaBs', 0), 2), 'beca': becas.get(k, 0), 'ayudaEscolar': ayuda_por.get(k, 0),
        }
        datos.update(extra.get(k, {}))
        for j, (clave, num_, cab, tipo, fmt, plantilla) in enumerate(COLUMNAS, 1):
            if tipo == 'F':
                c = ws.cell(r, j, formula(clave, plantilla, r))
            else:
                val = datos.get(clave)
                if val is None and tipo in ('V', 'B'):
                    val = 0
                c = ws.cell(r, j, val)
            c.number_format = FORMATO_M if fmt == 'M' else fmt

    # formato
    anchos = {'codigo': 9, 'cedula': 11, 'nombre': 36, 'empresa': 10, 'localidad': 22, 'gerencia': 24, 'cargo': 30, 'sexo': 10}
    for j, c in enumerate(COLUMNAS, 1):
        ws.column_dimensions[get_column_letter(j)].width = anchos.get(c[0], 13)
    ws.freeze_panes = '%s%d' % (letra['fechaIngreso'], FILA0)
    ws.auto_filter.ref = 'A%d:%s%d' % (FILA_CAB, get_column_letter(len(COLUMNAS)), fin)
    ws.conditional_formatting.add('A%d:%s%d' % (FILA0, get_column_letter(len(COLUMNAS)), fin),
                                  FormulaRule(formula=['MOD(ROW(),2)=0'], fill=PatternFill('solid', fgColor='F7F7F7')))
    gris = Side(style='thin', color='BFBFBF')
    for j in range(1, len(COLUMNAS) + 1):
        ws.cell(FILA_CAB, j).border = Border(bottom=gris)
    L = letra['costoTotal']
    for r in (FILA_TOT, FILA_CAB):
        ws['%s%d' % (L, r)].font = Font(bold=True, color='FFFFFF' if r == FILA_CAB else '000000', size=12 if r == FILA_TOT else 11)
    if args.variables:
        ws['%s%d' % (letra['comisionesBsBs'], FILA_CAB)].comment = Comment('Estimado con las nóminas especiales de %s. Reemplazar por lo real del mes.' % args.variables, 'Costo laboral')
        ws['%s%d' % (letra['jornadaBs'], FILA_CAB)].comment = Comment('Estimado con las nóminas especiales de %s. Reemplazar por lo real del mes.' % args.variables, 'Costo laboral')


def hoja_hijos(ws, hijos):
    ws.append(['C.I. trabajador', 'Trabajador (CAC)', 'Trabajador (en la lista)', 'Empresa', 'Localidad', 'Hijo', 'Fecha de nacimiento', 'Nivel / kit', 'Útiles (SI/NO)', 'Juguete (SI/NO)', 'Cruce con el CAC'])
    cabecera(ws, 1, [c.value for c in ws[1]], [FILL['D']] * 8 + [PatternFill('solid', fgColor=VERDE)] * 2 + [FILL['D']])
    for h in hijos:
        ws.append([h['cedula'], h['trabajadorCAC'], h['trabajador'], h['empresa'], h['localidad'], h['hijo'], h['nacimiento'], h['kit'], h['utiles'], h['juguete'], h['cruce']])
        ws.cell(ws.max_row, 7).number_format = 'DD/MM/YYYY'
        if not h['cedula']:
            for j in range(1, 12):
                ws.cell(ws.max_row, j).fill = PatternFill('solid', fgColor='FFF2CC')
    dv = DataValidation(type='list', formula1='"SI,NO"')
    ws.add_data_validation(dv)
    dv.add('I2:J1000')
    for k, w in zip('ABCDEFGHIJK', [12, 34, 30, 22, 18, 28, 13, 14, 10, 10, 40]):
        ws.column_dimensions[k].width = w
    ws.freeze_panes = 'A2'
    ws.auto_filter.ref = 'A1:K%d' % ws.max_row


def hoja_ayuda(ws, ayuda):
    ws.append(['C.I. trabajador', 'Trabajador (CAC)', 'Trabajador (en la solicitud)', 'Empresa', 'Colegio', 'Mensualidad $', 'Cruce con el CAC', 'Archivo'])
    cabecera(ws, 1, [c.value for c in ws[1]])
    for a in ayuda:
        ws.append([a['cedula'], a['trabajadorCAC'], a['trabajador'], a['empresa'], a['colegio'], a['monto'], a['cruce'], a['origen']])
        ws.cell(ws.max_row, 6).number_format = FORMATO_M
    for k, w in zip('ABCDEFGH', [12, 34, 26, 30, 40, 14, 18, 60]):
        ws.column_dimensions[k].width = w
    ws.freeze_panes = 'A2'


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--cac', required=True)
    ap.add_argument('--hijos')
    ap.add_argument('--ayuda', nargs='*')
    ap.add_argument('--cuadro', help='cuadro de HC (Plantilla_a_Dic...xlsx): de ahí salen solo el bono especial en $ y el nivel del cargo')
    ap.add_argument('--beca', nargs='*', help='"NOMBRE=monto"')
    ap.add_argument('--anio', type=int, required=True)
    ap.add_argument('--mes', type=int, default=1)
    ap.add_argument('--meses', help='meses a generar, por ejemplo 1-12 (una hoja por mes)')
    ap.add_argument('--prueba', type=int, help='semilla: llena montos FICTICIOS para probar el tablero')
    ap.add_argument('--tasa', type=float, required=True)
    ap.add_argument('--globales', help='archivo MONTOS_FALTANTES.xlsx: jornadas por empresa (montos globales) y bonificación trimestral por persona')
    ap.add_argument('--variables', help='opcional: mes AAAA-MM de las nóminas especiales para precargar comisiones y jornadas')
    ap.add_argument('--salida', required=True)
    ap.add_argument('--resumen', help='escribe un JSON con el cruce de nombres')
    a = ap.parse_args()
    r = construir(a)
    if a.resumen:
        json.dump({'hijos': r['hijos'], 'ayuda': r['ayuda'], 'codigos': [(e['codigo'], e['clave'], e['nombre'], e.get('fechaIngreso')) for e in r['emps']], 'becas': r['becas']},
                  open(a.resumen, 'w'), ensure_ascii=False, default=str, indent=1)
