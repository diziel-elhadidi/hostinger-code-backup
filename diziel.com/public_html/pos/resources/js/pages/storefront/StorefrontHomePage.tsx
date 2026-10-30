import { Link, useOutletContext, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
    ArrowRight, BadgeCheck, Headphones, Package, ShieldCheck, Tag, Truck, Zap,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import storefrontApi from '@/services/storefrontApi';
import { useStorefrontCartStore, buildCartKey } from '@/stores/storefrontCartStore';
import { StorefrontProductCard } from './components/StorefrontProductCard';
import { useStorefrontTheme } from '@/storefront/ThemeContext';

// ── Types ──────────────────────────────────────────────────────────────────────

interface Product {
    id: string;
    name: string;
    price: number;
    old_price?: number;
    image: string | null;
    images: { id: string; url: string; alt: string | null }[];
    unit: string;
    category: { id: string; name: string } | null;
    is_featured?: boolean;
}

interface Category {
    id: string;
    name: string;
}

interface VendorContext {
    name: string;
    display_name?: string;
    currency: string;
    logo_url: string | null;
    slug: string;
}

type SectionType = 'hero' | 'featured_products' | 'categories' | 'cta' | 'banner';

interface Section {
    id: string;
    type: SectionType;
    settings: Record<string, unknown>;
}

// ── Animation helper ───────────────────────────────────────────────────────────

function AnimSection({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
    return (
        <motion.div
            initial={{ opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.08 }}
            transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
        >
            {children}
        </motion.div>
    );
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function StorefrontHomePage() {
    const { t } = useTranslation();
    const { vendorSlug } = useParams<{ vendorSlug: string }>();
    const { vendor } = useOutletContext<{ vendor: VendorContext | undefined }>();
    const addItem = useStorefrontCartStore((s) => s.addItem);
    const { components } = useStorefrontTheme();
    if (components?.HomePage) return <components.HomePage />;

    const { data: productsData } = useQuery({
        queryKey: ['sf-products-home', vendorSlug],
        queryFn: () =>
            storefrontApi.get(`/store/${vendorSlug}/products`, { params: { per_page: 12 } }).then((r) => r.data),
        enabled: !!vendorSlug,
        staleTime: 60_000,
    });

    const { data: categoriesData } = useQuery({
        queryKey: ['sf-cats', vendorSlug],
        queryFn: () =>
            storefrontApi.get(`/store/${vendorSlug}/categories`).then((r) => r.data.data),
        enabled: !!vendorSlug,
        staleTime: 60_000,
    });

    const { data: layoutData } = useQuery({
        queryKey: ['sf-page-home', vendorSlug],
        queryFn: () =>
            storefrontApi.get(`/store/${vendorSlug}/page/home`).then((r) => r.data.data),
        enabled: !!vendorSlug,
        staleTime: 60_000,
    });

    const products: Product[] = productsData?.data ?? [];
    const categories: Category[] = categoriesData ?? [];
    const sections: Section[] = Array.isArray(layoutData) ? layoutData : [];

    const sharedProps = { vendor, vendorSlug: vendorSlug!, products, categories, addItem };

    // Dynamic layout — vendor has configured sections via builder
    if (sections.length > 0) {
        return (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-20">
                {sections.map((section, i) => (
                    <AnimSection key={section.id} delay={i * 0.07}>
                        <SectionRenderer section={section} sharedProps={sharedProps} />
                    </AnimSection>
                ))}
                {products.length === 0 && <EmptyState />}
            </div>
        );
    }

    // Default static layout — fallback
    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-20">
            <AnimSection>
                <HeroSection settings={{}} {...sharedProps} />
            </AnimSection>

            {categories.length > 0 && (
                <AnimSection delay={0.07}>
                    <CategoriesSection settings={{}} {...sharedProps} />
                </AnimSection>
            )}

            {products.length > 0 && (
                <AnimSection delay={0.1}>
                    <FeaturedProductsSection
                        settings={{ title: t('storefront.home.bestSellersTitle'), subtitle: t('storefront.home.bestSellersSubtitle'), count: 4 }}
                        {...sharedProps}
                    />
                </AnimSection>
            )}

            {products.length > 0 && (
                <AnimSection delay={0.12}>
                    <FeaturedProductsSection
                        settings={{ title: t('storefront.home.allProductsTitle'), subtitle: t('storefront.home.allProductsSubtitle'), count: 8 }}
                        {...sharedProps}
                    />
                </AnimSection>
            )}

            <AnimSection delay={0.08}>
                <TrustSection />
            </AnimSection>

            <AnimSection delay={0.08}>
                <CtaSection settings={{}} {...sharedProps} />
            </AnimSection>

            {products.length === 0 && <EmptyState />}
        </div>
    );
}

// ── Section dispatcher ─────────────────────────────────────────────────────────

function SectionRenderer({ section, sharedProps }: { section: Section; sharedProps: SharedProps }) {
    const s = section.settings;
    switch (section.type) {
        case 'hero':             return <HeroSection settings={s} {...sharedProps} />;
        case 'featured_products': return <FeaturedProductsSection settings={s} {...sharedProps} />;
        case 'categories':       return <CategoriesSection settings={s} {...sharedProps} />;
        case 'cta':              return <CtaSection settings={s} {...sharedProps} />;
        case 'banner':           return <BannerSection settings={s} {...sharedProps} />;
        default:                 return null;
    }
}

// ── Shared types ───────────────────────────────────────────────────────────────

interface SharedProps {
    vendor: VendorContext | undefined;
    vendorSlug: string;
    products: Product[];
    categories: Category[];
    addItem: ReturnType<typeof useStorefrontCartStore>['addItem'];
}

// ── Section: Hero ──────────────────────────────────────────────────────────────

const TRUST_BADGES = [
    { icon: Truck,       labelKey: 'storefront.home.trust.freeShipping' },
    { icon: Headphones,  labelKey: 'storefront.home.trust.support247' },
    { icon: ShieldCheck, labelKey: 'storefront.home.trust.securePayment' },
] as const;

function HeroSection({ settings, vendor, vendorSlug }: SharedProps & { settings: Record<string, unknown> }) {
    const { t, i18n } = useTranslation();
    const brandLabel = vendor?.display_name ?? vendor?.name;
    const title = (settings['title'] as string | undefined) || brandLabel || t('storefront.home.hero.defaultTitle');
    const subtitle       = (settings['subtitle'] as string | undefined)         || t('storefront.home.hero.subtitle');
    const btnText        = (settings['button_text'] as string | undefined)      || t('storefront.home.hero.shopNow');
    const isRtl = i18n.dir() === 'rtl';
    const bgImage        = (settings['background_image'] as string | undefined) || null;
    const overlayOpacity = Number(settings['overlay_opacity'] ?? 0.55);
    const showLogo       = (settings['show_logo'] as boolean | undefined) !== false; // default true

    return (
        <section
            className="relative overflow-hidden rounded-3xl text-primary-foreground"
            style={
                bgImage
                    ? { backgroundImage: `url(${bgImage})`, backgroundSize: 'cover', backgroundPosition: 'center' }
                    : { backgroundImage: 'linear-gradient(135deg, var(--primary) 0%, var(--primary-hover) 100%)' }
            }
        >
            {/* Decorative layers */}
            {bgImage ? (
                <div
                    className="absolute inset-0"
                    style={{ background: `linear-gradient(to bottom, rgba(0,0,0,${overlayOpacity * 0.7}), rgba(0,0,0,${overlayOpacity}))` }}
                />
            ) : (
                <>
                    <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-primary-foreground opacity-10" />
                    <div className="pointer-events-none absolute -bottom-14 -left-14 h-56 w-56 rounded-full bg-primary-foreground opacity-10" />
                    <div className="pointer-events-none absolute inset-0 opacity-[0.12] [background:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:20px_20px]" />
                </>
            )}

            <div className="relative z-10 mx-auto flex max-w-3xl flex-col items-center px-8 py-28 text-center sm:px-16 sm:py-36">

                {/* Vendor logo — framed mark, natural colors (no forced silhouette) */}
                {showLogo && vendor?.logo_url && (
                    <motion.div
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4 }}
                        className="mb-6 flex justify-center"
                    >
                        <div className="rounded-2xl border border-primary-foreground/25 bg-primary-foreground/10 p-4 shadow-lg ring-1 ring-primary-foreground/15 backdrop-blur-sm">
                            <img
                                src={vendor.logo_url}
                                alt={brandLabel ?? ''}
                                className="mx-auto h-16 max-h-20 w-auto max-w-[220px] object-contain sm:h-20 sm:max-w-[260px]"
                            />
                        </div>
                    </motion.div>
                )}

                {/* Welcome badge */}
                <motion.span
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: 0.05 }}
                    className="mb-5 inline-flex items-center gap-1.5 rounded-full border border-primary-foreground/25 bg-primary-foreground/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-primary-foreground backdrop-blur-sm"
                >
                    <Zap className="h-3 w-3" />
                    {t('storefront.home.hero.welcomeTo')}
                </motion.span>

                <motion.h1
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.12 }}
                    className="mb-5 text-5xl font-extrabold leading-[1.08] tracking-tight sm:text-7xl"
                >
                    {title}
                </motion.h1>

                <motion.p
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.2 }}
                    className="mb-10 max-w-md text-lg leading-relaxed text-primary-foreground/85"
                >
                    {subtitle}
                </motion.p>

                <motion.div
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.28 }}
                    className="flex flex-wrap items-center justify-center gap-3"
                >
                    <Link
                        to={`/store/${vendorSlug}/products`}
                        className="inline-flex items-center gap-2 rounded-full bg-card px-8 py-3.5 text-sm font-bold text-text shadow-lg transition-all duration-200 hover:bg-primary-bg hover:shadow-xl active:scale-[0.97]"
                    >
                        {btnText} <ArrowRight className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} />
                    </Link>
                    <Link
                        to={`/store/${vendorSlug}/about`}
                        className="inline-flex items-center gap-2 rounded-full border border-primary-foreground/30 bg-primary-foreground/10 px-6 py-3.5 text-sm font-semibold text-primary-foreground backdrop-blur-sm transition-all duration-200 hover:bg-primary-foreground/20 active:scale-[0.97]"
                    >
                        {t('storefront.home.hero.learnMore')}
                    </Link>
                </motion.div>

                {/* Trust badges */}
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.5, delay: 0.4 }}
                    className="mt-10 flex flex-wrap items-center justify-center gap-5"
                >
                    {TRUST_BADGES.map(({ icon: Icon, labelKey }) => (
                        <span key={labelKey} className="flex items-center gap-1.5 text-xs font-medium text-primary-foreground/60">
                            <Icon className="h-3.5 w-3.5 text-primary-foreground/70" />
                            {t(labelKey)}
                        </span>
                    ))}
                </motion.div>
            </div>
        </section>
    );
}

// ── Section: Categories ────────────────────────────────────────────────────────

function CategoriesSection({ settings, vendorSlug, categories }: SharedProps & { settings: Record<string, unknown> }) {
    const { t } = useTranslation();
    const title  = (settings['title'] as string | undefined) || t('storefront.home.categories.title');
    const layout = (settings['layout'] as string | undefined) || 'pills';

    if (categories.length === 0) return null;

    return (
        <section>
            <SectionHeader title={title} viewAllTo={`/store/${vendorSlug}/products`} />

            {layout === 'cards' ? (
                /* ── Cards mode ── */
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                    {categories.map((cat, i) => (
                        <Link
                            key={cat.id}
                            to={`/store/${vendorSlug}/category/${cat.id}`}
                            className="group relative overflow-hidden rounded-2xl aspect-[4/3] flex items-end p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl"
                        >
                            {/* Gradient background — cycles opacity for visual variation */}
                            <div
                                className="absolute inset-0 transition-all duration-300 group-hover:opacity-90"
                                style={{
                                    backgroundImage: 'linear-gradient(135deg, var(--primary), var(--primary-hover))',
                                    opacity: 0.65 + (i % 4) * 0.08,
                                }}
                            />
                            {/* Subtle dot grid */}
                            <div className="pointer-events-none absolute inset-0 opacity-10 [background:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:12px_12px]" />
                            <div className="relative z-10 flex items-center gap-2">
                                <Tag className="h-4 w-4 text-primary-foreground/80 transition-transform duration-200 group-hover:scale-110" />
                                <p className="font-bold text-primary-foreground leading-snug">{cat.name}</p>
                            </div>
                        </Link>
                    ))}
                </div>
            ) : (
                /* ── Pills mode (default) ── */
                <div className="flex gap-3 overflow-x-auto pb-3 scrollbar-none">
                    {categories.map((cat) => (
                        <Link
                            key={cat.id}
                            to={`/store/${vendorSlug}/category/${cat.id}`}
                            className="group shrink-0 inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-primary-border bg-bg px-5 py-2.5 text-sm font-medium text-text transition-all duration-200 hover:border-primary hover:bg-primary-bg hover:text-primary hover:shadow-sm active:scale-[0.97]"
                        >
                            <Tag className="h-3.5 w-3.5 transition-transform duration-200 group-hover:scale-110" />
                            {cat.name}
                        </Link>
                    ))}
                </div>
            )}
        </section>
    );
}

// ── Section: Featured Products ─────────────────────────────────────────────────

function FeaturedProductsSection({
    settings, vendor, vendorSlug, products, addItem,
}: SharedProps & { settings: Record<string, unknown> }) {
    const { t } = useTranslation();
    const title    = (settings['title'] as string | undefined)    || t('storefront.home.featured.title');
    const subtitle = (settings['subtitle'] as string | undefined) || t('storefront.home.featured.subtitle');
    const count    = Number(settings['count'] ?? 8);

    const featured = products.filter((p) => p.is_featured);
    const pool = featured.length > 0 ? featured : products;
    const displayed = pool.slice(0, count);

    if (displayed.length === 0) return null;

    return (
        <section>
            <SectionHeader title={title} subtitle={subtitle} viewAllTo={`/store/${vendorSlug}/products`} />

            <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
                {displayed.map((p, idx) => (
                    <StorefrontProductCard
                        key={p.id}
                        product={p}
                        currency={vendor?.currency ?? 'USD'}
                        vendorSlug={vendorSlug}
                        badge={idx === 0 ? 'BEST SELLER' : idx === 1 ? 'NEW' : undefined}
                        stockLabel={idx % 5 === 0 ? 'Low stock' : 'In stock'}
                        onAdd={() => addItem(vendorSlug, {
                            cart_key:         buildCartKey(p.id, [], null),
                            product_id:       p.id,
                            name:             p.name,
                            price:            p.price,
                            image:            p.images[0]?.url ?? p.image,
                            options:          [],
                            option_value_ids: [],
                            variant_id:       null,
                        })}
                    />
                ))}
            </div>
        </section>
    );
}

// ── Section: Banner ────────────────────────────────────────────────────────────

function BannerSection({ settings, vendorSlug }: SharedProps & { settings: Record<string, unknown> }) {
    const { t, i18n } = useTranslation();
    const title    = (settings['title'] as string | undefined)    || t('storefront.home.banner.title');
    const subtitle = (settings['subtitle'] as string | undefined) || '';
    const btnText  = (settings['button_text'] as string | undefined) || t('storefront.home.hero.shopNow');
    const isRtl = i18n.dir() === 'rtl';
    const bgImage  = (settings['image'] as string | undefined) || null;

    return (
        <section
            className="relative overflow-hidden rounded-3xl"
            style={
                bgImage
                    ? { backgroundImage: `url(${bgImage})`, backgroundSize: 'cover', backgroundPosition: 'center' }
                    : { backgroundImage: 'linear-gradient(120deg, var(--primary-hover) 0%, var(--primary) 100%)' }
            }
        >
            {bgImage && (
                <div className="absolute inset-0 bg-gradient-to-r from-text/70 via-text/40 to-transparent" />
            )}
            {!bgImage && (
                <>
                    <div className="pointer-events-none absolute -right-16 -top-16 h-60 w-60 rounded-full bg-primary-foreground opacity-10" />
                    <div className="pointer-events-none absolute inset-0 opacity-10 [background:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:16px_16px]" />
                </>
            )}

            <div className="relative z-10 flex flex-col items-start gap-5 px-10 py-16 md:flex-row md:items-center md:justify-between md:py-20">
                <div className="max-w-lg">
                    <h2 className="text-3xl font-extrabold leading-tight text-primary-foreground sm:text-4xl">
                        {title}
                    </h2>
                    {subtitle && (
                        <p className="mt-3 text-base leading-relaxed text-primary-foreground/80">{subtitle}</p>
                    )}
                </div>
                <Link
                    to={`/store/${vendorSlug}/products`}
                    className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-card px-7 py-3.5 text-sm font-bold text-text shadow-lg transition-all duration-200 hover:bg-primary-bg hover:shadow-xl active:scale-[0.97]"
                >
                    {btnText} <ArrowRight className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} />
                </Link>
            </div>
        </section>
    );
}

// ── Section: CTA ──────────────────────────────────────────────────────────────

function CtaSection({ settings, vendorSlug }: SharedProps & { settings: Record<string, unknown> }) {
    const { t, i18n } = useTranslation();
    const title        = (settings['title'] as string | undefined)                 || t('storefront.home.cta.title');
    const description  = (settings['description'] as string | undefined)           || t('storefront.home.cta.description');
    const primaryBtn   = (settings['primary_button_text'] as string | undefined)   || t('storefront.home.cta.primaryButton');
    const secondaryBtn = (settings['secondary_button_text'] as string | undefined) || t('storefront.home.cta.secondaryButton');
    const isRtl = i18n.dir() === 'rtl';

    return (
        <section
            className="relative overflow-hidden rounded-3xl p-10 md:p-14 text-primary-foreground"
            style={{ backgroundImage: 'linear-gradient(135deg, var(--primary) 0%, var(--primary-hover) 100%)' }}
        >
            <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-primary-foreground opacity-10" />
            <div className="pointer-events-none absolute -bottom-16 -left-16 h-56 w-56 rounded-full bg-primary-foreground opacity-10" />
            <div className="pointer-events-none absolute inset-0 opacity-[0.08] [background:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:20px_20px]" />

            <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                <div className="max-w-md">
                    <h2 className="text-3xl font-extrabold leading-tight sm:text-4xl">{title}</h2>
                    <p className="mt-3 text-base leading-relaxed text-primary-foreground/80">{description}</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-3">
                    <Link
                        to={`/store/${vendorSlug}/products`}
                        className="inline-flex items-center gap-2 rounded-xl bg-card px-6 py-3 text-sm font-bold text-text shadow-lg transition-all duration-200 hover:bg-primary-bg hover:shadow-xl active:scale-[0.97]"
                    >
                        {primaryBtn} <ArrowRight className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} />
                    </Link>
                    <Link
                        to={`/store/${vendorSlug}/contact`}
                        className="inline-flex items-center gap-2 rounded-xl border border-primary-foreground/30 bg-primary-foreground/10 px-6 py-3 text-sm font-semibold text-primary-foreground backdrop-blur-sm transition-all duration-200 hover:bg-primary-foreground/20 active:scale-[0.97]"
                    >
                        {secondaryBtn}
                    </Link>
                </div>
            </div>
        </section>
    );
}

// ── Trust section ──────────────────────────────────────────────────────────────

const TRUST_ITEMS = [
    { icon: Truck,      titleKey: 'storefront.home.trustCards.fastDeliveryTitle', bodyKey: 'storefront.home.trustCards.fastDeliveryBody' },
    { icon: ShieldCheck, titleKey: 'storefront.home.trustCards.secureCheckoutTitle', bodyKey: 'storefront.home.trustCards.secureCheckoutBody' },
    { icon: BadgeCheck,  titleKey: 'storefront.home.trustCards.trustedQualityTitle', bodyKey: 'storefront.home.trustCards.trustedQualityBody' },
] as const;

function TrustSection() {
    const { t } = useTranslation();
    return (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {TRUST_ITEMS.map(({ icon: Icon, titleKey, bodyKey }) => (
                <article
                    key={titleKey}
                    className="flex items-start gap-4 rounded-2xl border border-primary-border bg-card p-6 transition-all duration-200 hover:border-primary hover:shadow-md"
                >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-bg">
                        <Icon className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                        <h3 className="font-semibold text-text">{t(titleKey)}</h3>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t(bodyKey)}</p>
                    </div>
                </article>
            ))}
        </section>
    );
}

// ── Empty state ────────────────────────────────────────────────────────────────

function EmptyState() {
    const { t } = useTranslation();
    return (
        <div className="py-28 text-center">
            <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full border border-primary-border bg-card">
                <Package className="h-9 w-9 text-muted-foreground opacity-40" />
            </div>
            <p className="text-xl font-bold text-text">{t('storefront.home.emptyTitle')}</p>
            <p className="mt-2 text-muted-foreground">{t('storefront.home.emptyDescription')}</p>
        </div>
    );
}

// ── Section header ─────────────────────────────────────────────────────────────

function SectionHeader({
    title,
    subtitle,
    viewAllTo,
}: {
    title: string;
    subtitle?: string;
    viewAllTo?: string;
}) {
    const { t, i18n } = useTranslation();
    const isRtl = i18n.dir() === 'rtl';
    return (
        <div className="mb-7 flex items-end justify-between gap-4">
            <div>
                {subtitle && (
                    <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-primary">{subtitle}</p>
                )}
                <h2 className="text-2xl font-bold text-text">{title}</h2>
            </div>
            {viewAllTo && (
                <Link
                    to={viewAllTo}
                    className="shrink-0 inline-flex items-center gap-1.5 text-sm font-semibold text-primary transition-all duration-200 hover:gap-2.5"
                >
                    {t('storefront.home.viewAll')} <ArrowRight className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`} />
                </Link>
            )}
        </div>
    );
}
