import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type ColorPreset =
    | 'navy'
    | 'blue'
    | 'green'
    | 'orange'
    | 'purple'
    | 'red'
    | 'black'
    | 'white';

export type ColorMode = 'light' | 'dark';

/** Must match `persist.name` and blade inline script (mode + preset only in blade). */
export const THEME_STORAGE_KEY = 'dashboard-theme';

export function applyThemeToDocument(mode: ColorMode, preset: ColorPreset): void {
    const root = document.documentElement;
    root.setAttribute('data-theme', preset);
    root.classList.toggle('dark', mode === 'dark');
}

export interface ThemeSnapshot {
    mode: ColorMode;
    preset: ColorPreset;
}

function readPersisted(): ThemeSnapshot | null {
    try {
        const raw = localStorage.getItem(THEME_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as {
            state?: Partial<ThemeSnapshot> & { mode?: ColorMode; preset?: ColorPreset };
        };
        const state = parsed.state ?? {};
        return {
            mode: state.mode === 'dark' ? 'dark' : 'light',
            preset: (state.preset as ColorPreset) ?? 'navy',
        };
    } catch {
        return null;
    }
}

/** Sync DOM from persisted JSON (also used by blade bootstrap for colors). */
export function hydrateThemeFromStorage(): void {
    const s = readPersisted();
    if (!s) {
        applyThemeToDocument('light', 'navy');
        return;
    }
    applyThemeToDocument(s.mode, s.preset);
}

interface ThemeState extends ThemeSnapshot {
    setMode: (mode: ColorMode) => void;
    setPreset: (preset: ColorPreset) => void;
    toggleMode: () => void;
    /** Local UI preset + mode only (colors come from server / vendor CSS). */
    resetAll: () => void;
    restoreSnapshot: (s: ThemeSnapshot) => void;
}

const defaults: ThemeSnapshot = {
    mode: 'light',
    preset: 'navy',
};

export const useThemeStore = create<ThemeState>()(
    persist(
        (set, get) => ({
            ...defaults,
            setMode: (mode) => {
                set({ mode });
                applyThemeToDocument(mode, get().preset);
            },
            setPreset: (preset) => {
                set({ preset });
                applyThemeToDocument(get().mode, preset);
            },
            toggleMode: () => {
                const mode = get().mode === 'dark' ? 'light' : 'dark';
                set({ mode });
                applyThemeToDocument(mode, get().preset);
            },
            resetAll: () => {
                set({ ...defaults });
                applyThemeToDocument('light', 'navy');
            },
            restoreSnapshot: (s) => {
                set({ mode: s.mode, preset: s.preset });
                applyThemeToDocument(s.mode, s.preset);
            },
        }),
        {
            name: THEME_STORAGE_KEY,
            partialize: (s) => ({ mode: s.mode, preset: s.preset }),
            onRehydrateStorage: () => (state) => {
                if (state) applyThemeToDocument(state.mode, state.preset);
            },
        }
    )
);
