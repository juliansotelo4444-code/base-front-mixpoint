import { useState } from 'react';
import useOfflineSync from '../hooks/useOfflineSync';

export default function OfflineStatusPill({ compact = false }) {
    const {
        isOnline,
        pendingCount,
        failedCount,
        isSyncing,
        syncNow,
        retryFailed,
        clearFailed
    } = useOfflineSync();
    const [popoverOpen, setPopoverOpen] = useState(false);

    let bg = 'rgba(16, 185, 129, 0.14)';
    let border = 'rgba(16, 185, 129, 0.35)';
    let color = '#6EE7B7';
    let dot = '#10B981';
    let label = compact ? 'Online' : 'Online';

    if (!isOnline) {
        bg = 'rgba(239, 68, 68, 0.18)';
        border = 'rgba(248, 113, 113, 0.45)';
        color = '#FCA5A5';
        dot = '#EF4444';
        label = compact
            ? (pendingCount > 0 ? `Offline (${pendingCount})` : 'Offline')
            : (pendingCount > 0 ? `Offline (modo local) · ${pendingCount} pend.` : 'Offline (modo local)');
    } else if (isSyncing) {
        bg = 'rgba(59, 130, 246, 0.18)';
        border = 'rgba(96, 165, 250, 0.45)';
        color = '#93C5FD';
        dot = '#3B82F6';
        label = compact ? 'Sync…' : 'Sincronizando cambios…';
    } else if (pendingCount > 0) {
        bg = 'rgba(245, 158, 11, 0.2)';
        border = 'rgba(251, 191, 36, 0.5)';
        color = '#FCD34D';
        dot = '#F59E0B';
        label = compact
            ? `${pendingCount} pend.`
            : `${pendingCount} cambio${pendingCount === 1 ? '' : 's'} pendiente${pendingCount === 1 ? '' : 's'} de sincronizar`;
    } else if (failedCount > 0) {
        bg = 'rgba(220, 38, 38, 0.2)';
        border = 'rgba(248, 113, 113, 0.5)';
        color = '#FCA5A5';
        dot = '#EF4444';
        label = compact ? `${failedCount} err.` : `${failedCount} error${failedCount === 1 ? '' : 'es'} de sincronización`;
    }

    return (
        <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <button
                type="button"
                onClick={() => {
                    if (failedCount > 0) setPopoverOpen((v) => !v);
                    else if (isOnline && pendingCount > 0) syncNow();
                }}
                title={!isOnline ? 'Sin conexión. Los cambios se guardan en IndexedDB.' : pendingCount > 0 ? 'Clic para sincronizar ahora' : 'Estado de conexión y cola local'}
                style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: compact ? '3px 7px' : '4px 10px',
                    borderRadius: 999,
                    border: `1px solid ${border}`,
                    background: bg,
                    color,
                    fontSize: compact ? 11 : 11.5,
                    fontWeight: 700,
                    cursor: (failedCount > 0 || (isOnline && pendingCount > 0)) ? 'pointer' : 'default',
                    whiteSpace: 'nowrap'
                }}
            >
                <span style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: dot,
                    flexShrink: 0
                }} />
                <span>{label}</span>
            </button>

            {!compact && isOnline && pendingCount > 0 && !isSyncing && (
                <button
                    type="button"
                    onClick={syncNow}
                    style={{
                        background: '#F59E0B',
                        color: '#0F172A',
                        border: 'none',
                        borderRadius: 6,
                        padding: '3px 8px',
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                    }}
                >
                    Sincronizar ahora
                </button>
            )}

            {popoverOpen && failedCount > 0 && (
                <div style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    right: 0,
                    zIndex: 10001,
                    background: '#1E293B',
                    color: '#F8FAFC',
                    border: '1px solid rgba(248, 113, 113, 0.45)',
                    borderRadius: 10,
                    padding: 12,
                    width: 240,
                    boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
                    fontSize: 12
                }}>
                    <div style={{ fontWeight: 700, marginBottom: 6 }}>
                        {failedCount} cambio(s) rechazados por el servidor
                    </div>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <button
                            type="button"
                            onClick={() => {
                                clearFailed();
                                setPopoverOpen(false);
                            }}
                            style={{
                                background: 'transparent',
                                color: '#CBD5E1',
                                border: '1px solid rgba(255,255,255,0.2)',
                                borderRadius: 6,
                                padding: '4px 8px',
                                fontSize: 11,
                                cursor: 'pointer'
                            }}
                        >
                            Descartar
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setPopoverOpen(false);
                                retryFailed();
                            }}
                            style={{
                                background: '#3B82F6',
                                color: '#FFFFFF',
                                border: 'none',
                                borderRadius: 6,
                                padding: '4px 8px',
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: 'pointer'
                            }}
                        >
                            Reintentar
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
