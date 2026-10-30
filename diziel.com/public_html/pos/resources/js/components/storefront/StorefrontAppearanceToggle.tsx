import { Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { useStorefrontAppearanceStore } from '@/stores/storefrontAppearanceStore';

type Variant = 'header' | 'floating';

interface Props {
    variant?: Variant;
}

export default function StorefrontAppearanceToggle({ variant = 'header' }: Props) {
    const { t } = useTranslation();
    const mode = useStorefrontAppearanceStore((s) => s.mode);
    const setModeFromUser = useStorefrontAppearanceStore((s) => s.setModeFromUser);

    const wrap =
        variant === 'floating'
            ? 'fixed bottom-20 end-4 z-[60] sm:bottom-6 sm:end-6'
            : '';

    return (
        <div
            className={cn(
                'flex items-center rounded-xl border border-primary-border bg-card/95 p-0.5 shadow-sm backdrop-blur-sm',
                wrap
            )}
            role="group"
            aria-label={t('storefront.theme.label')}
        >
            <button
                type="button"
                onClick={() => setModeFromUser('light')}
                aria-pressed={mode === 'light'}
                title={t('storefront.theme.light')}
                className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-lg transition-colors',
                    mode === 'light'
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:bg-primary-bg hover:text-text'
                )}
            >
                <Sun className="h-4 w-4" aria-hidden />
            </button>
            <button
                type="button"
                onClick={() => setModeFromUser('dark')}
                aria-pressed={mode === 'dark'}
                title={t('storefront.theme.dark')}
                className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-lg transition-colors',
                    mode === 'dark'
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:bg-primary-bg hover:text-text'
                )}
            >
                <Moon className="h-4 w-4" aria-hidden />
            </button>
        </div>
    );
}
