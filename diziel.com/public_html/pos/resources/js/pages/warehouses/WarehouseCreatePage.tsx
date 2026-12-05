import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Warehouse } from 'lucide-react';
import api from '@/services/api';
import { invalidateResource } from '@/lib/invalidateResource';
import WarehouseForm from './components/WarehouseForm';
import { EMPTY_FORM, type WarehouseFormValues, type Branch } from './components/warehouseTypes';

export default function WarehouseCreatePage() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const qc = useQueryClient();

    const [values, setValues] = useState<WarehouseFormValues>({ ...EMPTY_FORM });
    const [errors, setErrors] = useState<Record<string, string[]>>({});

    const { data: branchRes } = useQuery({
        queryKey: ['branches-simple'],
        queryFn: () => api.get('/branches').then((r) => r.data),
        staleTime: 10 * 60_000,
    });
    const branches: Branch[] = branchRes?.data ?? [];

    const create = useMutation({
        mutationFn: (payload: WarehouseFormValues) => api.post('/warehouses', payload),
        onSuccess: () => {
            invalidateResource(qc, 'warehouses');
            navigate('/warehouses');
        },
        onError: (err: any) => setErrors(err.response?.data?.errors ?? {}),
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setErrors({});
        create.mutate(values);
    };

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
                <div className="flex items-center gap-3 mb-8">
                    <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center shadow-sm">
                        <Warehouse className="w-5 h-5 text-primary-foreground" />
                    </div>
                    <div>
                        <h1 className="text-xl font-bold text-text leading-tight">{t('warehouseFormPage.createTitle')}</h1>
                        <p className="text-sm text-muted-foreground mt-0.5">{t('warehouseFormPage.createSubtitle')}</p>
                    </div>
                </div>

                {/* Form card */}
                <form onSubmit={handleSubmit}>
                    <div className="bg-bg rounded-2xl border border-primary-border shadow-sm p-6 mb-5">
                        <WarehouseForm
                            values={values}
                            onChange={setValues}
                            errors={errors}
                            branches={branches}
                            disabled={create.isPending}
                        />
                    </div>

                    {/* Global error */}
                    {create.isError && Object.keys(errors).length === 0 && (
                        <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
                            {t('warehouseFormPage.genericError')}
                        </div>
                    )}

                    {/* Actions */}
                    <div className="flex items-center justify-between">
                        <Link
                            to="/warehouses"
                            className="text-sm text-muted-foreground hover:text-text transition-colors"
                        >
                            {t('common.cancel')}
                        </Link>
                        <button
                            type="submit"
                            disabled={create.isPending}
                            className="flex items-center gap-2 px-6 py-2.5 bg-primary hover:bg-primary-hover text-primary-foreground text-sm font-semibold rounded-xl shadow-sm disabled:opacity-60 transition-colors"
                        >
                            {create.isPending ? (
                                <>
                                    <span className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                                    {t('warehouseFormPage.creating')}
                                </>
                            ) : t('warehouseFormPage.createWarehouse')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
