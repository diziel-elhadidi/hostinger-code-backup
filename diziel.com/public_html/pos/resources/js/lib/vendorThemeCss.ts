/** CSS custom properties set on `document.documentElement` for server-driven white-label. */
const VENDOR_STYLE_KEYS = [
    '--primary',
    '--primary-foreground',
    '--secondary',
    '--secondary-foreground',
    '--sidebar-primary',
    '--sidebar-primary-foreground',
] as const;

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** Relative luminance (sRGB), WCAG. */
function relativeLuminance(hex: string): number {
    const rgb = hexToRgb(hex);
    if (!rgb) return 0;
    const lin = (c: number) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    const R = lin(rgb.r);
    const G = lin(rgb.g);
    const B = lin(rgb.b);
    return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

export function contrastForegroundForBg(bgHex: string): string {
    return relativeLuminance(bgHex) > 0.45 ? '#0f172a' : '#ffffff';
}

export function applyVendorPalette(root: HTMLElement, primaryHex: string, secondaryHex: string): void {
    const p = /^#[0-9A-Fa-f]{6}$/.test(primaryHex) ? primaryHex : '#0f172a';
    const s = /^#[0-9A-Fa-f]{6}$/.test(secondaryHex) ? secondaryHex : '#64748b';
    root.style.setProperty('--primary', p);
    root.style.setProperty('--primary-foreground', contrastForegroundForBg(p));
    root.style.setProperty('--secondary', s);
    root.style.setProperty('--secondary-foreground', contrastForegroundForBg(s));
    root.style.setProperty('--sidebar-primary', p);
    root.style.setProperty('--sidebar-primary-foreground', contrastForegroundForBg(p));
}

export function clearVendorInlineTheme(root: HTMLElement): void {
    for (const k of VENDOR_STYLE_KEYS) {
        root.style.removeProperty(k);
    }
}
