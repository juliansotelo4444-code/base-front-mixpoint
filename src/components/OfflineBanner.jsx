import { useState, useEffect } from 'react';
import { getPendingEntregas, OFFLINE_QUEUE_EVENT } from '../utils/offlineQueue';

export default function OfflineBanner() {
    const [isOnline, setIsOnline] = useState(navigator.onLine);
    const [pendingCount, setPendingCount] = useState(() => getPendingEntregas().length);

    useEffect(() => {
        const handleOnline = () => setIsOnline(true);
        const handleOffline = () => setIsOnline(false);
        const handleQueue = () => setPendingCount(getPendingEntregas().length);

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        window.addEventListener(OFFLINE_QUEUE_EVENT, handleQueue);

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
            window.removeEventListener(OFFLINE_QUEUE_EVENT, handleQueue);
        };
    }, []);

    if (isOnline && pendingCount === 0) return null;

    return (
        <div style={{
            background: isOnline ? '#1E3A8A' : '#991B1B',
            color: '#FFFFFF',
            padding: '8px 16px',
            fontSize: 13,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
            zIndex: 9999
        }}>
            <span>{isOnline ? '🔄' : '📡'}</span>
            <span>
                {!isOnline ? (
                    <>
                        <strong>Modo Offline:</strong> Sin conexión. Las entregas confirmadas se guardarán localmente
                        {pendingCount > 0 ? ` (${pendingCount} pendiente${pendingCount === 1 ? '' : 's'} de envío)` : ''}.
                    </>
                ) : (
                    <>
                        <strong>Cola Offline:</strong> {pendingCount} entrega{pendingCount === 1 ? '' : 's'} pendiente{pendingCount === 1 ? '' : 's'} de sincronización.
                    </>
                )}
            </span>
        </div>
    );
}
