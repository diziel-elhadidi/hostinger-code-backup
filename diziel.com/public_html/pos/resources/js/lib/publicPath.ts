/**
 * Vite `base` (import.meta.env.BASE_URL), e.g. "/" or "/pos/public/".
 * Used for subdirectory deployments where the SPA is not at the domain root.
 */
function normalizeBase(input?: string | null): string {
    const raw = (input ?? '').trim();
    if (!raw || raw === '/') return '';
    const noTrail = raw.replace(/\/+$/, '');
    return noTrail.startsWith('/') ? noTrail : `/${noTrail}`;
}

function guessBaseFromLocationPathname(): string {
    if (typeof window === 'undefined') return '';

    const pathname = window.location.pathname || '/';
    // Longer / more specific segments first so `/pos/public/admin/dashboard` matches
    // `/admin` → base `/pos/public`, not `/dashboard` → wrong `/pos/public/admin`.
    const markers = [
        '/admin',
        '/store/',
        '/booking/',
        '/dashboard',
        '/login',
        '/orders',
        '/products',
        '/categories',
        '/inventory',
        '/customers',
        '/suppliers',
        '/reports',
        '/settings',
        '/notifications',
        '/pos',
    ];

    for (const marker of markers) {
        const idx = pathname.indexOf(marker);
        if (idx > 0) return normalizeBase(pathname.slice(0, idx));
        // Path starts with this marker at domain root (e.g. `/dashboard`): no subdirectory base.
        // Do NOT return '' for `/pos/...` here — that would drop `/pos/public` and break API URLs.
        if (idx === 0) continue;
    }

    return '';
}

export function getAppBasename(): string | undefined {
    const envBase = normalizeBase(import.meta.env.VITE_APP_BASE as string | undefined);
    if (envBase) return envBase;

    const viteBase = normalizeBase(import.meta.env.BASE_URL);
    if (viteBase) return viteBase;

    const inferred = guessBaseFromLocationPathname();
    return inferred || undefined;
}

/** Full path for window.location (includes app base). */
export function publicPath(path: string): string {
    const basename = getAppBasename() ?? '';
    const p = `/${path}`.replace(/\/{2,}/g, '/');
    return basename ? `${basename}${p}` : p;
}

/** Absolute app URL aware of subdirectory deployment and Vite basename. */
export function getPublicAppUrl(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;
    const relative = publicPath(path);
    if (typeof window === 'undefined') return relative;
    return new URL(relative, window.location.origin).toString();
}

export function getApiBaseUrl(): string {
    const basename = getAppBasename();
    return basename ? `${basename}/api` : '/api';
}

export function getAdminApiBaseUrl(): string {
    return `${getApiBaseUrl()}/admin`;
}

/**
 * Vendor logos from the API are usually absolute URLs from `Storage::url()`.
 * If `APP_URL` omits the app subdirectory (e.g. `/pos/public`), `/storage/...` may 404;
 * remap same-origin `/storage/...` to `basename + /storage/...`.
 */
export function resolveVendorMediaUrl(url: string | null | undefined): string | undefined {
    if (url == null || typeof url !== 'string') return undefined;
    const u = url.trim();
    if (!u) return undefined;

    if (!/^https?:\/\//i.test(u)) {
        if (typeof window === 'undefined') return u;
        const basename = getAppBasename() ?? '';
        if (u.startsWith('/')) {
            if (basename && u.startsWith('/storage/')) {
                return `${window.location.origin}${basename}${u}`;
            }
            return new URL(u, window.location.origin).href;
        }
        const path = u.replace(/^storage\//, '');
        return `${window.location.origin}${publicPath(`storage/${path}`)}`;
    }

    if (typeof window === 'undefined') return u;
    const basename = getAppBasename() ?? '';
    if (!basename) return u;

    try {
        const parsed = new URL(u);
        if (parsed.origin !== window.location.origin) return u;
        const p = parsed.pathname;
        if (p === basename || p.startsWith(`${basename}/`)) return u;
        if (p.startsWith('/storage/')) {
            parsed.pathname = `${basename}${p}`;
            return parsed.toString();
        }
    } catch {
        /* ignore */
    }
    return u;
}
