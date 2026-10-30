import { Outlet, useSearchParams } from 'react-router-dom';
import { useEffect, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Moon, Sun } from 'lucide-react';
import { hydrateThemeFromStorage, useThemeStore } from '@/stores/themeStore';
import LanguageSwitcher from '@/components/shared/LanguageSwitcher';
import { cn } from '@/lib/utils';

function BookingLangChrome() {
    const [searchParams] = useSearchParams();
    const { i18n, t } = useTranslation();
    const mode = useThemeStore((s) => s.mode);
    const toggleMode = useThemeStore((s) => s.toggleMode);

    useEffect(() => {
        const lang = searchParams.get('lang');
        if (lang === 'en' || lang === 'ar') {
            void i18n.changeLanguage(lang);
        }
    }, [searchParams, i18n]);

    return (
        <div className="fixed top-3 end-3 z-[100] flex items-center gap-2">
            <button
                type="button"
                onClick={() => toggleMode()}
                title={mode === 'dark' ? t('topbar.theme.switchToLight') : t('topbar.theme.switchToDark')}
                aria-label={mode === 'dark' ? t('topbar.theme.switchToLight') : t('topbar.theme.switchToDark')}
                className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-xl border border-primary-border bg-card/95 backdrop-blur-sm shadow-md',
                    'text-muted-foreground hover:text-text hover:bg-muted transition-colors'
                )}
            >
                {mode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <LanguageSwitcher className="rounded-xl border border-primary-border bg-card/95 backdrop-blur-sm px-1 shadow-md" />
        </div>
    );
}

export default function BookingLayout() {
    useEffect(() => {
        hydrateThemeFromStorage();
    }, []);

    return (
        <div className="min-h-screen bg-bg text-text">
            <BookingLangChrome />
            <Suspense fallback={null}>
                <Outlet />
            </Suspense>
        </div>
    );
}
