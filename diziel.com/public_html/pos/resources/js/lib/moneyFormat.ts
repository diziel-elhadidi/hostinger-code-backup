import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/stores/authStore';

export const DEFAULT_TENANT_CURRENCY = 'USD';

function shouldUseArabicDigits(locale?: string): boolean {
    return typeof locale === 'string' && locale.toLowerCase().startsWith('ar');
}

function toArabicDigits(input: string): string {
    const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return input.replace(/\d/g, (d) => arabicDigits[Number(d)] ?? d);
}

function normalizeCurrency(code: string | null | undefined): string {
    if (typeof code !== 'string' || !/^[A-Za-z]{3}$/.test(code)) {
        return DEFAULT_TENANT_CURRENCY;
    }
    return code.toUpperCase();
}

/** For callbacks / session payloads (outside React). */
export function getTenantCurrencyCode(): string {
    return normalizeCurrency(useAuthStore.getState().user?.currency);
}

/** Plain integers / decimals (counts, quantities) — matches currency digit style for Arabic. */
export function formatPlainNumber(value: number, locale: string): string {
    const useArabicDigits = shouldUseArabicDigits(locale);
    try {
        const formatted = new Intl.NumberFormat(locale, {
            ...(useArabicDigits ? { numberingSystem: 'arab' } : {}),
        }).format(value);
        return useArabicDigits ? toArabicDigits(formatted) : formatted;
    } catch {
        const fallback = String(value);
        return useArabicDigits ? toArabicDigits(fallback) : fallback;
    }
}

export function formatMoneyAmount(
    value: number,
    currency: string,
    locale?: string,
    opts?: { minimumFractionDigits?: number; maximumFractionDigits?: number },
): string {
    const cur = normalizeCurrency(currency);
    const min = opts?.minimumFractionDigits ?? 2;
    const max = opts?.maximumFractionDigits ?? 2;
    const loc = locale ?? 'en-US';
    const useArabicDigits = shouldUseArabicDigits(loc);
    try {
        const formatted = new Intl.NumberFormat(loc, {
            style: 'currency',
            currency: cur,
            minimumFractionDigits: min,
            maximumFractionDigits: max,
            ...(useArabicDigits ? { numberingSystem: 'arab' } : {}),
        }).format(value);
        return useArabicDigits ? toArabicDigits(formatted) : formatted;
    } catch {
        const fallback = `${cur} ${value.toFixed(max)}`;
        return useArabicDigits ? toArabicDigits(fallback) : fallback;
    }
}

export function useTenantCurrency(): string {
    return useAuthStore((s) => normalizeCurrency(s.user?.currency));
}

export function useFormatMoney() {
    const currency = useTenantCurrency();
    const { i18n } = useTranslation();
    const locale = i18n.language?.startsWith('ar') ? 'ar-EG' : undefined;

    return useCallback(
        (value: number, opts?: { minimumFractionDigits?: number; maximumFractionDigits?: number }) =>
            formatMoneyAmount(value, currency, locale, opts),
        [currency, locale],
    );
}

export function useFormatMoneyShort() {
    const currency = useTenantCurrency();
    const { i18n } = useTranslation();
    const locale = i18n.language?.startsWith('ar') ? 'ar-EG' : undefined;

    return useCallback(
        (value: number) =>
            formatMoneyAmount(value, currency, locale, {
                minimumFractionDigits: 0,
                maximumFractionDigits: 0,
            }),
        [currency, locale],
    );
}

/** Compact symbol (e.g. narrow) for dense UI — still uses tenant currency. */
export function useFormatMoneyCompact() {
    const currency = useTenantCurrency();
    const { i18n } = useTranslation();
    const locale = i18n.language?.startsWith('ar') ? 'ar-EG' : undefined;

    return useMemo(
        () =>
            (value: number, opts?: { minimumFractionDigits?: number; maximumFractionDigits?: number }) => {
                const min = opts?.minimumFractionDigits ?? 2;
                const max = opts?.maximumFractionDigits ?? 2;
                const useArabicDigits = shouldUseArabicDigits(locale);
                try {
                    const formatted = new Intl.NumberFormat(locale ?? 'en-US', {
                        style: 'currency',
                        currency,
                        currencyDisplay: 'narrowSymbol',
                        minimumFractionDigits: min,
                        maximumFractionDigits: max,
                        ...(useArabicDigits ? { numberingSystem: 'arab' } : {}),
                    }).format(value);
                    return useArabicDigits ? toArabicDigits(formatted) : formatted;
                } catch {
                    return formatMoneyAmount(value, currency, locale, opts);
                }
            },
        [currency, locale],
    );
}
