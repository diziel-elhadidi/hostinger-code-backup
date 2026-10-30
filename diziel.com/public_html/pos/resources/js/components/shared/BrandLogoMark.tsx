import { useState, useMemo, useEffect, memo } from 'react';
import { Store, Shield } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getDefaultBrandingLogoUrl } from '@/lib/brandingLogo';

export type BrandLogoFallback = 'letter' | 'store' | 'shield';

export interface BrandLogoMarkProps {
    logoUrl?: string | null;
    useStaticFallback?: boolean;
    vendorName?: string;
    size?: 'sm' | 'md' | 'lg';
    fallback?: BrandLogoFallback;
    letter?: string;
    /** Use "lazy" for images below the fold (e.g., in long tables). Defaults to "eager". */
    loading?: 'eager' | 'lazy';
    className?: string;
    imgClassName?: string;
}

const sizeClasses = {
    sm: 'h-8 max-w-[120px] min-w-[2rem]',
    md: 'h-11 max-w-[200px] min-w-[2.5rem]',
    lg: 'h-14 max-w-[240px] min-w-[3rem]',
};

const iconBox = {
    sm: 'h-8 w-8 rounded-lg',
    md: 'h-11 w-11 rounded-xl',
    lg: 'h-14 w-14 rounded-xl',
};

function fallbackLetter(vendorName?: string, letter?: string) {
    const L = (letter ?? vendorName ?? '').trim();
    if (!L) return '?';
    return L.charAt(0).toUpperCase();
}

function BrandLogoMarkInner({
    logoUrl,
    useStaticFallback = false,
    vendorName,
    size = 'md',
    fallback = 'letter',
    letter,
    loading = 'eager',
    className,
    imgClassName,
}: BrandLogoMarkProps) {
    const staticHref = useMemo(
        () => (useStaticFallback ? getDefaultBrandingLogoUrl() : undefined),
        [useStaticFallback],
    );

    const tiers = useMemo(() => {
        const t: string[] = [];
        const a = logoUrl?.trim();
        if (a) t.push(a);
        if (useStaticFallback && staticHref && !t.includes(staticHref)) t.push(staticHref);
        return t;
    }, [logoUrl, staticHref, useStaticFallback]);

    const [tierIndex, setTierIndex] = useState(0);

    useEffect(() => {
        setTierIndex(0);
    }, [tiers]);

    const src = tiers[tierIndex] ?? null;

    if (src) {
        return (
            <img
                src={src}
                alt=""
                loading={loading}
                decoding="async"
                onError={() => setTierIndex((i) => (i + 1 < tiers.length ? i + 1 : tiers.length))}
                className={cn(
                    'object-contain object-center select-none',
                    sizeClasses[size],
                    imgClassName,
                    className,
                )}
            />
        );
    }

    const ch = fallbackLetter(vendorName, letter);

    if (fallback === 'shield') {
        return (
            <div
                className={cn(
                    'inline-flex items-center justify-center border border-primary-border bg-primary-bg shrink-0',
                    iconBox[size],
                    className,
                )}
            >
                <Shield className={cn(size === 'sm' ? 'w-4 h-4' : size === 'md' ? 'w-5 h-5' : 'w-6 h-6', 'text-primary')} />
            </div>
        );
    }

    if (fallback === 'store') {
        return (
            <div
                className={cn(
                    'inline-flex items-center justify-center border border-sidebar-border bg-sidebar shrink-0',
                    iconBox[size],
                    className,
                )}
            >
                <Store className={cn(size === 'sm' ? 'w-4 h-4' : size === 'md' ? 'w-5 h-5' : 'w-6 h-6', 'text-sidebar-primary')} />
            </div>
        );
    }

    return (
        <div
            className={cn(
                'inline-flex items-center justify-center rounded-xl bg-primary text-primary-foreground font-bold shrink-0 shadow-sm',
                size === 'sm' && 'w-8 h-8 text-sm',
                size === 'md' && 'w-11 h-11 text-lg',
                size === 'lg' && 'w-14 h-14 text-xl',
                className,
            )}
            aria-hidden
        >
            {ch}
        </div>
    );
}

const BrandLogoMark = memo(BrandLogoMarkInner);
export default BrandLogoMark;
