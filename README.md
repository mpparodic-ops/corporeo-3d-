# CORPOREO 3D

Aplicación web profesional de diseño CAD paramétrico para fabricación de **letras corpóreas luminosas** mediante **impresión 3D FDM** y corte de acrílico frontal a partir de archivos **DXF 2D**.

## Requisitos e inicio rápido

Asegúrate de tener Node.js v20+ en tu `PATH` (si se instaló localmente en `~/.local/node/bin`, agrégalo a tu sesión):

```bash
export PATH="$HOME/.local/node/bin:$PATH"
npm install
npm run dev
```

Abre la URL local indicada por Vite (por defecto `http://127.0.0.1:5173`).

## Pruebas automatizadas y compilación

```bash
# Ejecutar suite de pruebas DXF, geometría Manifold, LEDs, validación y STL
npm test

# Verificación estricta de TypeScript y build de producción
npm run build
```

## Estructura principal

- `src/cad/dxfImporter.ts`: Lectura DXF (`LINE`, `LWPOLYLINE`, `POLYLINE`, `ARC`, `CIRCLE`, `ELLIPSE`, `SPLINE`, `INSERT`, `$INSUNITS`).
- `src/cad/contourBuilder.ts`: Costura de contornos, detección de trazos abiertos, jerarquía exterior/contraformas y agrupación por letra.
- `src/cad/offsetEngine.ts`: Operaciones 2D con `CrossSection` (Manifold/Clipper2).
- `src/cad/bodyGenerator.ts`: Cuerpo perimetral hueco, labio de retención frontal, recepción trasera y perforaciones de fijación.
- `src/cad/acrylicGenerator.ts`: Acrílico compensado y verificación de escalón de apoyo.
- `src/cad/baseGenerator.ts`: Base desmontable con pestaña de encastre perimetral, salida de cable y alojamientos de tornillos.
- `src/cad/fastenerGenerator.ts`: Planificación de tornillería normalizada (`M2.5`, `M3`, `M4`) con insertos térmicos y márgenes de seguridad.
- `src/cad/ledDistributor.ts`: Grilla automática multi-ángulo para módulos LED evitando colisiones y cálculo de potencia/corriente.
- `src/cad/geometryValidator.ts`: Validación Semáforo (Verde / Amarillo / Rojo) y bloqueo de exportaciones defectuosas.
- `src/cad/stlExporter.ts` / `dxfExporter.ts` / `threeMfExporter.ts`: Exportadores binarios STL, DXF R2000 en mm, 3MF y paquete ZIP.
- `src/workers/geometry.worker.ts`: Ejecución asíncrona fuera del hilo principal.

## Limitaciones conocidas (MVP v0.1)

- **División automática de piezas grandes**: Si una letra excede el volumen de cama configurado (`bedWidthMm × bedDepthMm`), el sistema advierte en amarillo y conserva la geometría original en mm sin seccionarla automáticamente.
- **Trazos extremadamente delgados**: Si `2 × (wallThicknessMm + acrylicStepWidthMm)` supera el ancho local de un trazo, la ventana frontal colapsa y el validador bloquea la exportación STL en rojo hasta ajustar parámetros.
- **Texto DXF sin convertir a curvas (`TEXT` / `MTEXT`)**: Deben convertirse a curvas/polilíneas en CorelDRAW o CAD antes de exportar el DXF.
# corporeo-3d-
# corporeo-3d-
