import useOfflineSync from '../hooks/useOfflineSync';

export default function OfflineBanner() {
    const { isOnline, pendingCount, failedCount, isSyncing, syncNow } = useOfflineSync();

    if (isOnline && pendingCount === 0 && failedCount === 0) return null;

    return (
        <div
            className="no-print"
            style={{
                background: !isOnline ? '#991B1B' : failedCount > 0 ? '#7C2D12' : '#1E3A8A',
                color: '#FFFFFF',
                padding: '8px 16px',
                fontSize: 13,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexWrap: 'wrap',
                gap: 10,
                boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                zIndex: 9999
            }}
        >
            <span>{!isOnline ? '📡' : isSyncing ? '⏳' : '🔄'}</span>
            <span>
                {!isOnline ? (
                    <>
                        <strong>Offline (modo local):</strong> Sin conexión. Los cambios se guardan en IndexedDB
                        {pendingCount > 0 ? ` (${pendingCount} cambio${pendingCount === 1 ? '' : 's'} pendiente${pendingCount === 1 ? '' : 's'})` : ''}.
                    </>
                ) : isSyncing ? (
                    <>
                        <strong>Sincronizando…</strong> Enviando cambios guardados localmente al servidor.
                    </>
                ) : pendingCount > 0 ? (
                    <>
                        <strong>Cola local:</strong> {pendingCount} cambio{pendingCount === 1 ? '' : 's'} pendiente{pendingCount === 1 ? '' : 's'} de sincronizar.
                    </>
                ) : (
                    <>
                        <strong>Atención:</strong> {failedCount} cambio{failedCount === 1 ? '' : 's'} no se pudieron sincronizar.
                    </>
                )}
            </span>

            {isOnline && pendingCount > 0 && !isSyncing && (
                <button
                    type="button"
                    onClick={syncNow}
                    style={{
                        background: '#F59E0B',
                        color: '#0F172A',
                        border: 'none',
                        borderRadius: 6,
                        padding: '4px 10px',
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: 'pointer'
                    }}
                >
                    Sincronizar ahora
                </button>
            )}
        </div>
    );
}
