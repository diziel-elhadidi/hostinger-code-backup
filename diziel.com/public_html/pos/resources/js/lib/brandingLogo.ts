import { publicPath } from '@/lib/publicPath';

/**
 * Optional static logo when the vendor API has no `logo_url` yet.
 *
 * Put your file here (served from the site root, respects Vite `base`):
 *   `public/branding/logo.png`   (recommended: PNG or WebP, ~200–480px wide, transparent OK)
 *
 * Or set a path / full URL in `.env`:
 *   `VITE_BRANDING_LOGO_URL=/branding/logo.svg`
 *   `VITE_BRANDING_LOGO_URL=https://cdn.example.com/logo.png`
 */
export function getDefaultBrandingLogoUrl(): string | undefined {
    const raw = (import.meta.env.VITE_BRANDING_LOGO_URL as string | undefined)?.trim();
    if (raw) {
        if (/^https?:\/\//i.test(raw)) return raw;
        const path = raw.startsWith('/') ? raw : `/${raw.replace(/^\//, '')}`;
        return publicPath(path);
    }
    return publicPath('/branding/logo.png');
}
