const KEY = 'highlight_order_ids';

export function queueOrderHighlights(ids: string[]): void {
    if (!ids.length || typeof sessionStorage === 'undefined') return;
    try {
        const prev = sessionStorage.getItem(KEY);
        const merged = [...(prev ? (JSON.parse(prev) as string[]) : []), ...ids];
        sessionStorage.setItem(KEY, JSON.stringify([...new Set(merged)]));
    } catch {
        sessionStorage.setItem(KEY, JSON.stringify(ids));
    }
}
