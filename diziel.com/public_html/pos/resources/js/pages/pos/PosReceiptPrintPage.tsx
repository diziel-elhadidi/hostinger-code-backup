import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ReceiptPrint, {
    POS_RECEIPT_SESSION_KEY,
    isPosReceiptTransferToken,
    posReceiptLocalStorageKey,
    type PosReceiptSessionPayload,
} from '@/components/pos/ReceiptPrint';

export default function PosReceiptPrintPage() {
    const { t, i18n } = useTranslation();
    const [searchParams] = useSearchParams();
    const closeAfter = searchParams.get('close') === '1';
    const [payload, setPayload] = useState<PosReceiptSessionPayload | null | undefined>(undefined);

    useEffect(() => {
        const k = searchParams.get('k');
        try {
            if (k && isPosReceiptTransferToken(k)) {
                const lsKey = posReceiptLocalStorageKey(k);
                const raw = localStorage.getItem(lsKey);
                if (!raw) {
                    setPayload(null);
                    return;
                }
                const p = JSON.parse(raw) as PosReceiptSessionPayload;
                if (p?.v !== 1 || !p.order?.reference) {
                    setPayload(null);
                    return;
                }
                setPayload(p);
                return;
            }

            const raw = sessionStorage.getItem(POS_RECEIPT_SESSION_KEY);
            if (!raw) {
                setPayload(null);
                return;
            }
            const p = JSON.parse(raw) as PosReceiptSessionPayload;
            if (p?.v !== 1 || !p.order?.reference) {
                setPayload(null);
                return;
            }
            setPayload(p);
        } catch {
            setPayload(null);
        }
    }, [searchParams]);

    useEffect(() => {
        if (!payload?.locale) return;
        void i18n.changeLanguage(payload.locale);
    }, [payload?.locale, i18n]);

    useEffect(() => {
        document.body.classList.add('receipt-print-page');
        return () => {
            document.body.classList.remove('receipt-print-page');
        };
    }, []);

    if (payload === undefined) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-muted text-sm text-muted-foreground">
                {t('common.processing')}
            </div>
        );
    }

    if (!payload) {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg px-6 text-center">
                <p className="text-sm text-muted-foreground">{t('pos.receiptInvalidSession')}</p>
                <button
                    type="button"
                    className="rounded-lg border border-primary-border bg-bg px-4 py-2 text-xs font-medium text-text hover:bg-primary-bg hover:text-primary transition-colors"
                    onClick={() => window.close()}
                >
                    {t('common.close')}
                </button>
            </div>
        );
    }

    return (
        <div className="pos-receipt-standalone">
            <ReceiptPrint
                order={payload.order}
                location={payload.location}
                branding={payload.branding}
                currency={
                    typeof payload.currency === 'string' && /^[A-Za-z]{3}$/.test(payload.currency)
                        ? payload.currency.toUpperCase()
                        : 'USD'
                }
                autoPrint
                surface="standalone"
                closeWindowAfterPrint={closeAfter}
                onAfterPrint={() => {
                    try {
                        sessionStorage.removeItem(POS_RECEIPT_SESSION_KEY);
                    } catch {
                        /* ignore */
                    }
                    const token = searchParams.get('k');
                    if (token && isPosReceiptTransferToken(token)) {
                        try {
                            localStorage.removeItem(posReceiptLocalStorageKey(token));
                        } catch {
                            /* ignore */
                        }
                    }
                }}
            />
        </div>
    );
}
