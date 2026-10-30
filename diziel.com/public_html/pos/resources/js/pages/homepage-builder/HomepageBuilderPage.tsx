import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
    ArrowDown, ArrowUp, CheckCircle, GripVertical, Plus, Trash2,
} from 'lucide-react';
import api from '@/services/api';
import { useTranslation } from 'react-i18next';

// ── Types ──────────────────────────────────────────────────────────────────────

type SectionType = 'hero' | 'featured_products' | 'categories' | 'cta';

interface HeroSettings {
    title: string;
    subtitle: string;
    button_text: string;
}
interface FeaturedSettings {
    title: string;
    subtitle: string;
    count: number;
}
interface CategoriesSettings {
    title: string;
}
interface CtaSettings {
    title: string;
    description: string;
    primary_button_text: string;
    secondary_button_text: string;
}

type AnySettings = HeroSettings | FeaturedSettings | CategoriesSettings | CtaSettings;

interface Section {
    id: string;
    type: SectionType;
    settings: AnySettings;
}

// ── Constants ──────────────────────────────────────────────────────────────────

const DEFAULTS: Record<SectionType, AnySettings> = {
    hero: {
        title: 'Welcome to Our Store',
        subtitle: 'Discover our collection of premium products, delivered right to your door.',
        button_text: 'Shop Now',
    },
    featured_products: {
        title: 'Featured Products',
        subtitle: 'Handpicked just for you',
        count: 8,
    },
    categories: {
        title: 'Shop by Category',
    },
    cta: {
        title: 'Ready to shop?',
        description: 'Explore our latest arrivals and place your order in minutes.',
        primary_button_text: 'Start Shopping',
        secondary_button_text: 'Contact Us',
    },
};

const META: Record<SectionType, { labelKey: string; descriptionKey: string; emoji: string }> = {
    hero:              { labelKey: 'homepageBuilder.sectionMeta.hero.label', descriptionKey: 'homepageBuilder.sectionMeta.hero.description', emoji: '🖼️' },
    featured_products: { labelKey: 'homepageBuilder.sectionMeta.featuredProducts.label', descriptionKey: 'homepageBuilder.sectionMeta.featuredProducts.description', emoji: '📦' },
    categories:        { labelKey: 'homepageBuilder.sectionMeta.categories.label', descriptionKey: 'homepageBuilder.sectionMeta.categories.description', emoji: '🏷️' },
    cta:               { labelKey: 'homepageBuilder.sectionMeta.cta.label', descriptionKey: 'homepageBuilder.sectionMeta.cta.description', emoji: '🚀' },
};

const ORDERED_TYPES: SectionType[] = ['hero', 'featured_products', 'categories', 'cta'];

// ── Helpers ────────────────────────────────────────────────────────────────────

function genId(): string {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function HomepageBuilderPage() {
    const { t } = useTranslation();
    const [sections, setSections] = useState<Section[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [savedBriefly, setSavedBriefly] = useState(false);
    const [initialized, setInitialized] = useState(false);

    const { data, isLoading } = useQuery({
        queryKey: ['vendor-page-home'],
        queryFn: () => api.get('/vendor/page/home').then((r) => r.data.data as { layout_json: Section[] }),
        staleTime: 30_000,
    });

    useEffect(() => {
        if (data && !initialized) {
            setSections(data.layout_json ?? []);
            setInitialized(true);
        }
    }, [data, initialized]);

    const saveMutation = useMutation({
        mutationFn: () => api.put('/vendor/page/home', { sections }),
        onSuccess: () => {
            setSavedBriefly(true);
            setTimeout(() => setSavedBriefly(false), 2500);
        },
    });

    const addSection = (type: SectionType) => {
        const section: Section = { id: genId(), type, settings: { ...DEFAULTS[type] } as AnySettings };
        setSections((prev) => [...prev, section]);
        setSelectedId(section.id);
    };

    const deleteSection = (id: string) => {
        setSections((prev) => prev.filter((s) => s.id !== id));
        if (selectedId === id) setSelectedId(null);
    };

    const moveSection = (id: string, dir: 'up' | 'down') => {
        setSections((prev) => {
            const idx = prev.findIndex((s) => s.id === id);
            if (idx < 0) return prev;
            const swap = dir === 'up' ? idx - 1 : idx + 1;
            if (swap < 0 || swap >= prev.length) return prev;
            const next = [...prev];
            [next[idx], next[swap]] = [next[swap], next[idx]];
            return next;
        });
    };

    const patchSettings = (id: string, patch: Partial<AnySettings>) => {
        setSections((prev) =>
            prev.map((s) => (s.id === id ? { ...s, settings: { ...s.settings, ...patch } as AnySettings } : s))
        );
    };

    const selected = sections.find((s) => s.id === selectedId) ?? null;

    if (isLoading) {
        return <div className="p-6 text-sm text-muted-foreground">{t('common.loading')}</div>;
    }

    return (
        // Break out of the AppLayout padding to use full viewport height
        <div className="-mx-3 -my-3 sm:-mx-4 sm:-my-4 md:-mx-6 md:-my-6 flex h-[calc(100vh-3.5rem)] overflow-hidden bg-bg text-text">

            {/* ── Left: section palette ──────────────────────────────────── */}
            <aside className="w-52 shrink-0 border-r border-primary-border/40 flex flex-col">
                <div className="px-4 py-3 border-b border-primary-border/40">
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{t('homepageBuilder.addSection')}</p>
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                    {ORDERED_TYPES.map((type) => {
                        const m = META[type];
                        return (
                            <button
                                key={type}
                                type="button"
                                onClick={() => addSection(type)}
                                className="group w-full text-left rounded-xl border border-primary-border bg-card px-3 py-3 hover:bg-primary-bg transition-colors"
                            >
                                <div className="flex items-center gap-2 mb-1">
                                    <span className="text-base leading-none">{m.emoji}</span>
                                    <span className="flex-1 text-sm font-medium text-text">{t(m.labelKey)}</span>
                                    <Plus className="w-3.5 h-3.5 shrink-0 text-primary opacity-0 group-hover:opacity-100 transition-opacity" />
                                </div>
                                <p className="text-[11px] text-muted-foreground leading-snug">{t(m.descriptionKey)}</p>
                            </button>
                        );
                    })}
                </div>
            </aside>

            {/* ── Center: canvas ─────────────────────────────────────────── */}
            <div className="flex-1 min-w-0 flex flex-col border-r border-primary-border/40">
                <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-primary-border/40 shrink-0">
                    <div>
                        <p className="text-sm font-semibold text-text">{t('homepageBuilder.layoutTitle')}</p>
                        <p className="text-xs text-muted-foreground">
                            {t('homepageBuilder.sectionsCount', { count: sections.length })}
                        </p>
                    </div>
                    <button
                        type="button"
                        disabled={saveMutation.isPending}
                        onClick={() => saveMutation.mutate()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-primary-border bg-primary px-3.5 py-1.5 text-xs font-semibold text-text hover:bg-primary-hover disabled:opacity-60 transition-colors"
                    >
                        {savedBriefly && <CheckCircle className="w-3.5 h-3.5" />}
                        {saveMutation.isPending ? t('common.saving') : savedBriefly ? t('homepageBuilder.saved') : t('homepageBuilder.saveLayout')}
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-3">
                    {sections.length === 0 && (
                        <div className="flex flex-col items-center justify-center h-full text-center">
                            <div className="h-12 w-12 rounded-full border border-primary-border bg-card flex items-center justify-center mb-3">
                                <Plus className="w-5 h-5 text-muted-foreground" />
                            </div>
                            <p className="text-sm font-medium text-text">{t('homepageBuilder.empty.title')}</p>
                            <p className="text-xs text-muted-foreground mt-1">{t('homepageBuilder.empty.description')}</p>
                        </div>
                    )}

                    {sections.map((section, idx) => {
                        const m = META[section.type];
                        const isSelected = selectedId === section.id;
                        const s = section.settings as Record<string, unknown>;

                        return (
                            <div
                                key={section.id}
                                onClick={() => setSelectedId(section.id)}
                                className={`rounded-xl border cursor-pointer transition-all ${
                                    isSelected
                                        ? 'border-primary ring-1 ring-primary bg-card'
                                        : 'border-primary-border bg-card hover:border-primary'
                                }`}
                            >
                                {/* Header row */}
                                <div className="flex items-center gap-3 px-4 py-3">
                                    <GripVertical className="w-4 h-4 text-muted-foreground shrink-0" />
                                    <span className="text-base leading-none">{m.emoji}</span>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium text-text">{t(m.labelKey)}</p>
                                        {typeof s['title'] === 'string' && (
                                            <p className="text-xs text-muted-foreground truncate">{s['title']}</p>
                                        )}
                                    </div>
                                    {/* Controls — stop click propagation so they don't select the card */}
                                    <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                                        <button
                                            type="button"
                                            disabled={idx === 0}
                                            onClick={() => moveSection(section.id, 'up')}
                                            className="rounded p-1 text-muted-foreground hover:text-text hover:bg-primary-bg disabled:opacity-30 transition-colors"
                                            title={t('homepageBuilder.actions.moveUp')}
                                        >
                                            <ArrowUp className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                            type="button"
                                            disabled={idx === sections.length - 1}
                                            onClick={() => moveSection(section.id, 'down')}
                                            className="rounded p-1 text-muted-foreground hover:text-text hover:bg-primary-bg disabled:opacity-30 transition-colors"
                                            title={t('homepageBuilder.actions.moveDown')}
                                        >
                                            <ArrowDown className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => deleteSection(section.id)}
                                            className="rounded p-1 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors"
                                            title={t('homepageBuilder.actions.deleteSection')}
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                </div>

                                {/* Mini preview */}
                                <div className="px-4 pb-4">
                                    <SectionMiniPreview section={section} />
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* ── Right: settings panel ──────────────────────────────────── */}
            <aside className="w-72 shrink-0 flex flex-col">
                <div className="px-4 py-3 border-b border-primary-border/40 shrink-0">
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{t('homepageBuilder.settings')}</p>
                </div>
                <div className="flex-1 overflow-y-auto p-4">
                    {!selected ? (
                        <p className="text-xs text-muted-foreground text-center py-10">
                            {t('homepageBuilder.selectSectionHint')}
                        </p>
                    ) : (
                        <SettingsPanel
                            section={selected}
                            onChange={(patch) => patchSettings(selected.id, patch)}
                        />
                    )}
                </div>
            </aside>
        </div>
    );
}

// ── Section mini-preview ───────────────────────────────────────────────────────

function SectionMiniPreview({ section }: { section: Section }) {
    const { t } = useTranslation();
    const s = section.settings as Record<string, unknown>;

    switch (section.type) {
        case 'hero':
            return (
                <div className="rounded-lg border border-primary-border bg-primary-bg p-3 space-y-1">
                    <p className="text-xs font-semibold text-text truncate">{String(s['title'] ?? '')}</p>
                    <p className="text-[11px] text-muted-foreground line-clamp-2">{String(s['subtitle'] ?? '')}</p>
                    <span className="inline-block rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-medium text-text mt-1">
                        {String(s['button_text'] ?? t('homepageBuilder.defaults.heroButton'))}
                    </span>
                </div>
            );

        case 'featured_products':
            return (
                <div className="rounded-lg border border-primary-border bg-primary-bg p-3 space-y-2">
                    <p className="text-xs font-semibold text-text">{String(s['title'] ?? '')}</p>
                    <div className="grid grid-cols-4 gap-1">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <div key={i} className="aspect-square rounded-md border border-primary-border bg-card" />
                        ))}
                    </div>
                </div>
            );

        case 'categories':
            return (
                <div className="rounded-lg border border-primary-border bg-primary-bg p-3 space-y-2">
                    <p className="text-xs font-semibold text-text">{String(s['title'] ?? '')}</p>
                    <div className="flex gap-1 overflow-hidden">
                        {[t('homepageBuilder.defaults.categoryA'), t('homepageBuilder.defaults.categoryB'), t('homepageBuilder.defaults.categoryC')].map((c) => (
                            <span
                                key={c}
                                className="shrink-0 rounded-full border border-primary-border bg-card px-2 py-0.5 text-[10px] text-text"
                            >
                                {c}
                            </span>
                        ))}
                    </div>
                </div>
            );

        case 'cta':
            return (
                <div className="rounded-lg border border-primary-border bg-primary p-3 space-y-1">
                    <p className="text-xs font-semibold text-text">{String(s['title'] ?? '')}</p>
                    <p className="text-[11px] text-muted-foreground truncate">{String(s['description'] ?? '')}</p>
                    <div className="flex gap-1.5 mt-1">
                        <span className="rounded-md border border-primary-border bg-card px-2 py-0.5 text-[10px] text-text">
                            {String(s['primary_button_text'] ?? '')}
                        </span>
                        <span className="rounded-md border border-primary-border bg-bg px-2 py-0.5 text-[10px] text-muted-foreground">
                            {String(s['secondary_button_text'] ?? '')}
                        </span>
                    </div>
                </div>
            );

        default:
            return null;
    }
}

// ── Settings panel ─────────────────────────────────────────────────────────────

function SettingsPanel({
    section,
    onChange,
}: {
    section: Section;
    onChange: (patch: Partial<AnySettings>) => void;
}) {
    const { t } = useTranslation();
    const s = section.settings as Record<string, unknown>;
    const meta = META[section.type];

    return (
        <div className="space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-primary-border/40">
                <span className="text-lg">{meta.emoji}</span>
                <p className="text-sm font-semibold text-text">{t(meta.labelKey)}</p>
            </div>

            <Field label={t('homepageBuilder.fields.title')}>
                <input
                    value={String(s['title'] ?? '')}
                    onChange={(e) => onChange({ title: e.target.value } as Partial<AnySettings>)}
                    className="w-full rounded-lg border border-primary-border bg-bg px-3 py-2 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary"
                />
            </Field>

            {section.type === 'hero' && (
                <>
                    <Field label={t('homepageBuilder.fields.subtitle')}>
                        <textarea
                            value={String(s['subtitle'] ?? '')}
                            onChange={(e) => onChange({ subtitle: e.target.value } as Partial<AnySettings>)}
                            rows={3}
                            className="w-full rounded-lg border border-primary-border bg-bg px-3 py-2 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                        />
                    </Field>
                    <Field label={t('homepageBuilder.fields.buttonText')}>
                        <input
                            value={String(s['button_text'] ?? '')}
                            onChange={(e) => onChange({ button_text: e.target.value } as Partial<AnySettings>)}
                            className="w-full rounded-lg border border-primary-border bg-bg px-3 py-2 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                    </Field>
                </>
            )}

            {section.type === 'featured_products' && (
                <>
                    <Field label={t('homepageBuilder.fields.subtitle')}>
                        <input
                            value={String(s['subtitle'] ?? '')}
                            onChange={(e) => onChange({ subtitle: e.target.value } as Partial<AnySettings>)}
                            className="w-full rounded-lg border border-primary-border bg-bg px-3 py-2 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                    </Field>
                    <Field label={t('homepageBuilder.fields.productsToShow')}>
                        <select
                            value={Number(s['count'] ?? 8)}
                            onChange={(e) => onChange({ count: Number(e.target.value) } as Partial<AnySettings>)}
                            className="w-full rounded-lg border border-primary-border bg-bg px-3 py-2 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary"
                        >
                            <option value={4}>4</option>
                            <option value={8}>8</option>
                            <option value={12}>12</option>
                        </select>
                    </Field>
                </>
            )}

            {section.type === 'cta' && (
                <>
                    <Field label={t('homepageBuilder.fields.description')}>
                        <textarea
                            value={String(s['description'] ?? '')}
                            onChange={(e) => onChange({ description: e.target.value } as Partial<AnySettings>)}
                            rows={3}
                            className="w-full rounded-lg border border-primary-border bg-bg px-3 py-2 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                        />
                    </Field>
                    <Field label={t('homepageBuilder.fields.primaryButton')}>
                        <input
                            value={String(s['primary_button_text'] ?? '')}
                            onChange={(e) => onChange({ primary_button_text: e.target.value } as Partial<AnySettings>)}
                            className="w-full rounded-lg border border-primary-border bg-bg px-3 py-2 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                    </Field>
                    <Field label={t('homepageBuilder.fields.secondaryButton')}>
                        <input
                            value={String(s['secondary_button_text'] ?? '')}
                            onChange={(e) => onChange({ secondary_button_text: e.target.value } as Partial<AnySettings>)}
                            className="w-full rounded-lg border border-primary-border bg-bg px-3 py-2 text-sm text-text focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                    </Field>
                </>
            )}
        </div>
    );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <label className="mb-1 block text-xs text-muted-foreground">{label}</label>
            {children}
        </div>
    );
}
