import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import adminApi from '@/services/adminApi';
import { ADMIN_NAV_ROUTES } from '@/config/adminNavigation';
import { useTranslation } from 'react-i18next';

interface PlanOption {
    id: string;
    name: string;
    slug: string;
    max_users: number | null;
    max_branches: number | null;
    max_products: number | null;
}

interface FeatureOption {
    id: string;
    key: string;
    name: string;
}

interface CreatePayload {
    plans: PlanOption[];
    features: FeatureOption[];
    statuses: string[];
    currencies: string[];
}

export default function AdminVendorCreatePage() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [error, setError] = useState<string | null>(null);

    const [form, setForm] = useState({
        basic: { name: '', email: '', phone: '', country: '', currency: 'USD', status: 'active' },
        owner: { name: '', email: '', password: '' },
        plan_id: '',
        plan: { max_users: '', max_branches: '', max_products: '' },
        features: [] as string[],
    });

    const { data, isLoading } = useQuery({
        queryKey: ['admin-vendors-create-meta'],
        queryFn: () => adminApi.get('/vendors/create').then((r) => r.data.data as CreatePayload),
    });

    const allFeatureKeys = useMemo(() => (data?.features ?? []).map((f) => f.key), [data?.features]);

    useEffect(() => {
        if (!data?.features?.length || form.features.length > 0) return;
        setForm((prev) => ({ ...prev, features: data.features.map((f) => f.key) }));
    }, [data?.features, form.features.length]);

    const selectedPlan = useMemo(
        () => (data?.plans ?? []).find((p) => p.id === form.plan_id) ?? null,
        [data?.plans, form.plan_id]
    );

    const createVendor = useMutation({
        mutationFn: () =>
            adminApi.post('/vendors', {
                basic: form.basic,
                owner: form.owner,
                plan_id: form.plan_id || null,
                plan: {
                    max_users: form.plan.max_users ? Number(form.plan.max_users) : null,
                    max_branches: form.plan.max_branches ? Number(form.plan.max_branches) : null,
                    max_products: form.plan.max_products ? Number(form.plan.max_products) : null,
                },
                features: form.features,
            }),
        onSuccess: () => navigate(ADMIN_NAV_ROUTES.vendors),
        onError: (err: unknown) => {
            const resp = (err as { response?: { data?: { message?: string; errors?: Record<string, string[]> } } })?.response?.data;
            const firstError = Object.values(resp?.errors ?? {})[0];
            const msg =
                resp?.message ??
                (Array.isArray(firstError) ? firstError[0] : null) ??
                t('admin.vendors.create.failed');
            setError(msg);
        },
    });

    const toggleFeature = (featureKey: string) => {
        setForm((prev) => ({
            ...prev,
            features: prev.features.includes(featureKey)
                ? prev.features.filter((key) => key !== featureKey)
                : [...prev.features, featureKey],
        }));
    };

    const setAllFeatures = (enabled: boolean) => {
        setForm((prev) => ({ ...prev, features: enabled ? [...allFeatureKeys] : [] }));
    };

    return (
        <section className="w-full max-w-4xl space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">{t('admin.vendors.create.title')}</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">{t('admin.vendors.create.subtitle')}</p>
                </div>
                <Link to={ADMIN_NAV_ROUTES.vendors} className="h-9 rounded-lg border border-primary-border px-4 text-sm flex items-center">
                    {t('admin.vendors.create.back')}
                </Link>
            </div>

            {error && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {error}
                </div>
            )}

            {isLoading ? (
                <div className="rounded-xl border border-primary-border bg-bg p-6 text-sm text-muted-foreground">
                    {t('admin.vendors.create.loading')}
                </div>
            ) : (
                <div className="space-y-5">
                    <div className="rounded-xl border border-primary-border bg-bg p-5 space-y-3">
                        <h2 className="text-sm font-semibold">{t('admin.vendors.create.sectionBasic')}</h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <input placeholder={t('admin.vendors.create.vendorName')} value={form.basic.name} onChange={(e) => setForm((p) => ({ ...p, basic: { ...p.basic, name: e.target.value } }))} className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm" />
                            <input placeholder={t('admin.vendors.create.vendorEmail')} type="email" value={form.basic.email} onChange={(e) => setForm((p) => ({ ...p, basic: { ...p.basic, email: e.target.value } }))} className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm" />
                            <input placeholder={t('common.phone')} value={form.basic.phone} onChange={(e) => setForm((p) => ({ ...p, basic: { ...p.basic, phone: e.target.value } }))} className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm" />
                            <input placeholder={t('admin.vendors.create.country')} value={form.basic.country} onChange={(e) => setForm((p) => ({ ...p, basic: { ...p.basic, country: e.target.value } }))} className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm" />
                            <select value={form.basic.currency} onChange={(e) => setForm((p) => ({ ...p, basic: { ...p.basic, currency: e.target.value } }))} className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm">
                                {(data?.currencies ?? ['USD']).map((c) => (
                                    <option key={c} value={c}>{c} — {t(`admin.vendors.currencyNames.${c}`, { defaultValue: c })}</option>
                                ))}
                            </select>
                            <select value={form.basic.status} onChange={(e) => setForm((p) => ({ ...p, basic: { ...p.basic, status: e.target.value } }))} className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm">
                                {(data?.statuses ?? ['active']).map((s) => (
                                    <option key={s} value={s}>{t(`admin.vendors.accountStatusLabels.${s}`, { defaultValue: s })}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="rounded-xl border border-primary-border bg-bg p-5 space-y-3">
                        <h2 className="text-sm font-semibold">{t('admin.vendors.create.sectionOwner')}</h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <input placeholder={t('admin.vendors.create.ownerName')} value={form.owner.name} onChange={(e) => setForm((p) => ({ ...p, owner: { ...p.owner, name: e.target.value } }))} className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm" />
                            <input placeholder={t('admin.vendors.create.ownerEmail')} type="email" value={form.owner.email} onChange={(e) => setForm((p) => ({ ...p, owner: { ...p.owner, email: e.target.value } }))} className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm" />
                            <input placeholder={t('admin.vendors.create.ownerPassword')} type="password" value={form.owner.password} onChange={(e) => setForm((p) => ({ ...p, owner: { ...p.owner, password: e.target.value } }))} className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm md:col-span-2" />
                        </div>
                    </div>

                    <div className="rounded-xl border border-primary-border bg-bg p-5 space-y-3">
                        <h2 className="text-sm font-semibold">{t('admin.vendors.create.sectionPlan')}</h2>
                        <select
                            value={form.plan_id}
                            onChange={(e) => {
                                const id = e.target.value;
                                const plan = (data?.plans ?? []).find((p) => p.id === id);
                                setForm((prev) => ({
                                    ...prev,
                                    plan_id: id,
                                    plan: {
                                        max_users: plan?.max_users?.toString() ?? '',
                                        max_branches: plan?.max_branches?.toString() ?? '',
                                        max_products: plan?.max_products?.toString() ?? '',
                                    },
                                }));
                            }}
                            className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                        >
                            <option value="">{t('admin.vendors.create.selectPlan')}</option>
                            {(data?.plans ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                        {selectedPlan && (
                            <p className="text-xs text-muted-foreground">
                                {t('admin.vendors.create.planPreset')}: {selectedPlan.name} ({selectedPlan.slug})
                            </p>
                        )}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <input type="number" min={1} placeholder={t('admin.vendors.create.maxUsers')} value={form.plan.max_users} onChange={(e) => setForm((p) => ({ ...p, plan: { ...p.plan, max_users: e.target.value } }))} className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm" />
                            <input type="number" min={1} placeholder={t('admin.vendors.create.maxBranches')} value={form.plan.max_branches} onChange={(e) => setForm((p) => ({ ...p, plan: { ...p.plan, max_branches: e.target.value } }))} className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm" />
                            <input type="number" min={1} placeholder={t('admin.vendors.create.maxProducts')} value={form.plan.max_products} onChange={(e) => setForm((p) => ({ ...p, plan: { ...p.plan, max_products: e.target.value } }))} className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm" />
                        </div>
                    </div>

                    {(data?.features ?? []).length > 0 && (
                        <div className="rounded-xl border border-primary-border bg-bg p-5 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h2 className="text-sm font-semibold">{t('admin.vendors.create.sectionFeaturesEnabled')}</h2>
                                    <p className="text-xs text-muted-foreground mt-0.5">{t('admin.vendors.create.featuresSubtitle')}</p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button type="button" onClick={() => setAllFeatures(true)} className="h-7 rounded-md border border-primary-border px-3 text-xs hover:bg-muted/40">
                                        {t('admin.vendors.create.featuresEnableAll')}
                                    </button>
                                    <button type="button" onClick={() => setAllFeatures(false)} className="h-7 rounded-md border border-primary-border px-3 text-xs hover:bg-muted/40">
                                        {t('admin.vendors.create.featuresDisableAll')}
                                    </button>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                                {(data?.features ?? []).map((feature) => (
                                    <label key={feature.id} className="flex items-center gap-2 rounded-md border border-primary-border px-2 py-1.5 text-sm">
                                        <input type="checkbox" checked={form.features.includes(feature.key)} onChange={() => toggleFeature(feature.key)} />
                                        <span>{feature.name}</span>
                                    </label>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="flex justify-end gap-2">
                        <Link to={ADMIN_NAV_ROUTES.vendors} className="h-10 rounded-lg border border-primary-border px-4 text-sm flex items-center">
                            {t('common.cancel')}
                        </Link>
                        <button
                            type="button"
                            onClick={() => createVendor.mutate()}
                            disabled={createVendor.isPending}
                            className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
                        >
                            {createVendor.isPending ? t('admin.vendors.create.creating') : t('admin.vendors.create.submit')}
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}
