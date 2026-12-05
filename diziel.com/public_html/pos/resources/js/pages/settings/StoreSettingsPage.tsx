import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, ExternalLink, FileText, Image as ImageIcon, Loader2, Palette, Settings2, Search, Store } from 'lucide-react';
import api from '@/services/api';
import { invalidateVendorBranding } from '@/components/shared/VendorBrandingProvider';
import { useTranslation } from 'react-i18next';
import { getPublicAppUrl } from '@/lib/publicPath';

type TabId = 'general' | 'branding' | 'seo' | 'pages' | 'preview';

interface StoreSettingsDto {
    store_name: string;
    slug: string;
    store_description: string | null;
    is_store_active: boolean;
    meta_title: string | null;
    meta_description: string | null;
    about_title: string | null;
    about_content: string | null;
    contact_phone: string | null;
    contact_email: string | null;
    contact_address: string | null;
    primary_color: string;
    secondary_color: string;
    logo_url: string | null;
}

const TABS: { id: TabId; icon: (props: { className?: string }) => JSX.Element; labelKey: string }[] = [
    { id: 'general', icon: Settings2, labelKey: 'storeSettings.tabs.general' },
    { id: 'branding', icon: Palette, labelKey: 'storeSettings.tabs.branding' },
    { id: 'seo', icon: Search, labelKey: 'storeSettings.tabs.seo' },
    { id: 'pages', icon: FileText, labelKey: 'storeSettings.tabs.pages' },
    { id: 'preview', icon: Store, labelKey: 'storeSettings.tabs.preview' },
];

export default function StoreSettingsPage() {
    const { t } = useTranslation();
    const [activeTab, setActiveTab] = useState<TabId>('general');
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [logoFile, setLogoFile] = useState<File | null>(null);

    const settingsQ = useQuery({
        queryKey: ['vendor-store-settings'],
        queryFn: () => api.get('/vendor/store-settings').then((r) => r.data.data as StoreSettingsDto),
        staleTime: 30_000,
    });

    const [form, setForm] = useState<StoreSettingsDto | null>(null);

    useEffect(() => {
        if (settingsQ.data) setForm(settingsQ.data);
    }, [settingsQ.data]);

    const slugValid = useMemo(() => {
        const slug = form?.slug?.trim() ?? '';
        if (!slug) return false;
        return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
    }, [form?.slug]);

    const updateStoreMutation = useMutation({
        mutationFn: (payload: Partial<StoreSettingsDto>) => api.put('/vendor/store-settings', payload),
        onSuccess: async () => {
            setSuccessMessage(t('storeSettings.saved'));
            setErrorMessage(null);
            const refreshed = await api.get('/vendor/store-settings');
            setForm(refreshed.data.data as StoreSettingsDto);
        },
        onError: (e: any) => {
            setErrorMessage(e?.response?.data?.message ?? t('storeSettings.saveFailed'));
        },
    });

    const updateBrandingMutation = useMutation({
        mutationFn: async () => {
            if (!form) return;
            const fd = new FormData();
            fd.append('primary_color', form.primary_color);
            fd.append('secondary_color', form.secondary_color);
            if (logoFile) fd.append('logo', logoFile);
            // POST avoids PHP empty $_FILES on multipart PUT (logo would never save).
            await api.post('/vendor/branding', fd);
        },
        onSuccess: async () => {
            setSuccessMessage(t('storeSettings.saved'));
            setErrorMessage(null);
            setLogoFile(null);
            invalidateVendorBranding();
            const refreshed = await api.get('/vendor/store-settings');
            setForm(refreshed.data.data as StoreSettingsDto);
        },
        onError: (e: any) => {
            setErrorMessage(e?.response?.data?.message ?? t('storeSettings.saveFailed'));
        },
    });

    const setField = <K extends keyof StoreSettingsDto>(key: K, value: StoreSettingsDto[K]) => {
        setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
        setSuccessMessage(null);
        setErrorMessage(null);
    };

    if (settingsQ.isLoading || !form) {
        return (
            <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('common.loading')}
            </div>
        );
    }

    const slugForPreview = form.slug || 'your-store-slug';
    const storeUrl = getPublicAppUrl(`/store/${slugForPreview}`);

    return (
        <div className="flex flex-col gap-6 p-6 bg-bg text-text">
            <div>
                <h1 className="text-xl font-semibold">{t('storeSettings.title')}</h1>
                <p className="text-sm text-muted-foreground mt-1">{t('storeSettings.subtitle')}</p>
            </div>

            {successMessage && (
                <div className="alert alert-success">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{successMessage}</span>
                </div>
            )}
            {errorMessage && (
                <div className="alert alert-danger">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{errorMessage}</span>
                </div>
            )}

            <div className="rounded-xl border border-primary-border bg-card p-2">
                <div className="flex flex-wrap gap-2">
                    {TABS.map(({ id, icon: Icon, labelKey }) => (
                        <button
                            key={id}
                            type="button"
                            onClick={() => setActiveTab(id)}
                            className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                                activeTab === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-text'
                            }`}
                        >
                            <Icon className="h-4 w-4" />
                            {t(labelKey)}
                        </button>
                    ))}
                </div>
            </div>

            <div className="rounded-xl border border-primary-border bg-card p-5">
                {activeTab === 'general' && (
                    <div className="space-y-4">
                        <Field label={t('storeSettings.fields.storeName')}>
                            <input
                                value={form.store_name ?? ''}
                                onChange={(e) => setField('store_name', e.target.value)}
                                className="w-full"
                            />
                        </Field>
                        <Field label={t('storeSettings.fields.slug')}>
                            <input
                                value={form.slug ?? ''}
                                onChange={(e) => setField('slug', e.target.value.toLowerCase())}
                                className="w-full"
                            />
                            <p className="mt-1 text-xs text-muted-foreground">{storeUrl}</p>
                            {!slugValid && <p className="mt-1 text-xs text-muted-foreground">{t('storeSettings.slugInvalid')}</p>}
                        </Field>
                        <Field label={t('storeSettings.fields.description')}>
                            <textarea
                                value={form.store_description ?? ''}
                                onChange={(e) => setField('store_description', e.target.value)}
                                rows={4}
                                className="w-full"
                            />
                        </Field>
                        <div className="rounded-lg border border-primary-border bg-bg p-3">
                            <label className="inline-flex items-start gap-3 text-sm text-text">
                                <input
                                    type="checkbox"
                                    checked={!!form.is_store_active}
                                    onChange={(e) => setField('is_store_active', e.target.checked)}
                                    className="mt-0.5 h-4 w-4 rounded border border-primary-border bg-bg"
                                />
                                <span className="flex flex-col">
                                    <span className="font-medium">{t('storeSettings.fields.enableStore')}</span>
                                    <span className="text-xs text-muted-foreground">
                                        {t('storeSettings.enableStoreHint')}
                                    </span>
                                </span>
                            </label>
                        </div>
                        <div className="flex justify-end">
                            <button
                                type="button"
                                disabled={!slugValid || updateStoreMutation.isPending}
                                onClick={() => updateStoreMutation.mutate({
                                    store_name: form.store_name,
                                    slug: form.slug,
                                    store_description: form.store_description,
                                    is_store_active: form.is_store_active,
                                })}
                                className="btn btn-primary"
                            >
                                {updateStoreMutation.isPending ? t('common.saving') : t('common.save')}
                            </button>
                        </div>
                    </div>
                )}

                {activeTab === 'branding' && (
                    <div className="space-y-4">
                        <Field label={t('storeSettings.fields.logo')}>
                            <div className="flex items-center gap-3">
                                {form.logo_url ? (
                                    <img src={form.logo_url} alt="" className="h-14 w-14 rounded border border-primary-border object-cover" />
                                ) : (
                                    <div className="flex h-14 w-14 items-center justify-center rounded border border-primary-border bg-bg">
                                        <ImageIcon className="h-5 w-5 text-muted-foreground" />
                                    </div>
                                )}
                                <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    onChange={(e) => setLogoFile(e.target.files?.[0] ?? null)}
                                    className="text-sm text-muted-foreground"
                                />
                            </div>
                        </Field>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Field label={t('storeSettings.fields.primaryColor')}>
                                <input
                                    type="color"
                                    value={form.primary_color || '#0f172a'}
                                    onChange={(e) => setField('primary_color', e.target.value)}
                                    className="h-9 w-full rounded-lg border border-primary-border px-2"
                                />
                            </Field>
                            <Field label={t('storeSettings.fields.secondaryColor')}>
                                <input
                                    type="color"
                                    value={form.secondary_color || '#64748b'}
                                    onChange={(e) => setField('secondary_color', e.target.value)}
                                    className="h-9 w-full rounded-lg border border-primary-border px-2"
                                />
                            </Field>
                        </div>
                        <button
                            type="button"
                            disabled={updateBrandingMutation.isPending}
                            onClick={() => updateBrandingMutation.mutate()}
                            className="btn btn-primary"
                        >
                            {t('common.save')}
                        </button>
                    </div>
                )}

                {activeTab === 'seo' && (
                    <div className="space-y-4">
                        <Field label={t('storeSettings.fields.metaTitle')}>
                            <input
                                value={form.meta_title ?? ''}
                                onChange={(e) => setField('meta_title', e.target.value)}
                                className="w-full"
                            />
                        </Field>
                        <Field label={t('storeSettings.fields.metaDescription')}>
                            <textarea
                                value={form.meta_description ?? ''}
                                onChange={(e) => setField('meta_description', e.target.value)}
                                rows={4}
                                className="w-full"
                            />
                        </Field>
                        <button
                            type="button"
                            disabled={updateStoreMutation.isPending}
                            onClick={() => updateStoreMutation.mutate({
                                meta_title: form.meta_title,
                                meta_description: form.meta_description,
                            })}
                            className="btn btn-primary"
                        >
                            {t('common.save')}
                        </button>
                    </div>
                )}

                {activeTab === 'preview' && (
                    <div className="space-y-4">
                        <p className="text-sm text-muted-foreground">{t('storeSettings.previewHint')}</p>
                        <button
                            type="button"
                            onClick={() => window.open(getPublicAppUrl(`/store/${slugForPreview}`), '_blank', 'noopener,noreferrer')}
                            className="btn btn-primary"
                        >
                            <ExternalLink className="h-4 w-4" />
                            {t('storeSettings.openStore')}
                        </button>
                    </div>
                )}

                {activeTab === 'pages' && (
                    <div className="space-y-6">
                        <div className="rounded-lg border border-primary-border bg-bg p-4 space-y-4">
                            <p className="text-sm font-semibold text-text">{t('storeSettings.sections.aboutPage')}</p>
                            <Field label={t('storeSettings.fields.aboutTitle')}>
                                <input
                                    value={form.about_title ?? ''}
                                    onChange={(e) => setField('about_title', e.target.value)}
                                    className="w-full"
                                />
                            </Field>
                            <Field label={t('storeSettings.fields.aboutContent')}>
                                <textarea
                                    value={form.about_content ?? ''}
                                    onChange={(e) => setField('about_content', e.target.value)}
                                    rows={5}
                                    className="w-full"
                                />
                            </Field>
                        </div>

                        <div className="rounded-lg border border-primary-border bg-bg p-4 space-y-4">
                            <p className="text-sm font-semibold text-text">{t('storeSettings.sections.contactPage')}</p>
                            <Field label={t('storeSettings.fields.contactPhone')}>
                                <input
                                    value={form.contact_phone ?? ''}
                                    onChange={(e) => setField('contact_phone', e.target.value)}
                                    className="w-full"
                                />
                            </Field>
                            <Field label={t('storeSettings.fields.contactEmail')}>
                                <input
                                    value={form.contact_email ?? ''}
                                    onChange={(e) => setField('contact_email', e.target.value)}
                                    className="w-full"
                                />
                            </Field>
                            <Field label={t('storeSettings.fields.contactAddress')}>
                                <input
                                    value={form.contact_address ?? ''}
                                    onChange={(e) => setField('contact_address', e.target.value)}
                                    className="w-full"
                                />
                            </Field>
                        </div>

                        <button
                            type="button"
                            disabled={updateStoreMutation.isPending}
                            onClick={() => updateStoreMutation.mutate({
                                about_title: form.about_title,
                                about_content: form.about_content,
                                contact_phone: form.contact_phone,
                                contact_email: form.contact_email,
                                contact_address: form.contact_address,
                            })}
                            className="btn btn-primary"
                        >
                            {t('common.save')}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

function Field({ label, children }: { label: string; children: JSX.Element | JSX.Element[] | string }) {
    return (
        <div className="form-field">
            <label className="form-label">{label}</label>
            {children}
        </div>
    );
}
