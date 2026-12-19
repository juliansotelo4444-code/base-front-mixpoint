import { useState, useEffect, useRef } from 'react';
import api from '../services/api';
import { IconCampana, IconCheck, IconAlerta } from './Icons';
import {
    obtenerEstadoPush,
    activarNotificacionesPush,
    desactivarNotificacionesPush,
    enviarNotificacionPrueba
} from '../utils/pushNotifications';

export default function NotificacionesDropdown() {
    const [abierto, setAbierto] = useState(false);
    const [notificaciones, setNotificaciones] = useState([]);
    const [noLeidas, setNoLeidas] = useState(0);
    const [cargando, setCargando] = useState(false);
    const [pushEstado, setPushEstado] = useState({
        compatible: false,
        iosRequiereInstalacion: false,
        permiso: 'default',
        suscripto: false
    });
    const [pushProcesando, setPushProcesando] = useState(false);
    const [pushMensaje, setPushMensaje] = useState('');
    const dropdownRef = useRef(null);
    const pushCargadoRef = useRef(false);

    async function cargarNotificaciones() {
        if (typeof document !== 'undefined' && document.hidden) return;
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        try {
            const data = await api.get('/notificaciones?limite=20');
            setNotificaciones(data.notificaciones || []);
            setNoLeidas(data.no_leidas || 0);
        } catch (err) {
            console.error('Error cargando notificaciones:', err);
        }
    }

    async function sincronizarEstadoPush() {
        const estado = await obtenerEstadoPush();
        pushCargadoRef.current = true;
        setPushEstado(estado);
    }

    useEffect(() => {
        cargarNotificaciones();
        sincronizarEstadoPush();
        const interval = setInterval(cargarNotificaciones, 90000); // Polling cada 90s (pausa si pestaña oculta/offline)
        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        if (abierto && !pushCargadoRef.current) {
            sincronizarEstadoPush();
        }
    }, [abierto]);

    async function handleActivarPush() {
        setPushProcesando(true);
        setPushMensaje('');
        try {
            await activarNotificacionesPush();
            await sincronizarEstadoPush();
            await enviarNotificacionPrueba().catch(() => {});
            setPushMensaje('¡Listo! Ya te van a llegar las alertas a este dispositivo.');
        } catch (err) {
            setPushMensaje(err.response?.data?.error || err.message || 'No se pudieron activar las notificaciones.');
            await sincronizarEstadoPush();
        } finally {
            setPushProcesando(false);
        }
    }

    async function handleProbarPush() {
        setPushProcesando(true);
        setPushMensaje('');
        try {
            const res = await enviarNotificacionPrueba();
            setPushMensaje(
                res.enviadas > 0
                    ? `Alerta de prueba enviada (${res.enviadas} dispositivo/s).`
                    : 'No se encontró ninguna suscripción activa para este celular.'
            );
        } catch (err) {
            setPushMensaje(err.response?.data?.error || err.message || 'Error enviando prueba.');
        } finally {
            setPushProcesando(false);
        }
    }

    async function handleDesactivarPush() {
        setPushProcesando(true);
        setPushMensaje('');
        try {
            await desactivarNotificacionesPush();
            await sincronizarEstadoPush();
            setPushMensaje('Alertas desactivadas en este celular.');
        } catch (err) {
            setPushMensaje(err.response?.data?.error || err.message || 'No se pudo desactivar.');
        } finally {
            setPushProcesando(false);
        }
    }

    useEffect(() => {
        function handleClickAfuera(e) {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
                setAbierto(false);
            }
        }
        if (abierto) {
            document.addEventListener('mousedown', handleClickAfuera);
        }
        return () => document.removeEventListener('mousedown', handleClickAfuera);
    }, [abierto]);

    async function marcarComoLeida(id, e) {
        if (e) e.stopPropagation();
        try {
            await api.put(`/notificaciones/${id}/leer`);
            setNotificaciones(prev => prev.map(n => n.id === id ? { ...n, leida: true } : n));
            setNoLeidas(prev => Math.max(0, prev - 1));
        } catch (err) {
            console.error('Error marcando notificación:', err);
        }
    }

    async function marcarTodasLeidas() {
        try {
            await api.post('/notificaciones/marcar-todas');
            setNotificaciones(prev => prev.map(n => ({ ...n, leida: true })));
            setNoLeidas(0);
        } catch (err) {
            console.error('Error marcando todas:', err);
        }
    }

    async function forzarEscaneoStock() {
        setCargando(true);
        try {
            await api.post('/notificaciones/verificar-stock');
            await cargarNotificaciones();
        } catch (err) {
            console.error('Error verificando stock:', err);
        } finally {
            setCargando(false);
        }
    }

    function formatearFecha(dateStr) {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        const hoy = new Date();
        const diffMin = Math.round((hoy - d) / 60000);
        if (diffMin < 1) return 'Recién';
        if (diffMin < 60) return `Hace ${diffMin} min`;
        const diffHoras = Math.round(diffMin / 60);
        if (diffHoras < 24) return `Hace ${diffHoras} h`;
        return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
    }

    return (
        <div className="notificaciones-container" ref={dropdownRef} style={{ position: 'relative' }}>
            <button
                type="button"
                className="icon-btn notificaciones-bell"
                onClick={() => setAbierto(!abierto)}
                title="Centro de Notificaciones y Alertas"
                style={{
                    position: 'relative',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--color-text-on-dark, #fff)',
                    cursor: 'pointer',
                    padding: 8,
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                }}
            >
                <IconCampana style={{ width: 20, height: 20 }} />
                {noLeidas > 0 && (
                    <span style={{
                        position: 'absolute',
                        top: 2,
                        right: 2,
                        background: 'var(--color-danger, #ef4444)',
                        color: '#fff',
                        fontSize: 10.5,
                        fontWeight: 700,
                        minWidth: 17,
                        height: 17,
                        borderRadius: 10,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '0 4px',
                        boxShadow: '0 0 0 2px #11141d'
                    }}>
                        {noLeidas > 99 ? '99+' : noLeidas}
                    </span>
                )}
            </button>

            {abierto && (
                <div className="notificaciones-dropdown" style={{
                    position: 'absolute',
                    top: '100%',
                    right: 0,
                    marginTop: 8,
                    width: 340,
                    maxWidth: 'calc(100vw - 24px)',
                    maxHeight: 520,
                    background: '#191E2D',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 12,
                    boxShadow: '0 12px 32px rgba(0,0,0,0.5)',
                    zIndex: 9999,
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden'
                }}>
                    {/* Header */}
                    <div style={{
                        padding: '12px 16px',
                        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: '#131722'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontWeight: 700, fontSize: 13.5, color: '#fff' }}>Notificaciones</span>
                            {noLeidas > 0 && (
                                <span style={{
                                    background: 'rgba(239, 68, 68, 0.2)',
                                    color: '#ef4444',
                                    fontSize: 11,
                                    fontWeight: 700,
                                    padding: '2px 8px',
                                    borderRadius: 10
                                }}>
                                    {noLeidas} nuevas
                                </span>
                            )}
                        </div>
                        {noLeidas > 0 && (
                            <button
                                onClick={marcarTodasLeidas}
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    color: 'var(--color-primary, #C9A227)',
                                    fontSize: 11.5,
                                    cursor: 'pointer',
                                    fontWeight: 600
                                }}
                            >
                                Marcar todas
                            </button>
                        )}
                    </div>

                    {/* Bloque Push Móvil / Celular */}
                    <div style={{
                        padding: '10px 14px',
                        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                        background: '#0f1420',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6
                    }}>
                        {pushEstado.iosRequiereInstalacion ? (
                            <div style={{ fontSize: 11.5, color: '#fbbf24', lineHeight: 1.4 }}>
                                📲 <strong>En iPhone:</strong> tocá <em>Compartir → Agregar a pantalla de inicio</em> y abrí Mix Point desde ese ícono para recibir notificaciones en el celular.
                            </div>
                        ) : !pushEstado.compatible ? (
                            <div style={{ fontSize: 11, color: '#94a3b8' }}>
                                📵 Este navegador no soporta alertas push en segundo plano.
                            </div>
                        ) : pushEstado.permiso === 'denied' ? (
                            <div style={{ fontSize: 11.5, color: '#fca5a5', lineHeight: 1.4 }}>
                                🔕 Permiso bloqueado en este dispositivo. Habilitá las notificaciones en la configuración del navegador (icono de candado junto a la URL).
                            </div>
                        ) : pushEstado.suscripto ? (
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                                <span style={{ fontSize: 11.5, fontWeight: 700, color: '#34d399' }}>
                                    📲 Alertas en celular activas
                                </span>
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <button
                                        type="button"
                                        disabled={pushProcesando}
                                        onClick={handleProbarPush}
                                        style={{
                                            background: 'rgba(59, 130, 246, 0.2)',
                                            border: '1px solid rgba(59, 130, 246, 0.45)',
                                            color: '#93c5fd',
                                            borderRadius: 6,
                                            padding: '3px 8px',
                                            fontSize: 11,
                                            fontWeight: 700,
                                            cursor: 'pointer'
                                        }}
                                    >
                                        {pushProcesando ? '...' : 'Probar'}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={pushProcesando}
                                        onClick={handleDesactivarPush}
                                        style={{
                                            background: 'rgba(239, 68, 68, 0.15)',
                                            border: '1px solid rgba(239, 68, 68, 0.35)',
                                            color: '#fca5a5',
                                            borderRadius: 6,
                                            padding: '3px 8px',
                                            fontSize: 11,
                                            fontWeight: 600,
                                            cursor: 'pointer'
                                        }}
                                    >
                                        Desactivar
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <button
                                type="button"
                                disabled={pushProcesando}
                                onClick={handleActivarPush}
                                style={{
                                    width: '100%',
                                    background: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
                                    border: 'none',
                                    color: '#ffffff',
                                    borderRadius: 8,
                                    padding: '7px 12px',
                                    fontSize: 12,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    opacity: pushProcesando ? 0.7 : 1
                                }}
                            >
                                {pushProcesando ? 'Activando...' : '📲 Activar alertas en este celular'}
                            </button>
                        )}
                        {pushMensaje && (
                            <div style={{ fontSize: 11, color: '#cbd5e1', lineHeight: 1.35 }}>
                                {pushMensaje}
                            </div>
                        )}
                    </div>

                    {/* Lista */}
                    <div style={{ overflowY: 'auto', flex: 1, maxHeight: 340 }}>
                        {notificaciones.length === 0 ? (
                            <div style={{ padding: '32px 16px', textAlign: 'center', color: '#8e9aa8', fontSize: 13 }}>
                                <IconCheck style={{ width: 28, height: 28, margin: '0 auto 8px', opacity: 0.5, color: '#10b981' }} />
                                <div>No tenés notificaciones pendientes</div>
                            </div>
                        ) : (
                            notificaciones.map(n => {
                                const esDanger = n.nivel === 'danger';
                                const esWarning = n.nivel === 'warning';
                                const bordeColor = esDanger ? '#ef4444' : (esWarning ? '#f59e0b' : '#3b82f6');

                                return (
                                    <div
                                        key={n.id}
                                        onClick={() => !n.leida && marcarComoLeida(n.id)}
                                        style={{
                                            padding: '10px 14px',
                                            borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                                            borderLeft: `4px solid ${bordeColor}`,
                                            background: n.leida ? 'transparent' : 'rgba(255, 255, 255, 0.03)',
                                            cursor: n.leida ? 'default' : 'pointer',
                                            transition: 'background 0.15s ease'
                                        }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                                            <span style={{
                                                fontSize: 12.5,
                                                fontWeight: n.leida ? 500 : 700,
                                                color: n.leida ? '#cbd5e1' : '#fff'
                                            }}>
                                                {n.titulo}
                                            </span>
                                            <span style={{ fontSize: 10.5, color: '#64748b', whiteSpace: 'nowrap', marginLeft: 8 }}>
                                                {formatearFecha(n.created_at)}
                                            </span>
                                        </div>
                                        <div style={{ fontSize: 11.5, color: '#94a3b8', lineHeight: 1.35 }}>
                                            {n.mensaje}
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    {/* Footer */}
                    <div style={{
                        padding: '8px 14px',
                        borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                        background: '#131722',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center'
                    }}>
                        <button
                            onClick={forzarEscaneoStock}
                            disabled={cargando}
                            style={{
                                background: 'none',
                                border: 'none',
                                color: '#94a3b8',
                                fontSize: 11,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 4
                            }}
                        >
                            <IconAlerta style={{ width: 14, height: 14 }} />
                            {cargando ? 'Escaneando stock...' : 'Escanear Stock'}
                        </button>
                        <button
                            onClick={() => setAbierto(false)}
                            style={{
                                background: 'none',
                                border: 'none',
                                color: '#64748b',
                                fontSize: 11,
                                cursor: 'pointer'
                            }}
                        >
                            Cerrar
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
