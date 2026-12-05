import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '@/services/api';
import InventoryReportFilters from './components/InventoryReportFilters';
import { inventoryMovementTypeLabel } from './inventoryMovementLabels';
import { useTranslation } from 'react-i18next';

type ReportType = 'stock_by_warehouse' | 'stock_movements' | 'transfers' | 'stock_counts';
type ReportTypeQuery = 'stock' | 'movements' | 'transfers' | 'counts';

type Params = Record<string, string | number | undefined>;
const EXPORT_ROW_THRESHOLD = 5000;

function formatNumber(value: number, fraction = 2): string {
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: fraction, maximumFractionDigits: fraction }).format(value);
}

function downloadExcelLike(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const csv = [headers, ...rows]
    .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function openPrintableReport(
  title: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  filtersSummary: string,
  vendorName: string,
) {
  const head = headers.map((h) => `<th style="border:1px solid #ddd;padding:8px;text-align:left">${h}</th>`).join('');
  const body = rows.map((r) => `<tr>${r.map((v) => `<td style="border:1px solid #eee;padding:8px">${String(v ?? '')}</td>`).join('')}</tr>`).join('');
  const w = window.open('', '_blank');
  if (!w) return;
  const generatedAt = new Date().toLocaleString();
  w.document.write(`
    <html><head><title>${title}</title></head>
    <body style="font-family:Arial,sans-serif;padding:16px">
      <h2>${title}</h2>
      <p style="margin:4px 0 8px;color:#555"><strong>Company:</strong> ${vendorName}</p>
      <p style="margin:4px 0 8px;color:#555"><strong>Filters:</strong> ${filtersSummary}</p>
      <table style="border-collapse:collapse;width:100%">
        <thead><tr>${head}</tr></thead>
        <tbody>${body}</tbody>
      </table>
      <p style="margin-top:12px;color:#666;font-size:12px">Generated at: ${generatedAt}</p>
    </body></html>
  `);
  w.document.close();
  w.focus();
  w.print();
}

async function fetchAllPages(endpoint: string, baseParams: Params): Promise<{ rows: any[]; total: number }> {
  const first = await api.get(endpoint, { params: { ...baseParams, page: 1, per_page: 200 } });
  const firstData = first.data?.data ?? [];
  const total = Number(first.data?.meta?.total ?? firstData.length);
  const lastPage = first.data?.meta?.last_page ?? 1;
  if (lastPage <= 1) return { rows: firstData, total };

  const tasks: Promise<any>[] = [];
  for (let p = 2; p <= lastPage; p += 1) {
    tasks.push(api.get(endpoint, { params: { ...baseParams, page: p, per_page: 200 } }).then((r) => r.data?.data ?? []));
  }
  const rest = await Promise.all(tasks);
  return { rows: [firstData, ...rest].flat(), total };
}

export default function InventoryReportsPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryToReportType = (q: string | null): ReportType => {
    if (q === 'movements') return 'stock_movements';
    if (q === 'transfers') return 'transfers';
    if (q === 'counts') return 'stock_counts';
    return 'stock_by_warehouse';
  };
  const reportTypeToQuery = (r: ReportType): ReportTypeQuery => {
    if (r === 'stock_movements') return 'movements';
    if (r === 'transfers') return 'transfers';
    if (r === 'stock_counts') return 'counts';
    return 'stock';
  };
  const [reportType, setReportType] = useState<ReportType>(queryToReportType(searchParams.get('report_type')));
  const [branchId, setBranchId] = useState(searchParams.get('branch') ?? '');
  const [warehouseId, setWarehouseId] = useState(searchParams.get('warehouse') ?? '');
  const [productId, setProductId] = useState(searchParams.get('product') ?? '');
  const [movementType, setMovementType] = useState(searchParams.get('movement_type') ?? '');
  const [dateFrom, setDateFrom] = useState(searchParams.get('date_from') ?? '');
  const [dateTo, setDateTo] = useState(searchParams.get('date_to') ?? '');

  useEffect(() => {
    const params = new URLSearchParams();
    if (branchId) params.set('branch', branchId);
    if (warehouseId) params.set('warehouse', warehouseId);
    if (productId) params.set('product', productId);
    if (movementType) params.set('movement_type', movementType);
    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);
    params.set('report_type', reportTypeToQuery(reportType));
    setSearchParams(params, { replace: true });
  }, [branchId, warehouseId, productId, movementType, dateFrom, dateTo, reportType, setSearchParams]);

  const { data: branchesData } = useQuery({
    queryKey: ['inventory-reports-branches'],
    queryFn: () => api.get('/branches').then((r) => r.data.data),
    staleTime: 10 * 60_000,
  });
  const branches = branchesData ?? [];

  const { data: warehousesData } = useQuery({
    queryKey: ['inventory-reports-warehouses', branchId],
    queryFn: () => api.get('/warehouses', { params: { branch_id: branchId || undefined, per_page: 200 } }).then((r) => r.data.data),
    staleTime: 10 * 60_000,
  });
  const warehouses = warehousesData ?? [];

  const { data: productsData } = useQuery({
    queryKey: ['products-lookup'],
    queryFn: () => api.get('/products', { params: { per_page: 500 } }).then((r) => r.data.data),
    staleTime: 10 * 60_000,
  });
  const products = productsData ?? [];

  const stockByWarehouse = useQuery({
    queryKey: ['inventory-report-stock-by-wh', branchId, warehouseId, productId],
    queryFn: () => api.get('/inventory/warehouses', {
      params: {
        branch_id: branchId || undefined,
        warehouse_id: warehouseId || undefined,
        product_id: productId || undefined,
        per_page: 200,
      },
    }).then((r) => r.data.data),
    enabled: reportType === 'stock_by_warehouse',
    placeholderData: (prev: any) => prev,
  });

  const movements = useQuery({
    queryKey: ['inventory-report-movements', branchId, warehouseId, productId, movementType, dateFrom, dateTo],
    queryFn: () => api.get('/inventory/movements', {
      params: {
        branch_id: branchId || undefined,
        warehouse_id: warehouseId || undefined,
        product_id: productId || undefined,
        type: movementType || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        per_page: 200,
      },
    }).then((r) => r.data.data),
    enabled: reportType === 'stock_movements',
    placeholderData: (prev: any) => prev,
  });

  const transfers = useQuery({
    queryKey: ['inventory-report-transfers', branchId, warehouseId],
    queryFn: () => api.get('/transfers', {
      params: {
        from_branch_id: branchId || undefined,
        from_warehouse_id: warehouseId || undefined,
        per_page: 200,
      },
    }).then((r) => r.data.data),
    enabled: reportType === 'transfers',
    placeholderData: (prev: any) => prev,
  });

  const stockCounts = useQuery({
    queryKey: ['inventory-report-stock-counts', branchId, warehouseId],
    queryFn: () => api.get('/stock-counts', {
      params: {
        branch_id: branchId || undefined,
        warehouse_id: warehouseId || undefined,
        per_page: 200,
      },
    }).then((r) => r.data.data),
    enabled: reportType === 'stock_counts',
    placeholderData: (prev: any) => prev,
  });

  const stockCountsSummaryDetails = useQuery({
    queryKey: ['inventory-report-stock-counts-summary-details', stockCounts.data?.map((r: any) => r.id).join(',')],
    queryFn: async () => {
      const ids = (stockCounts.data ?? []).map((r: any) => r.id).filter(Boolean);
      if (!ids.length) return [];
      const details = await Promise.all(ids.map((id: string) => api.get(`/stock-counts/${id}`).then((r) => r.data?.data)));
      return details;
    },
    enabled: reportType === 'stock_counts' && !!stockCounts.data,
    staleTime: 30_000,
  });

  const table = useMemo(() => {
    if (reportType === 'stock_by_warehouse') {
      const headers = [
        t('inventoryReportsPage.colProduct'),
        t('inventoryReportsPage.colWarehouse'),
        t('inventoryReportsPage.colBranch'),
        t('inventoryReportsPage.colOnHand'),
        t('inventoryReportsPage.colReserved'),
        t('inventoryReportsPage.colAvailable'),
        t('inventoryReportsPage.colAvgCost'),
      ];
      const rows = (stockByWarehouse.data ?? []).map((r: any) => [
        r.product?.name ?? '',
        r.warehouse ? `${r.warehouse.name} (${r.warehouse.code})` : '',
        r.branch?.name ?? '',
        formatNumber(Number(r.on_hand_qty ?? 0)),
        formatNumber(Number(r.reserved_qty ?? 0)),
        formatNumber(Number(r.available_qty ?? 0)),
        formatNumber(Number(r.average_cost ?? 0), 4),
      ]);
      return { headers, rows, title: t('inventoryReportsPage.stockByWarehouse') };
    }

    if (reportType === 'stock_movements') {
      const headers = [
        t('inventoryReportsPage.colDate'),
        t('inventoryReportsPage.colProduct'),
        t('inventoryReportsPage.colWarehouse'),
        t('inventoryReportsPage.colType'),
        t('inventoryReportsPage.colQty'),
        t('inventoryReportsPage.colBalanceAfter'),
        t('inventoryReportsPage.colReference'),
      ];
      const rows = (movements.data ?? []).map((r: any) => [
        r.created_at ?? '',
        r.product?.name ?? '',
        r.warehouse ? `${r.warehouse.name} (${r.warehouse.code})` : '',
        inventoryMovementTypeLabel(t, r.type),
        formatNumber(Number(r.quantity ?? 0)),
        formatNumber(Number(r.quantity_after ?? 0)),
        `${r.reference_type ?? ''} ${r.reference_id ?? ''}`.trim(),
      ]);
      return { headers, rows, title: t('inventoryReportsPage.stockMovements') };
    }

    if (reportType === 'transfers') {
      const headers = [
        t('inventoryReportsPage.colReference'),
        t('inventoryReportsPage.colStatus'),
        t('inventoryReportsPage.colFromBranch'),
        t('inventoryReportsPage.colFromWarehouse'),
        t('inventoryReportsPage.colToBranch'),
        t('inventoryReportsPage.colToWarehouse'),
        t('inventoryReportsPage.colCreatedAt'),
      ];
      const rows = (transfers.data ?? []).map((r: any) => [
        r.reference ?? '',
        r.status ?? '',
        r.from_branch?.name ?? '',
        r.from_warehouse ? `${r.from_warehouse.name} (${r.from_warehouse.code})` : '',
        r.to_branch?.name ?? '',
        r.to_warehouse ? `${r.to_warehouse.name} (${r.to_warehouse.code})` : '',
        r.created_at ?? '',
      ]);
      return { headers, rows, title: t('inventoryReportsPage.transfers') };
    }

    const headers = [
      t('inventoryReportsPage.colReference'),
      t('inventoryReportsPage.colStatus'),
      t('inventoryReportsPage.colBranch'),
      t('inventoryReportsPage.colWarehouse'),
      t('inventoryReportsPage.colCreatedAt'),
      t('inventoryReportsPage.colPostedAt'),
    ];
    const rows = (stockCounts.data ?? []).map((r: any) => [
      r.reference ?? '',
      r.status ?? '',
      r.branch?.name ?? '',
      r.warehouse ? `${r.warehouse.name} (${r.warehouse.code})` : '',
      r.created_at ?? '',
      r.posted_at ?? '',
    ]);
    return { headers, rows, title: t('inventoryReportsPage.stockCounts') };
  }, [reportType, stockByWarehouse.data, movements.data, transfers.data, stockCounts.data, t]);

  const summary = useMemo(() => {
    if (reportType === 'stock_by_warehouse') {
      const rows = stockByWarehouse.data ?? [];
      const totalProducts = rows.length;
      const totalStockValue = rows.reduce((acc: number, r: any) => acc + (Number(r.on_hand_qty ?? 0) * Number(r.average_cost ?? 0)), 0);
      return [
        [t('inventoryReportsPage.totalProducts'), String(totalProducts)],
        [t('inventoryReportsPage.totalStockValue'), formatNumber(totalStockValue)],
      ];
    }
    if (reportType === 'stock_movements') {
      const rows = movements.data ?? [];
      const totals = rows.reduce((acc: { in: number; out: number }, r: any) => {
        const q = Number(r.quantity ?? 0);
        if (q > 0) acc.in += q;
        if (q < 0) acc.out += Math.abs(q);
        return acc;
      }, { in: 0, out: 0 });
      return [
        [t('inventoryReportsPage.totalQtyIn'), formatNumber(totals.in)],
        [t('inventoryReportsPage.totalQtyOut'), formatNumber(totals.out)],
      ];
    }
    if (reportType === 'transfers') {
      const rows = transfers.data ?? [];
      const inTransit = rows.filter((r: any) => r.status === 'in_transit').length;
      return [
        [t('inventoryReportsPage.totalTransfers'), String(rows.length)],
        [t('inventoryReportsPage.inTransit'), String(inTransit)],
      ];
    }
    const rows = stockCountsSummaryDetails.data ?? [];
    const totals = rows.reduce((acc: { variance: number; gain: number; loss: number }, r: any) => {
      const items = r.items ?? [];
      items.forEach((it: any) => {
        const v = Number(it.variance_qty ?? 0);
        acc.variance += v;
        if (v > 0) acc.gain += v;
        if (v < 0) acc.loss += Math.abs(v);
      });
      return acc;
    }, { variance: 0, gain: 0, loss: 0 });
    return [
      [t('inventoryReportsPage.totalVarianceQty'), formatNumber(totals.variance)],
      [t('inventoryReportsPage.totalGain'), formatNumber(totals.gain)],
      [t('inventoryReportsPage.totalLoss'), formatNumber(totals.loss)],
    ];
  }, [reportType, stockByWarehouse.data, movements.data, transfers.data, stockCountsSummaryDetails.data, t]);

  const vendorName = 'POS Vendor';
  const filtersSummary = [
    branchId ? `branch=${branchId}` : null,
    warehouseId ? `warehouse=${warehouseId}` : null,
    productId ? `product=${productId}` : null,
    movementType ? `movement_type=${movementType}` : null,
    dateFrom ? `date_from=${dateFrom}` : null,
    dateTo ? `date_to=${dateTo}` : null,
  ].filter(Boolean).join(', ') || t('inventoryReportsPage.none');

  const loading =
    (reportType === 'stock_by_warehouse' && stockByWarehouse.isLoading) ||
    (reportType === 'stock_movements' && movements.isLoading) ||
    (reportType === 'transfers' && transfers.isLoading) ||
    (reportType === 'stock_counts' && stockCounts.isLoading);

  const exportAllRows = async (): Promise<Array<Array<string | number>>> => {
    if (reportType === 'stock_by_warehouse') {
      const all = await fetchAllPages('/inventory/warehouses', {
        branch_id: branchId || undefined,
        warehouse_id: warehouseId || undefined,
        product_id: productId || undefined,
      });
      return { total: all.total, rows: all.rows.map((r: any) => [
        r.product?.name ?? '',
        r.warehouse ? `${r.warehouse.name} (${r.warehouse.code})` : '',
        r.branch?.name ?? '',
        formatNumber(Number(r.on_hand_qty ?? 0)),
        formatNumber(Number(r.reserved_qty ?? 0)),
        formatNumber(Number(r.available_qty ?? 0)),
        formatNumber(Number(r.average_cost ?? 0), 4),
      ]) };
    }
    if (reportType === 'stock_movements') {
      const all = await fetchAllPages('/inventory/movements', {
        branch_id: branchId || undefined,
        warehouse_id: warehouseId || undefined,
        product_id: productId || undefined,
        type: movementType || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      });
      return { total: all.total, rows: all.rows.map((r: any) => [
        r.created_at ?? '',
        r.product?.name ?? '',
        r.warehouse ? `${r.warehouse.name} (${r.warehouse.code})` : '',
        inventoryMovementTypeLabel(t, r.type),
        formatNumber(Number(r.quantity ?? 0)),
        formatNumber(Number(r.quantity_after ?? 0)),
        `${r.reference_type ?? ''} ${r.reference_id ?? ''}`.trim(),
      ]) };
    }
    if (reportType === 'transfers') {
      const all = await fetchAllPages('/transfers', {
        from_branch_id: branchId || undefined,
        from_warehouse_id: warehouseId || undefined,
      });
      return { total: all.total, rows: all.rows.map((r: any) => [
        r.reference ?? '',
        r.status ?? '',
        r.from_branch?.name ?? '',
        r.from_warehouse ? `${r.from_warehouse.name} (${r.from_warehouse.code})` : '',
        r.to_branch?.name ?? '',
        r.to_warehouse ? `${r.to_warehouse.name} (${r.to_warehouse.code})` : '',
        r.created_at ?? '',
      ]) };
    }
    const all = await fetchAllPages('/stock-counts', {
      branch_id: branchId || undefined,
      warehouse_id: warehouseId || undefined,
    });
    return { total: all.total, rows: all.rows.map((r: any) => [
      r.reference ?? '',
      r.status ?? '',
      r.branch?.name ?? '',
      r.warehouse ? `${r.warehouse.name} (${r.warehouse.code})` : '',
      r.created_at ?? '',
      r.posted_at ?? '',
    ]) };
  };

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-text">{t('inventoryReportsPage.title')}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{t('inventoryReportsPage.subtitle')}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <button
            onClick={async () => {
              const payload = await exportAllRows();
              if (payload.total > EXPORT_ROW_THRESHOLD && !window.confirm(`This export contains ${payload.total} rows and may take time. Continue sync export?`)) return;
              downloadExcelLike(`${table.title.toLowerCase().replace(/\s+/g, '-')}.csv`, table.headers, payload.rows);
            }}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-primary-border px-3 py-2 text-sm hover:bg-muted sm:w-auto"
          >
            <Download className="w-4 h-4" /> {t('reports.excel')}
          </button>
          <button
            onClick={async () => {
              const payload = await exportAllRows();
              if (payload.total > EXPORT_ROW_THRESHOLD && !window.confirm(`This export contains ${payload.total} rows and may be heavy. Continue sync PDF generation?`)) return;
              openPrintableReport(table.title, table.headers, payload.rows, filtersSummary, vendorName);
            }}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground hover:bg-primary-hover sm:w-auto"
          >
            <Download className="w-4 h-4" /> PDF
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          ['stock_by_warehouse', t('inventoryReportsPage.stockByWarehouse')],
          ['stock_movements', t('inventoryReportsPage.stockMovements')],
          ['transfers', t('inventoryReportsPage.transfers')],
          ['stock_counts', t('inventoryReportsPage.stockCounts')],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setReportType(key as ReportType)}
            className={`px-3 py-1.5 rounded-lg text-sm border ${reportType === key ? 'bg-primary text-primary-foreground border-primary' : 'border-primary-border hover:bg-muted'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <InventoryReportFilters
        branchId={branchId}
        warehouseId={warehouseId}
        productId={productId}
        movementType={movementType}
        dateFrom={dateFrom}
        dateTo={dateTo}
        branches={branches}
        warehouses={warehouses}
        products={products}
        onBranchChange={setBranchId}
        onWarehouseChange={setWarehouseId}
        onProductChange={setProductId}
        onMovementTypeChange={setMovementType}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
      />

      <div className={`grid gap-3 ${summary.length === 3 ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-1 md:grid-cols-2'}`}>
        {summary.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-primary-border bg-bg px-4 py-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-lg font-semibold text-text">{value}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-primary-border bg-bg overflow-hidden">
        <div className="max-h-[560px] overflow-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-primary-border/40 bg-muted">
              {table.headers.map((h) => (
                <th key={h} className="sticky top-0 z-10 text-start px-4 py-3 font-medium text-muted-foreground bg-muted backdrop-blur">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [...Array(6)].map((_, i) => (
                <tr key={`sk-${i}`} className="border-b border-primary-border/40">
                  <td colSpan={table.headers.length} className="px-4 py-4">
                    <div className="h-4 w-full animate-pulse rounded bg-muted" />
                  </td>
                </tr>
              ))
            ) : table.rows.length === 0 ? (
              <tr><td colSpan={table.headers.length} className="text-center py-14 text-muted-foreground">{t('inventoryReportsPage.noRows')}</td></tr>
            ) : table.rows.map((row, i) => (
              <tr key={i} className={`border-b border-primary-border/40 hover:bg-primary-bg ${reportType === 'stock_by_warehouse' && Number(row[5] ?? 0) <= 0 ? 'bg-primary-bg' : ''}`}>
                {row.map((cell, idx) => {
                  if (reportType === 'stock_by_warehouse' && idx === 0) {
                    const matched = (stockByWarehouse.data ?? [])[i];
                    const to = `/inventory/movements?product=${matched?.product?.id ?? ''}&warehouse=${matched?.warehouse?.id ?? ''}&report_type=movements`;
                    return <td key={`${i}-${idx}`} className="px-4 py-3"><Link to={to} className="text-primary hover:underline">{cell}</Link></td>;
                  }
                  if (reportType === 'transfers' && idx === 0) {
                    const matched = (transfers.data ?? [])[i];
                    return <td key={`${i}-${idx}`} className="px-4 py-3"><Link to={`/transfers/${matched?.id ?? ''}`} className="text-primary hover:underline">{cell}</Link></td>;
                  }
                  if (reportType === 'stock_counts' && idx === 0) {
                    const matched = (stockCounts.data ?? [])[i];
                    return <td key={`${i}-${idx}`} className="px-4 py-3"><Link to={`/stock-counts/${matched?.id ?? ''}`} className="text-primary hover:underline">{cell}</Link></td>;
                  }
                  return <td key={`${i}-${idx}`} className="px-4 py-3">{cell}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}
