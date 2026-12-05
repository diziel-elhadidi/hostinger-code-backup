import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useFormatMoney, useFormatMoneyShort } from '@/lib/moneyFormat';

export interface TenantMoneyValue {
    format: (n: number, opts?: { minimumFractionDigits?: number; maximumFractionDigits?: number }) => string;
    formatShort: (n: number) => string;
}

const TenantMoneyContext = createContext<TenantMoneyValue | null>(null);

export function TenantMoneyProvider({ children }: { children: ReactNode }) {
    const format = useFormatMoney();
    const formatShort = useFormatMoneyShort();
    const value = useMemo(
        () => ({
            format,
            formatShort,
        }),
        [format, formatShort],
    );

    return <TenantMoneyContext.Provider value={value}>{children}</TenantMoneyContext.Provider>;
}

export function useTenantMoney(): TenantMoneyValue {
    const ctx = useContext(TenantMoneyContext);
    if (!ctx) {
        throw new Error('useTenantMoney must be used within TenantMoneyProvider');
    }
    return ctx;
}
