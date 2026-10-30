import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { useNotifyToastStore } from '@/stores/notifyToastStore';
import { cn } from '@/lib/utils';

export default function OrderInAppToasts() {
    const { toasts, dismiss } = useNotifyToastStore();
    const navigate = useNavigate();
    const { t, i18n } = useTranslation();
    const isRtl = i18n.dir() === 'rtl';

    useEffect(() => {
        if (!toasts.length) return;
        const t = setTimeout(() => {
            toasts.forEach((x) => dismiss(x.id));
        }, 8000);
        return () => clearTimeout(t);
    }, [toasts, dismiss]);

    if (!toasts.length) return null;

    return (
        <div
            className={cn(
                'fixed bottom-4 z-[60] flex max-w-sm flex-col gap-2 pointer-events-none',
                isRtl ? 'left-4' : 'right-4'
            )}
        >
            {toasts.map((toast) => (
                <div
                    key={toast.id}
                    className={cn(
                        'pointer-events-auto transition-opacity duration-200',
                        'rounded-xl border border-primary-border bg-card px-3 py-2.5 shadow-lg',
                    )}
                >
                    <div className="flex items-start gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                dismiss(toast.id);
                                if (toast.orderId) {
                                    navigate(`/orders?highlight=${encodeURIComponent(toast.orderId)}`);
                                }
                            }}
                            className={cn(
                                'flex-1 text-xs text-text leading-snug hover:underline',
                                isRtl ? 'text-right' : 'text-left'
                            )}
                        >
                            {toast.message}
                            {toast.orderId && (
                                <span className="mt-1 block text-[10px] font-medium text-primary">
                                    {t('notifications.viewOrder')}
                                </span>
                            )}
                        </button>
                        <button
                            type="button"
                            aria-label={t('common.close')}
                            onClick={() => dismiss(toast.id)}
                            className="rounded-md p-0.5 text-muted-foreground hover:bg-muted hover:text-text"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </div>
                </div>
            ))}
        </div>
    );
}
