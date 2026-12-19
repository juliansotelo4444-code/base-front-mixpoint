import { getFechaHoyLocal } from './fechas';

function escapeCsvCell(value) {
    if (value === null || value === undefined) return '';
    const str = String(value);
    if (/[;"\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

/**
 * Exporta una tabla a CSV compatible con Excel en español (UTF-8 BOM + separador ';').
 */
export function exportToCsv(baseName, headers, rows) {
    if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
    const headerLine = headers.map(escapeCsvCell).join(';');
    const bodyLines = (rows || []).map((row) => row.map(escapeCsvCell).join(';'));
    const csvContent = `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}`;

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${baseName}_${getFechaHoyLocal()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}
