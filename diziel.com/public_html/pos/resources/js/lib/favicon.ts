import { publicPath } from '@/lib/publicPath';

const FALLBACK_FAVICON = publicPath('/branding/logo.png');

function upsertLink(rel: string, href: string): void {
    const selector = `link[rel="${rel}"]`;
    let link = document.head.querySelector<HTMLLinkElement>(selector);
    if (!link) {
        link = document.createElement('link');
        link.rel = rel;
        document.head.appendChild(link);
    }
    link.href = href;
}

export function setFavicon(url?: string | null): void {
    if (typeof document === 'undefined') return;
    const href = (url ?? '').trim() || FALLBACK_FAVICON;
    upsertLink('icon', href);
    upsertLink('shortcut icon', href);
    upsertLink('apple-touch-icon', href);
}

export function resetFavicon(): void {
    setFavicon(FALLBACK_FAVICON);
}
