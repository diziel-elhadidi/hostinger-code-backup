import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import storefrontApi from '@/services/storefrontApi';

// ── Types ──────────────────────────────────────────────────────────────────────

export type TrackingStatusColor = 'orange' | 'blue' | 'green' | 'red';
export type TrackingStatusKey   = 'preparing' | 'ready' | 'completed' | 'cancelled';

export interface TrackingStatus {
    key:         TrackingStatusKey;
    label:       string;
    description: string;
    icon:        string;
    color:       TrackingStatusColor;
    progress:    number;
}

export interface TrackingTimelineStep {
    key:       string;
    label:     string;
    message:   string | null;
    done:      boolean;
    active:    boolean;
    cancelled: boolean;
    timestamp: string | null;
}

export interface TrackingData {
    order_number:       string;
    tracking_token:     string;
    channel:            'pos' | 'online';
    status:             TrackingStatus;
    queue_position:     number;
    queue_label:        string | null;
    estimated_ready_at: string | null;
    total:              number;
    currency:           string;
    branch:             { name: string | null };
    vendor:             { name: string; logo_url: string | null; primary_color: string };
    items:              { name: string; qty: number; price: number; total: number }[];
    timeline:           TrackingTimelineStep[];
    customer_name:      string | null;
    created_at:         string;
    is_terminal:        boolean;
}

export interface UseOrderTrackingOptions {
    vendorSlug:     string | undefined;
    trackingToken:  string | undefined;
    onStatusChange?: (newStatus: TrackingStatusKey, data: TrackingData) => void;
}

export interface UseOrderTrackingResult {
    data:          TrackingData | undefined;
    isLoading:     boolean;
    isError:       boolean;
    isTerminal:    boolean;
    dataUpdatedAt: number;
}

// ── Page Visibility ────────────────────────────────────────────────────────────

function usePageVisibility(): boolean {
    const [visible, setVisible] = useState(
        typeof document !== 'undefined' ? !document.hidden : true,
    );
    useEffect(() => {
        const handler = () => setVisible(!document.hidden);
        document.addEventListener('visibilitychange', handler);
        return () => document.removeEventListener('visibilitychange', handler);
    }, []);
    return visible;
}

// ── Main Hook ─────────────────────────────────────────────────────────────────

/**
 * Smart polling hook for public order tracking.
 *
 * Realtime-ready: when Soketi/WebSockets are available, replace the
 * `refetchInterval` polling with a channel subscription here. The consuming
 * component API (`data`, `isLoading`, `isTerminal`) stays identical.
 */
export function useOrderTracking({
    vendorSlug,
    trackingToken,
    onStatusChange,
}: UseOrderTrackingOptions): UseOrderTrackingResult {
    const isPageVisible  = usePageVisibility();
    const [errorCount, setErrorCount] = useState(0);
    const prevStatusRef  = useRef<TrackingStatusKey | undefined>(undefined);

    // ── Query ──────────────────────────────────────────────────────────────────
    const { data, isLoading, isError, dataUpdatedAt } = useQuery<TrackingData>({
        queryKey:  ['order-qr-track', vendorSlug, trackingToken],
        queryFn:   () =>
            storefrontApi
                .get(`/store/${vendorSlug}/track/${trackingToken}`)
                .then((r) => r.data.data as TrackingData),
        enabled: !!vendorSlug && !!trackingToken,
        staleTime: 0,
        // Stop polling when the order is in a terminal state
        refetchInterval: (query) => {
            const d = query.state.data;
            if (d?.is_terminal) return false;
            if (!isPageVisible) return 30_000; // slow when tab hidden
            if (errorCount > 0) return Math.min(60_000, 10_000 * Math.pow(1.5, errorCount));
            return 10_000;
        },
        // Don't fire background refetches while tab is hidden (saves battery + bandwidth)
        refetchIntervalInBackground: false,
        retry: (failureCount) => failureCount < 3,
        retryDelay: (attempt) => Math.min(30_000, 2_000 * Math.pow(2, attempt)),
    });

    // ── Error backoff counter ──────────────────────────────────────────────────
    useEffect(() => {
        if (isError) {
            setErrorCount((n) => n + 1);
        } else if (data) {
            setErrorCount(0);
        }
    }, [isError, data]);

    // ── Status change callback ────────────────────────────────────────────────
    useEffect(() => {
        const cur = data?.status.key;
        if (!cur) return;
        if (prevStatusRef.current !== undefined && cur !== prevStatusRef.current) {
            onStatusChange?.(cur, data!);
        }
        prevStatusRef.current = cur;
    }, [data?.status.key]); // eslint-disable-line react-hooks/exhaustive-deps

    const isTerminal = data?.is_terminal ?? false;

    return { data, isLoading, isError, isTerminal, dataUpdatedAt };
}
