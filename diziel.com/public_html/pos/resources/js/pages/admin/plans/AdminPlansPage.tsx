import { useState, useEffect } from 'react';
import {
    Plus, Pencil, Trash2, Loader2, AlertCircle, X,
    Package, Users, Building2, CheckCircle2, Layers,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import adminApi from '@/services/adminApi';
import { useTranslation } from 'react-i18next';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Plan {
    id: string;
    name: string;
    slug: string;
    price: number;
    max_products: number | null;
    max_users: number | null;
    max_branches: number | null;
    description: string | null;
    is_active: boolean;
    created_at: string;
}

interface PlanForm {
    name: string;
    price: string;
    max_products: string;
    max_users: string;
    max_branches: string;
    description: string;
    is_active: boolean;
}

const EMPTY_FORM: PlanForm = {
    name: '', price: '0', max_products: '', max_users: '', max_branches: '',
    description: '', is_active: true,
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseError(err: unknown): string {
    const resp = (err as any)?.response?.data;
    if (resp?.errors) {
        const first = Object.values(resp.errors as Record<string, string[]>)[0];
        return Array.isArray(first) ? first[0] : String(first);
    }
    return resp?.message ?? 'Something went wrong.';
}

function fmtPrice(n: number): string {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
}

function LimitCell({ value, icon: Icon }: { value: number | null; icon: React.ElementType }) {
    return (
        <span className="inline-flex items-center gap-1 text-sm">
            <Icon size={13} className="text-muted-foreground shrink-0" />
            {value == null ? <span className="text-muted-foreground">∞</span> : value.toLocaleString()}
        </span>
    );
}

// ── Plan Modal ────────────────────────────────────────────────────────────────

interface PlanModalProps {
    open: boolean;
    editing: Plan | null;
    onClose: () => void;
    onSaved: () => void;
}

function PlanModal({ open, editing, onClose, onSaved }: PlanModalProps) {
    const [form, setForm] = useState<PlanForm>(EMPTY_FORM);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (open) {
            setError(null);
            setForm(editing ? {
                name:         editing.name,
                price:        String(editing.price),
                max_products: editing.max_products != null ? String(editing.max_products) : '',
                max_users:    editing.max_users    != null ? String(editing.max_users)    : '',
                max_branches: editing.max_branches != null ? String(editing.max_branches) : '',
                description:  editing.description ?? '',
                is_active:    editing.is_active,
            } : EMPTY_FORM);
        }
    }, [open, editing]);

    useEffect(() => {
        if (!open) return;
        const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', h);
        return () => window.removeEventListener('keydown', h);
    }, [open, onClose]);

    const mutation = useMutation({
        mutationFn: () => {
            const payload = {
                name:         form.name.trim(),
                price:        parseFloat(form.price) || 0,
                max_products: form.max_products ? parseInt(form.max_products) : null,
                max_users:    form.max_users    ? parseInt(form.max_users)    : null,
                max_branches: form.max_branches ? parseInt(form.max_branches) : null,
                description:  form.description.trim() || null,
                is_active:    form.is_active,
            };
            return editing
                ? adminApi.put(`/plans/${editing.id}`, payload).then(r => r.data)
                : adminApi.post('/plans', payload).then(r => r.data);
        },
        onSuccess: () => { onSaved(); onClose(); },
        onError:   (err) => setError(parseError(err)),
    });

    const set = (patch: Partial<PlanForm>) => setForm(f => ({ ...f, ...patch }));

    if (!open) return null;

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel modal-panel-lg">
                <div className="modal-header">
                    <h2 className="modal-title">{editing ? 'Edit Plan' : 'New Plan'}</h2>
                    <button onClick={onClose} className="modal-close">
                        <X size={16} />
                    </button>
                </div>

                <div className="modal-body">
                    {error && (
                        <div className="alert alert-danger">
                            <AlertCircle size={14} className="shrink-0" />
                            {error}
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                        <div className="form-field">
                            <label className="form-label">Name <span className="form-required">*</span></label>
                            <input value={form.name} onChange={e => set({ name: e.target.value })}
                                placeholder="Pro Plan"
                                className="w-full" />
                        </div>
                        <div className="form-field">
                            <label className="form-label">Monthly Price (USD)</label>
                            <input type="number" min={0} step="0.01" value={form.price}
                                onChange={e => set({ price: e.target.value })}
                                placeholder="29.00"
                                className="w-full" />
                        </div>
                    </div>

                    <div>
                        <p className="text-sm font-medium mb-2">Limits <span className="text-xs font-normal text-muted-foreground">(leave blank = unlimited)</span></p>
                        <div className="grid grid-cols-3 gap-3">
                            {([
                                { key: 'max_products' as const, label: 'Products',  Icon: Package },
                                { key: 'max_users'    as const, label: 'Users',     Icon: Users },
                                { key: 'max_branches' as const, label: 'Branches',  Icon: Building2 },
                            ]).map(({ key, label, Icon }) => (
                                <div key={key} className="form-field">
                                    <label className="form-label flex items-center gap-1">
                                        <Icon size={12} /> {label}
                                    </label>
                                    <input type="number" min={1} value={form[key]}
                                        onChange={e => set({ [key]: e.target.value })}
                                        placeholder="∞"
                                        className="w-full" />
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="form-field">
                        <label className="form-label">Description</label>
                        <textarea value={form.description} onChange={e => set({ description: e.target.value })}
                            rows={2} placeholder="Optional description shown to customers…"
                            className="w-full resize-none" />
                    </div>

                    <div className="flex items-center justify-between py-1">
                        <div>
                            <p className="text-sm font-medium">Active</p>
                            <p className="text-xs text-muted-foreground">Inactive plans can't be assigned to new subscriptions</p>
                        </div>
                        <button type="button" role="switch" aria-checked={form.is_active}
                            onClick={() => set({ is_active: !form.is_active })}
                            className={cn('relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-ring',
                                form.is_active ? 'bg-primary' : 'bg-muted')}>
                            <span className={cn('pointer-events-none inline-block h-4 w-4 rounded-full bg-bg shadow-sm transition-transform',
                                form.is_active ? 'translate-x-4' : 'translate-x-0')} />
                        </button>
                    </div>
                </div>

                <div className="modal-footer">
                    <button onClick={onClose} className="btn btn-ghost">Cancel</button>
                    <button onClick={() => mutation.mutate()} disabled={!form.name.trim() || mutation.isPending}
                        className="btn btn-primary">
                        {mutation.isPending && <Loader2 size={13} className="animate-spin" />}
                        {editing ? 'Save Changes' : 'Create Plan'}
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Delete Dialog ─────────────────────────────────────────────────────────────

function DeleteDialog({ plan, onClose, onDeleted }: { plan: Plan | null; onClose: () => void; onDeleted: () => void }) {
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!plan) return;
        setError(null);
        const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', h);
        return () => window.removeEventListener('keydown', h);
    }, [plan, onClose]);

    const mutation = useMutation({
        mutationFn: () => adminApi.delete(`/plans/${plan!.id}`).then(r => r.data),
        onSuccess: () => { onDeleted(); onClose(); },
        onError:   (err) => setError(parseError(err)),
    });

    if (!plan) return null;

    return (
        <div className="modal-overlay">
            <div className="modal-backdrop" onClick={onClose} />
            <div className="modal-panel modal-panel-sm">
                <div className="modal-body">
                    <div>
                        <p className="text-sm font-semibold mb-1">Delete Plan</p>
                        <p className="text-sm text-muted-foreground">
                            Are you sure you want to delete <span className="font-medium text-text">"{plan.name}"</span>?
                            Plans with active subscriptions cannot be deleted.
                        </p>
                    </div>
                    {error && (
                        <div className="alert alert-danger">
                            <AlertCircle size={14} className="shrink-0" />
                            {error}
                        </div>
                    )}
                </div>
                <div className="modal-footer">
                    <button onClick={onClose} className="btn btn-ghost">Cancel</button>
                    <button onClick={() => mutation.mutate()} disabled={mutation.isPending}
                        className="btn btn-destructive">
                        {mutation.isPending && <Loader2 size={13} className="animate-spin" />}
                        Delete
                    </button>
                </div>
            </div>
        </div>
    );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function AdminPlansPage() {
    const { t } = useTranslation();
    const qc = useQueryClient();
    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing]     = useState<Plan | null>(null);
    const [deleting, setDeleting]   = useState<Plan | null>(null);

    const { data, isLoading, isError } = useQuery<{ data: Plan[] }>({
        queryKey: ['admin-plans'],
        queryFn: () => adminApi.get('/plans').then(r => r.data),
        staleTime: 5 * 60_000,
    });

    const plans = data?.data ?? [];
    const invalidate = () => qc.invalidateQueries({ queryKey: ['admin-plans'] });

    return (
        <section className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">{t('admin.plans.title')}</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">{t('admin.plans.subtitle')}</p>
                </div>
                <button onClick={() => { setEditing(null); setModalOpen(true); }} className="btn btn-primary">
                    <Plus size={15} />
                    {t('admin.plans.newPlan')}
                </button>
            </div>

            {isError && (
                <div className="alert alert-danger">
                    <AlertCircle size={14} className="shrink-0" />
                    {t('admin.plans.loadFailed')}
                </div>
            )}

            {/* Table */}
            <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
                <table className="w-full">
                    <thead>
                        <tr className="border-b border-primary-border/40 bg-muted">
                            <th className="py-3 px-4 text-start text-xs font-medium text-muted-foreground uppercase tracking-wider">Plan</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider">Price/mo</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider hidden md:table-cell">Products</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider hidden md:table-cell">Users</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider hidden lg:table-cell">Branches</th>
                            <th className="py-3 px-4 text-end text-xs font-medium text-muted-foreground uppercase tracking-wider">Status</th>
                            <th className="py-3 px-4" />
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading && Array.from({ length: 4 }).map((_, i) => (
                            <tr key={i} className="border-b border-primary-border/40 last:border-0">
                                <td className="py-3 px-4"><div className="shimmer h-4 w-28 rounded" style={{ animationDelay: `${i * 60}ms` }} /></td>
                                <td className="py-3 px-4"><div className="shimmer h-4 w-16 rounded ms-auto" style={{ animationDelay: `${i * 60 + 15}ms` }} /></td>
                                <td className="py-3 px-4 hidden md:table-cell"><div className="shimmer h-4 w-10 rounded ms-auto" style={{ animationDelay: `${i * 60 + 30}ms` }} /></td>
                                <td className="py-3 px-4 hidden md:table-cell"><div className="shimmer h-4 w-10 rounded ms-auto" style={{ animationDelay: `${i * 60 + 45}ms` }} /></td>
                                <td className="py-3 px-4 hidden lg:table-cell" />
                                <td className="py-3 px-4" />
                                <td className="py-3 px-4" />
                            </tr>
                        ))}

                        {!isLoading && plans.length === 0 && (
                            <tr><td colSpan={7}>
                                <div className="empty-state py-16">
                                    <Layers size={28} className="empty-state-icon" />
                                    <p className="empty-state-title">No plans yet</p>
                                    <p className="empty-state-body">Create your first plan to get started.</p>
                                </div>
                            </td></tr>
                        )}

                        {plans.map(plan => (
                            <tr key={plan.id} className="border-b border-primary-border/40 hover:bg-primary-bg transition-colors group">
                                <td className="py-3 px-4">
                                    <p className="text-sm font-medium">{plan.name}</p>
                                    <p className="text-xs text-muted-foreground font-mono">{plan.slug}</p>
                                    {plan.description && (
                                        <p className="text-xs text-muted-foreground mt-0.5 max-w-xs truncate">{plan.description}</p>
                                    )}
                                </td>
                                <td className="py-3 px-4 text-sm font-semibold text-end">
                                    {fmtPrice(plan.price)}
                                </td>
                                <td className="py-3 px-4 text-end hidden md:table-cell">
                                    <LimitCell value={plan.max_products} icon={Package} />
                                </td>
                                <td className="py-3 px-4 text-end hidden md:table-cell">
                                    <LimitCell value={plan.max_users} icon={Users} />
                                </td>
                                <td className="py-3 px-4 text-end hidden lg:table-cell">
                                    <LimitCell value={plan.max_branches} icon={Building2} />
                                </td>
                                <td className="py-3 px-4 text-end">
                                    <span className={cn(
                                        'inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium',
                                        plan.is_active
                                            ? 'bg-primary-bg text-primary border border-primary-border'
                                            : 'bg-muted text-muted-foreground border border-primary-border'
                                    )}>
                                        {plan.is_active
                                            ? <><CheckCircle2 size={10} /> Active</>
                                            : 'Inactive'
                                        }
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    <div className="flex items-center justify-end gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button onClick={() => { setEditing(plan); setModalOpen(true); }}
                                            className="p-1.5 rounded-md text-muted-foreground hover:text-text hover:bg-muted transition-colors" title="Edit">
                                            <Pencil size={13} />
                                        </button>
                                        <button onClick={() => setDeleting(plan)}
                                            className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-muted transition-colors" title="Delete">
                                            <Trash2 size={13} />
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>

                {!isLoading && plans.length > 0 && (
                    <div className="px-4 py-3 border-t border-primary-border/40 bg-muted text-xs text-muted-foreground">
                        {plans.length} {plans.length === 1 ? 'plan' : 'plans'}
                    </div>
                )}
            </div>

            <PlanModal
                open={modalOpen}
                editing={editing}
                onClose={() => setModalOpen(false)}
                onSaved={invalidate}
            />
            <DeleteDialog
                plan={deleting}
                onClose={() => setDeleting(null)}
                onDeleted={invalidate}
            />
        </section>
    );
}
