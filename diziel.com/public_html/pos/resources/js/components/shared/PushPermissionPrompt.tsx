import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Bell, X } from 'lucide-react';
import { isFcmClientConfigured, registerDevicePush } from '@/lib/fcmRegister';

const STORAGE_KEY = 'push_permission_prompt_v1';

export default function PushPermissionPrompt() {
    const { t } = useTranslation();
    const [visible, setVisible] = useState(false);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!isFcmClientConfigured()) return;
        if (typeof window === 'undefined' || !('Notification' in window)) return;
        if (localStorage.getItem(STORAGE_KEY) === 'dismissed') return;
        if (Notification.permission !== 'default') return;
        setVisible(true);
    }, []);

    if (!visible) return null;

    const dismiss = () => {
        localStorage.setItem(STORAGE_KEY, 'dismissed');
        setVisible(false);
    };

    const allow = async () => {
        setBusy(true);
        try {
            const perm = await Notification.requestPermission();
            if (perm === 'granted') {
                const r = await registerDevicePush();
                if (r === 'ok') {
                    sessionStorage.setItem('fcm_registered_session', '1');
                }
                if (r === 'ok' || r === 'skipped') {
                    dismiss();
                }
            }
        } finally {
            setBusy(false);
            if (Notification.permission !== 'default') dismiss();
        }
    };

    return (
        <div
            className="fixed bottom-4 left-4 z-[55] max-w-sm rounded-xl border border-primary-border bg-card p-4 shadow-lg transition-opacity duration-200"
            role="dialog"
            aria-labelledby="push-prompt-title"
        >
            <div className="flex gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-bg text-primary">
                    <Bell className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                    <p id="push-prompt-title" className="text-sm font-semibold text-text">
                        {t('push.promptTitle')}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                        {t('push.promptBody')}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void allow()}
                            className="h-8 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
                        >
                            {busy ? t('push.working') : t('push.allow')}
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={dismiss}
                            className="h-8 rounded-lg border border-primary-border px-3 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-text"
                        >
                            {t('push.notNow')}
                        </button>
                    </div>
                </div>
                <button
                    type="button"
                    aria-label={t('common.cancel')}
                    onClick={dismiss}
                    className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-text"
                >
                    <X className="h-4 w-4" />
                </button>
            </div>
        </div>
    );
}
