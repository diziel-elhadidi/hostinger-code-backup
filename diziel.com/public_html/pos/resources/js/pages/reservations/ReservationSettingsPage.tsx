import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
    Settings, Calendar, Clock, Paintbrush, Shield, Save,
    Loader2, CheckCircle2, AlertCircle, ToggleLeft, ToggleRight,
    Trash2, Plus, ChevronDown, CalendarX,
} from 'lucide-react';
import api from '@/services/api';
import { cn } from '@/lib/utils';

// ── Types ──────────────────────────────────────────────────────────────────────

interface GeneralSettings {
    reservations_enabled: boolean;
    auto_confirm: boolean;
    allow_cancellation: boolean;
    require_phone: boolean;
    require_email: boolean;
}

interface TimeSlotSettings {
    slot_interval: 15 | 30 | 60;
    preparation_buffer: number;
    lead_time_hours: number;
    max_future_days: number;
}

interface ScheduleDay {
    day_of_week: number;
    day_name: string;
    is_open: boolean;
    opening_time: string;
    closing_time: string;
    max_guests_per_slot: number | null;
}

interface ExceptionItem {
    id: string;
    date: string;
    type: string;
    is_closed: boolean;
    opening_time: string | null;
    closing_time: string | null;
    reason: string | null;
}

interface SettingsData {
    general: GeneralSettings;
    time_slots: TimeSlotSettings;
    schedule: ScheduleDay[];
    exceptions: ExceptionItem[];
}

type TabKey = 'general' | 'availability' | 'timeslots' | 'branding' | 'advanced';

// ── Toggle Switch ──────────────────────────────────────────────────────────────

function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
    return (
        <div className="flex items-center justify-between gap-4 py-3">
            <div>
                <p className="text-sm font-medium text-text">{label}</p>
                {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
            </div>
            <button
                type="button"
                role="switch"
                aria-checked={checked}
                onClick={() => onChange(!checked)}
                className={cn(
                    'relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out',
                    checked ? 'bg-primary' : 'bg-muted'
                )}
            >
                <span
                    className={cn(
                        'pointer-events-none absolute top-1/2 block h-5 w-5 -translate-y-1/2 rounded-full bg-white shadow ring-0 transition-[inset-inline-start] duration-200 ease-in-out',
                        checked ? 'start-[calc(100%-1.25rem-0.125rem)]' : 'start-0.5'
                    )}
                />
            </button>
        </div>
    );
}

// ── Save Button ────────────────────────────────────────────────────────────────

function SaveBar({ onSave, isPending, isDirty }: { onSave: () => void; isPending: boolean; isDirty: boolean }) {
    const { t } = useTranslation();
    return (
        <div className="sticky bottom-0 mt-6 pt-4 border-t border-primary-border/40 bg-bg/95 backdrop-blur-sm">
            <button
                type="button"
                onClick={onSave}
                disabled={isPending || !isDirty}
                className="btn btn-primary w-full"
            >
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {isPending ? t('reservationSettings.saving') : t('reservationSettings.save')}
            </button>
        </div>
    );
}

// ── Success toast ──────────────────────────────────────────────────────────────

function SuccessToast({ message }: { message: string }) {
    return (
        <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="alert alert-success mb-4"
        >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {message}
        </motion.div>
    );
}

// ── General Tab ────────────────────────────────────────────────────────────────

function GeneralTab({ data }: { data: SettingsData }) {
    const { t } = useTranslation();
    const qc = useQueryClient();
    const [form, setForm] = useState<GeneralSettings>(data.general);
    const [saved, setSaved] = useState(false);
    const isDirty = JSON.stringify(form) !== JSON.stringify(data.general);

    const mutation = useMutation({
        mutationFn: () => api.put('/reservations/settings/general', {
            reservations_enabled: form.reservations_enabled,
            auto_confirm:         form.auto_confirm,
            allow_cancellation:   form.allow_cancellation,
            require_phone:        form.require_phone,
            require_email:        form.require_email,
        }).then((r) => r.data),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: ['reservation-settings'] });
            setSaved(true);
            setTimeout(() => setSaved(false), 3000);
        },
    });

    const set = (k: keyof GeneralSettings) => (v: boolean) => setForm((p) => ({ ...p, [k]: v }));

    return (
        <div>
            {saved && <SuccessToast message={t('reservationSettings.savedGeneral')} />}

            <div className="rounded-2xl border border-primary-border bg-card divide-y divide-primary-border/50">
                <div className="px-5">
                    <Toggle
                        checked={form.reservations_enabled}
                        onChange={set('reservations_enabled')}
                        label={t('reservationSettings.toggle.enableReservations')}
                        description={t('reservationSettings.toggle.enableReservationsDesc')}
                    />
                </div>
                <div className="px-5">
                    <Toggle
                        checked={form.auto_confirm}
                        onChange={set('auto_confirm')}
                        label={t('reservationSettings.toggle.autoConfirm')}
                        description={t('reservationSettings.toggle.autoConfirmDesc')}
                    />
                </div>
                <div className="px-5">
                    <Toggle
                        checked={form.allow_cancellation}
                        onChange={set('allow_cancellation')}
                        label={t('reservationSettings.toggle.allowCancellation')}
                        description={t('reservationSettings.toggle.allowCancellationDesc')}
                    />
                </div>
                <div className="px-5">
                    <Toggle
                        checked={form.require_phone}
                        onChange={set('require_phone')}
                        label={t('reservationSettings.toggle.requirePhone')}
                        description={t('reservationSettings.toggle.requirePhoneDesc')}
                    />
                </div>
                <div className="px-5">
                    <Toggle
                        checked={form.require_email}
                        onChange={set('require_email')}
                        label={t('reservationSettings.toggle.requireEmail')}
                        description={t('reservationSettings.toggle.requireEmailDesc')}
                    />
                </div>
            </div>

            <SaveBar onSave={() => mutation.mutate()} isPending={mutation.isPending} isDirty={isDirty} />
        </div>
    );
}

// ── Availability Tab ───────────────────────────────────────────────────────────

function AvailabilityTab({ data }: { data: SettingsData }) {
    const { t } = useTranslation();
    const qc = useQueryClient();
    const [schedule, setSchedule] = useState<ScheduleDay[]>(data.schedule.map((d) => ({ ...d })));
    const [saved, setSaved] = useState(false);
    const isDirty = JSON.stringify(schedule) !== JSON.stringify(data.schedule);

    const mutation = useMutation({
        mutationFn: () => api.put('/reservations/settings/schedule', { schedule }).then((r) => r.data),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: ['reservation-settings'] });
            setSaved(true);
            setTimeout(() => setSaved(false), 3000);
        },
    });

    const update = (i: number, changes: Partial<ScheduleDay>) => {
        setSchedule((prev) => prev.map((d, idx) => idx === i ? { ...d, ...changes } : d));
    };

    return (
        <div>
            {saved && <SuccessToast message={t('reservationSettings.savedSchedule')} />}

            <div className="space-y-3">
                {schedule.map((day, i) => (
                    <motion.div
                        key={day.day_of_week}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.04 }}
                        className={cn(
                            'rounded-2xl border transition-all',
                            day.is_open ? 'border-primary-border bg-card' : 'border-primary-border/50 bg-muted/30'
                        )}
                    >
                        <div className="flex items-center justify-between px-4 py-3">
                            <div className="flex items-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => update(i, { is_open: !day.is_open })}
                                    className="flex items-center gap-2"
                                >
                                    {day.is_open
                                        ? <ToggleRight className="h-5 w-5 text-primary" />
                                        : <ToggleLeft className="h-5 w-5 text-muted-foreground" />
                                    }
                                    <span className={cn('text-sm font-semibold w-24', day.is_open ? 'text-text' : 'text-muted-foreground')}>
                                        {day.day_name}
                                    </span>
                                </button>
                            </div>
                            {day.is_open && (
                                <div className="flex items-center gap-2 text-sm">
                                    <input
                                        type="time"
                                        value={day.opening_time}
                                        onChange={(e) => update(i, { opening_time: e.target.value })}
                                        className="h-8 w-28 px-2 text-xs rounded-lg border border-primary-border"
                                    />
                                    <span className="text-muted-foreground text-xs">{t('reservations.availability.to')}</span>
                                    <input
                                        type="time"
                                        value={day.closing_time}
                                        onChange={(e) => update(i, { closing_time: e.target.value })}
                                        className="h-8 w-28 px-2 text-xs rounded-lg border border-primary-border"
                                    />
                                </div>
                            )}
                            {!day.is_open && (
                                <span className="text-xs text-muted-foreground">{t('reservations.availability.closed')}</span>
                            )}
                        </div>
                        {day.is_open && (
                            <div className="border-t border-primary-border/50 px-4 py-2.5 flex items-center gap-3">
                                <label className="text-xs text-muted-foreground whitespace-nowrap">{t('reservations.availability.maxGuestsPerSlot')}</label>
                                <input
                                    type="number"
                                    value={day.max_guests_per_slot ?? ''}
                                    placeholder={t('reservations.availability.unlimitedPlaceholder')}
                                    min={1}
                                    onChange={(e) => update(i, {
                                        max_guests_per_slot: e.target.value ? parseInt(e.target.value) : null,
                                    })}
                                    className="h-8 w-24 px-2 text-xs rounded-lg border border-primary-border"
                                />
                            </div>
                        )}
                    </motion.div>
                ))}
            </div>

            <SaveBar onSave={() => mutation.mutate()} isPending={mutation.isPending} isDirty={isDirty} />
        </div>
    );
}

// ── Time Slots Tab ─────────────────────────────────────────────────────────────

function TimeSlotsTab({ data }: { data: SettingsData }) {
    const { t } = useTranslation();
    const qc = useQueryClient();
    const [form, setForm] = useState<TimeSlotSettings>(data.time_slots);
    const [saved, setSaved] = useState(false);
    const isDirty = JSON.stringify(form) !== JSON.stringify(data.time_slots);

    const mutation = useMutation({
        mutationFn: () => api.put('/reservations/settings/time-slots', form).then((r) => r.data),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: ['reservation-settings'] });
            setSaved(true);
            setTimeout(() => setSaved(false), 3000);
        },
    });

    return (
        <div>
            {saved && <SuccessToast message={t('reservationSettings.savedTimeSlots')} />}

            <div className="space-y-5">
                {/* Slot interval */}
                <div className="rounded-2xl border border-primary-border bg-card p-5">
                    <p className="text-sm font-semibold text-text mb-1">{t('reservationSettings.slotInterval')}</p>
                    <p className="text-xs text-muted-foreground mb-3">{t('reservationSettings.slotIntervalHint')}</p>
                    <div className="flex gap-2">
                        {([15, 30, 60] as const).map((interval) => (
                            <button
                                key={interval}
                                type="button"
                                onClick={() => setForm((p) => ({ ...p, slot_interval: interval }))}
                                className={cn(
                                    'flex-1 rounded-xl border py-2.5 text-sm font-semibold transition-all',
                                    form.slot_interval === interval
                                        ? 'bg-primary text-primary-foreground border-primary shadow-md'
                                        : 'border-primary-border bg-bg text-muted-foreground hover:bg-muted hover:text-text'
                                )}
                            >
                                {t('reservationSettings.minutesShort', { n: interval })}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Numeric settings */}
                <div className="rounded-2xl border border-primary-border bg-card divide-y divide-primary-border/50">
                    <NumberField
                        label={t('reservationSettings.preparationBuffer')}
                        description={t('reservationSettings.preparationBufferDesc')}
                        value={form.preparation_buffer}
                        onChange={(v) => setForm((p) => ({ ...p, preparation_buffer: v }))}
                        min={0}
                        max={120}
                        suffix={t('reservationSettings.suffixMin')}
                    />
                    <NumberField
                        label={t('reservationSettings.minLeadTime')}
                        description={t('reservationSettings.minLeadTimeDesc')}
                        value={form.lead_time_hours}
                        onChange={(v) => setForm((p) => ({ ...p, lead_time_hours: v }))}
                        min={0}
                        max={72}
                        suffix={t('reservationSettings.suffixHrs')}
                    />
                    <NumberField
                        label={t('reservationSettings.maxFutureBooking')}
                        description={t('reservationSettings.maxFutureBookingDesc')}
                        value={form.max_future_days}
                        onChange={(v) => setForm((p) => ({ ...p, max_future_days: v }))}
                        min={1}
                        max={365}
                        suffix={t('reservationSettings.suffixDays')}
                    />
                </div>
            </div>

            <SaveBar onSave={() => mutation.mutate()} isPending={mutation.isPending} isDirty={isDirty} />
        </div>
    );
}

function NumberField({ label, description, value, onChange, min, max, suffix }: {
    label: string; description?: string; value: number; onChange: (v: number) => void;
    min: number; max: number; suffix?: string;
}) {
    return (
        <div className="flex items-center justify-between gap-4 px-5 py-4">
            <div>
                <p className="text-sm font-medium text-text">{label}</p>
                {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
            </div>
            <div className="flex items-center gap-2 shrink-0">
                <input
                    type="number"
                    value={value}
                    min={min}
                    max={max}
                    onChange={(e) => onChange(Math.max(min, Math.min(max, parseInt(e.target.value) || 0)))}
                    className="h-9 w-20 text-center"
                />
                {suffix && <span className="text-xs text-muted-foreground">{suffix}</span>}
            </div>
        </div>
    );
}

// ── Exceptions Tab (inside Availability conceptually, but displayed within Advanced) ──

function ExceptionsPanel({ data }: { data: SettingsData }) {
    const { t } = useTranslation();
    const qc = useQueryClient();
    const [showForm, setShowForm] = useState(false);
    const [newExc, setNewExc] = useState({ date: '', reason: '', is_closed: true });

    const addMutation = useMutation({
        mutationFn: () => api.post('/reservations/settings/exceptions', {
            date: newExc.date,
            type: newExc.is_closed ? 'closed' : 'custom_hours',
            is_closed: newExc.is_closed,
            reason: newExc.reason || undefined,
        }).then((r) => r.data),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: ['reservation-settings'] });
            setNewExc({ date: '', reason: '', is_closed: true });
            setShowForm(false);
        },
    });

    const deleteMutation = useMutation({
        mutationFn: (id: string) => api.delete(`/reservations/settings/exceptions/${id}`).then((r) => r.data),
        onSuccess: () => void qc.invalidateQueries({ queryKey: ['reservation-settings'] }),
    });

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <div>
                    <p className="text-sm font-semibold text-text">{t('reservationSettings.exceptionsTitle')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{t('reservationSettings.exceptionsHint')}</p>
                </div>
                <button
                    type="button"
                    onClick={() => setShowForm((v) => !v)}
                    className="btn btn-ghost btn-sm"
                >
                    <Plus className="h-3.5 w-3.5" />
                    {t('reservationSettings.addException')}
                </button>
            </div>

            {showForm && (
                <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-2xl border border-primary-border bg-card p-4 space-y-3"
                >
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs text-muted-foreground mb-1 block">{t('reservationSettings.exceptionDate')}</label>
                            <input
                                type="date"
                                value={newExc.date}
                                onChange={(e) => setNewExc((p) => ({ ...p, date: e.target.value }))}
                                className="w-full"
                            />
                        </div>
                        <div className="flex items-end">
                            <Toggle
                                checked={newExc.is_closed}
                                onChange={(v) => setNewExc((p) => ({ ...p, is_closed: v }))}
                                label={t('reservationSettings.closedAllDay')}
                            />
                        </div>
                    </div>
                    <div>
                        <label className="text-xs text-muted-foreground mb-1 block">{t('reservationSettings.reasonOptional')}</label>
                        <input
                            type="text"
                            value={newExc.reason}
                            onChange={(e) => setNewExc((p) => ({ ...p, reason: e.target.value }))}
                            placeholder={t('reservationSettings.reasonPlaceholder')}
                            className="w-full"
                        />
                    </div>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => setShowForm(false)}
                            className="btn btn-ghost flex-1"
                        >
                            {t('reservationSettings.cancel')}
                        </button>
                        <button
                            type="button"
                            disabled={!newExc.date || addMutation.isPending}
                            onClick={() => addMutation.mutate()}
                            className="btn btn-primary flex-1"
                        >
                            {addMutation.isPending ? t('reservationSettings.saving') : t('reservationSettings.saveException')}
                        </button>
                    </div>
                </motion.div>
            )}

            {data.exceptions.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-2xl border border-primary-border bg-card/50 py-10 text-center">
                    <CalendarX className="h-8 w-8 text-muted-foreground/30" />
                    <p className="text-sm text-muted-foreground">{t('reservationSettings.noExceptions')}</p>
                </div>
            ) : (
                <div className="space-y-2">
                    {data.exceptions.map((ex) => (
                        <div
                            key={ex.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-primary-border bg-card px-4 py-3 text-sm"
                        >
                            <div className="flex items-center gap-3 min-w-0">
                                <CalendarX className="h-4 w-4 shrink-0 text-red-400" />
                                <div className="min-w-0">
                                    <p className="font-medium text-text">{ex.date}</p>
                                    <p className="text-xs text-muted-foreground">
                                        {ex.is_closed ? t('reservationSettings.exceptionClosed') : t('reservationSettings.exceptionCustom')}
                                        {ex.reason ? ` — ${ex.reason}` : ''}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => deleteMutation.mutate(ex.id)}
                                disabled={deleteMutation.isPending}
                                className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 transition-colors disabled:opacity-40"
                            >
                                <Trash2 className="h-4 w-4" />
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

// ── Main Settings Page ─────────────────────────────────────────────────────────

export default function ReservationSettingsPage() {
    const { t } = useTranslation();
    const [activeTab, setActiveTab] = useState<TabKey>('general');

    const tabs = useMemo(() => [
        { key: 'general' as const,      label: t('reservationSettings.tabs.general'),      icon: Settings },
        { key: 'availability' as const, label: t('reservationSettings.tabs.availability'), icon: Calendar },
        { key: 'timeslots' as const,    label: t('reservationSettings.tabs.timeslots'),    icon: Clock },
        { key: 'branding' as const,     label: t('reservationSettings.tabs.branding'),     icon: Paintbrush },
        { key: 'advanced' as const,     label: t('reservationSettings.tabs.advanced'),     icon: Shield },
    ], [t]);

    const { data, isLoading, error } = useQuery<{ data: SettingsData }>({
        queryKey: ['reservation-settings'],
        queryFn: () => api.get('/reservations/settings').then((r) => r.data),
        staleTime: 30_000,
    });

    const settings = data?.data;

    return (
        <div className="flex flex-col gap-6 p-6 bg-bg text-text min-h-screen max-w-3xl mx-auto">
            {/* Header */}
            <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-start justify-between gap-4 flex-wrap"
            >
                <div>
                    <h1 className="text-xl font-semibold flex items-center gap-2">
                        <Settings className="h-5 w-5 text-primary" />
                        {t('reservationSettings.pageTitle')}
                    </h1>
                    <p className="text-sm text-muted-foreground mt-0.5">
                        {t('reservationSettings.pageSubtitle')}
                    </p>
                </div>
            </motion.div>

            {/* Tabs */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
                {tabs.map((tab) => {
                    const Icon = tab.icon;
                    return (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => setActiveTab(tab.key)}
                            className={cn(
                                'flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors',
                                activeTab === tab.key
                                    ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                                    : 'border-primary-border bg-card text-muted-foreground hover:bg-muted hover:text-text'
                            )}
                        >
                            <Icon className="h-3.5 w-3.5" />
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {/* Content */}
            {isLoading ? (
                <div className="space-y-4">
                    {[1, 2, 3].map((i) => (
                        <div key={i} className="h-16 animate-pulse rounded-2xl border border-primary-border bg-card" />
                    ))}
                </div>
            ) : error || !settings ? (
                <div className="flex flex-col items-center gap-3 rounded-2xl border border-primary-border bg-card py-16 text-center">
                    <AlertCircle className="h-8 w-8 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">{t('reservationSettings.loadError')}</p>
                </div>
            ) : (
                <motion.div
                    key={activeTab}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                >
                    {activeTab === 'general' && <GeneralTab data={settings} />}
                    {activeTab === 'availability' && (
                        <div className="space-y-8">
                            <AvailabilityTab data={settings} />
                            <ExceptionsPanel data={settings} />
                        </div>
                    )}
                    {activeTab === 'timeslots' && <TimeSlotsTab data={settings} />}
                    {activeTab === 'branding' && (
                        <div className="flex flex-col items-center gap-3 rounded-2xl border border-primary-border bg-card py-16 text-center">
                            <Paintbrush className="h-8 w-8 text-muted-foreground" />
                            <p className="text-sm font-medium text-text">{t('reservationSettings.brandingTitle')}</p>
                            <p className="text-xs text-muted-foreground max-w-xs">
                                {t('reservationSettings.brandingHint')}
                            </p>
                        </div>
                    )}
                    {activeTab === 'advanced' && (
                        <div className="flex flex-col items-center gap-3 rounded-2xl border border-primary-border bg-card py-16 text-center">
                            <Shield className="h-8 w-8 text-muted-foreground" />
                            <p className="text-sm font-medium text-text">{t('reservationSettings.advancedTitle')}</p>
                            <p className="text-xs text-muted-foreground max-w-xs">
                                {t('reservationSettings.advancedHint')}
                            </p>
                        </div>
                    )}
                </motion.div>
            )}
        </div>
    );
}
