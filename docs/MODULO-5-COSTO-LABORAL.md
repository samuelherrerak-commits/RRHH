# Módulo 5 · Costo laboral

Una fila por colaborador activo en nómina, con la cédula como llave. Todos los montos están en dólares y son mensuales. La lógica vive en `core/costo.js`.

## Hojas

| Hoja | Para qué |
|---|---|
| `COSTO_CONCEPTOS` | Un concepto por fila: `salarial` SI/NO, `periodicidad` (MENSUAL, TRIMESTRAL o ANUAL), `valor` por defecto, `aplicaA` (TODOS, GERENTES, MUJERES o INDIVIDUAL). En los aportes de ley, `valor` es el porcentaje y `base` es SALARIAL o REMUNERACION. |
| `COSTO_PARAMETROS` | `tasa` (Bs/$), `mesReferencia`, `fechaCorte` y los días de ley. |
| `COSTO_DATOS` | Una fila por cédula con lo que el CAC no tiene: dirección, código, nivel del cargo, bonificaciones y beneficios. Un monto propio manda sobre el valor por defecto. |

## De dónde sale cada dato

- Salario: `EMPLEADOS.salarioMensual` (Bs) dividido entre la tasa.
- Cestaticket: `OMEGA_CONFIG.cestaticket`.
- Complemento, vehículo, bono especial y comisiones en $: `OMEGA_BENEFICIOS`.
- Comisiones en Bs y jornadas especiales: `NOMINAS_ESPECIALES` del mes de referencia (sin las canceladas ni las rechazadas), divididas entre la tasa. La nómina se clasifica por su concepto: si dice «comisi», es comisión; si dice «jornada», es jornada especial.
- Todo lo demás se carga en `COSTO_DATOS`, o se toma del valor por defecto de `COSTO_CONCEPTOS`.

## Cálculo

- **Salario normal**: suma de los conceptos marcados `salarial = SI`. Salario diario = normal ÷ 30.
- **Días de vacaciones y de bono vacacional**: 15 más 1 por año cumplido, con tope de 30. **Utilidades**: 120 días.
- **Alícuotas mensuales**: diario × días ÷ 12.
- **Salario integral**: (diario + diario × días de bono vacacional ÷ 360 + diario × días de utilidades ÷ 360) × 30.
- **Prestaciones al mes**: integral diario × (5 + adicionales ÷ 12). Los adicionales son 2 × (años − 1) desde el segundo año, con tope de 30.
- **Aportes**: porcentaje × base. IVSS, INCES y BANAVIH entran en la col. 31. Pensiones, FONA, Ciencia y Deporte van aparte, como «aportes de ley».
- **Remuneración total empleado (col. 30)**: todo lo que se le paga al trabajador, llevado a mes.
- **Total empresa (col. 31)**: col. 30 + alícuotas + IVSS, INCES y BANAVIH.
- **Costo total mensual**: col. 31 + beneficios + aportes de ley. El costo anual es ese monto × 12.
- **Liquidación estimada a la fecha de corte** (no entra en el costo mensual):
  - Renuncia = 30 días × años (una fracción de más de 6 meses cuenta como año) × integral diario + vacaciones, bono vacacional y utilidades fraccionados.
  - Despido = renuncia + una indemnización igual a las prestaciones.

## Cambios al manuscrito

- La col. 57 es FONA.
- CAJA se elimina.
- Las cols. 34 y 60 se unifican en «Combo de alimentos».
- Las comisiones se separan en Bs (18a) y en $ (18b).
- Se agregan Estacionamiento (de la hoja 2) y el nivel del cargo.

## Libro mensual (Excel con fórmulas)

`costo/generar_excel.py` arma `Costo_Laboral_AAAA.xlsx` con una hoja por mes (ENERO, FEBRERO…). Cada fila es un colaborador; los datos que se cargan quedan como valores y todo lo demás es fórmula:

- **Arriba de la hoja**: fecha de corte (último día del mes, C2) y tasa Bs/$ del mes (C3). La fila 4 suma las filas visibles; la fila 6 marca con 1/0 qué conceptos son salariales (sale de la hoja CONCEPTOS).
- **Código** `GP-0001…`: del más antiguo al más reciente por fecha de ingreso (empate: cédula menor). El registro está en PERSONAL y no se reutiliza.
- **Edad y antigüedad**: `DATEDIF` contra la fecha de corte; los meses de servicio son completos al cierre del mes (`DATEDIF(ingreso; corte+1; "m")`).
- **Cobrado con impacto salarial**: `SUMAPRODUCTO` de la fila de banderas por los montos del mes.
- **Alícuotas**: días que le corresponden ÷ 12 × lo cobrado con impacto salarial ÷ 30 (vacaciones y bono vacacional: 15 + 1 por año, tope 30; utilidades: 120).
- **Aportes**: porcentaje × base (SALARIAL o REMUNERACION), ambos en PARAMETROS con nombre (`P_ivss`, `P_ivss_base`…).
- **Útiles y juguetes**: hijos marcados SI en la hoja HIJOS × precio por hijo; `P_modoAnuales` decide si se prorratean (÷12) o van completos en su mes de pago.
- **Renuncia y despido**: con lo cobrado con impacto salarial del mes, como en el motor.

Los nombres escritos a mano en las listas (hijos, ayuda escolar) se cruzan con el CAC tolerando errores de tipeo; lo que no cruza queda sin cédula y resaltado en amarillo.

Se verificó recalculando el libro con LibreOffice: las 4.152 cifras con fórmula de enero 2027 coinciden con `core/costo.js` (diferencia máxima de 2 centavos por redondeo).

## Dashboard (costo/costo-laboral.html)

Un solo archivo HTML, sin datos adentro. Se abre en el navegador y se carga el libro mensual (`Costo_Laboral_AAAA.xlsx`); el libro queda guardado solo en ese navegador.

- **Lectura:** `costo/libro.js` lee las hojas de mes (ENERO, FEBRERO…: fecha de corte en C2, tasa en C3, encabezados en la fila 7), PARAMETROS, CONCEPTOS e HIJOS. Toma solo los datos de carga; todo lo formulado (edad, antigüedad, alícuotas, aportes, liquidación, totales) se recalcula con `core/costo.js`, igual que el Excel.
- **Pestañas:** Resumen, Análisis (tabla cruzada con total, promedio, mediana, máximo, mínimo o % del total), Simulador, Mes a mes, Colaboradores y Configuración.
- **Simulador:** aumento en % (sobre salario, lo salarial, complemento o toda la remuneración), monto fijo por persona, tasa, SI/NO salarial, porcentajes de aportes, salidas (renuncia o despido: costo único, ahorro mensual y meses para recuperarlo) e ingresos. El alcance y las salidas se eligen con los filtros. No modifica el libro.
- **Configuración:** los SI/NO y los porcentajes se pueden ajustar en el navegador sin tocar el Excel; lo que deba quedar fijo se cambia en el libro.
- Se regenera con `npm run build:costo` (las pruebas verifican que esté al día).
