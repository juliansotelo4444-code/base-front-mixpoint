import { useState, useEffect, useCallback, useRef } from 'react';
import client from '../api/client';
import {
    OFFLINE_SYNC_EVENT,
    getPendingSyncStats,
    getSyncQueueItems,
    getMeta,
    retryFailedSyncItems,
    clearFailedSyncItems
} from '../db/localDb';
import { getPendingEntregas, OFFLINE_QUEUE_EVENT } from '../utils/offlineQueue';
import { processSyncQueue } from '../services/offlineSyncService';

export function useOfflineSync() {
    const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
    const [pendingCount, setPendingCount] = useState(0);
    const [failedCount, setFailedCount] = useState(0);
    const [isSyncing, setIsSyncing] = useState(false);
    const [lastSyncAt, setLastSyncAt] = useState(null);
    const [lastSyncSummary, setLastSyncSummary] = useState(null);
    const [queueItems, setQueueItems] = useState([]);
    const syncingRef = useRef(false);

    const refreshStats = useCallback(async () => {
        const [stats, items, metaLastSync] = await Promise.all([
            getPendingSyncStats(),
            getSyncQueueItems(),
            getMeta('last_sync_at')
        ]);
        const entregasPend = getPendingEntregas().length;
        setPendingCount(stats.pending + entregasPend);
        setFailedCount(stats.failed);
        setQueueItems(items);
        if (metaLastSync) setLastSyncAt(metaLastSync);
        return { pending: stats.pending + entregasPend, failed: stats.failed };
    }, []);

    const syncNow = useCallback(async () => {
        if (syncingRef.current) return null;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
        syncingRef.current = true;
        setIsSyncing(true);
        try {
            const summary = await processSyncQueue(client);
            setLastSyncSummary(summary);
            await refreshStats();
            return summary;
        } finally {
            syncingRef.current = false;
            setIsSyncing(false);
        }
    }, [refreshStats]);

    const retryFailed = useCallback(async () => {
        await retryFailedSyncItems();
        await refreshStats();
        return syncNow();
    }, [refreshStats, syncNow]);

    const clearFailed = useCallback(async () => {
        await clearFailedSyncItems();
        await refreshStats();
    }, [refreshStats]);

    useEffect(() => {
        let mounted = true;

        refreshStats().then((stats) => {
            if (mounted && navigator.onLine && stats.pending > 0) {
                syncNow();
            }
        });

        const handleOnline = () => {
            setIsOnline(true);
            syncNow();
        };
        const handleOffline = () => {
            setIsOnline(false);
            refreshStats();
        };
        const handleQueueChanged = () => {
            refreshStats();
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        window.addEventListener(OFFLINE_SYNC_EVENT, handleQueueChanged);
        window.addEventListener(OFFLINE_QUEUE_EVENT, handleQueueChanged);

        return () => {
            mounted = false;
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
            window.removeEventListener(OFFLINE_SYNC_EVENT, handleQueueChanged);
            window.removeEventListener(OFFLINE_QUEUE_EVENT, handleQueueChanged);
        };
    }, [refreshStats, syncNow]);

    return {
        isOnline,
        pendingCount,
        failedCount,
        isSyncing,
        lastSyncAt,
        lastSyncSummary,
        queueItems,
        syncNow,
        retryFailed,
        clearFailed
    };
}

export default useOfflineSync;
