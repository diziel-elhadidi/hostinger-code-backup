import { useState, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Warehouse, AlertTriangle } from 'lucide-react';
import api from '@/services/api';
import { invalidateResource } from '@/lib/invalidateResource';
import WarehouseForm from './components/WarehouseForm';
import { type WarehouseFormValues } from './components/warehouseTypes';

export default function WarehouseEditPage() {
    const { t } = useTranslation();
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const qc = useQueryClient();

    const [values, setValues] = useState<WarehouseFormValues | null>(null);
    const [errors, setErrors] = useState<Record<string, string[]>>({});

    const { data, isLoading, isError } = useQuery({
        queryKey: ['warehouse', id],
        queryFn: () => api.get(`/warehouses/${id}`).then((r) => r.data.data),
        enabled: !!id,
        staleTime: 0,
        retry: 1,
    });

    // Populate form once warehouse loads
    useEffect(() => {
        if (data) {
            setValues({
                branch_id: data.branch?.id ?? '',
                code: data.code,
                name: data.name,
                type: data.type,
                is_default: data.is_default,
                is_active: data.is_active,
                notes: data.notes ?? '',
            });
        }
    }, [data]);

    const update = useMutation({
        mutationFn: (payload: Omit<WarehouseFormValues, 'branch_id'>) =>
            api.put(`/warehouses/${id}`, payload),
        onSuccess: () => {
            invalidateResource(qc, 'warehouses');
            qc.invalidateQueries({ queryKey: ['warehouse', id] });
            navigate('/warehouses');
        },
        onError: (err: any) => setErrors(err.response?.data?.errors ?? {}),
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!values) return;
        setErrors({});
        // branch_id cannot change after creation — omit it from the payload
        const { branch_id: _omit, ...payload } = values;
        update.mutate(payload);
    };

    // Loading state
    if (isLoading) {
        return (
            <div className="min-h-screen bg-bg flex items-center justify-center">
                <div className="flex items-center gap-3 text-muted-foreground text-sm">
                    <span className="w-5 h-5 border-2 border-primary-border border-t-primary rounded-full animate-spin" />
                    {t('warehouseFormPage.loading')}
                </div>
            </div>
        );
    }

    // Not found / error
    if (isError || (!isLoading && !data)) {
        return (
            <div className="min-h-screen bg-bg flex items-center justify-center">
                <div className="text-center">
                    <AlertTriangle className="w-10 h-10 text-destructive mx-auto mb-3" />
                    <p className="text-text font-medium mb-1">{t('warehouseFormPage.notFound')}</p>
                    <p className="text-muted-foreground text-sm mb-5">{t('warehouseFormPage.notFoundHint')}</p>
                    <Link to="/warehouses" className="text-primary text-sm hover:underline">
                        {t('warehouseFormPage.backToList')}
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-bg">
            <div className="max-w-2xl mx-auto px-6 py-8">

                {/* Back nav */}
                <Link
                    to="/warehouses"
                    className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-text mb-6 transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
                    {t('warehouseFormPage.backToList')}
                </Link>

                {/* Page header */}
                <div className="flex items-start justify-between mb-8">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center shadow-sm">
                            <Warehouse className="w-5 h-5 text-primary-foreground" />
                        </div>
                        <div>
                            <h1 className="text-xl font-bold text-text leading-tight">
                                {t('warehouseFormPage.editTitle')}
                            </h1>
                            <p className="text-sm text-muted-foreground mt-0.5">
                                <span className="font-mono font-semibold text-text">{data.code}</span>
                                {data.branch && (
                                    <> · <span className="text-muted-foreground">{data.branch.name}</span></>
                                )}
                            </p>
                        </div>
                    </div>
                </div>

                {/* Branch locked notice */}
                <div className="flex items-start gap-2.5 px-4 py-3 bg-muted border border-primary-border rounded-xl mb-5 text-sm text-text">
                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{t('warehouseFormPage.branchLocked')}</span>
                </div>

                {/* Form card */}
                {values && (
                    <form onSubmit={handleSubmit}>
                        <div className="bg-bg rounded-2xl border border-primary-border shadow-sm p-6 mb-5">
                            <WarehouseForm
                                values={values}
                                onChange={setValues}
                                errors={errors}
                                branches={[]}
                                hideBranch
                                disabled={update.isPending}
                            />
                        </div>

                        {update.isError && Object.keys(errors).length === 0 && (
                            <div className="mb-4 px-4 py-3 bg-muted border border-destructive rounded-xl text-sm text-destructive">
                                {t('warehouseFormPage.genericError')}
                            </div>
                        )}

                        <div className="flex items-center justify-between">
                            <Link
                                to="/warehouses"
                                className="text-sm text-muted-foreground hover:text-text transition-colors"
                            >
                                {t('common.cancel')}
                            </Link>
                            <button
                                type="submit"
                                disabled={update.isPending}
                                className="flex items-center gap-2 px-6 py-2.5 bg-primary hover:bg-primary-hover text-primary-foreground text-sm font-semibold rounded-xl shadow-sm disabled:opacity-60 transition-colors"
                            >
                                {update.isPending ? (
                                    <>
                                        <span className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                                        {t('warehouseFormPage.saving')}
                                    </>
                                ) : t('warehouseFormPage.saveChanges')}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}
