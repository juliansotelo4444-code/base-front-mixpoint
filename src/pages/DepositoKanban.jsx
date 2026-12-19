import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import useKanbanSocket from '../hooks/useKanbanSocket';
import HojaDeRutaModal from '../components/HojaDeRutaModal';
import EtiquetaDespachoModal from '../components/EtiquetaDespachoModal';
import TrackingDespachoModal from '../components/TrackingDespachoModal';
import RemitoImprimible from '../components/RemitoImprimible';
import ActiveOrdersMap from '../components/ActiveOrdersMap';
import { formatearFecha } from '../utils/fechas';
import { getFranjaInfo, ZONAS_MACRO, FRANJAS_HORARIAS, clasificarMacroZona } from '../utils/geocoding';
import { getLocalOrderById } from '../db/localDb';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(n || 0);

function sinAcentos(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

function formatWhatsAppLink(telefono, clienteNombre, remitoNumero) {
    if (!telefono) return null;
    let tel = String(telefono).replace(/\D/g, '');
    if (tel.startsWith('0')) tel = tel.slice(1);
    if (tel.startsWith('15')) tel = '11' + tel.slice(2);
    if (!tel.startsWith('549') && tel.length >= 10) tel = '549' + tel;
    const msg = `¡Hola ${clienteNombre || 'Cliente'}! Tu pedido #${remitoNumero} está en preparación en el depósito central de Mix Point.`;
    return `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`;
}

export default function DepositoKanban() {
    const { usuario } = useAuth();
    const [columnas, setColumnas] = useState({
        pendiente: [],
        armando: [],
        listo: []
    });
    const [cargando, setCargando] = useState(true);
    const [seleccionados, setSeleccionados] = useState([]);
    const [notificacion, setNotificacion] = useState(null); // { tipo: 'info' | 'error' | 'success', texto: '' }
    const [arrastrandoId, setArrastrandoId] = useState(null);
    const [filtroTexto, setFiltroTexto] = useState('');
    const [filtroZona, setFiltroZona] = useState('');
    const [filtroFranja, setFiltroFranja] = useState('');
    const [soloMios, setSoloMios] = useState(false);
    const [tabColumnaMobile, setTabColumnaMobile] = useState('todas');
    const [vistaActual, setVistaActual] = useState('kanban'); // 'kanban' | 'mapa'

    // Modales
    const [hojaDeRutaOpen, setHojaDeRutaOpen] = useState(false);
    const [etiquetaModalRemito, setEtiquetaModalRemito] = useState(null);
    const [trackingModalPedido, setTrackingModalPedido] = useState(null);
    const [remitoParaVer, setRemitoParaVer] = useState(null);
    const procesandoRef = useRef(new Set());
    const lastLocalMutationRef = useRef(0);
    const socketTimerRef = useRef(null);
    const toastTimerRef = useRef(null);

    function moverEnColumnasLocal(prevCols, pedidoId, destino, patch = {}) {
        const idNum = Number(pedidoId);
        let encontrado = null;
        const limpio = {
            pendiente: prevCols.pendiente.filter((p) => {
                if (Number(p.id) === idNum) { encontrado = p; return false; }
                return true;
            }),
            armando: prevCols.armando.filter((p) => {
                if (Number(p.id) === idNum) { encontrado = p; return false; }
                return true;
            }),
            listo: prevCols.listo.filter((p) => {
                if (Number(p.id) === idNum) { encontrado = p; return false; }
                return true;
            })
        };
        if (!encontrado || !limpio[destino]) return prevCols;
        limpio[destino] = [...limpio[destino], { ...encontrado, ...patch }];
        return limpio;
    }

    // Cargar tablero desde API
    const cargarTablero = useCallback(async () => {
        try {
            const data = await api.get('/deposito/kanban');
            if (data?.columnas) {
                setColumnas(data.columnas);
            }
        } catch (err) {
            console.error('Error al cargar pedidos del depósito:', err);
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        cargarTablero();
        return () => {
            if (socketTimerRef.current) clearTimeout(socketTimerRef.current);
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        };
    }, [cargarTablero]);

    // Manejar eventos de Socket.io en tiempo real (con debounce y filtro de eco propio)
    const handleEventoSocket = useCallback(async (evento, payload) => {
        if (evento === 'remito:asignado') {
            mostrarToast(`⚡ Pedido #${payload.numero} tomado por ${payload.operario_nombre}`, 'info');
        } else if (evento === 'remito:creado') {
            mostrarToast(`📥 Nuevo pedido #${payload.numero} ingresó al depósito`, 'info');
        } else if (evento === 'kanban:movido') {
            mostrarToast(`📦 Pedido #${payload.numero} movido a "${payload.columna_destino}"`, 'info');
        } else if (evento === 'remito:repartidor_asignado') {
            mostrarToast(`🚚 Pedido #${payload.numero} asignado a ${payload.repartidor_nombre || 'Sin asignar'}`, 'info');
        } else if (evento === 'remito:editado' && remitoParaVer && Number(remitoParaVer.id) === Number(payload?.id)) {
            try {
                const { data } = await api.client.get(`/remitos/${payload.id}`, { params: { _t: Date.now() } });
                setRemitoParaVer(data);
            } catch {}
        }
        if (Date.now() - lastLocalMutationRef.current < 1200) return;
        if (socketTimerRef.current) clearTimeout(socketTimerRef.current);
        socketTimerRef.current = setTimeout(() => {
            cargarTablero();
        }, 400);
    }, [cargarTablero, remitoParaVer?.id]);

    const { conectado } = useKanbanSocket(handleEventoSocket);

    function mostrarToast(texto, tipo = 'info') {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        setNotificacion({ texto, tipo });
        toastTimerRef.current = setTimeout(() => {
            setNotificacion(null);
            toastTimerRef.current = null;
        }, 4500);
    }

    // Tomar pedido (Control Atómico de Concurrencia + actualización optimista)
    async function handleTomarPedido(pedido) {
        const key = `tomar-${pedido.id}`;
        if (procesandoRef.current.has(key)) return;
        procesandoRef.current.add(key);
        const snapshot = columnas;
        setColumnas((prev) => moverEnColumnasLocal(prev, pedido.id, 'armando', {
            estado: 'en_preparacion',
            operario_asignado_id: usuario?.id,
            operario_nombre: usuario?.nombre
        }));
        try {
            await api.post(`/deposito/remitos/${pedido.id}/tomar`);
            lastLocalMutationRef.current = Date.now();
            mostrarToast(`Tomaste el pedido #${pedido.numero}. ¡A armar! 🚀`, 'success');
        } catch (err) {
            setColumnas(snapshot);
            if (err.response?.status === 409) {
                mostrarToast(`⚠️ CONFLICTO: ${err.response.data.error}`, 'error');
            } else {
                mostrarToast(err.response?.data?.error || 'No se pudo tomar el pedido.', 'error');
            }
            cargarTablero();
        } finally {
            procesandoRef.current.delete(key);
        }
    }

    // Liberar pedido (actualización optimista)
    async function handleLiberarPedido(pedido) {
        const key = `liberar-${pedido.id}`;
        if (procesandoRef.current.has(key)) return;
        procesandoRef.current.add(key);
        const snapshot = columnas;
        setColumnas((prev) => moverEnColumnasLocal(prev, pedido.id, 'pendiente', {
            estado: 'pendiente',
            operario_asignado_id: null,
            operario_nombre: null
        }));
        try {
            await api.post(`/deposito/remitos/${pedido.id}/liberar`);
            lastLocalMutationRef.current = Date.now();
            mostrarToast(`Pedido #${pedido.numero} liberado al depósito.`, 'info');
        } catch (err) {
            setColumnas(snapshot);
            mostrarToast(err.response?.data?.error || 'No se pudo liberar el pedido.', 'error');
        } finally {
            procesandoRef.current.delete(key);
        }
    }

    // Arrastrar y Soltar (Drag & Drop)
    const handleDragStart = (e, id) => {
        e.dataTransfer.setData('text/plain', String(id));
        setArrastrandoId(id);
    };

    const handleDragEnd = () => {
        setArrastrandoId(null);
    };

    const handleDrop = async (e, columnaDestino) => {
        e.preventDefault();
        const remitoId = e.dataTransfer.getData('text/plain') || arrastrandoId;
        setArrastrandoId(null);
        if (!remitoId) return;

        const key = `drop-${remitoId}`;
        if (procesandoRef.current.has(key)) return;
        procesandoRef.current.add(key);

        const nuevoEstado = columnaDestino === 'listo' ? 'en_camino' : columnaDestino === 'armando' ? 'en_preparacion' : 'pendiente';
        const snapshot = columnas;
        setColumnas((prev) => moverEnColumnasLocal(prev, remitoId, columnaDestino, {
            estado: nuevoEstado,
            ...(columnaDestino === 'pendiente' ? { operario_asignado_id: null, operario_nombre: null } : {})
        }));

        try {
            await api.put(`/deposito/remitos/${remitoId}/mover-columna`, { destino: columnaDestino });
            lastLocalMutationRef.current = Date.now();
            mostrarToast(`Pedido movido a ${columnaDestino.toUpperCase()}`, 'success');
        } catch (err) {
            setColumnas(snapshot);
            mostrarToast(err.response?.data?.error || 'Error al mover pedido.', 'error');
        } finally {
            procesandoRef.current.delete(key);
        }
    };

    // Selección múltiple (Batching)
    const toggleSeleccion = (id) => {
        setSeleccionados((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
        );
    };

    const seleccionarTodosColumna = (lista) => {
        const ids = lista.map((p) => p.id);
        const yaEstanTodos = ids.every((id) => seleccionados.includes(id));
        if (yaEstanTodos) {
            setSeleccionados((prev) => prev.filter((id) => !ids.includes(id)));
        } else {
            setSeleccionados((prev) => Array.from(new Set([...prev, ...ids])));
        }
    };

    // Acciones Batch (optimistas con rollback)
    async function handleBatchCambiarEstado(destino) {
        if (!seleccionados.length || procesandoRef.current.has('batch')) return;
        procesandoRef.current.add('batch');
        const idsBatch = [...seleccionados];
        const snapshot = columnas;
        const nuevoEstado = destino === 'listo' ? 'en_camino' : destino === 'armando' ? 'en_preparacion' : 'pendiente';
        setColumnas((prev) => {
            let next = prev;
            for (const id of idsBatch) {
                next = moverEnColumnasLocal(next, id, destino, { estado: nuevoEstado });
            }
            return next;
        });
        setSeleccionados([]);

        try {
            await api.post('/deposito/batch/cambiar-estado', {
                remito_ids: idsBatch,
                destino
            });
            lastLocalMutationRef.current = Date.now();
            mostrarToast(`${idsBatch.length} pedidos actualizados con éxito.`, 'success');
        } catch (err) {
            setColumnas(snapshot);
            setSeleccionados(idsBatch);
            mostrarToast(err.response?.data?.error || 'Error en operación por lote.', 'error');
        } finally {
            procesandoRef.current.delete('batch');
        }
    }

    // Filtrar pedidos según buscador, zona, franja y asignación
    const hayFiltrosKanban = Boolean(filtroTexto.trim() || filtroZona || filtroFranja || soloMios);
    const qNorm = sinAcentos(filtroTexto);

    const filtrarLista = (lista) => lista.filter((p) => {
        if (filtroZona && clasificarMacroZona(p) !== filtroZona) return false;
        if (filtroFranja && (p.franja_horaria || '') !== filtroFranja) return false;
        if (soloMios && Number(p.operario_asignado_id) !== Number(usuario?.id)) return false;
        if (!qNorm) return true;
        return (
            sinAcentos(p.numero).includes(qNorm) ||
            sinAcentos(p.cliente_nombre).includes(qNorm) ||
            sinAcentos(p.transportista).includes(qNorm) ||
            sinAcentos(p.operario_nombre).includes(qNorm) ||
            sinAcentos(p.direccion_entrega).includes(qNorm) ||
            sinAcentos(p.zona_entrega).includes(qNorm) ||
            sinAcentos(p.cliente_localidad).includes(qNorm)
        );
    });

    const configColumnas = [
        {
            key: 'pendiente',
            titulo: '🟡 Pendientes de Picking',
            subtitulo: 'Sin asignar o esperando inicio',
            bordeColor: '#F59E0B',
            bgGlow: 'rgba(245, 158, 11, 0.04)',
            badgeBg: '#FEF3C7',
            badgeColor: '#92400E'
        },
        {
            key: 'armando',
            titulo: '🔵 En Preparación (Mesa)',
            subtitulo: 'Bloqueado por operario activo',
            bordeColor: '#3B82F6',
            bgGlow: 'rgba(59, 130, 246, 0.04)',
            badgeBg: '#DBEAFE',
            badgeColor: '#1E40AF'
        },
        {
            key: 'listo',
            titulo: '🟢 Listos para Despacho',
            subtitulo: 'Embalados o en camino',
            bordeColor: '#10B981',
            bgGlow: 'rgba(16, 185, 129, 0.04)',
            badgeBg: '#D1FAE5',
            badgeColor: '#065F46'
        }
    ];

    return (
        <div className="container" style={{ maxWidth: '100%', margin: '0 auto', padding: '20px 16px' }}>
            {/* NOTIFICACIÓN TOAST FLOTANTE */}
            <AnimatePresence>
                {notificacion && (
                    <motion.div
                        initial={{ opacity: 0, y: -20, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -20, scale: 0.95 }}
                        style={{
                            position: 'fixed',
                            top: 24,
                            right: 24,
                            zIndex: 9999,
                            padding: '12px 20px',
                            borderRadius: 12,
                            background: notificacion.tipo === 'error' ? '#991B1B' : notificacion.tipo === 'success' ? '#065F46' : '#1E293B',
                            color: '#FFFFFF',
                            boxShadow: '0 10px 25px rgba(0,0,0,0.3)',
                            fontSize: 14,
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                            border: '1px solid rgba(255,255,255,0.2)'
                        }}
                    >
                        <span>{notificacion.tipo === 'error' ? '⚠️' : notificacion.tipo === 'success' ? '✅' : '⚡'}</span>
                        <span>{notificacion.texto}</span>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ENCABEZADO SUPERIOR */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16, marginBottom: 20 }}>
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: 'var(--color-primary-dark, #1A382B)' }}>
                            🚚 Preparación & Despacho · Tablero Logístico
                        </h1>
                        <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '4px 10px',
                            borderRadius: 20,
                            fontSize: 12,
                            fontWeight: 700,
                            background: conectado ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                            color: conectado ? '#059669' : '#DC2626'
                        }}>
                            <span style={{
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                background: conectado ? '#10B981' : '#EF4444',
                                display: 'inline-block'
                            }} />
                            {conectado ? 'Sincronizado en tiempo real' : 'Reconectando socket...'}
                        </span>
                    </div>
                    <p style={{ margin: '4px 0 0 0', color: '#6B7280', fontSize: 14 }}>
                        Picking, control atómico, despacho en lote y seguimiento de entrega estilo Mercado Envíos.
                    </p>
                </div>

                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <div style={{ display: 'inline-flex', background: '#F1F5F9', padding: 3, borderRadius: 10, border: '1px solid #CBD5E1' }}>
                        <button
                            type="button"
                            className={`btn btn-sm ${vistaActual === 'kanban' ? 'btn-primary' : 'btn-ghost'}`}
                            onClick={() => setVistaActual('kanban')}
                            style={{ fontWeight: 700, fontSize: 12.5 }}
                        >
                            📋 Tablero Kanban
                        </button>
                        <button
                            type="button"
                            className={`btn btn-sm ${vistaActual === 'mapa' ? 'btn-primary' : 'btn-ghost'}`}
                            onClick={() => setVistaActual('mapa')}
                            style={{ fontWeight: 700, fontSize: 12.5 }}
                        >
                            🗺️ Mapa de Pedidos
                        </button>
                    </div>
                    {vistaActual === 'kanban' && (
                        <>
                            <input
                                type="text"
                                placeholder="🔍 Buscar remito, cliente, zona..."
                                value={filtroTexto}
                                onChange={(e) => setFiltroTexto(e.target.value)}
                                className="input"
                                style={{ width: 220, fontSize: 13 }}
                            />
                            <select
                                value={filtroZona}
                                onChange={(e) => setFiltroZona(e.target.value)}
                                style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--color-border-strong)', fontSize: 12.5 }}
                                title="Filtrar por macro-zona"
                            >
                                <option value="">Todas las zonas</option>
                                {ZONAS_MACRO.map((z) => (
                                    <option key={z} value={z}>📍 {z}</option>
                                ))}
                            </select>
                            <select
                                value={filtroFranja}
                                onChange={(e) => setFiltroFranja(e.target.value)}
                                style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--color-border-strong)', fontSize: 12.5 }}
                                title="Filtrar por franja horaria"
                            >
                                <option value="">Todas las franjas</option>
                                {FRANJAS_HORARIAS.map((f) => (
                                    <option key={f.value} value={f.value}>{f.label}</option>
                                ))}
                            </select>
                            <button
                                type="button"
                                className={`btn btn-sm ${soloMios ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setSoloMios((prev) => !prev)}
                                style={{ fontWeight: 700, fontSize: 12.5 }}
                                title="Ver solo pedidos tomados por mí"
                            >
                                👤 Solo los míos
                            </button>
                            {hayFiltrosKanban && (
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => {
                                        setFiltroTexto('');
                                        setFiltroZona('');
                                        setFiltroFranja('');
                                        setSoloMios(false);
                                    }}
                                    style={{ color: 'var(--color-danger)', fontWeight: 700, fontSize: 12.5 }}
                                >
                                    ✕ Limpiar
                                </button>
                            )}
                        </>
                    )}
                    <Link
                        to="/logistica?vista=materiales"
                        className="btn btn-secondary btn-sm"
                        style={{ textDecoration: 'none', fontWeight: 700, borderColor: '#1A382B', color: '#1A382B' }}
                        title="Ver salida consolidada de materiales y picking"
                    >
                        📦 Salida de Materiales
                    </Link>
                    <Link
                        to="/mi-ruta"
                        className="btn btn-secondary btn-sm"
                        style={{ textDecoration: 'none', fontWeight: 700 }}
                        title="Ir a Mi Ruta de Reparto"
                    >
                        🧭 Ir a Mi Ruta
                    </Link>
                    <button
                        className="btn btn-secondary"
                        onClick={cargarTablero}
                        title="Refrescar datos"
                        style={{ fontSize: 13 }}
                    >
                        🔄
                    </button>
                </div>
            </div>

            {/* VISTA DE MAPA INTERACTIVO */}
            {vistaActual === 'mapa' ? (
                <ActiveOrdersMap
                    onOrdersChange={() => cargarTablero()}
                    onVerRemito={async (r) => {
                        try {
                            const { data } = await api.client.get(`/remitos/${r.id}`, { params: { _t: Date.now() } });
                            setRemitoParaVer(data);
                        } catch (err) {
                            console.error('Error abriendo remito:', err);
                        }
                    }}
                    height={560}
                />
            ) : (
                <>
            {/* SELECTOR DE COLUMNAS PARA CELULARES */}
            <div className="mobile-only-cards" style={{ marginBottom: 14 }}>
                <div className="row gap-xs" style={{ overflowX: 'auto', paddingBottom: 4 }}>
                    <button
                        type="button"
                        onClick={() => setTabColumnaMobile('todas')}
                        className={`btn btn-sm ${tabColumnaMobile === 'todas' ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ whiteSpace: 'nowrap' }}
                    >
                        Todas
                    </button>
                    {configColumnas.map(col => {
                        const count = (columnas[col.key] || []).length;
                        return (
                            <button
                                key={col.key}
                                type="button"
                                onClick={() => setTabColumnaMobile(col.key)}
                                className={`btn btn-sm ${tabColumnaMobile === col.key ? 'btn-primary' : 'btn-secondary'}`}
                                style={{ whiteSpace: 'nowrap' }}
                            >
                                {col.titulo} ({count})
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* TABLERO KANBAN */}
            {cargando ? (
                <div style={{ textAlign: 'center', padding: 60, color: '#6B7280' }}>
                    <div style={{ fontSize: 32, marginBottom: 10 }}>📦</div>
                    <div>Cargando pedidos del depósito...</div>
                </div>
            ) : (
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: tabColumnaMobile !== 'todas' ? '1fr' : 'repeat(auto-fit, minmax(310px, 1fr))',
                    gap: 16,
                    alignItems: 'start'
                }}>
                    {configColumnas.filter(col => tabColumnaMobile === 'todas' || col.key === tabColumnaMobile).map((col) => {
                        const lista = filtrarLista(columnas[col.key] || []);
                        const totalBultos = lista.reduce((acc, p) => acc + (Number(p.bultos) || 1), 0);

                        return (
                            <div
                                key={col.key}
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={(e) => handleDrop(e, col.key)}
                                style={{
                                    background: col.bgGlow,
                                    borderRadius: 16,
                                    border: `1.5px solid ${col.bordeColor}44`,
                                    padding: 14,
                                    minHeight: 520,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    backdropFilter: 'blur(8px)',
                                    transition: 'background 0.2s ease'
                                }}
                            >
                                {/* CABECERA DE COLUMNA */}
                                <div style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    marginBottom: 12,
                                    paddingBottom: 8,
                                    borderBottom: `2px solid ${col.bordeColor}`
                                }}>
                                    <div>
                                        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--color-text, #111827)' }}>
                                            {col.titulo}
                                        </div>
                                        <div style={{ fontSize: 11, color: 'var(--color-text-muted, #6B7280)' }}>
                                            {col.subtitulo}
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                        <span
                                            style={{
                                                background: 'var(--color-surface)',
                                                color: 'var(--color-text-muted)',
                                                border: '1px solid var(--color-border)',
                                                padding: '2px 7px',
                                                borderRadius: 12,
                                                fontSize: 11,
                                                fontWeight: 700,
                                                whiteSpace: 'nowrap'
                                            }}
                                            title="Total de bultos en esta columna"
                                        >
                                            📦 {totalBultos} bultos
                                        </span>
                                        <span style={{
                                            background: col.badgeBg,
                                            color: col.badgeColor,
                                            padding: '2px 8px',
                                            borderRadius: 12,
                                            fontSize: 12,
                                            fontWeight: 800
                                        }}>
                                            {lista.length}
                                        </span>
                                        <button
                                            className="btn btn-ghost"
                                            onClick={() => seleccionarTodosColumna(lista)}
                                            title="Seleccionar todos los de esta columna"
                                            style={{ padding: '2px 6px', fontSize: 11 }}
                                        >
                                            ☑️
                                        </button>
                                    </div>
                                </div>

                                {/* LISTA DE TARJETAS CON ANIMACIONES FRAMER MOTION */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
                                    <AnimatePresence>
                                        {lista.map((pedido) => {
                                            const estaSeleccionado = seleccionados.includes(pedido.id);
                                            const esMio = pedido.operario_asignado_id === usuario?.id;
                                            const whatsappUrl = formatWhatsAppLink(pedido.cliente_telefono, pedido.cliente_nombre, pedido.numero);

                                            return (
                                                <motion.div
                                                    key={pedido.id}
                                                    layout
                                                    initial={{ opacity: 0, scale: 0.95 }}
                                                    animate={{ opacity: 1, scale: 1 }}
                                                    exit={{ opacity: 0, scale: 0.9 }}
                                                    transition={{ duration: 0.2 }}
                                                    draggable
                                                    onDragStart={(e) => handleDragStart(e, pedido.id)}
                                                    onDragEnd={handleDragEnd}
                                                    style={{
                                                        background: 'var(--color-surface, #ffffff)',
                                                        color: 'var(--color-text, #111827)',
                                                        borderRadius: 12,
                                                        padding: 14,
                                                        border: estaSeleccionado
                                                            ? '2px solid #2563EB'
                                                            : esMio
                                                            ? '2px solid #3B82F6'
                                                            : '1px solid var(--color-border, #E5E7EB)',
                                                        boxShadow: arrastrandoId === pedido.id
                                                            ? '0 12px 28px rgba(0,0,0,0.18)'
                                                            : '0 2px 6px rgba(0,0,0,0.05)',
                                                        cursor: 'grab',
                                                        position: 'relative'
                                                    }}
                                                >
                                                    {/* FILA SUPERIOR: Checkbox, Número y Fecha */}
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                            <input
                                                                type="checkbox"
                                                                checked={estaSeleccionado}
                                                                onChange={() => toggleSeleccion(pedido.id)}
                                                                style={{ cursor: 'pointer', transform: 'scale(1.15)' }}
                                                            />
                                                            <strong style={{ fontSize: 14, color: 'var(--color-text, #1F2937)' }}>
                                                                {pedido.numero}
                                                            </strong>
                                                        </div>
                                                        <span style={{ fontSize: 11.5, color: 'var(--color-text-muted, #6B7280)' }}>
                                                            📅 {formatearFecha(pedido.fecha)}
                                                        </span>
                                                    </div>

                                                    {/* CLIENTE Y TELÉFONO WHATSAPP */}
                                                    <div style={{ marginBottom: 8 }}>
                                                        <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--color-text, #111827)' }}>
                                                            {pedido.cliente_nombre}
                                                        </div>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3 }}>
                                                            {pedido.cliente_localidad && (
                                                                <span style={{ fontSize: 11.5, color: '#6B7280' }}>
                                                                    📍 {pedido.cliente_localidad}
                                                                </span>
                                                            )}
                                                            {pedido.cliente_telefono && whatsappUrl && (
                                                                <a
                                                                    href={whatsappUrl}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    style={{
                                                                        display: 'inline-flex',
                                                                        alignItems: 'center',
                                                                        gap: 4,
                                                                        fontSize: 11.5,
                                                                        color: '#059669',
                                                                        fontWeight: 700,
                                                                        textDecoration: 'none',
                                                                        background: '#ECFDF5',
                                                                        padding: '1px 6px',
                                                                        borderRadius: 4
                                                                    }}
                                                                    title="Chatear por WhatsApp con el cliente"
                                                                >
                                                                    💬 {pedido.cliente_telefono}
                                                                </a>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* DATOS DE PICKING: Bultos, Peso, Ítems */}
                                                    <div style={{
                                                        background: '#F9FAFB',
                                                        padding: '6px 10px',
                                                        borderRadius: 8,
                                                        fontSize: 12,
                                                        color: '#4B5563',
                                                        display: 'flex',
                                                        justifyContent: 'space-between',
                                                        marginBottom: 10
                                                    }}>
                                                        <span>📦 {pedido.bultos || 1} bultos</span>
                                                        <span>⚖️ {pedido.peso_kg ? `${pedido.peso_kg} kg` : '—'}</span>
                                                        <span>📋 {pedido.items_cantidad || 0} ítems</span>
                                                    </div>

                                                    {(pedido.zona_entrega || pedido.fecha_entrega_programada || pedido.franja_horaria || pedido.horario_entrega) && (
                                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
                                                            {pedido.zona_entrega && (
                                                                <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 6px', borderRadius: 6, background: '#ECFDF5', color: '#065F46', border: '1px solid #A7F3D0' }}>
                                                                    📍 {pedido.zona_entrega}
                                                                </span>
                                                            )}
                                                            {pedido.fecha_entrega_programada && (
                                                                <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 6px', borderRadius: 6, background: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE' }}>
                                                                    📅 {formatearFecha(pedido.fecha_entrega_programada)}
                                                                </span>
                                                            )}
                                                            {(pedido.franja_horaria || pedido.horario_entrega) && (() => {
                                                                const fInfo = getFranjaInfo(pedido.franja_horaria);
                                                                return (
                                                                    <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 6px', borderRadius: 6, background: fInfo.bg, color: fInfo.color, border: `1px solid ${fInfo.border}` }}>
                                                                        ⏰ {pedido.horario_entrega || fInfo.corto}
                                                                    </span>
                                                                );
                                                            })()}
                                                        </div>
                                                    )}

                                                    {/* OPERARIO ASIGNADO O BLOQUEO + REPARTIDOR */}
                                                    <div style={{ marginBottom: 10, display: 'flex', flexDirection: 'column', gap: 5 }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                                            {pedido.operario_nombre ? (
                                                                <span style={{
                                                                    fontSize: 11.5,
                                                                    fontWeight: 700,
                                                                    padding: '3px 8px',
                                                                    borderRadius: 6,
                                                                    background: esMio ? '#DBEAFE' : '#FEE2E2',
                                                                    color: esMio ? '#1E40AF' : '#991B1B',
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center',
                                                                    gap: 5
                                                                }}>
                                                                    <span>{esMio ? '👤 Mi pedido' : '🔒 Asignado a:'}</span>
                                                                    <strong>{pedido.operario_nombre}</strong>
                                                                </span>
                                                            ) : (
                                                                <span style={{ fontSize: 11, color: '#9CA3AF', fontStyle: 'italic' }}>
                                                                    Libre para tomar
                                                                </span>
                                                            )}
                                                            <span style={{ fontSize: 12.5, fontWeight: 700, color: '#1A382B' }}>
                                                                {fmtMoney(pedido.total)}
                                                            </span>
                                                        </div>
                                                        {pedido.repartidor_asignado_id && pedido.repartidor_nombre && (
                                                            <div>
                                                                <span style={{
                                                                    fontSize: 11,
                                                                    fontWeight: 700,
                                                                    padding: '2px 8px',
                                                                    borderRadius: 6,
                                                                    background: '#EEF2FF',
                                                                    color: '#3730A3',
                                                                    border: '1px solid #C7D2FE',
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center',
                                                                    gap: 4
                                                                }}>
                                                                    🚚 Repartidor: <strong>{pedido.repartidor_nombre}</strong>
                                                                </span>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* BOTONES DE ACCIÓN RÁPIDA */}
                                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', borderTop: '1px solid #F3F4F6', paddingTop: 8 }}>
                                                        {!pedido.operario_asignado_id ? (
                                                            <button
                                                                className="btn btn-primary"
                                                                onClick={() => handleTomarPedido(pedido)}
                                                                style={{ flex: 1, fontSize: 12, padding: '5px 8px' }}
                                                            >
                                                                ✋ Tomar Pedido
                                                            </button>
                                                        ) : (esMio || usuario?.rol === 'admin') ? (
                                                            <button
                                                                className="btn btn-ghost"
                                                                onClick={() => handleLiberarPedido(pedido)}
                                                                style={{ fontSize: 11.5, padding: '4px 8px', color: '#6B7280' }}
                                                                title="Liberar para otro operario"
                                                            >
                                                                🔓 Liberar
                                                            </button>
                                                        ) : null}

                                                        {/* Ver remito o imprimir */}
                                                        <button
                                                            className="btn btn-secondary"
                                                            onClick={async () => {
                                                                if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                                                                    setRemitoParaVer((await getLocalOrderById(pedido.id)) || pedido);
                                                                    return;
                                                                }
                                                                try {
                                                                    const { data } = await api.client.get(`/remitos/${pedido.id}`, { params: { _t: Date.now() } });
                                                                    setRemitoParaVer(data);
                                                                } catch {
                                                                    setRemitoParaVer((await getLocalOrderById(pedido.id)) || pedido);
                                                                }
                                                            }}
                                                            style={{ fontSize: 11.5, padding: '4px 8px' }}
                                                            title="Ver Remito completo"
                                                        >
                                                            👁️ Ver
                                                        </button>

                                                        {/* Despacho & Tracking estilo Mercado Envíos */}
                                                        <button
                                                            className="btn"
                                                            onClick={() => setTrackingModalPedido(pedido)}
                                                            style={{
                                                                fontSize: 11.5,
                                                                padding: '4px 8px',
                                                                background: '#FFFBEB',
                                                                color: '#B45309',
                                                                border: '1px solid #FDE68A',
                                                                fontWeight: 700,
                                                                display: 'inline-flex',
                                                                alignItems: 'center',
                                                                gap: 4
                                                            }}
                                                            title="Seguimiento de envío para el transportista y WhatsApp al cliente"
                                                        >
                                                            🚚 Despacho
                                                        </button>

                                                        {/* Generar etiquetas de despacho */}
                                                        <button
                                                            className="btn btn-secondary"
                                                            onClick={async () => {
                                                                if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                                                                    setEtiquetaModalRemito((await getLocalOrderById(pedido.id)) || pedido);
                                                                    return;
                                                                }
                                                                try {
                                                                    const { data } = await api.client.get(`/remitos/${pedido.id}`);
                                                                    setEtiquetaModalRemito(data);
                                                                } catch {
                                                                    setEtiquetaModalRemito((await getLocalOrderById(pedido.id)) || pedido);
                                                                }
                                                            }}
                                                            style={{ fontSize: 11.5, padding: '4px 8px' }}
                                                            title="Imprimir etiquetas de despacho"
                                                        >
                                                            🏷️ Etiqueta
                                                        </button>
                                                    </div>
                                                </motion.div>
                                            );
                                        })}
                                    </AnimatePresence>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* BARRA FLOTANTE DE ACCIONES POR LOTE (BATCHING) */}
            <AnimatePresence>
                {seleccionados.length > 0 && (
                    <motion.div
                        className="kanban-batch-bar"
                        initial={{ opacity: 0, y: 50 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 50 }}
                        style={{
                            background: 'rgba(17, 24, 39, 0.95)',
                            backdropFilter: 'blur(12px)',
                            border: '1px solid rgba(255, 255, 255, 0.2)',
                            borderRadius: 16,
                            padding: '12px 24px',
                            color: '#FFFFFF',
                            boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 16,
                            flexWrap: 'wrap'
                        }}
                    >
                        <div style={{ fontWeight: 800, fontSize: 14 }}>
                            📦 {seleccionados.length} pedidos seleccionados
                        </div>

                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <button
                                className="btn"
                                onClick={() => handleBatchCambiarEstado('armando')}
                                style={{ background: '#2563EB', color: '#fff', fontSize: 12.5, padding: '6px 12px', border: 'none' }}
                            >
                                🔵 Pasar a Armando
                            </button>
                            <button
                                className="btn"
                                onClick={() => handleBatchCambiarEstado('listo')}
                                style={{ background: '#059669', color: '#fff', fontSize: 12.5, padding: '6px 12px', border: 'none' }}
                            >
                                🟢 Pasar a Listo
                            </button>
                            <button
                                className="btn"
                                onClick={() => setHojaDeRutaOpen(true)}
                                style={{ background: '#7C3AED', color: '#fff', fontSize: 12.5, padding: '6px 12px', border: 'none' }}
                            >
                                📋 Hoja de Ruta Consolidada
                            </button>
                            <button
                                className="btn btn-ghost"
                                onClick={() => setSeleccionados([])}
                                style={{ color: '#9CA3AF', fontSize: 12, padding: '6px 10px' }}
                            >
                                Deseleccionar
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
                </>
            )}

            {/* MODALES ADICIONALES */}
            {hojaDeRutaOpen && (
                <HojaDeRutaModal
                    remitoIds={seleccionados}
                    onClose={() => setHojaDeRutaOpen(false)}
                />
            )}

            {etiquetaModalRemito && (
                <EtiquetaDespachoModal
                    remito={etiquetaModalRemito}
                    onClose={() => setEtiquetaModalRemito(null)}
                />
            )}

            {trackingModalPedido && (
                <TrackingDespachoModal
                    pedido={trackingModalPedido}
                    onClose={() => setTrackingModalPedido(null)}
                    onActualizado={() => {
                        setTrackingModalPedido(null);
                        cargarTablero();
                    }}
                />
            )}

            {remitoParaVer && (
                <RemitoImprimible
                    remito={remitoParaVer}
                    onClose={() => setRemitoParaVer(null)}
                    onAbrirEtiquetas={(r) => {
                        setRemitoParaVer(null);
                        setEtiquetaModalRemito(r);
                    }}
                />
            )}
        </div>
    );
}
