import type { SavedProject } from '../types/corporeo';

const STORAGE_KEY = 'corporeo3d_active_project_v1';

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
