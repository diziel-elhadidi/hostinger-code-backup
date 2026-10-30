import { cn } from '@/lib/utils';

export interface PosDeviceOption {
    id: string;
    name: string;
    branch_name?: string | null;
}

interface PosDeviceSelectorProps {
    devices: PosDeviceOption[];
    value: string | null;
    loading: boolean;
    onSelect: (deviceId: string) => void;
    className?: string;
    /** When false, the control is disabled (e.g. branch not chosen yet). */
    disabled?: boolean;
}

/**
 * Compact register selector for the POS shell. Value must match an id in `devices`
 * (or null to show the placeholder when multiple devices exist).
 */
export function PosDeviceSelector({
    devices,
    value,
    loading,
    onSelect,
    className,
    disabled: disabledProp,
}: PosDeviceSelectorProps) {
    const disabled = disabledProp === true || loading || devices.length === 0;

    return (
        <div className={cn('flex items-center gap-1.5 min-w-0', className)}>
            <span className="hidden sm:inline text-[10px] text-muted-foreground uppercase tracking-wider shrink-0">
                Device
            </span>
            <select
                value={value ?? ''}
                onChange={(e) => {
                    const v = e.target.value;
                    if (v) onSelect(v);
                }}
                disabled={disabled}
                aria-label="POS device"
                className="h-8 max-w-[200px] sm:max-w-[240px] rounded-lg bg-muted border border-primary-border px-2 text-xs text-text truncate focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary-border disabled:opacity-50"
            >
                {!value && (
                    <option value="">
                        {disabledProp
                            ? 'Select branch first…'
                            : loading
                              ? 'Loading…'
                              : devices.length === 0
                                ? 'No devices'
                                : 'Select device…'}
                    </option>
                )}
                {devices.map((d) => (
                    <option key={d.id} value={d.id}>
                        {d.name}
                        {d.branch_name ? ` (${d.branch_name})` : ''}
                    </option>
                ))}
            </select>
        </div>
    );
}
