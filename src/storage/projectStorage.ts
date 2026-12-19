import { DEFAULT_COMBINED_PROFILES } from '../cad/materialProfiles';
import type {
  CombinedManufacturingProfile,
  SavedManufacturingProfile,
  SavedProject,
} from '../types/corporeo';
import type { SavedStudioView } from '../types/studio';

const STORAGE_KEY = 'corporeo3d_active_project_v1';
const PROFILES_KEY = 'corporeo3d_manufacturing_profiles_v1';
const COMBO_PROFILES_KEY = 'corporeo3d_combined_profiles_v1';
const STUDIO_VIEWS_KEY = 'corporeo3d_studio_views_v1';

export function saveProjectToLocalStorage(project: SavedProject): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch {
    // Ignore quota errors if a gigantic DXF exceeds localStorage limit
  }
}

export function loadProjectFromLocalStorage(): SavedProject | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedProject;
    if (parsed && parsed.version === 1 && typeof parsed.dxfText === 'string' && parsed.params) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearProjectFromLocalStorage(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadManufacturingProfiles(): SavedManufacturingProfile[] {
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedManufacturingProfile[]) : [];
  } catch {
    return [];
  }
}

export function saveManufacturingProfile(profile: SavedManufacturingProfile): SavedManufacturingProfile[] {
  const existing = loadManufacturingProfiles().filter((p) => p.id !== profile.id);
  const next = [profile, ...existing].slice(0, 20);
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function deleteManufacturingProfile(profileId: string): SavedManufacturingProfile[] {
  const next = loadManufacturingProfiles().filter((p) => p.id !== profileId);
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

function readStoredComboProfiles(): CombinedManufacturingProfile[] {
  try {
    const raw = localStorage.getItem(COMBO_PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CombinedManufacturingProfile[]) : [];
  } catch {
    return [];
  }
}

function writeStoredComboProfiles(items: CombinedManufacturingProfile[]): void {
  try {
    localStorage.setItem(COMBO_PROFILES_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota errors
  }
}

/**
 * Loads all combined Printer + Filament profiles: the 6 built-in presets
 * (with any user edits overlaid by id) plus user-created/duplicated custom profiles.
 */
export function loadCombinedProfiles(): CombinedManufacturingProfile[] {
  const stored = readStoredComboProfiles();
  const byId = new Map<string, CombinedManufacturingProfile>();
  for (const b of DEFAULT_COMBINED_PROFILES) {
    byId.set(b.id, b);
  }
  for (const s of stored) {
    if (s && s.id && s.printerModel && s.material) {
      byId.set(s.id, s);
    }
  }
  return Array.from(byId.values());
}

export function saveCombinedProfile(
  profile: CombinedManufacturingProfile
): CombinedManufacturingProfile[] {
  const updated: CombinedManufacturingProfile = {
    ...profile,
    updatedAt: new Date().toISOString(),
  };
  const stored = readStoredComboProfiles().filter((p) => p.id !== updated.id);
  writeStoredComboProfiles([updated, ...stored]);
  return loadCombinedProfiles();
}

export function duplicateCombinedProfile(
  source: CombinedManufacturingProfile,
  newName?: string
): { created: CombinedManufacturingProfile; profiles: CombinedManufacturingProfile[] } {
  const created: CombinedManufacturingProfile = {
    ...source,
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: newName?.trim() || `${source.name} (Copia)`,
    isBuiltIn: false,
    updatedAt: new Date().toISOString(),
  };
  const profiles = saveCombinedProfile(created);
  return { created, profiles };
}

export function deleteCombinedProfile(profileId: string): CombinedManufacturingProfile[] {
  const isBuiltIn = DEFAULT_COMBINED_PROFILES.some((b) => b.id === profileId);
  const stored = readStoredComboProfiles().filter((p) => p.id !== profileId);
  // Deleting a built-in override restores its factory defaults cleanly
  writeStoredComboProfiles(stored);
  void isBuiltIn;
  return loadCombinedProfiles();
}

export function exportCombinedProfilesJson(profiles: CombinedManufacturingProfile[]): string {
  return JSON.stringify(
    {
      format: 'corporeo3d-manufacturing-profiles',
      version: 1,
      exportedAt: new Date().toISOString(),
      profiles,
    },
    null,
    2
  );
}

export function importCombinedProfilesJson(rawText: string): CombinedManufacturingProfile[] {
  const parsed = JSON.parse(rawText) as {
    format?: string;
    profiles?: CombinedManufacturingProfile[];
  };
  const list = Array.isArray(parsed)
    ? (parsed as CombinedManufacturingProfile[])
    : Array.isArray(parsed?.profiles)
      ? parsed.profiles
      : null;
  if (!list || list.length === 0) {
    throw new Error('El archivo JSON no contiene perfiles de fabricación válidos.');
  }
  const stored = readStoredComboProfiles();
  const map = new Map<string, CombinedManufacturingProfile>();
  for (const s of stored) map.set(s.id, s);
  for (const item of list) {
    if (!item || typeof item.id !== 'string' || !item.printerModel || !item.material) {
      continue;
    }
    map.set(item.id, {
      ...item,
      updatedAt: new Date().toISOString(),
    });
  }
  writeStoredComboProfiles(Array.from(map.values()));
  return loadCombinedProfiles();
}

export function downloadBlob(
  data: BlobPart | Uint8Array,
  fileName: string,
  mimeType = 'application/octet-stream'
): void {
  const part: BlobPart =
    data instanceof Uint8Array ? new Uint8Array(data) : data;
  const blob = new Blob([part], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function loadSavedStudioViews(): SavedStudioView[] {
  try {
    const raw = localStorage.getItem(STUDIO_VIEWS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedStudioView[]) : [];
  } catch {
    return [];
  }
}

export function saveStudioView(view: SavedStudioView): SavedStudioView[] {
  const existing = loadSavedStudioViews().filter((v) => v.id !== view.id);
  const next = [view, ...existing].slice(0, 24);
  try {
    localStorage.setItem(STUDIO_VIEWS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function deleteStudioView(viewId: string): SavedStudioView[] {
  const next = loadSavedStudioViews().filter((v) => v.id !== viewId);
  try {
    localStorage.setItem(STUDIO_VIEWS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

