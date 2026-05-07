# Análisis del Excel

Fuente:

- `PLANEADOR MENSUAL 2026.xlsx`

## Hojas

- `LÉEME - INSTRUCCIONES`
- `ENE`
- `FEB`
- `MAR`
- `ABR`
- `MAY`

## Estructura funcional por hoja mensual

1. Ingresos
2. KPIs superiores
3. Pagos programados
4. Presupuesto mensual de gastos
5. Ahorros
6. Deudas
7. Registro de transacciones
8. Ranking de gasto por categoría
9. Resumen `Presupuesto vs Real`
10. Balance diario

## Lógica detectada

- `real` de pagos, gastos, ahorros y deudas se calcula desde transacciones por coincidencia textual de categoría
- `gastos reales totales` es la suma de transacciones del período
- `disponible para gastar = ingresos reales - gastos reales`
- `disponible para presupuestar = ingresos reales - presupuesto total`
- `balance diario` recorre 31 días desde `fecha inicio`

## Observaciones importantes

- El período financiero no coincide siempre con el mes calendario.
- Mayo 2026 está cargado como proyección: ingresos reales ya registrados y gran parte del gasto real en `0`.
- Existen filas vacías y casos donde un nombre puede repetirse; la app conserva esa lógica.

El volcado estructurado completo está en `docs/excel-analysis.json`.
