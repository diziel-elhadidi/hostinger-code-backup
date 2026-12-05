import { QueryClient } from '@tanstack/react-query';
import { persistQueryClient } from '@tanstack/query-persist-client-core';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';

function shouldRetry(failureCount: number, error: unknown): boolean {
    // Never retry 4xx — they're deterministic server decisions (auth, validation, not-found)
    const status = (error as { response?: { status?: number } })?.response?.status;
    if (status !== undefined && status >= 400 && status < 500) return false;
    return failureCount < 1;
}

export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 1000 * 60 * 2,
            gcTime:    1000 * 60 * 10,
            retry: shouldRetry,
            refetchOnWindowFocus: false,
            retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 10_000),
        },
        mutations: {
            retry: 0,
        },
    },
});

// Only persist stable reference data. Transactional, real-time, and
// paginated queries are deliberately excluded to avoid stale hydration.
const PERSIST_KEYS = new Set([
    'branches-simple',
    'branches-list',
    'branches-transfer',
    'pos-branches',
    'transfer-from-warehouses',
    'transfer-to-warehouses',
    'warehouses-simple',
    'stock-count-branches',
    'stock-count-warehouses',
    'roles',
    'products-lookup',
]);

const persister = createSyncStoragePersister({
    storage: window.localStorage,
    key: 'vendora_qc',
    throttleTime: 1_000,
});

persistQueryClient({
    queryClient,
    persister,
    maxAge: 10 * 60 * 1_000,
    dehydrateOptions: {
        shouldDehydrateQuery: (query) => {
            const key = query.queryKey[0];
            return typeof key === 'string' && PERSIST_KEYS.has(key);
        },
    },
});
