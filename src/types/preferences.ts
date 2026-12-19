export type UiTheme = 'light' | 'dark';

export interface UiPreferences {
  theme: UiTheme;
  highContrast: boolean;
  reducedMotion: boolean;
  showContextualHints: boolean;
}

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  theme: 'light',
  highContrast: false,
  reducedMotion: false,
  showContextualHints: true,
};

const PREFS_KEY = 'corporeo3d_ui_preferences_v1';

export function loadUiPreferences(): UiPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_UI_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      highContrast: Boolean(parsed.highContrast),
      reducedMotion: Boolean(parsed.reducedMotion),
      showContextualHints:
        typeof parsed.showContextualHints === 'boolean' ? parsed.showContextualHints : true,
    };
  } catch {
    return DEFAULT_UI_PREFERENCES;
  }
}

export function saveUiPreferences(prefs: UiPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAllLocalAppData(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('corporeo3d_')) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}
