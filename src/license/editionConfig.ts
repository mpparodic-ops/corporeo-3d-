export type AppEdition = 'full' | 'trial';

export type ProFeatureId =
  | 'export_stl'
  | 'export_dxf'
  | 'export_3mf_pack'
  | 'export_assembly_anim'
  | 'export_studio_render'
  | 'export_commercial_pack';

export const CREDIT_RENEWAL_MS = 24 * 60 * 60 * 1000; // 24 horas exactas

export interface ProFeatureDefinition {
  id: ProFeatureId;
  label: string;
  shortLabel: string;
  description: string;
  includes: string;
  blockedTitle: string;
  dailyCredits: number;
  renewalMs: number;
}

export interface EditionMetadata {
  edition: AppEdition;
  productName: string;
  windowTitle: string;
  appId: string;
  version: string;
  upgradeEmail: string;
  authorLabel: string;
}

export const PRO_FEATURES: readonly ProFeatureDefinition[] = [
  {
    id: 'export_stl',
    label: 'Exportación STL',
    shortLabel: 'STL',
    description: 'Generación y descarga de modelos 3D listos para impresión FDM.',
    includes: 'Cuerpo STL, Base STL, Retenedor STL y Probetas de calibración STL.',
    blockedTitle: 'Ya utilizaste la exportación STL de hoy.',
    dailyCredits: 1,
    renewalMs: CREDIT_RENEWAL_MS,
  },
  {
    id: 'export_dxf',
    label: 'Exportación DXF vectorial',
    shortLabel: 'DXF',
    description: 'Archivos vectoriales para corte láser o CNC del acrílico frontal.',
    includes: 'Contorno DXF compensado para acrílico.',
    blockedTitle: 'Ya utilizaste la exportación DXF de hoy.',
    dailyCredits: 1,
    renewalMs: CREDIT_RENEWAL_MS,
  },
  {
    id: 'export_3mf_pack',
    label: 'Paquetes 3MF y ZIP de fabricación',
    shortLabel: '3MF / ZIP',
    description: 'Platos preparados para Bambu Studio / OrcaSlicer y paquetes organizados.',
    includes: 'Archivo .3mf, envío a laminadores, ZIP de letra, ZIP completo y lote de todas las letras.',
    blockedTitle: 'Ya utilizaste el crédito de exportación 3MF / ZIP de hoy.',
    dailyCredits: 1,
    renewalMs: CREDIT_RENEWAL_MS,
  },
  {
    id: 'export_assembly_anim',
    label: 'Exportación de animación de montaje',
    shortLabel: 'Animación',
    description: 'Video MP4/WebM, GIF animado o secuencia PNG del armado paso a paso.',
    includes: 'Video/GIF/PNG de la secuencia de montaje y vista explosionada.',
    blockedTitle: 'Ya utilizaste la exportación de animación de montaje de hoy.',
    dailyCredits: 1,
    renewalMs: CREDIT_RENEWAL_MS,
  },
  {
    id: 'export_studio_render',
    label: 'Render PBR y serie multiángulo',
    shortLabel: 'Render PBR',
    description: 'Imágenes fotorrealistas en alta resolución (HD/4K) y packs de vistas.',
    includes: 'Render individual HD/4K y serie de 4 vistas multiángulo (ZIP) en Presentación.',
    blockedTitle: 'Ya utilizaste el render fotorrealista de hoy.',
    dailyCredits: 1,
    renewalMs: CREDIT_RENEWAL_MS,
  },
  {
    id: 'export_commercial_pack',
    label: 'Entregables de Escenario Comercial',
    shortLabel: 'Escenario',
    description: 'Exportaciones finales del fotomontaje sobre fachadas reales.',
    includes: 'Imagen compuesta, Antes/Después, 4 vistas ZIP, video comercial y ficha PDF.',
    blockedTitle: 'Ya utilizaste el crédito de entregables de Escenario Comercial de hoy.',
    dailyCredits: 1,
    renewalMs: CREDIT_RENEWAL_MS,
  },
] as const;

export const PRO_FEATURE_MAP: Record<ProFeatureId, ProFeatureDefinition> = PRO_FEATURES.reduce(
  (acc, f) => {
    acc[f.id] = f;
    return acc;
  },
  {} as Record<ProFeatureId, ProFeatureDefinition>
);

export const FREE_FEATURES: readonly { label: string; detail: string }[] = [
  {
    label: 'Importación DXF y proyectos de prueba',
    detail: 'Cargá tus propios archivos DXF o los modelos de demostración sin límites.',
  },
  {
    label: 'Visualización 2D y 3D interactiva',
    detail: 'Explorá, girá, aislá componentes, inspeccioná encastres y medí cotas.',
  },
  {
    label: 'Diseño paramétrico completo',
    detail: 'Ajustá alturas, paredes, profundidades, holguras, LEDs, acrílico y sellado.',
  },
  {
    label: 'Sistemas constructivos y perfiles',
    detail: 'Alterná entre Mixto con tornillos, Snap-Fit e Híbrido; configurá P1S y Neptune 4 Plus.',
  },
  {
    label: 'Vista previa de cama, montaje y estudio',
    detail: 'Reproducí la animación de armado, probá materiales PBR y componé el Escenario Comercial.',
  },
  {
    label: 'Respaldos y documentación de taller',
    detail: 'Guardá/abrí proyectos .json, perfiles y descargá memoria técnica .txt sin restricciones.',
  },
] as const;

export function resolveConfiguredEdition(raw?: string | undefined): AppEdition {
  const normalized = (raw ?? '').trim().toLowerCase();
  if (normalized === 'trial') return 'trial';
  return 'full';
}

export const CURRENT_EDITION: AppEdition = resolveConfiguredEdition(
  import.meta.env.VITE_APP_EDITION
);

export function getEditionMetadata(edition: AppEdition = CURRENT_EDITION): EditionMetadata {
  if (edition === 'trial') {
    return {
      edition: 'trial',
      productName: 'CORP3D MP Trial',
      windowTitle: 'CORP3D MP Trial — Versión de prueba · META PIXEL',
      appId: 'com.metapixel.corp3dmp.trial',
      version: '2.6.0-trial',
      upgradeEmail: 'mpparodic@gmail.com',
      authorLabel: 'Mariano Parodi (MP) — META PIXEL',
    };
  }
  return {
    edition: 'full',
    productName: 'CORP3D MP',
    windowTitle: 'CORP3D MP — Estudio Digital de Fabricación · META PIXEL',
    appId: 'com.metapixel.corp3dmp',
    version: '2.6.0',
    upgradeEmail: 'mpparodic@gmail.com',
    authorLabel: 'Mariano Parodi (MP) — META PIXEL',
  };
}
