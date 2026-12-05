import type { CSSProperties, MouseEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, RotateCcw, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ColorPreset, ColorMode, ThemeSnapshot } from '@/stores/themeStore';
import type { DefaultOrderFulfillmentStatus } from '@/stores/vendorBrandingStore';
import { applyThemeToDocument, useThemeStore } from '@/stores/themeStore';
import { useAuthStore } from '@/stores/authStore';
import { useVendorBrandingStore } from '@/stores/vendorBrandingStore';
import { applyVendorPalette, contrastForegroundForBg } from '@/lib/vendorThemeCss';
import { invalidateVendorBranding } from '@/components/shared/VendorBrandingProvider';
import api from '@/services/api';

const PRESETS: { id: ColorPreset; swatch: string }[] = [
    { id: 'navy', swatch: '#0f172a' },
    { id: 'blue', swatch: '#2563eb' },
    { id: 'green', swatch: '#16a34a' },
    { id: 'orange', swatch: '#ea580c' },
    { id: 'purple', swatch: '#9333ea' },
    { id: 'red', swatch: '#dc2626' },
    { id: 'black', swatch: '#171717' },
    { id: 'white', swatch: '#fafafa' },
];

const DEFAULT_ORDER_STATUS_VALUES: DefaultOrderFulfillmentStatus[] = [
    'preparing',
    'ready',
    'completed',
    'cancelled',
];

const PRESET_HEX: Record<ColorPreset, string> = {
    navy: '#0f172a',
    blue: '#2563eb',
    green: '#16a34a',
    orange: '#ea580c',
    purple: '#9333ea',
    red: '#dc2626',
    black: '#171717',
    white: '#e2e8f0',
};

interface Props {
    open: boolean;
    onClose: () => void;
}

function ThemeLivePreview({
    preset,
    mode,
    vendorName,
    logoUrl,
    previewPrimary,
}: {
    preset: ColorPreset;
    mode: ColorMode;
    vendorName: string;
    logoUrl: string | null;
    previewPrimary: string;
}) {
    const { t } = useTranslation();
    const scheme = mode === 'dark' ? 'dark' : 'light';
    const displayName = vendorName.trim() || t('common.brand');
    const previewStyle: CSSProperties = {
        borderColor: 'var(--tp-border)',
        ['--primary' as string]: previewPrimary,
        ['--primary-foreground' as string]: contrastForegroundForBg(previewPrimary),
    };

    return (
        <div
            className="theme-live-preview flex h-[7.75rem] overflow-hidden rounded-xl border text-left shadow-md transition-[box-shadow,transform] duration-300 ease-out hover:shadow-lg"
            data-preset={preset}
            data-scheme={scheme}
            style={previewStyle}
        >
            <div
                className="flex w-[32%] shrink-0 flex-col gap-2 border-r p-2.5"
                style={{
                    background: 'var(--tp-sidebar)',
                    color: 'var(--tp-sidebar-fg)',
                    borderColor: 'var(--tp-sidebar-border)',
                }}
            >
                <div className="flex min-w-0 items-center gap-1.5">
                    {logoUrl ? (
                        <img
                            src={logoUrl}
                            alt=""
                            className="h-6 w-6 shrink-0 rounded object-contain ring-1 ring-black/10 dark:ring-white/15"
                        />
                    ) : (
                        <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-primary text-[10px] font-bold text-primary-foreground"
                            aria-hidden
                        >
                            V
                        </span>
                    )}
                    <span className="truncate text-[11px] font-semibold leading-tight">{displayName}</span>
                </div>
                <div className="rounded-md bg-primary px-1.5 py-1 text-[10px] font-medium text-primary-foreground shadow-sm">
                    {t('topbar.theme.previewActiveNav')}
                </div>
                <div className="rounded-md px-1.5 py-0.5 text-[10px] opacity-65">
                    {t('topbar.theme.previewNav')}
                </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-2 p-2.5" style={{ background: 'var(--tp-page)' }}>
                <button
                    type="button"
                    tabIndex={-1}
                    className="h-7 shrink-0 rounded-md bg-primary px-2 text-[11px] font-medium text-primary-foreground shadow-sm transition-colors duration-200 hover:bg-primary-hover"
                >
                    {t('topbar.theme.previewButton')}
                </button>
                <div
                    className="min-h-0 flex-1 rounded-md border p-2 text-[10px] leading-snug shadow-sm transition-shadow duration-200"
                    style={{
                        background: 'var(--tp-card)',
                        color: 'var(--tp-card-fg)',
                        borderColor: 'var(--tp-border)',
                    }}
                >
                    <p className="font-medium text-[11px]">{t('topbar.theme.previewCardTitle')}</p>
                    <p className="mt-1 text-primary">{t('topbar.theme.previewCardAccent')}</p>
                </div>
            </div>
        </div>
    );
}

export default function ThemePickerModal({ open, onClose }: Props) {
    const { t } = useTranslation();
    const canManage = useAuthStore((s) => s.can('branding.manage'));
    const restoreSnapshot = useThemeStore((s) => s.restoreSnapshot);
    const resetAll = useThemeStore((s) => s.resetAll);
    const vendorLoaded = useVendorBrandingStore((s) => s.loaded);
    const vendorName = useVendorBrandingStore((s) => s.vendor_name);
    const vendorLogoUrl = useVendorBrandingStore((s) => s.logo_url);
    const vendorPrimary = useVendorBrandingStore((s) => s.primary_color);
    const vendorSecondary = useVendorBrandingStore((s) => s.secondary_color);

    const snapshotRef = useRef<ThemeSnapshot | null>(null);
    const [draftMode, setDraftMode] = useState<ColorMode>('light');
    const [draftPreset, setDraftPreset] = useState<ColorPreset>('navy');
    const [draftPrimary, setDraftPrimary] = useState('#0f172a');
    const [draftSecondary, setDraftSecondary] = useState('#64748b');
    const [saveError, setSaveError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [draftDefaultOrderStatus, setDraftDefaultOrderStatus] =
        useState<DefaultOrderFulfillmentStatus>('preparing');

    useEffect(() => {
        if (!open) return;
        const st = useThemeStore.getState();
        snapshotRef.current = { mode: st.mode, preset: st.preset };
        setDraftMode(st.mode);
        setDraftPreset(st.preset);
        const vb = useVendorBrandingStore.getState();
        if (vb.loaded) {
            setDraftPrimary(vb.primary_color);
            setDraftSecondary(vb.secondary_color);
            setDraftDefaultOrderStatus(vb.default_order_status ?? 'preparing');
        }
        setSaveError(null);
    }, [open, vendorLoaded, vendorPrimary, vendorSecondary]);

    const handleCancel = useCallback(() => {
        if (snapshotRef.current) {
            restoreSnapshot(snapshotRef.current);
        }
        onClose();
    }, [onClose, restoreSnapshot]);

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') handleCancel();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, handleCancel]);

    const handleApply = async () => {
        setSaveError(null);
        useThemeStore.setState({ mode: draftMode, preset: draftPreset });
        applyThemeToDocument(draftMode, draftPreset);

        if (canManage) {
            setSaving(true);
            try {
                const fd = new FormData();
                fd.append('primary_color', draftPrimary);
                fd.append('secondary_color', draftSecondary);
                fd.append('theme_mode', draftMode);
                fd.append('default_order_status', draftDefaultOrderStatus);
                await api.post('/vendor/branding', fd);
                invalidateVendorBranding();
                const res = await api.get<{ data: import('@/stores/vendorBrandingStore').VendorBrandingDto }>(
                    '/vendor/branding'
                );
                const d = res.data.data;
                useVendorBrandingStore.getState().setFromApi(d);
                applyVendorPalette(document.documentElement, d.primary_color, d.secondary_color);
            } catch (e: unknown) {
                const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message;
                setSaveError(typeof msg === 'string' ? msg : t('topbar.theme.saveFailed'));
                setSaving(false);
                return;
            }
            setSaving(false);
        }

        onClose();
    };

    const handleReset = async () => {
        resetAll();
        setDraftMode('light');
        setDraftPreset('navy');
        setDraftPrimary('#0f172a');
        setDraftSecondary('#64748b');
        setDraftDefaultOrderStatus('preparing');
        setSaveError(null);

        if (canManage) {
            setSaving(true);
            try {
                await api.put('/vendor/branding', {
                    primary_color: '#0f172a',
                    secondary_color: '#64748b',
                    theme_mode: 'light',
                    default_order_status: 'preparing',
                });
                invalidateVendorBranding();
                const res = await api.get<{ data: import('@/stores/vendorBrandingStore').VendorBrandingDto }>(
                    '/vendor/branding'
                );
                const d = res.data.data;
                useVendorBrandingStore.getState().setFromApi(d);
                applyVendorPalette(document.documentElement, d.primary_color, d.secondary_color);
            } catch {
                setSaveError(t('topbar.theme.saveFailed'));
            }
            setSaving(false);
        }
    };

    if (!open) return null;

    const handleBackdrop = (e: MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) handleCancel();
    };

    const modeBtn = (m: ColorMode, label: string) => (
        <button
            type="button"
            key={m}
            onClick={() => setDraftMode(m)}
            className={cn(
                'flex-1 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-200 ease-out',
                draftMode === m
                    ? 'bg-primary text-primary-foreground shadow-sm scale-[1.02]'
                    : 'text-muted-foreground hover:scale-[1.01] hover:bg-muted hover:text-text'
            )}
        >
            {label}
        </button>
    );

    const selectPreset = (id: ColorPreset) => {
        setDraftPreset(id);
        setDraftPrimary(PRESET_HEX[id]);
    };

    return (
        <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 animate-in fade-in duration-200"
            onMouseDown={handleBackdrop}
            role="presentation"
        >
            <div
                className="flex max-h-[min(90vh,760px)] w-full max-w-lg flex-col rounded-xl border border-primary-border bg-bg text-text shadow-xl outline-none animate-in zoom-in-95 duration-200"
                role="dialog"
                aria-modal="true"
                aria-labelledby="theme-picker-title"
            >
                <div className="flex shrink-0 items-center justify-between border-b border-primary-border/40 px-5 py-4">
                    <h2 id="theme-picker-title" className="text-base font-semibold tracking-tight">
                        {t('topbar.theme.title')}
                    </h2>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={handleReset}
                            disabled={saving}
                            className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-text disabled:opacity-50"
                            title={t('topbar.theme.resetHint')}
                        >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {t('topbar.theme.reset')}
                        </button>
                        <button
                            type="button"
                            onClick={handleCancel}
                            className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-text"
                            aria-label={t('common.close')}
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                </div>

                <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
                    <div>
                        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {t('topbar.theme.livePreview')}
                        </p>
                        <ThemeLivePreview
                            preset={draftPreset}
                            mode={draftMode}
                            vendorName={vendorName}
                            logoUrl={vendorLogoUrl}
                            previewPrimary={draftPrimary}
                        />
                        <p className="mt-2 text-xs text-muted-foreground">{t('topbar.theme.previewHint')}</p>
                    </div>

                    <div>
                        <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {t('topbar.theme.mode')}
                        </p>
                        <div className="flex gap-1 rounded-lg border border-primary-border bg-muted p-1">
                            {modeBtn('light', t('topbar.theme.light'))}
                            {modeBtn('dark', t('topbar.theme.dark'))}
                        </div>
                    </div>

                    {canManage && (
                        <div>
                            <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                {t('topbar.theme.defaultOrderStatus')}
                            </p>
                            <p className="mb-2 text-[11px] text-muted-foreground leading-snug">
                                {t('topbar.theme.defaultOrderStatusHint')}
                            </p>
                            <select
                                value={draftDefaultOrderStatus}
                                onChange={(e) =>
                                    setDraftDefaultOrderStatus(e.target.value as DefaultOrderFulfillmentStatus)
                                }
                                className="h-9 w-full max-w-xs rounded-lg border border-primary-border bg-bg px-2 text-sm text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                {DEFAULT_ORDER_STATUS_VALUES.map((v) => (
                                    <option key={v} value={v}>
                                        {t(`orders.fulfillment.${v}`)}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div>
                        <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {t('topbar.theme.primaryColor')}
                        </p>
                        <div className="grid grid-cols-4 gap-x-2 gap-y-4 sm:grid-cols-4">
                            {PRESETS.map(({ id, swatch }) => {
                                const selected = draftPreset === id;
                                return (
                                    <div key={id} className="flex flex-col items-center gap-1.5 text-center">
                                        <button
                                            type="button"
                                            onClick={() => selectPreset(id)}
                                            title={t(`topbar.theme.presets.${id}`)}
                                            className={cn(
                                                'relative flex h-12 w-12 items-center justify-center rounded-full border-2 transition-all duration-300 ease-out',
                                                'hover:scale-110 hover:shadow-md active:scale-95',
                                                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
                                                selected
                                                    ? 'border-primary shadow-md ring-2 ring-primary ring-offset-2 ring-offset-bg scale-105'
                                                    : 'border-transparent shadow-sm'
                                            )}
                                        >
                                            <span
                                                className={cn(
                                                    'block h-9 w-9 rounded-full shadow-inner transition-transform duration-300',
                                                    id === 'white' && 'ring-1 ring-inset ring-border'
                                                )}
                                                style={{ backgroundColor: swatch }}
                                            />
                                            {selected && (
                                                <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md animate-in zoom-in-50 duration-200">
                                                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                                                </span>
                                            )}
                                        </button>
                                        <span className="line-clamp-2 w-full px-0.5 text-[10px] font-medium leading-tight text-muted-foreground">
                                            {t(`topbar.theme.presets.${id}`)}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <label className="block">
                            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                {t('topbar.theme.hexPrimary')}
                            </span>
                            <div className="flex gap-2">
                                <input
                                    type="color"
                                    value={draftPrimary.length === 7 ? draftPrimary : '#0f172a'}
                                    onChange={(e) => setDraftPrimary(e.target.value)}
                                    disabled={!canManage}
                                    className="h-9 w-12 cursor-pointer rounded border border-input bg-bg disabled:opacity-50"
                                />
                                <input
                                    type="text"
                                    value={draftPrimary}
                                    onChange={(e) => setDraftPrimary(e.target.value)}
                                    disabled={!canManage}
                                    maxLength={7}
                                    className="min-w-0 flex-1 rounded-lg border border-input bg-bg px-2 py-1.5 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50"
                                />
                            </div>
                        </label>
                        <label className="block">
                            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                {t('topbar.theme.hexSecondary')}
                            </span>
                            <div className="flex gap-2">
                                <input
                                    type="color"
                                    value={draftSecondary.length === 7 ? draftSecondary : '#64748b'}
                                    onChange={(e) => setDraftSecondary(e.target.value)}
                                    disabled={!canManage}
                                    className="h-9 w-12 cursor-pointer rounded border border-input bg-bg disabled:opacity-50"
                                />
                                <input
                                    type="text"
                                    value={draftSecondary}
                                    onChange={(e) => setDraftSecondary(e.target.value)}
                                    disabled={!canManage}
                                    maxLength={7}
                                    className="min-w-0 flex-1 rounded-lg border border-input bg-bg px-2 py-1.5 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50"
                                />
                            </div>
                        </label>
                    </div>

                    {!canManage && (
                        <p className="text-xs text-muted-foreground">{t('topbar.theme.readOnlyBranding')}</p>
                    )}

                    {saveError && <p className="text-sm text-destructive">{saveError}</p>}
                </div>

                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-primary-border/40 bg-bg px-5 py-4">
                    <button
                        type="button"
                        onClick={handleCancel}
                        disabled={saving}
                        className="rounded-lg border border-primary-border px-4 py-2 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={() => void handleApply()}
                        disabled={saving}
                        className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-all duration-200 hover:bg-primary-hover hover:shadow disabled:opacity-60"
                    >
                        {saving ? t('common.saving') : t('topbar.theme.apply')}
                    </button>
                </div>
            </div>
        </div>
    );
}
