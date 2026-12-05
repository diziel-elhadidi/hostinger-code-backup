import type { QueryClient } from '@tanstack/react-query';

/**
 * Centralized cache invalidation matrix.
 *
 * Each resource key covers ALL query families that read that resource,
 * including POS-specific keys and form dropdown caches. Without this,
 * individual mutations can only see the query keys used on their own page.
 */
export function invalidateResource(
    qc: QueryClient,
    resource: 'products' | 'categories' | 'warehouses' | 'orders' | 'transfers' | 'customers' | 'suppliers',
): void {
    switch (resource) {
        case 'products':
            qc.invalidateQueries({ queryKey: ['products'] });
            qc.invalidateQueries({ queryKey: ['products-lookup'] });
            qc.invalidateQueries({ queryKey: ['pos-products'] });
            break;
        case 'categories':
            qc.invalidateQueries({ queryKey: ['categories'] });
            qc.invalidateQueries({ queryKey: ['pos-categories'] });
            break;
        case 'warehouses':
            qc.invalidateQueries({ queryKey: ['warehouses'] });
            qc.invalidateQueries({ queryKey: ['warehouses-simple'] });
            qc.invalidateQueries({ queryKey: ['transfer-from-warehouses'] });
            qc.invalidateQueries({ queryKey: ['transfer-to-warehouses'] });
            qc.invalidateQueries({ queryKey: ['pos-warehouses'] });
            qc.invalidateQueries({ queryKey: ['stock-count-warehouses'] });
            break;
        case 'orders':
            qc.invalidateQueries({ queryKey: ['orders'] });
            break;
        case 'transfers':
            qc.invalidateQueries({ queryKey: ['transfers'] });
            qc.invalidateQueries({ queryKey: ['transfer-source-stock'] });
            break;
        case 'customers':
            qc.invalidateQueries({ queryKey: ['customers'] });
            qc.invalidateQueries({ queryKey: ['pos-customers'] });
            break;
        case 'suppliers':
            qc.invalidateQueries({ queryKey: ['suppliers'] });
            qc.invalidateQueries({ queryKey: ['supplier-ledger'] });
            qc.invalidateQueries({ queryKey: ['supplier-aging'] });
            break;
    }
}
