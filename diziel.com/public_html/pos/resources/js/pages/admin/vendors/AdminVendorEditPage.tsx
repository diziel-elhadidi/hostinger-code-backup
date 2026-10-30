import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import adminApi from '@/services/adminApi';
import { ADMIN_NAV_ROUTES } from '@/config/adminNavigation';
import { useTranslation } from 'react-i18next';

type SubscriptionStatus = 'active' | 'trial' | 'past_due' | 'cancelled' | 'suspended';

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

interface CreateMetaPayload {
    plans: PlanOption[];
    features: FeatureOption[];
    statuses: string[];
    currencies: string[];
}

interface VendorPlanRef {
    id: string;
    name: string;
    slug: string;
}

interface VendorEditApiRow {
    id: string;
    name: string;
    slug: string;
    plan: VendorPlanRef | null;
    status: string;
    subscription_status: SubscriptionStatus;
    phone: string | null;
    country: string | null;
    currency: string;
    plan_expires_at: string | null;
    trial_ends_at: string | null;
    max_branches: number | null;
    max_users: number | null;
    max_products: number | null;
    billing_email: string | null;
    notes: string | null;
    assigned_feature_keys: string[];
    owner: { id: string; name: string; email: string; is_active: boolean } | null;
}

function parseUpdateError(err: unknown, fallback: string): string {
    const resp = (err as { response?: { data?: { message?: string; errors?: Record<string, string[]> } } })?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? fallback;
}

export default function AdminVendorEditPage() {
    const { vendorId } = useParams<{ vendorId: string }>();
    const { t } = useTranslation();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [error, setError] = useState<string | null>(null);
    const hydrated = useRef(false);

    const [form, setForm] = useState({
        basic: {
            name: '',
            email: '',
            phone: '',
            country: '',
            currency: 'USD',
            status: 'active',
        },
        plan_id: '',
        plan: {
            max_users: '',
            max_branches: '',
            max_products: '',
        },
        subscription_status: 'active' as SubscriptionStatus,
        plan_expires_at: '',
        trial_ends_at: '',
        notes: '',
        features: [] as string[],
    });

    const { data: meta, isLoading: metaLoading } = useQuery({
        queryKey: ['admin-vendors-create-meta'],
        queryFn: () => adminApi.get('/vendors/create').then((r) => r.data.data as CreateMetaPayload),
    });

    const { data: vendor, isLoading: vendorLoading, isError } = useQuery({
        queryKey: ['admin-vendor', vendorId],
        queryFn: () => adminApi.get(`/vendors/${vendorId}`).then((r) => r.data.data as VendorEditApiRow),
        enabled: !!vendorId,
    });

    const selectedPlan = useMemo(
        () => (meta?.plans ?? []).find((plan) => plan.id === form.plan_id) ?? null,
        [meta?.plans, form.plan_id]
    );

    useEffect(() => {
        hydrated.current = false;
    }, [vendorId]);

    useEffect(() => {
        if (!vendor || !meta || hydrated.current) return;
        hydrated.current = true;
        const acct = (['active', 'suspended', 'inactive'].includes(vendor.status) ? vendor.status : 'active') as string;
        setForm({
            basic: {
                name: vendor.name ?? '',
                email: vendor.billing_email ?? '',
                phone: vendor.phone ?? '',
                country: vendor.country ?? '',
                currency: (vendor.currency ?? 'USD').toUpperCase(),
                status: acct,
            },
            plan_id: vendor.plan?.id ?? '',
            plan: {
                max_users: vendor.max_users?.toString() ?? '',
                max_branches: vendor.max_branches?.toString() ?? '',
                max_products: vendor.max_products?.toString() ?? '',
            },
            subscription_status: vendor.subscription_status,
            plan_expires_at: vendor.plan_expires_at?.slice(0, 10) ?? '',
            trial_ends_at: vendor.trial_ends_at?.slice(0, 10) ?? '',
            notes: vendor.notes ?? '',
            features: [...(vendor.assigned_feature_keys ?? [])],
        });
    }, [vendor, meta]);

    const updateVendor = useMutation({
        mutationFn: () =>
            adminApi.put(`/vendors/${vendorId}`, {
                name: form.basic.name.trim(),
                phone: form.basic.phone.trim() || null,
                country: form.basic.country.trim() || null,
                currency: form.basic.currency.trim().toUpperCase() || 'USD',
                status: form.basic.status,
                billing_email: form.basic.email.trim() || null,
                plan_id: form.plan_id || null,
                subscription_status: form.subscription_status,
                plan_expires_at: form.plan_expires_at || null,
                trial_ends_at: form.trial_ends_at || null,
                max_users: form.plan.max_users ? parseInt(form.plan.max_users, 10) : null,
                max_branches: form.plan.max_branches ? parseInt(form.plan.max_branches, 10) : null,
                max_products: form.plan.max_products ? parseInt(form.plan.max_products, 10) : null,
                notes: form.notes.trim() || null,
                features: form.features,
            }),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['admin-vendors'] });
            if (vendorId) {
                await queryClient.invalidateQueries({ queryKey: ['admin-vendor', vendorId] });
            }
            navigate(ADMIN_NAV_ROUTES.vendors);
        },
        onError: (err: unknown) => {
            setError(parseUpdateError(err, t('admin.vendors.edit.failed')));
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

    const loading = metaLoading || vendorLoading;
    const backToVendors = ADMIN_NAV_ROUTES.vendors;

    if (!vendorId) {
        return (
            <section className="w-full max-w-4xl space-y-6">
                <p className="text-sm text-muted-foreground">{t('admin.vendors.edit.missingId')}</p>
                <Link to={backToVendors} className="text-sm text-primary underline">
                    {t('admin.vendors.create.back')}
                </Link>
            </section>
        );
    }

    return (
        <section className="w-full max-w-4xl space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">{t('admin.vendors.edit.title')}</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">{t('admin.vendors.edit.subtitle')}</p>
                </div>
                <Link to={backToVendors} className="h-9 rounded-lg border border-primary-border px-4 text-sm flex items-center">
                    {t('admin.vendors.create.back')}
                </Link>
            </div>

            {error && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {error}
                </div>
            )}

            {isError && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {t('admin.vendors.edit.loadFailed')}
                </div>
            )}

            {loading ? (
                <div className="rounded-xl border border-primary-border bg-bg p-6 text-sm text-muted-foreground">{t('admin.vendors.create.loading')}</div>
            ) : (
                <div className="space-y-5">
                    <div className="rounded-xl border border-primary-border bg-bg p-5 space-y-3">
                        <h2 className="text-sm font-semibold">{t('admin.vendors.create.sectionBasic')}</h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <input
                                placeholder={t('admin.vendors.create.vendorName')}
                                value={form.basic.name}
                                onChange={(e) => setForm((p) => ({ ...p, basic: { ...p.basic, name: e.target.value } }))}
                                className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                            />
                            <input
                                placeholder={t('admin.vendors.create.vendorEmail')}
                                type="email"
                                value={form.basic.email}
                                onChange={(e) => setForm((p) => ({ ...p, basic: { ...p.basic, email: e.target.value } }))}
                                className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                            />
                            <input
                                placeholder={t('common.phone')}
                                value={form.basic.phone}
                                onChange={(e) => setForm((p) => ({ ...p, basic: { ...p.basic, phone: e.target.value } }))}
                                className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                            />
                            <input
                                placeholder={t('admin.vendors.create.country')}
                                value={form.basic.country}
                                onChange={(e) => setForm((p) => ({ ...p, basic: { ...p.basic, country: e.target.value } }))}
                                className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                            />
                            <select
                                value={form.basic.currency}
                                onChange={(e) => setForm((p) => ({ ...p, basic: { ...p.basic, currency: e.target.value } }))}
                                className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                            >
                                {(meta?.currencies ?? ['USD']).map((currency) => {
                                    const label = t(`admin.vendors.currencyNames.${currency}`, { defaultValue: currency });
                                    return (
                                        <option key={currency} value={currency}>
                                            {currency} — {label}
                                        </option>
                                    );
                                })}
                            </select>
                            <select
                                value={form.basic.status}
                                onChange={(e) => setForm((p) => ({ ...p, basic: { ...p.basic, status: e.target.value } }))}
                                className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                            >
                                {(meta?.statuses ?? ['active']).map((status) => (
                                    <option key={status} value={status}>
                                        {t(`admin.vendors.accountStatusLabels.${status}`, { defaultValue: status })}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>


                    <div className="rounded-xl border border-primary-border bg-bg p-5 space-y-3">
                        <h2 className="text-sm font-semibold">{t('admin.vendors.edit.sectionOwner')}</h2>
                        {vendor?.owner ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                                <div>
                                    <p className="text-xs text-muted-foreground">{t('admin.vendors.create.ownerName')}</p>
                                    <p className="font-medium">{vendor.owner.name}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-muted-foreground">{t('admin.vendors.create.ownerEmail')}</p>
                                    <p className="font-medium">{vendor.owner.email}</p>
                                </div>
                            </div>
                        ) : (
                            <p className="text-sm text-muted-foreground">{t('admin.vendors.edit.ownerHint')}</p>
                        )}
                    </div>

                    <div className="rounded-xl border border-primary-border bg-bg p-5 space-y-3">
                        <h2 className="text-sm font-semibold">{t('admin.vendors.create.sectionPlan')}</h2>
                        <select
                            value={form.plan_id}
                            onChange={(e) => {
                                const nextId = e.target.value;
                                const nextPlan = (meta?.plans ?? []).find((item) => item.id === nextId);
                                setForm((prev) => ({
                                    ...prev,
                                    plan_id: nextId,
                                    plan: {
                                        max_users: nextPlan?.max_users?.toString() ?? '',
                                        max_branches: nextPlan?.max_branches?.toString() ?? '',
                                        max_products: nextPlan?.max_products?.toString() ?? '',
                                    },
                                }));
                            }}
                            className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                        >
                            <option value="">{t('admin.vendors.create.selectPlan')}</option>
                            {(meta?.plans ?? []).map((plan) => (
                                <option key={plan.id} value={plan.id}>
                                    {plan.name}
                                </option>
                            ))}
                        </select>
                        {selectedPlan && (
                            <p className="text-xs text-muted-foreground">
                                {t('admin.vendors.create.planPreset')}: {selectedPlan.name} ({selectedPlan.slug})
                            </p>
                        )}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <label className="text-xs font-medium text-muted-foreground">{t('admin.vendors.subscriptionStatus')}</label>
                                <select
                                    value={form.subscription_status}
                                    onChange={(e) =>
                                        setForm((p) => ({ ...p, subscription_status: e.target.value as SubscriptionStatus }))
                                    }
                                    className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                                >
                                    {(['active', 'trial', 'past_due', 'cancelled', 'suspended'] as SubscriptionStatus[]).map((s) => (
                                        <option key={s} value={s}>{t(`admin.vendors.subscriptionLabels.${s}`, { defaultValue: s })}</option>
                                    ))}
                                </select>
                            </div>
                            <div />
                            <div className="space-y-1">
                                <label className="text-xs font-medium text-muted-foreground">{t('admin.vendors.planExpires')}</label>
                                <input
                                    type="date"
                                    value={form.plan_expires_at}
                                    onChange={(e) => setForm((p) => ({ ...p, plan_expires_at: e.target.value }))}
                                    className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                                />
                            </div>
                            <div className="space-y-1">
                                <label className="text-xs font-medium text-muted-foreground">{t('admin.vendors.trialEnds')}</label>
                                <input
                                    type="date"
                                    value={form.trial_ends_at}
                                    onChange={(e) => setForm((p) => ({ ...p, trial_ends_at: e.target.value }))}
                                    className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <input
                                type="number"
                                min={1}
                                placeholder={t('admin.vendors.create.maxUsers')}
                                value={form.plan.max_users}
                                onChange={(e) => setForm((p) => ({ ...p, plan: { ...p.plan, max_users: e.target.value } }))}
                                className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                            />
                            <input
                                type="number"
                                min={1}
                                placeholder={t('admin.vendors.create.maxBranches')}
                                value={form.plan.max_branches}
                                onChange={(e) => setForm((p) => ({ ...p, plan: { ...p.plan, max_branches: e.target.value } }))}
                                className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                            />
                            <input
                                type="number"
                                min={1}
                                placeholder={t('admin.vendors.create.maxProducts')}
                                value={form.plan.max_products}
                                onChange={(e) => setForm((p) => ({ ...p, plan: { ...p.plan, max_products: e.target.value } }))}
                                className="h-10 w-full rounded-lg border border-primary-border px-3 text-sm"
                            />
                        </div>
                    </div>

                    <div className="rounded-xl border border-primary-border bg-bg p-5 space-y-3">
                        <h2 className="text-sm font-semibold">{t('admin.vendors.create.sectionFeaturesEnabled')}</h2>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                            {(meta?.features ?? []).map((feature) => (
                                <label key={feature.id} className="flex items-center gap-2 rounded-md border border-primary-border px-2 py-1.5 text-sm">
                                    <input type="checkbox" checked={form.features.includes(feature.key)} onChange={() => toggleFeature(feature.key)} />
                                    <span>{feature.name}</span>
                                </label>
                            ))}
                        </div>
                    </div>

                    <div className="rounded-xl border border-primary-border bg-bg p-5 space-y-3">
                        <h2 className="text-sm font-semibold">{t('admin.vendors.edit.sectionNotes')}</h2>
                        <textarea
                            value={form.notes}
                            onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                            rows={3}
                            placeholder={t('admin.vendors.edit.notesPlaceholder')}
                            className="w-full rounded-lg border border-primary-border px-3 py-2 text-sm resize-none"
                        />
                    </div>

                    <div className="rounded-xl border border-primary-border bg-bg p-5 space-y-3">
                        <h2 className="text-sm font-semibold">{t('admin.vendors.create.sectionStatus')}</h2>
                        <p className="text-sm text-muted-foreground">{t('admin.vendors.create.statusHint')}</p>
                    </div>

                    <div className="flex justify-end gap-2">
                        <Link to={backToVendors} className="h-10 rounded-lg border border-primary-border px-4 text-sm flex items-center">
                            {t('common.cancel')}
                        </Link>
                        <button
                            type="button"
                            onClick={() => updateVendor.mutate()}
                            disabled={updateVendor.isPending}
                            className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
                        >
                            {updateVendor.isPending ? t('admin.vendors.edit.saving') : t('admin.vendors.edit.save')}
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}
