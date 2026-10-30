import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Languages } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function LanguageSwitcher({ className }: { className?: string }) {
    const { i18n, t } = useTranslation();
    const current = i18n.resolvedLanguage === 'en' ? 'en' : 'ar';
    const [open, setOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onOutsideClick = (event: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', onOutsideClick);
        return () => document.removeEventListener('mousedown', onOutsideClick);
    }, [open]);

    const setLanguage = (lang: 'ar' | 'en') => {
        i18n.changeLanguage(lang);
        setOpen(false);
    };

    return (
        <div ref={menuRef} className={cn('relative', className)}>
            <button
                type="button"
                onClick={() => setOpen((prev) => !prev)}
                title={t('topbar.language')}
                className={cn(
                    'flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium',
                    'text-muted-foreground hover:text-text hover:bg-accent transition-colors'
                )}
            >
                <Languages size={15} />
                <span>{current === 'ar' ? t('lang.ar') : t('lang.en')}</span>
                <ChevronDown size={13} className={cn('transition-transform', open && 'rotate-180')} />
            </button>

            {open && (
                <div className="absolute top-full end-0 z-50 mt-1.5 w-40 rounded-xl border border-primary-border bg-popover p-1 shadow-lg">
                    <button
                        type="button"
                        onClick={() => setLanguage('ar')}
                        className={cn(
                            'flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm transition-colors',
                            current === 'ar' ? 'bg-primary-bg text-text' : 'text-muted-foreground hover:bg-primary-bg hover:text-text'
                        )}
                    >
                        <span>{t('lang.ar')}</span>
                        {current === 'ar' && <Check className="h-4 w-4 text-primary" />}
                    </button>
                    <button
                        type="button"
                        onClick={() => setLanguage('en')}
                        className={cn(
                            'flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-sm transition-colors',
                            current === 'en' ? 'bg-primary-bg text-text' : 'text-muted-foreground hover:bg-primary-bg hover:text-text'
                        )}
                    >
                        <span>{t('lang.en')}</span>
                        {current === 'en' && <Check className="h-4 w-4 text-primary" />}
                    </button>
                </div>
            )}
        </div>
    );
}
