import api from '@/services/api';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Download an authenticated API export (respects app base path + Bearer token). */
export async function downloadBlob(
    endpoint: string,
    params: Record<string, string | undefined>,
    filename: string,
    mime = 'application/octet-stream',
): Promise<void> {
    const res = await api.get(endpoint, { params, responseType: 'blob' });
    const url = URL.createObjectURL(new Blob([res.data], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

export { XLSX_MIME };
