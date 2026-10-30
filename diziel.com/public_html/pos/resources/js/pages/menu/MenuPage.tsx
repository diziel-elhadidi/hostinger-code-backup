import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
    AlertCircle, BookOpen, CheckCircle2, Image as ImageIcon, Loader2,
    Palette, Phone, Plus, Settings2, Trash2, Eye, EyeOff,
} from 'lucide-react';
import api from '@/services/api';
import { useTranslation } from 'react-i18next';
import useDebouncedValue from '@/hooks/useDebouncedValue';

type TabId = 'settings' | 'branding' | 'contact' | 'items';

interface MenuDto {
    id: string;
    slug: string;
    name: string | null;
    logo_url: string | null;
    primary_color: string;
    background_color: string;
    text_color: string;
    theme_id: number;
    phones: string[];
    address: string | null;
    description: string | null;
    instagram_url: string | null;
    whatsapp_number: string | null;
    facebook_url: string | null;
    snapchat_url: string | null;
    website_url: string | null;
    show_prices: boolean;
    currency: string;
    is_active: boolean;
}

interface MenuProductDto {
    product_id: string;
    product_name: string;
    product_image: string | null;
    category_id: string | null;
    category_name: string | null;
    original_price: number;
    menu_price: number | null;
    effective_price: number;
    is_visible: boolean;
    display_order: number;
}

const TABS: { id: TabId; icon: (props: { className?: string }) => JSX.Element; labelKey: string }[] = [
    { id: 'settings', icon: Settings2, labelKey: 'menu.tabs.settings' },
    { id: 'branding', icon: Palette, labelKey: 'menu.tabs.branding' },
    { id: 'contact', icon: Phone, labelKey: 'menu.tabs.contact' },
    { id: 'items', icon: BookOpen, labelKey: 'menu.tabs.items' },
];

export default function MenuPage() {
    const { t } = useTranslation();
    const [activeTab, setActiveTab] = useState<TabId>('settings');
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [logoFile, setLogoFile] = useState<File | null>(null);

    const menuQ = useQuery({
        queryKey: ['vendor-menu'],
        queryFn: () => api.get('/menu').then((r) => r.data.data as MenuDto),
        staleTime: 30_000,
    });

    const productsQ = useQuery({
        queryKey: ['vendor-menu-products'],
        queryFn: () => api.get('/menu/products').then((r) => r.data.data as MenuProductDto[]),
        staleTime: 30_000,
    });

    const [form, setForm] = useState<MenuDto | null>(null);
    const [items, setItems] = useState<MenuProductDto[]>([]);

    useEffect(() => { if (menuQ.data) setForm(menuQ.data); }, [menuQ.data]);
    useEffect(() => { if (productsQ.data) setItems(productsQ.data); }, [productsQ.data]);

    const slugValid = useMemo(() => {
        const slug = form?.slug?.trim() ?? '';
        return !!slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
    }, [form?.slug]);

    const flash = (msg: string) => { setSuccessMessage(msg); setErrorMessage(null); };
    const fail = (e: any) => setErrorMessage(e?.response?.data?.message ?? t('menu.saveFailed'));

    const saveSettings = useMutation({
        mutationFn: (payload: Partial<MenuDto>) => api.put('/menu', payload),
        onSuccess: async () => { flash(t('menu.saved')); setForm((await api.get('/menu')).data.data); },
        onError: fail,
    });

    const saveLogo = useMutation({
        mutationFn: async () => {
            const fd = new FormData();
            if (logoFile) fd.append('logo', logoFile);
            await api.post('/menu/logo', fd);
        },
        onSuccess: async () => { flash(t('menu.saved')); setLogoFile(null); setForm((await api.get('/menu')).data.data); },
        onError: fail,
    });

    const saveItems = useMutation({
        mutationFn: () => api.put('/menu/products', {
            products: items.map((it) => ({
                product_id: it.product_id,
                menu_price: it.menu_price,
                is_visible: it.is_visible,
                display_order: it.display_order,
            })),
        }),
        onSuccess: async () => { flash(t('menu.saved')); setItems((await api.get('/menu/products')).data.data); },
        onError: fail,
    });

    const setField = <K extends keyof MenuDto>(key: K, value: MenuDto[K]) => {
        setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
        setSuccessMessage(null); setErrorMessage(null);
    };

    if (menuQ.isLoading || !form) {
        return (
            <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('common.loading')}
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-6 p-6 bg-bg text-text">
            <div>
                <h1 className="text-xl font-semibold">{t('menu.title')}</h1>
                <p className="text-sm text-muted-foreground mt-1">{t('menu.subtitle')}</p>
            </div>

            {successMessage && (
                <div className="alert alert-success"><CheckCircle2 className="h-4 w-4 shrink-0" /><span>{successMessage}</span></div>
            )}
            {errorMessage && (
                <div className="alert alert-danger"><AlertCircle className="h-4 w-4 shrink-0" /><span>{errorMessage}</span></div>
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
                {activeTab === 'settings' && (
                    <div className="space-y-4">
                        <Field label={t('menu.fields.name')}>
                            <input value={form.name ?? ''} onChange={(e) => setField('name', e.target.value)} className="w-full" />
                        </Field>
                        <Field label={t('menu.fields.slug')}>
                            <input value={form.slug ?? ''} onChange={(e) => setField('slug', e.target.value.toLowerCase())} className="w-full" />
                            {!slugValid && <p className="mt-1 text-xs text-muted-foreground">{t('menu.slugInvalid')}</p>}
                        </Field>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Field label={t('menu.fields.currency')}>
                                <input value={form.currency ?? ''} onChange={(e) => setField('currency', e.target.value)} className="w-full" />
                            </Field>
                            <Field label={t('menu.fields.description')}>
                                <input value={form.description ?? ''} onChange={(e) => setField('description', e.target.value)} className="w-full" />
                            </Field>
                        </div>
                        <Toggle
                            label={t('menu.fields.showPrices')} hint={t('menu.showPricesHint')}
                            checked={form.show_prices} onChange={(v) => setField('show_prices', v)}
                        />
                        <Toggle
                            label={t('menu.fields.isActive')} hint={t('menu.isActiveHint')}
                            checked={form.is_active} onChange={(v) => setField('is_active', v)}
                        />
                        <div className="flex justify-end">
                            <button
                                type="button"
                                disabled={!slugValid || saveSettings.isPending}
                                onClick={() => saveSettings.mutate({
                                    name: form.name, slug: form.slug, currency: form.currency,
                                    description: form.description, show_prices: form.show_prices, is_active: form.is_active,
                                })}
                                className="btn btn-primary"
                            >
                                {saveSettings.isPending ? t('common.saving') : t('common.save')}
                            </button>
                        </div>
                    </div>
                )}

                {activeTab === 'branding' && (
                    <div className="space-y-4">
                        <Field label={t('menu.fields.logo')}>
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
                                <button
                                    type="button"
                                    disabled={!logoFile || saveLogo.isPending}
                                    onClick={() => saveLogo.mutate()}
                                    className="btn btn-secondary"
                                >
                                    {saveLogo.isPending ? t('common.saving') : t('menu.uploadLogo')}
                                </button>
                            </div>
                        </Field>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <Field label={t('menu.fields.primaryColor')}>
                                <input type="color" value={form.primary_color || '#0C2461'} onChange={(e) => setField('primary_color', e.target.value)} className="h-9 w-full rounded-lg border border-primary-border px-2" />
                            </Field>
                            <Field label={t('menu.fields.backgroundColor')}>
                                <input type="color" value={form.background_color || '#FFFFFF'} onChange={(e) => setField('background_color', e.target.value)} className="h-9 w-full rounded-lg border border-primary-border px-2" />
                            </Field>
                            <Field label={t('menu.fields.textColor')}>
                                <input type="color" value={form.text_color || '#1A1A1A'} onChange={(e) => setField('text_color', e.target.value)} className="h-9 w-full rounded-lg border border-primary-border px-2" />
                            </Field>
                        </div>
                        <Field label={t('menu.fields.themeId')}>
                            <input type="number" min={1} value={form.theme_id} onChange={(e) => setField('theme_id', Number(e.target.value) || 1)} className="w-32" />
                        </Field>
                        <div className="flex justify-end">
                            <button
                                type="button"
                                disabled={saveSettings.isPending}
                                onClick={() => saveSettings.mutate({
                                    primary_color: form.primary_color, background_color: form.background_color,
                                    text_color: form.text_color, theme_id: form.theme_id,
                                })}
                                className="btn btn-primary"
                            >
                                {t('common.save')}
                            </button>
                        </div>
                    </div>
                )}

                {activeTab === 'contact' && (
                    <ContactTab form={form} setField={setField} onSave={() => saveSettings.mutate({
                        phones: form.phones, address: form.address,
                        instagram_url: form.instagram_url, whatsapp_number: form.whatsapp_number,
                        facebook_url: form.facebook_url, snapchat_url: form.snapchat_url, website_url: form.website_url,
                    })} saving={saveSettings.isPending} />
                )}

                {activeTab === 'items' && (
                    <ItemsTab
                        items={items} setItems={setItems} currency={form.currency}
                        loading={productsQ.isLoading}
                        onSave={() => saveItems.mutate()} saving={saveItems.isPending}
                    />
                )}
            </div>
        </div>
    );
}

function ContactTab({ form, setField, onSave, saving }: {
    form: MenuDto;
    setField: <K extends keyof MenuDto>(key: K, value: MenuDto[K]) => void;
    onSave: () => void; saving: boolean;
}) {
    const { t } = useTranslation();
    const phones = form.phones ?? [];
    const setPhone = (i: number, v: string) => setField('phones', phones.map((p, idx) => (idx === i ? v : p)));
    const addPhone = () => setField('phones', [...phones, '']);
    const removePhone = (i: number) => setField('phones', phones.filter((_, idx) => idx !== i));

    return (
        <div className="space-y-4">
            <div className="space-y-2">
                <label className="form-label">{t('menu.fields.phones')}</label>
                {phones.map((p, i) => (
                    <div key={i} className="flex items-center gap-2">
                        <input value={p} onChange={(e) => setPhone(i, e.target.value)} className="flex-1" />
                        <button type="button" onClick={() => removePhone(i)} className="btn btn-ghost text-danger" aria-label="remove">
                            <Trash2 className="h-4 w-4" />
                        </button>
                    </div>
                ))}
                <button type="button" onClick={addPhone} className="btn btn-secondary inline-flex items-center gap-1">
                    <Plus className="h-4 w-4" /> {t('menu.addPhone')}
                </button>
            </div>
            <Field label={t('menu.fields.address')}>
                <input value={form.address ?? ''} onChange={(e) => setField('address', e.target.value)} className="w-full" />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label={t('menu.fields.whatsapp')}>
                    <input value={form.whatsapp_number ?? ''} onChange={(e) => setField('whatsapp_number', e.target.value)} className="w-full" />
                </Field>
                <Field label={t('menu.fields.instagram')}>
                    <input value={form.instagram_url ?? ''} onChange={(e) => setField('instagram_url', e.target.value)} className="w-full" />
                </Field>
                <Field label={t('menu.fields.facebook')}>
                    <input value={form.facebook_url ?? ''} onChange={(e) => setField('facebook_url', e.target.value)} className="w-full" />
                </Field>
                <Field label={t('menu.fields.snapchat')}>
                    <input value={form.snapchat_url ?? ''} onChange={(e) => setField('snapchat_url', e.target.value)} className="w-full" />
                </Field>
                <Field label={t('menu.fields.website')}>
                    <input value={form.website_url ?? ''} onChange={(e) => setField('website_url', e.target.value)} className="w-full" />
                </Field>
            </div>
            <div className="flex justify-end">
                <button type="button" disabled={saving} onClick={onSave} className="btn btn-primary">{t('common.save')}</button>
            </div>
        </div>
    );
}

function ItemsTab({ items, setItems, currency, loading, onSave, saving }: {
    items: MenuProductDto[];
    setItems: React.Dispatch<React.SetStateAction<MenuProductDto[]>>;
    currency: string; loading: boolean; onSave: () => void; saving: boolean;
}) {
    const { t } = useTranslation();
    const [search, setSearch] = useState('');
    const debounced = useDebouncedValue(search, 200);

    const filtered = useMemo(() => {
        const q = debounced.trim().toLowerCase();
        if (!q) return items;
        return items.filter((it) => it.product_name.toLowerCase().includes(q) || (it.category_name ?? '').toLowerCase().includes(q));
    }, [items, debounced]);

    const patch = (id: string, p: Partial<MenuProductDto>) =>
        setItems((prev) => prev.map((it) => (it.product_id === id ? { ...it, ...p } : it)));

    if (loading) {
        return <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{t('common.loading')}</div>;
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('menu.searchItems')} className="w-64" />
                <button type="button" disabled={saving} onClick={onSave} className="btn btn-primary">
                    {saving ? t('common.saving') : t('common.save')}
                </button>
            </div>

            <div className="overflow-x-auto rounded-lg border border-primary-border">
                <table className="w-full text-sm">
                    <thead className="bg-bg text-muted-foreground">
                        <tr>
                            <th className="px-3 py-2 text-start">{t('menu.col.product')}</th>
                            <th className="px-3 py-2 text-start">{t('menu.col.category')}</th>
                            <th className="px-3 py-2 text-end">{t('menu.col.basePrice')}</th>
                            <th className="px-3 py-2 text-end">{t('menu.col.menuPrice')}</th>
                            <th className="px-3 py-2 text-center">{t('menu.col.order')}</th>
                            <th className="px-3 py-2 text-center">{t('menu.col.visible')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.map((it) => (
                            <tr key={it.product_id} className="border-t border-primary-border">
                                <td className="px-3 py-2">
                                    <div className="flex items-center gap-2">
                                        {it.product_image
                                            ? <img src={it.product_image} alt="" className="h-8 w-8 rounded object-cover" />
                                            : <div className="h-8 w-8 rounded bg-bg" />}
                                        <span className={it.is_visible ? '' : 'text-muted-foreground line-through'}>{it.product_name}</span>
                                    </div>
                                </td>
                                <td className="px-3 py-2 text-muted-foreground">{it.category_name ?? '—'}</td>
                                <td className="px-3 py-2 text-end text-muted-foreground">{it.original_price.toFixed(2)} {currency}</td>
                                <td className="px-3 py-2 text-end">
                                    <input
                                        type="number" min={0} step="0.01"
                                        value={it.menu_price ?? ''}
                                        placeholder={it.original_price.toFixed(2)}
                                        onChange={(e) => patch(it.product_id, { menu_price: e.target.value === '' ? null : Number(e.target.value) })}
                                        className="w-24 text-end"
                                    />
                                </td>
                                <td className="px-3 py-2 text-center">
                                    <input
                                        type="number" min={0}
                                        value={it.display_order}
                                        onChange={(e) => patch(it.product_id, { display_order: Number(e.target.value) || 0 })}
                                        className="w-16 text-center"
                                    />
                                </td>
                                <td className="px-3 py-2 text-center">
                                    <button
                                        type="button"
                                        onClick={() => patch(it.product_id, { is_visible: !it.is_visible })}
                                        className="btn btn-ghost"
                                        aria-label="toggle visibility"
                                    >
                                        {it.is_visible ? <Eye className="h-4 w-4 text-success" /> : <EyeOff className="h-4 w-4 text-muted-foreground" />}
                                    </button>
                                </td>
                            </tr>
                        ))}
                        {filtered.length === 0 && (
                            <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">{t('menu.noItems')}</td></tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
    return (
        <div className="rounded-lg border border-primary-border bg-bg p-3">
            <label className="inline-flex items-start gap-3 text-sm text-text">
                <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border border-primary-border bg-bg" />
                <span className="flex flex-col">
                    <span className="font-medium">{label}</span>
                    {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
                </span>
            </label>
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
