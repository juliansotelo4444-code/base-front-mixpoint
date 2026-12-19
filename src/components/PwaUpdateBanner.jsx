import { useState, useEffect, useRef } from 'react';

const CURRENT_BUILD_VERSION = import.meta.env.VITE_APP_VERSION || '';

/**
 * Detecta nuevas versiones de la PWA (vía Service Worker y /version.json en producción)
 * y muestra un banner amigable en celulares/escritorio para recargar sin caché viejo.
 */
export default function PwaUpdateBanner() {
    const [actualizacionDisponible, setActualizacionDisponible] = useState(false);
    const [descartado, setDescartado] = useState(false);
    const waitingWorkerRef = useRef(null);
    const reloadingRef = useRef(false);
    const lastCheckRef = useRef(0);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;

        let active = true;

        function dispararAviso(worker = null) {
            if (!active) return;
            if (worker) waitingWorkerRef.current = worker;
            setActualizacionDisponible(true);
            setDescartado(false);
        }

        // 1. Escucha de actualizaciones del Service Worker
        let onControllerChange = null;
        if ('serviceWorker' in navigator) {
            onControllerChange = () => {
                if (reloadingRef.current) return;
                reloadingRef.current = true;
                window.location.reload();
            };
            navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

            navigator.serviceWorker.getRegistration('/sw.js').then((reg) => {
                if (!reg || !active) return;
                if (reg.waiting) {
                    dispararAviso(reg.waiting);
                }
                reg.addEventListener('updatefound', () => {
                    const installing = reg.installing;
                    if (!installing) return;
                    installing.addEventListener('statechange', () => {
                        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                            dispararAviso(installing);
                        }
                    });
                });
            }).catch(() => {});
        }

        // 2. Chequeo de /version.json en producción con throttle de 5 min y pausa en pestañas ocultas
        async function chequearVersionBuild(forzar = false) {
            if (!import.meta.env.PROD || !CURRENT_BUILD_VERSION) return;
            if (typeof document !== 'undefined' && document.hidden) return;
            if (typeof navigator !== 'undefined' && !navigator.onLine) return;
            const now = Date.now();
            if (!forzar && now - lastCheckRef.current < 5 * 60 * 1000) return;
            lastCheckRef.current = now;
            try {
                const res = await fetch(`/version.json?t=${now}`, { cache: 'no-store' });
                if (!res.ok) return;
                const data = await res.json();
                if (data?.version && String(data.version) !== String(CURRENT_BUILD_VERSION)) {
                    dispararAviso(null);
                }
            } catch {
                // ignorar fallos temporales sin conexión
            }
        }

        chequearVersionBuild(true);
        const interval = setInterval(() => chequearVersionBuild(false), 30 * 60 * 1000);
        const onPwaUpdateEvent = () => dispararAviso(null);
        window.addEventListener('mixpoint-pwa-update', onPwaUpdateEvent);
        const onVisibility = () => {
            if (document.visibilityState === 'visible' && navigator.onLine) {
                const now = Date.now();
                if (now - lastCheckRef.current < 5 * 60 * 1000) return;
                chequearVersionBuild(false);
                if ('serviceWorker' in navigator) {
                    navigator.serviceWorker.getRegistration('/').then((reg) => reg?.update().catch(() => {})).catch(() => {});
                }
            }
        };
        document.addEventListener('visibilitychange', onVisibility);

        return () => {
            active = false;
            clearInterval(interval);
            window.removeEventListener('mixpoint-pwa-update', onPwaUpdateEvent);
            document.removeEventListener('visibilitychange', onVisibility);
            if (onControllerChange && 'serviceWorker' in navigator) {
                navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
            }
        };
    }, []);

    if (!actualizacionDisponible || descartado) return null;

    function handleActualizar() {
        const waiting = waitingWorkerRef.current;
        if (waiting) {
            waiting.postMessage({ type: 'SKIP_WAITING' });
            setTimeout(() => {
                if (!reloadingRef.current) {
                    reloadingRef.current = true;
                    window.location.reload();
                }
            }, 600);
        } else {
            window.location.reload();
        }
    }

    return (
        <div
            className="no-print"
            style={{
                position: 'fixed',
                bottom: 16,
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 10000,
                width: 'min(440px, calc(100vw - 24px))',
                background: 'linear-gradient(135deg, #1E293B 0%, #0F172A 100%)',
                color: '#F8FAFC',
                border: '1.5px solid #F59E0B',
                borderRadius: 12,
                padding: '10px 14px',
                boxShadow: '0 14px 36px rgba(0, 0, 0, 0.45)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10
            }}
        >
            <div style={{ fontSize: 12.5, lineHeight: 1.35 }}>
                <strong style={{ color: '#FBBF24' }}>✨ Versión nueva disponible</strong>
                <div style={{ fontSize: 11.5, color: '#CBD5E1' }}>
                    Actualizá para ver las últimas mejoras de Mix Point.
                </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <button
                    type="button"
                    onClick={handleActualizar}
                    style={{
                        background: '#F59E0B',
                        color: '#0F172A',
                        border: 'none',
                        borderRadius: 8,
                        padding: '7px 12px',
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: 'pointer'
                    }}
                >
                    Actualizar
                </button>
                <button
                    type="button"
                    onClick={() => setDescartado(true)}
                    aria-label="Cerrar aviso"
                    style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#94A3B8',
                        fontSize: 16,
                        cursor: 'pointer',
                        padding: '2px 5px'
                    }}
                >
                    ×
                </button>
            </div>
        </div>
    );
}
