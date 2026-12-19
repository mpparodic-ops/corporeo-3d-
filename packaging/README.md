# Compilación e instaladores independientes — CORP3D MP / CORP3D MP Trial

Un único proyecto genera dos ediciones aisladas sin duplicar código ni sobrescribir archivos de salida:

| Propiedad | CORP3D MP (FULL) | CORP3D MP Trial |
| --- | --- | --- |
| Variable de compilación | `VITE_APP_EDITION=full` (`.env.full`) | `VITE_APP_EDITION=trial` (`.env.trial`) |
| Script web | `npm run build:full` | `npm run build:trial` |
| Carpeta web generada | `dist-full/` | `dist-trial/` |
| Nombre comercial | `CORP3D MP` | `CORP3D MP Trial` |
| Identificador único | `com.metapixel.corp3dmp` | `com.metapixel.corp3dmp.trial` |
| Carpeta de instaladores | `release/full/` | `release/trial/` |
| Nombre de artefacto | `CORP3D-MP-<ver>-<os>-<arch>` | `CORP3D-MP-Trial-<ver>-<os>-<arch>` |

Al usar identificadores (`appId` / `identifier`), nombres comerciales, accesos directos y carpetas de salida diferentes, ambas ediciones pueden instalarse, actualizarse y ejecutarse simultáneamente en el mismo equipo sin interferirse.

## Electron Builder

```bash
# Versión FULL
npm run build:full
npx electron-builder --config packaging/electron-builder.full.json

# Versión TRIAL
npm run build:trial
npx electron-builder --config packaging/electron-builder.trial.json
```

## Tauri v2

```bash
# Versión FULL
npx tauri build --config packaging/tauri.full.conf.json

# Versión TRIAL
npx tauri build --config packaging/tauri.trial.conf.json
```

## Persistencia offline y evolución futura

- El registro de créditos diarios en TRIAL se guarda de forma independiente al proyecto (`corp3d_mp_trial_ledger_v1` + copia espejo con checksum FNV-1a y protección frente a retroceso de reloj).
- Borrar los datos de proyectos desde *Acerca de* no reinicia los tiempos de espera de créditos.
- La capa `LicenseValidationAdapter` en `src/license/licenseManager.ts` permite incorporar validación online o licencias firmadas en el futuro sin reescribir componentes ni controles de acceso.
