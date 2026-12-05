import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
    CalendarCheck, Clock, Users, Phone, Mail, MessageSquare,
    ArrowRight, ArrowLeft, CheckCircle2, Minus, Plus, Loader2,
    ChevronLeft, ChevronRight, MapPin, Star,
} from 'lucide-react';
import axios from 'axios';
import { cn } from '@/lib/utils';
import { getApiBaseUrl, resolveVendorMediaUrl } from '@/lib/publicPath';
import { trackClientEventDeferred } from '@/lib/firebaseClient';
import { useTranslation } from 'react-i18next';

// ── API (must respect subdirectory e.g. /pos/public/api) ─────────────────────

const bookingApi = axios.create({ baseURL: getApiBaseUrl() });

// ── Types ──────────────────────────────────────────────────────────────────────

interface VendorInfo {
    name: string;
    display_name: string;
    logo_url: string | null;
    primary_color: string;
    secondary_color: string;
    slug: string;
}

interface BookingSettings {
    reservations_enabled: boolean;
    auto_confirm: boolean;
    require_phone: boolean;
    require_email: boolean;
    slot_interval: number;
    lead_time_hours: number;
    max_future_days: number;
}

interface SlotData {
    time: string;
    time_formatted: string;
    available: boolean;
    guests_remaining: number | null;
}

interface Step1State { guests_count: number }
interface Step2State { reservation_date: string; reservation_time: string }
interface Step3State {
    customer_name: string;
    customer_phone: string;
    customer_email: string;
    special_request: string;
}

interface ConfirmedReservation {
    reference: string;
    reservation_date: string;
    reservation_time: string;
    guests_count: number;
    auto_confirmed: boolean;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function todayString() { return new Date().toISOString().split('T')[0]; }

function formatDateLong(dateStr: string, locale: string) {
    return new Date(dateStr + 'T00:00:00').toLocaleDateString(locale, {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    });
}

function formatDateShort(dateStr: string, locale: string) {
    return new Date(dateStr + 'T00:00:00').toLocaleDateString(locale, {
        weekday: 'short', month: 'short', day: 'numeric',
    });
}

function weekDayShortLabels(locale: string): string[] {
    const base = new Date(2024, 0, 7);
    return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(base);
        d.setDate(base.getDate() + i);
        return d.toLocaleDateString(locale, { weekday: 'short' });
    });
}

// ── Animation variants ─────────────────────────────────────────────────────────

const slideIn = (dir: 1 | -1) => ({
    initial: { opacity: 0, x: dir * 40 },
    animate: { opacity: 1, x: 0 },
    exit:    { opacity: 0, x: dir * -40 },
    transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] },
});

// ── Step Progress Bar ──────────────────────────────────────────────────────────

function StepProgress({ step }: { step: number }) {
    return (
        <div className="flex items-center gap-1 justify-center mb-8">
            {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-1">
                    <div className={cn(
                        'relative flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition-all duration-300',
                        i < step
                            ? 'bg-[var(--vendor-primary)] text-white shadow-md'
                            : i === step
                                ? 'bg-[var(--vendor-primary)] text-white ring-4 ring-[var(--vendor-primary)]/25 shadow-lg scale-110'
                                : 'bg-muted text-muted-foreground'
                    )}>
                        {i < step ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                            <span>{i + 1}</span>
                        )}
                    </div>
                    {i < 3 && (
                        <div className={cn(
                            'h-0.5 w-8 rounded-full transition-all duration-500',
                            i < step ? 'bg-[var(--vendor-primary)]' : 'bg-muted'
                        )} />
                    )}
                </div>
            ))}
        </div>
    );
}

// ── Inline Calendar ────────────────────────────────────────────────────────────

function InlineCalendar({
    selected,
    onSelect,
    closedDates,
    maxFutureDays,
    locale,
}: {
    selected: string;
    onSelect: (d: string) => void;
    closedDates: string[];
    maxFutureDays: number;
    locale: string;
}) {
    const [viewYear, setViewYear] = useState(() => {
        const d = selected ? new Date(selected + 'T00:00:00') : new Date();
        return d.getFullYear();
    });
    const [viewMonth, setViewMonth] = useState(() => {
        const d = selected ? new Date(selected + 'T00:00:00') : new Date();
        return d.getMonth();
    });

    const today = todayString();
    const maxDate = new Date();
    maxDate.setDate(maxDate.getDate() + maxFutureDays);
    const maxStr = maxDate.toISOString().split('T')[0];

    const firstDay   = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const monthLabel = new Date(viewYear, viewMonth).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
    const dayNames   = weekDayShortLabels(locale);
    const closedSet  = new Set(closedDates);

    const prevMonth = () => {
        if (viewMonth === 0) { setViewYear((y) => y - 1); setViewMonth(11); }
        else setViewMonth((m) => m - 1);
    };
    const nextMonth = () => {
        if (viewMonth === 11) { setViewYear((y) => y + 1); setViewMonth(0); }
        else setViewMonth((m) => m + 1);
    };

    return (
        <div className="rounded-2xl border border-primary-border bg-card/80 backdrop-blur-sm overflow-hidden shadow-xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-primary-border">
                <button
                    type="button"
                    onClick={prevMonth}
                    className="h-8 w-8 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-text transition-colors"
                >
                    <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
                </button>
                <p className="text-sm font-semibold text-text">{monthLabel}</p>
                <button
                    type="button"
                    onClick={nextMonth}
                    className="h-8 w-8 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-text transition-colors"
                >
                    <ChevronRight className="h-4 w-4 rtl:rotate-180" />
                </button>
            </div>
            <div className="grid grid-cols-7 border-b border-primary-border">
                {dayNames.map((d) => (
                    <div key={d} className="py-2 text-center text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                        {d}
                    </div>
                ))}
            </div>
            <div className="grid grid-cols-7 p-2 gap-1">
                {Array.from({ length: firstDay }).map((_, i) => <div key={`e${i}`} />)}
                {Array.from({ length: daysInMonth }).map((_, i) => {
                    const day    = i + 1;
                    const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                    const isPast     = dateStr < today;
                    const isTooFar   = dateStr > maxStr;
                    const isClosed   = closedSet.has(dateStr);
                    const isDisabled = isPast || isTooFar || isClosed;
                    const isToday    = dateStr === today;
                    const isSelected = dateStr === selected;

                    return (
                        <button
                            key={dateStr}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => onSelect(dateStr)}
                            className={cn(
                                'aspect-square flex items-center justify-center rounded-full text-sm font-medium transition-all duration-150 text-center',
                                isSelected
                                    ? 'bg-[var(--vendor-primary)] text-white shadow-md scale-110'
                                    : isToday && !isDisabled
                                        ? 'ring-2 ring-[var(--vendor-primary)]/60 text-text hover:bg-[var(--vendor-primary)]/20'
                                        : isDisabled
                                            ? 'text-muted-foreground/30 cursor-not-allowed line-through'
                                            : 'text-text hover:bg-[var(--vendor-primary)]/15 hover:text-[var(--vendor-primary)]'
                            )}
                        >
                            {day}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

// ── Time Slot Grid ─────────────────────────────────────────────────────────────

function TimeSlotGrid({
    slots,
    selected,
    onSelect,
    loading,
}: {
    slots: SlotData[];
    selected: string;
    onSelect: (t: string) => void;
    loading: boolean;
}) {
    const { t } = useTranslation();
    if (loading) {
        return (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="h-11 animate-pulse rounded-xl border border-primary-border bg-card" />
                ))}
            </div>
        );
    }

    if (!slots.length) {
        return (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-primary-border bg-card/50 py-10 text-center">
                <Clock className="h-8 w-8 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">{t('publicBooking.noSlotsTitle')}</p>
                <p className="text-xs text-muted-foreground/70">{t('publicBooking.noSlotsHint')}</p>
            </div>
        );
    }

    return (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {slots.map((slot) => (
                <button
                    key={slot.time}
                    type="button"
                    disabled={!slot.available}
                    onClick={() => slot.available && onSelect(slot.time)}
                    className={cn(
                        'relative flex flex-col items-center justify-center rounded-xl border py-2.5 text-sm font-medium transition-all duration-150',
                        selected === slot.time
                            ? 'border-[var(--vendor-primary)] bg-[var(--vendor-primary)] text-white shadow-lg shadow-[var(--vendor-primary)]/30 scale-105'
                            : slot.available
                                ? 'border-primary-border bg-card text-text hover:border-[var(--vendor-primary)]/60 hover:bg-[var(--vendor-primary)]/10 hover:text-[var(--vendor-primary)] hover:scale-105'
                                : 'border-primary-border/30 bg-muted/30 text-muted-foreground/40 cursor-not-allowed line-through'
                    )}
                >
                    <span className="text-sm font-semibold leading-tight">{slot.time_formatted}</span>
                    {!slot.available && (
                        <span className="text-[10px] font-normal mt-0.5 opacity-70">{t('publicBooking.slotFull')}</span>
                    )}
                </button>
            ))}
        </div>
    );
}

// ── Success Screen ─────────────────────────────────────────────────────────────

function SuccessScreen({
    confirmation,
    vendorName,
    onBookAnother,
}: {
    confirmation: ConfirmedReservation;
    vendorName: string;
    onBookAnother: () => void;
}) {
    const { t, i18n } = useTranslation();
    const locale = i18n.resolvedLanguage || i18n.language || 'en';
    return (
        <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center text-center gap-6 py-6"
        >
            {/* Animated success icon */}
            <motion.div
                initial={{ scale: 0, rotate: -180 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 200, damping: 20, delay: 0.1 }}
                className="relative"
            >
                <div className="absolute inset-0 rounded-full bg-green-500/15 animate-ping" style={{ animationDuration: '2s' }} />
                <div className="relative flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-green-400/30 to-green-500/20 border-2 border-green-500/40">
                    <CheckCircle2 className="h-12 w-12 text-green-500" />
                </div>
            </motion.div>

            <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.25 }}
            >
                <h2 className="text-2xl font-bold text-text mb-1.5">
                    {confirmation.auto_confirmed
                        ? t('publicBooking.successConfirmedTitle')
                        : t('publicBooking.successRequestTitle')}
                </h2>
                <p className="text-muted-foreground">
                    {confirmation.auto_confirmed
                        ? t('publicBooking.successConfirmedBody', { name: vendorName })
                        : t('publicBooking.successPendingBody', { name: vendorName })}
                </p>
            </motion.div>

            {/* Summary card */}
            <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.35 }}
                className="w-full rounded-2xl overflow-hidden border border-primary-border shadow-xl"
            >
                <div className="bg-gradient-to-r from-[var(--vendor-primary)]/20 to-[var(--vendor-primary)]/5 border-b border-primary-border px-5 py-4">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{t('publicBooking.bookingReference')}</p>
                    <p className="text-3xl font-mono font-bold text-text tracking-widest mt-1 select-all">{confirmation.reference}</p>
                </div>
                <div className="bg-card px-5 py-4 space-y-3">
                    <DetailRow icon={CalendarCheck} label={formatDateLong(confirmation.reservation_date, locale)} />
                    <DetailRow icon={Clock} label={confirmation.reservation_time} />
                    <DetailRow
                        icon={Users}
                        label={
                            confirmation.guests_count === 1
                                ? t('publicBooking.step3.guestsLineSingle', { count: confirmation.guests_count })
                                : t('publicBooking.step3.guestsLinePlural', { count: confirmation.guests_count })
                        }
                    />
                </div>
            </motion.div>

            <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.45 }}
                className="text-sm text-muted-foreground max-w-xs"
            >
                {t('publicBooking.successHint')}
            </motion.p>

            <motion.button
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 }}
                type="button"
                onClick={onBookAnother}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--vendor-primary)] px-6 py-3 text-sm font-semibold text-white hover:opacity-90 transition-opacity shadow-lg shadow-[var(--vendor-primary)]/30"
            >
                {t('publicBooking.bookAnother')}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </motion.button>
        </motion.div>
    );
}

function DetailRow({ icon: Icon, label }: { icon: typeof Clock; label: string }) {
    return (
        <div className="flex items-center gap-3 text-sm">
            <Icon className="h-4 w-4 shrink-0 text-[var(--vendor-primary)]" />
            <span className="text-text">{label}</span>
        </div>
    );
}

// ── Unavailable Screen ─────────────────────────────────────────────────────────

function UnavailableScreen({ vendorName }: { vendorName: string }) {
    const { t } = useTranslation();
    const titleName = vendorName || t('publicBooking.unavailableVenueFallback');
    return (
        <div className="flex flex-col items-center justify-center gap-6 py-20 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full border border-primary-border bg-card">
                <CalendarCheck className="h-8 w-8 text-muted-foreground" />
            </div>
            <div>
                <h2 className="text-xl font-semibold text-text">{t('publicBooking.unavailableTitle', { name: titleName })}</h2>
                <p className="mt-2 text-muted-foreground">{t('publicBooking.unavailableBody')}</p>
            </div>
        </div>
    );
}

// ── Main Booking Page ──────────────────────────────────────────────────────────

export default function BookingPage() {
    const { slug } = useParams<{ slug: string }>();
    const { t, i18n } = useTranslation();
    const locale = i18n.resolvedLanguage || i18n.language || 'en';

    const [step, setStep]             = useState(0);
    const [step1, setStep1]           = useState<Step1State>({ guests_count: 2 });
    const [step2, setStep2]           = useState<Step2State>({ reservation_date: '', reservation_time: '' });
    const [step3, setStep3]           = useState<Step3State>({ customer_name: '', customer_phone: '', customer_email: '', special_request: '' });
    const [errors, setErrors]         = useState<Partial<Record<string, string>>>({});
    const [confirmed, setConfirmed]   = useState<ConfirmedReservation | null>(null);
    const [dir, setDir]               = useState<1 | -1>(1);
    const [calYear, setCalYear]       = useState(new Date().getFullYear());
    const [calMonth, setCalMonth]     = useState(new Date().getMonth() + 1);

    // Fetch vendor + settings
    const { data: bookingData, isLoading: bookingLoading, error: bookingError } = useQuery({
        queryKey: ['booking', slug],
        queryFn: () => bookingApi.get(`/booking/${slug}`).then((r) => r.data.data),
        retry: false,
        enabled: !!slug,
    });

    const vendor: VendorInfo | undefined   = bookingData?.vendor;
    const settings: BookingSettings | undefined = bookingData?.settings;

    // Inject vendor colors as CSS variables
    useEffect(() => {
        if (!vendor) return;
        document.documentElement.style.setProperty('--vendor-primary', vendor.primary_color || '#6366f1');
        document.documentElement.style.setProperty('--vendor-secondary', vendor.secondary_color || '#8b5cf6');
    }, [vendor]);

    // Closed dates for calendar
    const { data: closedDatesData } = useQuery({
        queryKey: ['booking-closed-dates', slug, calYear, calMonth],
        queryFn: () =>
            bookingApi.get(`/booking/${slug}/closed-dates`, { params: { year: calYear, month: calMonth } })
                .then((r) => r.data.data.closed_dates as string[]),
        enabled: !!slug && step === 1,
    });
    const closedDates = closedDatesData ?? [];

    // Slots for selected date
    const { data: slotsData, isFetching: slotsLoading } = useQuery({
        queryKey: ['booking-slots', slug, step2.reservation_date, step1.guests_count],
        queryFn: () =>
            bookingApi.get(`/booking/${slug}/slots`, {
                params: { date: step2.reservation_date, guests: step1.guests_count },
            }).then((r) => r.data.data.slots as SlotData[]),
        enabled: !!slug && !!step2.reservation_date && step === 1,
        staleTime: 60_000,
    });
    const slots = slotsData ?? [];

    const submitMutation = useMutation({
        mutationFn: () =>
            bookingApi.post(`/booking/${slug}`, {
                customer_name:    step3.customer_name.trim(),
                customer_phone:   step3.customer_phone.trim(),
                customer_email:   step3.customer_email.trim() || undefined,
                guests_count:     step1.guests_count,
                reservation_date: step2.reservation_date,
                reservation_time: step2.reservation_time,
                special_request:  step3.special_request.trim() || undefined,
            }).then((r) => r.data),
        onSuccess: (data) => {
            setConfirmed({ ...data.data, guests_count: step1.guests_count });
            trackClientEventDeferred('booking_created', { vendor_slug: slug });
            void setStep(3);
        },
        onError: (err: any) => {
            const serverErrors = err?.response?.data?.errors ?? {};
            const mapped: Record<string, string> = {};
            for (const [k, v] of Object.entries(serverErrors)) {
                mapped[k] = Array.isArray(v) ? (v[0] as string) : String(v);
            }
            setErrors(mapped);
        },
    });

    const goNext = useCallback(() => {
        if (step === 0) {
            // Validate step 1
            if (step1.guests_count < 1) { setErrors({ guests_count: t('publicBooking.errors.minGuests') }); return; }
            setErrors({});
            setDir(1);
            setStep(1);
        } else if (step === 1) {
            if (!step2.reservation_date) { setErrors({ reservation_date: t('publicBooking.errors.selectDate') }); return; }
            if (!step2.reservation_time) { setErrors({ reservation_time: t('publicBooking.errors.selectTime') }); return; }
            setErrors({});
            setDir(1);
            setStep(2);
        } else if (step === 2) {
            const errs: Record<string, string> = {};
            if (!step3.customer_name.trim()) errs.customer_name = t('publicBooking.errors.nameRequired');
            if (!step3.customer_phone.trim()) errs.customer_phone = t('publicBooking.errors.phoneRequired');
            if (settings?.require_email && !step3.customer_email.trim()) errs.customer_email = t('publicBooking.errors.emailRequired');
            if (Object.keys(errs).length) { setErrors(errs); return; }
            setErrors({});
            submitMutation.mutate();
        }
    }, [step, step1, step2, step3, settings, submitMutation, t]);

    const goBack = () => { setDir(-1); setStep((s) => Math.max(0, s - 1)); setErrors({}); };

    const resetAll = () => {
        setStep(0); setDir(1); setConfirmed(null); setErrors({});
        setStep1({ guests_count: 2 }); setStep2({ reservation_date: '', reservation_time: '' });
        setStep3({ customer_name: '', customer_phone: '', customer_email: '', special_request: '' });
    };

    // Update calendar when selected date changes month
    useEffect(() => {
        if (!step2.reservation_date) return;
        const d = new Date(step2.reservation_date + 'T00:00:00');
        setCalYear(d.getFullYear());
        setCalMonth(d.getMonth() + 1);
    }, [step2.reservation_date]);

    // Loading state
    if (bookingLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-bg">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        );
    }

    // Error / not found
    if (bookingError || !vendor) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-bg text-center px-4">
                <CalendarCheck className="h-12 w-12 text-muted-foreground/40" />
                <h1 className="text-xl font-semibold text-text">{t('publicBooking.notFoundTitle')}</h1>
                <p className="text-muted-foreground">{t('publicBooking.notFoundBody')}</p>
            </div>
        );
    }

    // Reservations disabled
    if (settings && !settings.reservations_enabled) {
        return (
            <div className="relative min-h-screen overflow-x-hidden bg-bg text-text">
                <BookingAmbientBackground vendor={vendor} />
                <HeroSection vendor={vendor} />
                <div className="relative z-10 mx-auto max-w-xl px-4 pb-16">
                    <UnavailableScreen vendorName={vendor.display_name} />
                </div>
            </div>
        );
    }

    return (
        <div className="relative min-h-screen overflow-x-hidden bg-bg text-text">
            <BookingAmbientBackground vendor={vendor} />

            {/* Hero */}
            <HeroSection vendor={vendor} />

            {/* Booking card */}
            <div className="relative z-10 mx-auto max-w-lg px-4 pb-16">
                <motion.div
                    initial={{ opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                    className="rounded-3xl border border-primary-border bg-card/90 backdrop-blur-xl shadow-2xl shadow-black/10 overflow-hidden"
                >
                    <div className="px-6 pt-6 pb-2">
                        {step < 3 && <StepProgress step={step} />}
                    </div>

                    <div className="px-6 pb-6 min-h-[420px]">
                        <AnimatePresence mode="wait">
                            {step === 3 && confirmed ? (
                                <motion.div key="success" {...slideIn(1)}>
                                    <SuccessScreen
                                        confirmation={confirmed}
                                        vendorName={vendor.display_name}
                                        onBookAnother={resetAll}
                                    />
                                </motion.div>
                            ) : step === 2 ? (
                                <motion.div key="step3" {...slideIn(dir)}>
                                    <Step3Form
                                        state={step3}
                                        onChange={setStep3}
                                        errors={errors}
                                        requireEmail={settings?.require_email ?? false}
                                        selectedDate={step2.reservation_date}
                                        selectedTime={step2.reservation_time}
                                        guestCount={step1.guests_count}
                                        onBack={goBack}
                                        onSubmit={goNext}
                                        isPending={submitMutation.isPending}
                                        globalError={(submitMutation.error as any)?.response?.data?.message}
                                    />
                                </motion.div>
                            ) : step === 1 ? (
                                <motion.div key="step2" {...slideIn(dir)}>
                                    <Step2DateTimePicker
                                        step2={step2}
                                        onDateChange={(date) => setStep2((p) => ({ ...p, reservation_date: date, reservation_time: '' }))}
                                        onTimeChange={(time) => setStep2((p) => ({ ...p, reservation_time: time }))}
                                        closedDates={closedDates}
                                        slots={slots}
                                        slotsLoading={slotsLoading}
                                        maxFutureDays={settings?.max_future_days ?? 90}
                                        errors={errors}
                                        locale={locale}
                                        onBack={goBack}
                                        onNext={goNext}
                                    />
                                </motion.div>
                            ) : (
                                <motion.div key="step1" {...slideIn(dir)}>
                                    <Step1GuestPicker
                                        state={step1}
                                        onChange={setStep1}
                                        errors={errors}
                                        onNext={goNext}
                                    />
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </motion.div>
            </div>
        </div>
    );
}

// ── Page backdrop (vendor tint on theme background — avoids top/bottom banding) ─

function BookingAmbientBackground({ vendor }: { vendor: VendorInfo }) {
    return (
        <div
            className="pointer-events-none fixed inset-0 -z-10"
            aria-hidden
            style={{
                background: `linear-gradient(180deg, color-mix(in srgb, ${vendor.primary_color} 10%, var(--background)) 0%, var(--background) 48%, color-mix(in srgb, ${vendor.secondary_color} 8%, var(--background)) 100%)`,
            }}
        />
    );
}

// ── Hero Section ───────────────────────────────────────────────────────────────

function HeroSection({ vendor }: { vendor: VendorInfo }) {
    const { t } = useTranslation();
    const [logoFailed, setLogoFailed] = useState(false);
    const logoSrc = resolveVendorMediaUrl(vendor.logo_url);
    const showLogo = Boolean(logoSrc) && !logoFailed;

    return (
        <div className="relative overflow-hidden py-6 sm:py-8 mb-1">
            <div className="relative mx-auto max-w-xl px-4 text-center">
                {showLogo ? (
                    <motion.img
                        initial={{ scale: 0.7, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                        src={logoSrc}
                        alt={vendor.display_name}
                        onError={() => setLogoFailed(true)}
                        className="mx-auto h-16 w-16 max-h-16 max-w-16 rounded-2xl object-contain border border-primary-border bg-card p-1 shadow-xl mb-4"
                    />
                ) : (
                    <motion.div
                        initial={{ scale: 0.7, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ duration: 0.5 }}
                        className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-primary-border shadow-xl mb-4"
                        style={{ background: `${vendor.primary_color}20` }}
                    >
                        <CalendarCheck className="h-7 w-7" style={{ color: vendor.primary_color }} />
                    </motion.div>
                )}

                <motion.h1
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1, duration: 0.5 }}
                    className="text-3xl font-bold tracking-tight text-text sm:text-4xl"
                >
                    {t('publicBooking.heroTitle')}
                </motion.h1>
                <motion.p
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.18, duration: 0.5 }}
                    className="mt-2 text-base text-muted-foreground"
                >
                    {t('publicBooking.heroAt', { name: vendor.display_name })}
                </motion.p>
            </div>
        </div>
    );
}

// ── Step 1 — Guest Picker ──────────────────────────────────────────────────────

function Step1GuestPicker({
    state,
    onChange,
    errors,
    onNext,
}: {
    state: Step1State;
    onChange: (s: Step1State) => void;
    errors: Record<string, string>;
    onNext: () => void;
}) {
    const { t } = useTranslation();
    const presets = [1, 2, 3, 4, 5, 6, 7, 8];

    return (
        <div className="flex flex-col gap-6">
            <div className="text-center">
                <h2 className="text-xl font-bold text-text">{t('publicBooking.step1.title')}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{t('publicBooking.step1.subtitle')}</p>
            </div>

            {/* Large number display */}
            <div className="flex flex-col items-center gap-4">
                <div className="flex items-center gap-6">
                    <button
                        type="button"
                        onClick={() => onChange({ guests_count: Math.max(1, state.guests_count - 1) })}
                        className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-primary-border bg-card text-text hover:bg-muted hover:border-[var(--vendor-primary)] transition-all active:scale-95"
                    >
                        <Minus className="h-5 w-5" />
                    </button>
                    <motion.span
                        key={state.guests_count}
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ duration: 0.2 }}
                        className="w-16 text-center text-5xl font-bold text-text tabular-nums"
                    >
                        {state.guests_count}
                    </motion.span>
                    <button
                        type="button"
                        onClick={() => onChange({ guests_count: Math.min(50, state.guests_count + 1) })}
                        className="flex h-12 w-12 items-center justify-center rounded-full border-2 text-white transition-all active:scale-95 shadow-lg"
                        style={{ background: 'var(--vendor-primary)', borderColor: 'var(--vendor-primary)', boxShadow: '0 4px 14px var(--vendor-primary)40' }}
                    >
                        <Plus className="h-5 w-5" />
                    </button>
                </div>
                <p className="text-sm text-muted-foreground">
                    {state.guests_count === 1
                        ? t('publicBooking.step1.guestWordSingular')
                        : t('publicBooking.step1.guestWordPlural')}
                </p>
            </div>

            {/* Quick presets */}
            <div>
                <p className="text-xs font-medium text-muted-foreground mb-2 text-center">{t('publicBooking.step1.quickSelect')}</p>
                <div className="grid grid-cols-4 gap-2">
                    {presets.map((n) => (
                        <button
                            key={n}
                            type="button"
                            onClick={() => onChange({ guests_count: n })}
                            className={cn(
                                'rounded-xl border py-2 text-sm font-semibold transition-all duration-150',
                                state.guests_count === n
                                    ? 'text-white border-transparent shadow-md scale-105'
                                    : 'border-primary-border bg-card text-muted-foreground hover:border-[var(--vendor-primary)]/50 hover:text-text'
                            )}
                            style={state.guests_count === n ? { background: 'var(--vendor-primary)' } : {}}
                        >
                            {n}
                        </button>
                    ))}
                </div>
            </div>

            {errors.guests_count && (
                <p className="text-xs text-red-500 text-center">{errors.guests_count}</p>
            )}

            <button
                type="button"
                onClick={onNext}
                className="w-full flex items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-[0.98] shadow-lg"
                style={{ background: 'var(--vendor-primary)', boxShadow: '0 4px 20px var(--vendor-primary)40' }}
            >
                {t('publicBooking.step1.continue')}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </button>
        </div>
    );
}

// ── Step 2 — Date + Time ───────────────────────────────────────────────────────

function Step2DateTimePicker({
    step2,
    onDateChange,
    onTimeChange,
    closedDates,
    slots,
    slotsLoading,
    maxFutureDays,
    errors,
    locale,
    onBack,
    onNext,
}: {
    step2: Step2State;
    onDateChange: (d: string) => void;
    onTimeChange: (t: string) => void;
    closedDates: string[];
    slots: SlotData[];
    slotsLoading: boolean;
    maxFutureDays: number;
    errors: Record<string, string>;
    locale: string;
    onBack: () => void;
    onNext: () => void;
}) {
    const { t } = useTranslation();
    return (
        <div className="flex flex-col gap-5">
            <div className="text-center">
                <h2 className="text-xl font-bold text-text">{t('publicBooking.step2.title')}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{t('publicBooking.step2.subtitle')}</p>
            </div>

            <InlineCalendar
                selected={step2.reservation_date}
                onSelect={onDateChange}
                closedDates={closedDates}
                maxFutureDays={maxFutureDays}
                locale={locale}
            />

            {errors.reservation_date && (
                <p className="text-xs text-red-500">{errors.reservation_date}</p>
            )}

            {step2.reservation_date && (
                <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-3"
                >
                    <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-muted-foreground" />
                        <p className="text-sm font-semibold text-text">
                            {t('publicBooking.step2.availableTimes', { date: formatDateShort(step2.reservation_date, locale) })}
                        </p>
                    </div>
                    <TimeSlotGrid
                        slots={slots}
                        selected={step2.reservation_time}
                        onSelect={onTimeChange}
                        loading={slotsLoading}
                    />
                    {errors.reservation_time && (
                        <p className="text-xs text-red-500">{errors.reservation_time}</p>
                    )}
                </motion.div>
            )}

            <div className="flex gap-3 pt-2">
                <button
                    type="button"
                    onClick={onBack}
                    className="flex items-center gap-1.5 rounded-xl border border-primary-border px-4 py-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-text transition-colors"
                >
                    <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
                    {t('publicBooking.step2.back')}
                </button>
                <button
                    type="button"
                    onClick={onNext}
                    className="flex-1 flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-[0.98] shadow-lg"
                    style={{ background: 'var(--vendor-primary)', boxShadow: '0 4px 20px var(--vendor-primary)40' }}
                >
                    {t('publicBooking.step2.continue')}
                    <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                </button>
            </div>
        </div>
    );
}

// ── Step 3 — Customer Info ─────────────────────────────────────────────────────

function Step3Form({
    state,
    onChange,
    errors,
    requireEmail,
    selectedDate,
    selectedTime,
    guestCount,
    onBack,
    onSubmit,
    isPending,
    globalError,
}: {
    state: Step3State;
    onChange: (s: Step3State) => void;
    errors: Record<string, string>;
    requireEmail: boolean;
    selectedDate: string;
    selectedTime: string;
    guestCount: number;
    onBack: () => void;
    onSubmit: () => void;
    isPending: boolean;
    globalError?: string;
}) {
    const { t, i18n } = useTranslation();
    const locale = i18n.resolvedLanguage || i18n.language || 'en';

    const set = (k: keyof Step3State) => (v: string) => onChange({ ...state, [k]: v });

    return (
        <div className="flex flex-col gap-5">
            <div className="text-center">
                <h2 className="text-xl font-bold text-text">{t('publicBooking.step3.title')}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{t('publicBooking.step3.subtitle')}</p>
            </div>

            {/* Booking summary pill */}
            <div className="flex items-center gap-3 rounded-2xl border border-primary-border bg-[var(--vendor-primary)]/5 px-4 py-3 text-sm flex-wrap">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                    <CalendarCheck className="h-3.5 w-3.5" />
                    {formatDateShort(selectedDate, locale)}
                </span>
                <span className="text-muted-foreground/40">·</span>
                <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Clock className="h-3.5 w-3.5" />
                    {selectedTime}
                </span>
                <span className="text-muted-foreground/40">·</span>
                <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Users className="h-3.5 w-3.5" />
                    {guestCount === 1
                        ? t('publicBooking.step3.guestsLineSingle', { count: guestCount })
                        : t('publicBooking.step3.guestsLinePlural', { count: guestCount })}
                </span>
            </div>

            <div className="space-y-4">
                <FormField label={t('publicBooking.step3.fullName')} error={errors.customer_name} required>
                    <FieldInput
                        icon={<Users className="h-4 w-4" />}
                        value={state.customer_name}
                        onChange={set('customer_name')}
                        placeholder={t('publicBooking.step3.namePlaceholder')}
                        error={!!errors.customer_name}
                    />
                </FormField>

                <FormField label={t('publicBooking.step3.phone')} error={errors.customer_phone} required>
                    <FieldInput
                        icon={<Phone className="h-4 w-4" />}
                        value={state.customer_phone}
                        onChange={set('customer_phone')}
                        placeholder={t('publicBooking.step3.phonePlaceholder')}
                        type="tel"
                        error={!!errors.customer_phone}
                    />
                </FormField>

                <FormField label={t('publicBooking.step3.email')} error={errors.customer_email} required={requireEmail}>
                    <FieldInput
                        icon={<Mail className="h-4 w-4" />}
                        value={state.customer_email}
                        onChange={set('customer_email')}
                        placeholder={t('publicBooking.step3.emailPlaceholder')}
                        type="email"
                        error={!!errors.customer_email}
                    />
                </FormField>

                <FormField label={t('publicBooking.step3.specialRequests')}>
                    <div className="relative">
                        <MessageSquare className="absolute start-3 top-3 h-4 w-4 text-muted-foreground" />
                        <textarea
                            value={state.special_request}
                            onChange={(e) => set('special_request')(e.target.value)}
                            rows={2}
                            placeholder={t('publicBooking.step3.requestPlaceholder')}
                            maxLength={500}
                            className="w-full rounded-xl border border-primary-border bg-bg ps-10 pe-3 py-2.5 text-sm text-text placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[var(--vendor-primary)]/40 focus:border-[var(--vendor-primary)]/60 resize-none transition-colors"
                        />
                    </div>
                </FormField>
            </div>

            {globalError && (
                <p className="text-sm text-red-500 text-center">{globalError}</p>
            )}

            <div className="flex gap-3">
                <button
                    type="button"
                    onClick={onBack}
                    disabled={isPending}
                    className="flex items-center gap-1.5 rounded-xl border border-primary-border px-4 py-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-text transition-colors disabled:opacity-40"
                >
                    <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
                    {t('publicBooking.step3.back')}
                </button>
                <button
                    type="button"
                    onClick={onSubmit}
                    disabled={isPending}
                    className="flex-1 flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white transition-all hover:opacity-90 active:scale-[0.98] shadow-lg disabled:opacity-60 disabled:cursor-not-allowed"
                    style={{ background: 'var(--vendor-primary)', boxShadow: '0 4px 20px var(--vendor-primary)40' }}
                >
                    {isPending ? (
                        <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            {t('publicBooking.step3.submitting')}
                        </>
                    ) : (
                        <>
                            {t('publicBooking.step3.confirm')}
                            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                        </>
                    )}
                </button>
            </div>

            <p className="text-center text-xs text-muted-foreground">
                {t('publicBooking.step3.footerHint')}
            </p>
        </div>
    );
}

function FormField({ label, error, required, children }: { label: string; error?: string; required?: boolean; children: React.ReactNode }) {
    return (
        <div>
            <label className="mb-1.5 block text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                {label}{required && <span className="text-[var(--vendor-primary)] ml-0.5">*</span>}
            </label>
            {children}
            {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
        </div>
    );
}

function FieldInput({
    icon, value, onChange, placeholder, type = 'text', error,
}: {
    icon: React.ReactNode;
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
    type?: string;
    error?: boolean;
}) {
    return (
        <div className="relative">
            <span className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground">{icon}</span>
            <input
                type={type}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={placeholder}
                className={cn(
                    'h-11 w-full rounded-xl border bg-bg ps-10 pe-3 text-sm text-text placeholder:text-muted-foreground',
                    'focus:outline-none focus:ring-2 focus:ring-[var(--vendor-primary)]/40 focus:border-[var(--vendor-primary)]/60 transition-colors',
                    error ? 'border-red-500' : 'border-primary-border'
                )}
            />
        </div>
    );
}
