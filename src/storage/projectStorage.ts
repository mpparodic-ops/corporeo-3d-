import type { SavedManufacturingProfile, SavedProject } from '../types/corporeo';

const STORAGE_KEY = 'corporeo3d_active_project_v1';
const PROFILES_KEY = 'corporeo3d_manufacturing_profiles_v1';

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
