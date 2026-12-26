import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Tooltip, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import client from '../api/client';
import GuiaRapidaBox from './GuiaRapidaBox';
import {
    DEPOSITO_MIXPOINT,
    UNASSIGNED_COLOR,
    getDriverColor,
    esPedidoFragil,
    getEstadoLogisticoLabel,
    ordenarParadasDesdeDeposito,
    extraerLocalidadDeDireccion,
    aplicarJitterCoordenadasDuplicadas
} from '../utils/geocoding';

const ESTADOS_ACTIVOS = ['pendiente', 'en_preparacion', 'esperando_pago', 'en_camino'];
const fmtMoney = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(Number(n) || 0);

function shortNumero(numero) {
    const str = String(numero || '');
    const m = str.match(/(\d+)$/);
    if (m) return `#${parseInt(m[1], 10)}`;
    return str || '#?';
}

function createDepositIcon() {
    return L.divIcon({
        className: 'mp-map-div-icon',
        html: `
            <div style="
                display:flex;align-items:center;gap:4px;
                background:#1A382B;color:#FFFFFF;
                border:2.5px solid #FACC15;
                border-radius:10px;padding:4px 8px;
                font-size:11px;font-weight:800;white-space:nowrap;
                box-shadow:0 4px 12px rgba(0,0,0,0.35);
                transform:translate(-50%,-100%);
            ">
                <span>🏭</span><span>Mix Point</span>
            </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
        popupAnchor: [0, -34]
    });
}

function createOrderPinIcon(remito, colorInfo, isDraggable) {
    const isUnassigned = !remito.repartidor_asignado_id;
    const bg = isUnassigned ? '#F59E0B' : colorInfo.hex;
    const borderColor = isDraggable ? '#111827' : (isUnassigned ? '#475569' : '#FFFFFF');
    const textColor = isUnassigned ? '#111827' : '#FFFFFF';
    const bultos = Math.max(1, Number(remito.bultos) || 1);
    const fragil = esPedidoFragil(remito);
    const numCorto = shortNumero(remito.numero);

    return L.divIcon({
        className: 'mp-map-div-icon',
        html: `
            <div style="position:relative;transform:translate(-50%,-100%);cursor:${isDraggable ? 'grab' : 'pointer'};">
                <div style="
                    display:inline-flex;align-items:center;gap:4px;
                    background:${bg};color:${textColor};
                    border:2.5px solid ${borderColor};
                    border-radius:999px;padding:3px 8px;
                    font-family:Poppins,system-ui,sans-serif;
                    font-size:11px;font-weight:800;line-height:1.1;white-space:nowrap;
                    box-shadow:${isDraggable ? '0 0 0 4px rgba(250,204,21,0.75), 0 6px 14px rgba(0,0,0,0.4)' : '0 3px 10px rgba(0,0,0,0.3)'};
                ">
                    ${isDraggable ? '<span>✋</span>' : ''}
                    <span>${numCorto}</span>
                    <span style="
                        background:rgba(0,0,0,0.2);color:${textColor};
                        padding:1px 5px;border-radius:999px;font-size:10px;
                    ">${bultos}b</span>
                    ${fragil ? '<span title="Frágil">⚠️</span>' : ''}
                </div>
                <div style="
                    width:0;height:0;margin:0 auto;
                    border-left:6px solid transparent;
                    border-right:6px solid transparent;
                    border-top:7px solid ${borderColor};
                "></div>
            </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
        popupAnchor: [0, -34]
    });
}

function MapViewportController({ fitTrigger, targetPoints, centerDepositTrigger, height }) {
    const map = useMap();

    useEffect(() => {
        const timer = setTimeout(() => {
            map.invalidateSize();
        }, 150);
        return () => clearTimeout(timer);
    }, [map, height]);

    useEffect(() => {
        if (!fitTrigger) return;
        const pts = [[DEPOSITO_MIXPOINT.lat, DEPOSITO_MIXPOINT.lng], ...targetPoints];
        if (pts.length === 1) {
            map.setView(pts[0], 13, { animate: true });
        } else {
            const bounds = L.latLngBounds(pts);
            map.fitBounds(bounds, { padding: [46, 46], maxZoom: 15, animate: true });
        }
    }, [fitTrigger, targetPoints, map]);

    useEffect(() => {
        if (!centerDepositTrigger) return;
        map.setView([DEPOSITO_MIXPOINT.lat, DEPOSITO_MIXPOINT.lng], 12, { animate: true });
    }, [centerDepositTrigger, map]);

    return null;
}

function OrderMarker({
    pedido,
    colorInfo,
    usuarios,
    isDraggable,
    guardandoId,
    onToggleDraggable,
    onAssignDriver,
    onSaveCoords,
    onRegeocodificar,
    onVerRemito
}) {
    const markerRef = useRef(null);
    const estInfo = getEstadoLogisticoLabel(pedido.estado);
    const bultos = Math.max(1, Number(pedido.bultos) || 1);
    const fragil = esPedidoFragil(pedido);
    const dirMostrar = pedido.direccion_entrega || pedido.cliente_direccion || 'Sin dirección cargada';
    const [editandoDir, setEditandoDir] = useState(false);
    const [dirDraft, setDirDraft] = useState(pedido.direccion_entrega || pedido.cliente_direccion || '');

    const posLat = Number(pedido._displayLat ?? pedido.lat);
    const posLng = Number(pedido._displayLng ?? pedido.lng);

    const icon = useMemo(
        () => createOrderPinIcon(pedido, colorInfo, isDraggable),
        [pedido, colorInfo, isDraggable]
    );

    const eventHandlers = useMemo(
        () => ({
            dragend() {
                const marker = markerRef.current;
                if (marker) {
                    const { lat, lng } = marker.getLatLng();
                    onSaveCoords(pedido, lat, lng);
                }
            }
        }),
        [pedido, onSaveCoords]
    );

    const handleToggleEditDir = () => {
        if (!editandoDir) {
            setDirDraft(pedido.direccion_entrega || pedido.cliente_direccion || '');
        }
        setEditandoDir((v) => !v);
    };

    const handleSubmitDir = async (e) => {
        e.preventDefault();
        if (!dirDraft.trim() || !onRegeocodificar) return;
        const ok = await onRegeocodificar(pedido, dirDraft.trim());
        if (ok) {
            setEditandoDir(false);
        }
    };

    return (
        <Marker
            ref={markerRef}
            position={[posLat, posLng]}
            icon={icon}
            draggable={isDraggable}
            eventHandlers={eventHandlers}
        >
            <Tooltip direction="top" offset={[0, -34]} opacity={0.95}>
                <div style={{ fontSize: 11.5, fontWeight: 700 }}>
                    {pedido.numero} · {bultos} bulto{bultos === 1 ? '' : 's'}
                    {fragil ? ' · ⚠️ FRÁGIL' : ''}
                </div>
                <div style={{ fontSize: 11, color: '#475569' }}>{pedido.cliente_nombre}</div>
                {pedido.repartidor_nombre ? (
                    <div style={{ fontSize: 10.5, color: colorInfo.hex, fontWeight: 700 }}>
                        🚚 {pedido.repartidor_nombre}
                    </div>
                ) : (
                    <div style={{ fontSize: 10.5, color: '#B45309', fontWeight: 700 }}>
                        ⏳ Sin repartidor asignado
                    </div>
                )}
            </Tooltip>

            <Popup minWidth={270} maxWidth={330}>
                <div style={{ fontFamily: 'Poppins, system-ui, sans-serif', fontSize: 12.5, lineHeight: 1.4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                        <span style={{ fontWeight: 900, fontSize: 14, color: '#1A382B', fontFamily: 'IBM Plex Mono, monospace' }}>
                            {pedido.numero}
                        </span>
                        <span style={{
                            fontSize: 10.5,
                            fontWeight: 800,
                            padding: '2px 7px',
                            borderRadius: 6,
                            background: estInfo.bg,
                            color: estInfo.color,
                            border: `1px solid ${estInfo.border}`
                        }}>
                            {estInfo.label}
                        </span>
                    </div>

                    <div style={{ fontWeight: 800, fontSize: 14, color: '#0F172A', marginBottom: 4 }}>
                        {pedido.cliente_nombre}
                    </div>

                    <div style={{ color: '#475569', fontSize: 12, marginBottom: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 }}>
                            <span>
                                📍 <strong>{dirMostrar}</strong>
                                {pedido.cliente_localidad ? ` · ${pedido.cliente_localidad}` : ''}
                            </span>
                            <button
                                type="button"
                                onClick={handleToggleEditDir}
                                title="Corregir dirección y volver a ubicar"
                                style={{
                                    flexShrink: 0,
                                    padding: '2px 6px',
                                    fontSize: 11,
                                    fontWeight: 700,
                                    borderRadius: 5,
                                    border: '1px solid #CBD5E1',
                                    background: editandoDir ? '#EFF6FF' : '#F8FAFC',
                                    color: '#1E293B',
                                    cursor: 'pointer'
                                }}
                            >
                                ✏️
                            </button>
                        </div>

                        {editandoDir && (
                            <form onSubmit={handleSubmitDir} style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 5 }}>
                                <input
                                    type="text"
                                    value={dirDraft}
                                    onChange={(e) => setDirDraft(e.target.value)}
                                    placeholder="Calle Altura, Localidad"
                                    style={{
                                        width: '100%',
                                        padding: '5px 7px',
                                        fontSize: 12,
                                        borderRadius: 6,
                                        border: '1.5px solid #93C5FD',
                                        background: '#FFFFFF',
                                        color: '#0F172A',
                                        boxSizing: 'border-box'
                                    }}
                                />
                                <div style={{ display: 'flex', gap: 5 }}>
                                    <button
                                        type="submit"
                                        disabled={guardandoId === pedido.id || !dirDraft.trim()}
                                        style={{
                                            flex: 1,
                                            padding: '5px 8px',
                                            fontSize: 11.5,
                                            fontWeight: 700,
                                            borderRadius: 6,
                                            border: '1px solid #1D4ED8',
                                            background: '#2563EB',
                                            color: '#FFFFFF',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        {guardandoId === pedido.id ? '⏳ Buscando...' : '🔍 Buscar y ubicar'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setEditandoDir(false)}
                                        style={{
                                            padding: '5px 8px',
                                            fontSize: 11.5,
                                            fontWeight: 700,
                                            borderRadius: 6,
                                            border: '1px solid #CBD5E1',
                                            background: '#FFFFFF',
                                            color: '#475569',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        ✕
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 10 }}>
                        <span style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            background: '#F1F5F9',
                            color: '#1E293B',
                            padding: '3px 8px',
                            borderRadius: 6
                        }}>
                            📦 {bultos} bulto{bultos === 1 ? '' : 's'}
                            {Number(pedido.peso_kg) > 0 ? ` · ${pedido.peso_kg} kg` : ''}
                        </span>

                        {fragil && (
                            <span style={{
                                fontSize: 11,
                                fontWeight: 800,
                                background: '#FEF2F2',
                                color: '#B91C1C',
                                border: '1px solid #FECACA',
                                padding: '3px 8px',
                                borderRadius: 6
                            }}>
                                ⚠️ FRÁGIL
                            </span>
                        )}

                        {Number(pedido.total) > 0 && (
                            <span style={{ fontSize: 11.5, fontWeight: 700, color: '#15803D', fontFamily: 'IBM Plex Mono, monospace' }}>
                                {fmtMoney(pedido.total)}
                            </span>
                        )}
                    </div>

                    {/* SELECTOR DE ASIGNACIÓN DE REPARTIDOR */}
                    <div style={{
                        background: '#F8FAFC',
                        border: '1px solid #E2E8F0',
                        borderRadius: 8,
                        padding: 8,
                        marginBottom: 8
                    }}>
                        <label
                            htmlFor={`driver-select-${pedido.id}`}
                            style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#334155', marginBottom: 4 }}
                        >
                            🚚 Asignar entrega a:
                        </label>
                        <select
                            id={`driver-select-${pedido.id}`}
                            value={pedido.repartidor_asignado_id ?? ''}
                            disabled={guardandoId === pedido.id}
                            onChange={(e) => {
                                const val = e.target.value === '' ? null : Number(e.target.value);
                                onAssignDriver(pedido, val);
                            }}
                            style={{
                                width: '100%',
                                padding: '6px 8px',
                                fontSize: 12.5,
                                fontWeight: 600,
                                borderRadius: 6,
                                border: '1.5px solid #CBD5E1',
                                background: '#FFFFFF',
                                color: '#0F172A',
                                cursor: 'pointer'
                            }}
                        >
                            <option value="">🟡 Sin asignar</option>
                            {usuarios.map((u) => (
                                <option key={u.id} value={u.id}>
                                    {u.nombre} ({u.rol})
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* AJUSTE MANUAL DE UBICACIÓN (DRAGGABLE) */}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            onClick={() => {
                                if (!isDraggable) {
                                    markerRef.current?.closePopup();
                                }
                                onToggleDraggable(pedido.id);
                            }}
                            style={{
                                flex: 1,
                                padding: '6px 8px',
                                fontSize: 11.5,
                                fontWeight: 700,
                                borderRadius: 6,
                                cursor: 'pointer',
                                border: isDraggable ? '1.5px solid #D97706' : '1px solid #CBD5E1',
                                background: isDraggable ? '#FEF3C7' : '#FFFFFF',
                                color: isDraggable ? '#92400E' : '#334155'
                            }}
                        >
                            {isDraggable ? '✋ Arrastrá el pin y soltá' : '📌 Ajustar ubicación'}
                        </button>

                        <a
                            href={`https://www.google.com/maps/search/?api=1&query=${Number(pedido.lat)},${Number(pedido.lng)}`}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                                padding: '6px 10px',
                                fontSize: 11.5,
                                fontWeight: 700,
                                borderRadius: 6,
                                textDecoration: 'none',
                                border: '1px solid #CBD5E1',
                                background: '#F8FAFC',
                                color: '#1E293B'
                            }}
                        >
                            🗺️ Maps
                        </a>

                        {onVerRemito && (
                            <button
                                type="button"
                                onClick={() => onVerRemito(pedido)}
                                style={{
                                    padding: '6px 10px',
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    borderRadius: 6,
                                    cursor: 'pointer',
                                    border: '1px solid #1A382B',
                                    background: '#1A382B',
                                    color: '#FFFFFF'
                                }}
                            >
                                📄 Remito
                            </button>
                        )}
                    </div>
                </div>
            </Popup>
        </Marker>
    );
}

export default function ActiveOrdersMap({
    remitos: remitosProp,
    usuarios: usuariosProp,
    selectedDriverFilter,
    onSelectDriverFilter,
    onOrdersChange,
    onVerRemito,
    height = 520
}) {
    const [remitosLocal, setRemitosLocal] = useState([]);
    const [usuariosLocal, setUsuariosLocal] = useState([]);
    const [cargando, setCargando] = useState(!remitosProp);
    const [filtroLocal, setFiltroLocal] = useState('todos');
    const [draggableId, setDraggableId] = useState(null);
    const [guardandoId, setGuardandoId] = useState(null);
    const [geocodificando, setGeocodificando] = useState(false);
    const [mensaje, setMensaje] = useState(null); // { tipo: 'success'|'info'|'error', texto }
    const [mostrarSinCoords, setMostrarSinCoords] = useState(false);
    const [fitTrigger, setFitTrigger] = useState(0);
    const [centerDepositTrigger, setCenterDepositTrigger] = useState(0);
    const [trazarRutaOverride, setTrazarRutaOverride] = useState(null);
    const [zonaSeleccionada, setZonaSeleccionada] = useState('');
    const [repartidorZona, setRepartidorZona] = useState('');
    const [asignandoZona, setAsignandoZona] = useState(false);
    const [unlocatedEdits, setUnlocatedEdits] = useState({});

    const filtroActivo = selectedDriverFilter !== undefined ? selectedDriverFilter : filtroLocal;
    const setFiltroActivo = (val) => {
        if (onSelectDriverFilter) onSelectDriverFilter(val);
        else setFiltroLocal(val);
    };

    const usuarios = usuariosProp || usuariosLocal;
    const remitosBase = remitosProp || remitosLocal;

    const mostrarAviso = useCallback((texto, tipo = 'success') => {
        setMensaje({ texto, tipo });
        setTimeout(() => {
            setMensaje((prev) => (prev?.texto === texto ? null : prev));
        }, 4500);
    }, []);

    const cargarDatosInternos = useCallback(async () => {
        try {
            const reqs = [];
            if (!remitosProp) reqs.push(client.get('/remitos', { params: { _t: Date.now() } }));
            else reqs.push(null);

            if (!usuariosProp) reqs.push(client.get('/usuarios/equipo'));
            else reqs.push(null);

            const [resRemitos, resUsuarios] = await Promise.all(reqs);
            if (resRemitos) setRemitosLocal(Array.isArray(resRemitos.data) ? resRemitos.data : []);
            if (resUsuarios) setUsuariosLocal(Array.isArray(resUsuarios.data) ? resUsuarios.data : []);
        } catch (err) {
            console.error('Error cargando datos del mapa:', err);
        } finally {
            setCargando(false);
        }
    }, [remitosProp, usuariosProp]);

    useEffect(() => {
        cargarDatosInternos();
    }, [cargarDatosInternos]);

    // Filtrar solo pedidos activos (PENDIENTE, EN PREP., ESPERANDO PAGO, EN CAMINO/LISTO)
    const pedidosActivos = useMemo(
        () => remitosBase.filter((r) => ESTADOS_ACTIVOS.includes(r.estado)),
        [remitosBase]
    );

    const pedidosSinCoords = useMemo(
        () => pedidosActivos.filter((r) => r.lat == null || r.lng == null || !Number.isFinite(Number(r.lat)) || !Number.isFinite(Number(r.lng))),
        [pedidosActivos]
    );

    const pedidosConCoords = useMemo(
        () => pedidosActivos.filter((r) => r.lat != null && r.lng != null && Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lng))),
        [pedidosActivos]
    );

    // Aplicar filtro por repartidor (leyenda o selector de Hoja de Ruta)
    const pedidosVisibles = useMemo(() => {
        if (!filtroActivo || filtroActivo === 'todos') return pedidosConCoords;
        if (filtroActivo === 'sin_asignar') {
            return pedidosConCoords.filter((r) => !r.repartidor_asignado_id);
        }
        const idNum = Number(filtroActivo);
        return pedidosConCoords.filter((r) => Number(r.repartidor_asignado_id) === idNum);
    }, [pedidosConCoords, filtroActivo]);

    const pedidosVisiblesConJitter = useMemo(
        () => aplicarJitterCoordenadasDuplicadas(pedidosVisibles),
        [pedidosVisibles]
    );

    // Estadísticas por usuario para la leyenda (sobre todos los pedidos activos)
    const leyendaResumen = useMemo(() => {
        const sinAsignarPedidos = pedidosActivos.filter((r) => !r.repartidor_asignado_id);
        const sinAsignarBultos = sinAsignarPedidos.reduce((acc, r) => acc + Math.max(1, Number(r.bultos) || 1), 0);

        const porUsuario = usuarios.map((u) => {
            const lista = pedidosActivos.filter((r) => Number(r.repartidor_asignado_id) === Number(u.id));
            const bultos = lista.reduce((acc, r) => acc + Math.max(1, Number(r.bultos) || 1), 0);
            return {
                usuario: u,
                color: getDriverColor(u.id, usuarios),
                pedidos: lista.length,
                bultos
            };
        });

        return {
            sinAsignar: {
                pedidos: sinAsignarPedidos.length,
                bultos: sinAsignarBultos
            },
            porUsuario
        };
    }, [pedidosActivos, usuarios]);

    const depositIcon = useMemo(() => createDepositIcon(), []);

    const targetPoints = useMemo(
        () => pedidosVisibles.map((p) => [Number(p.lat), Number(p.lng)]),
        [pedidosVisibles]
    );

    const rutaTrazadaActiva = trazarRutaOverride !== null
        ? trazarRutaOverride
        : (Boolean(filtroActivo) && filtroActivo !== 'todos' && filtroActivo !== 'sin_asignar');

    const { polylinePositions, distanciaRutaKm } = useMemo(() => {
        if (!rutaTrazadaActiva || pedidosVisibles.length === 0) {
            return { polylinePositions: [], distanciaKm: 0, distanciaRutaKm: 0 };
        }
        const { ordenados, distanciaKm } = ordenarParadasDesdeDeposito(pedidosVisibles);
        if (ordenados.length === 0) {
            return { polylinePositions: [], distanciaRutaKm: 0 };
        }
        return {
            polylinePositions: [
                [DEPOSITO_MIXPOINT.lat, DEPOSITO_MIXPOINT.lng],
                ...ordenados.map((p) => [p.lat, p.lng])
            ],
            distanciaRutaKm: distanciaKm
        };
    }, [rutaTrazadaActiva, pedidosVisibles]);

    const localidadesDisponibles = useMemo(() => {
        const conteo = new Map();
        for (const p of pedidosActivos) {
            const loc = extraerLocalidadDeDireccion(p.direccion_entrega || p.cliente_direccion, p.cliente_localidad);
            if (!loc) continue;
            conteo.set(loc, (conteo.get(loc) || 0) + 1);
        }
        return Array.from(conteo.entries())
            .map(([nombre, cantidad]) => ({ nombre, cantidad }))
            .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre));
    }, [pedidosActivos]);

    const handleAsignarZona = async () => {
        if (!zonaSeleccionada || asignandoZona) return;
        const idsZona = pedidosActivos
            .filter((p) => extraerLocalidadDeDireccion(p.direccion_entrega || p.cliente_direccion, p.cliente_localidad).toLowerCase() === zonaSeleccionada.toLowerCase())
            .map((p) => p.id);

        if (idsZona.length === 0) return;
        setAsignandoZona(true);
        try {
            const driverVal = repartidorZona === '' ? null : Number(repartidorZona);
            const { data } = await client.post('/remitos/asignar-lote-repartidor', {
                remito_ids: idsZona,
                repartidor_asignado_id: driverVal
            });
            await cargarDatosInternos();
            if (onOrdersChange) onOrdersChange({ type: 'lote_zona', result: data });
            mostrarAviso(
                `📍 Zona "${zonaSeleccionada}": ${data.actualizados} pedido(s) asignados a ${data.repartidor_nombre || 'Sin asignar'}`,
                'success'
            );
        } catch (err) {
            mostrarAviso(err.response?.data?.error || 'No se pudo asignar la zona.', 'error');
        } finally {
            setAsignandoZona(false);
        }
    };

    // Asignar repartidor en tiempo real
    const handleAssignDriver = useCallback(async (pedido, nuevoRepartidorId) => {
        setGuardandoId(pedido.id);
        try {
            const { data: actualizado } = await client.put(`/remitos/${pedido.id}/repartidor`, {
                repartidor_asignado_id: nuevoRepartidorId
            });

            if (!remitosProp) {
                setRemitosLocal((prev) =>
                    prev.map((r) => (r.id === pedido.id ? { ...r, ...actualizado } : r))
                );
            }
            if (onOrdersChange) {
                onOrdersChange({ type: 'repartidor', remito: actualizado });
            }
            const nombreRep = actualizado.repartidor_nombre || 'Sin asignar';
            mostrarAviso(`🚚 Remito ${pedido.numero} asignado a: ${nombreRep}`, 'success');
        } catch (err) {
            mostrarAviso(err.response?.data?.error || 'No se pudo asignar el repartidor.', 'error');
        } finally {
            setGuardandoId(null);
        }
    }, [remitosProp, onOrdersChange, mostrarAviso]);

    // Guardar coordenadas al soltar pin arrastrado
    const handleSaveCoords = useCallback(async (pedido, lat, lng) => {
        setGuardandoId(pedido.id);
        try {
            await client.put(`/remitos/${pedido.id}/ubicacion`, {
                lat,
                lng,
                actualizar_cliente: true
            });

            if (!remitosProp) {
                setRemitosLocal((prev) =>
                    prev.map((r) => (r.id === pedido.id ? { ...r, lat, lng } : r))
                );
            }
            setDraggableId(null);
            if (onOrdersChange) {
                onOrdersChange({ type: 'ubicacion', remito: { ...pedido, lat, lng } });
            }
            mostrarAviso(`📍 Ubicación de ${pedido.numero} guardada (${lat.toFixed(5)}, ${lng.toFixed(5)})`, 'success');
        } catch (err) {
            mostrarAviso(err.response?.data?.error || 'No se pudo guardar la ubicación.', 'error');
        } finally {
            setGuardandoId(null);
        }
    }, [remitosProp, onOrdersChange, mostrarAviso]);

    // Colocar manualmente un pedido sin coordenadas cerca del depósito en modo arrastre
    const handleUbicarManualmente = useCallback(async (pedido) => {
        const offsetLat = DEPOSITO_MIXPOINT.lat + (Math.random() - 0.5) * 0.008;
        const offsetLng = DEPOSITO_MIXPOINT.lng + (Math.random() - 0.5) * 0.008;
        await handleSaveCoords(pedido, offsetLat, offsetLng);
        setDraggableId(pedido.id);
        setMostrarSinCoords(false);
        mostrarAviso(`📌 Pin de ${pedido.numero} colocado en Ituzaingó. Arrastralo a la dirección exacta y soltá.`, 'info');
    }, [handleSaveCoords, mostrarAviso]);

    // Editar dirección y re-geocodificar al instante con motor Argentina v2
    const handleRegeocodificarPedido = useCallback(async (pedido, nuevaDireccion, nuevaLocalidad) => {
        const dirTrim = String(nuevaDireccion ?? (pedido.direccion_entrega || pedido.cliente_direccion || '')).trim();
        if (!dirTrim) {
            mostrarAviso('Escribí una dirección válida antes de buscar.', 'error');
            return false;
        }
        const locExtraida = extraerLocalidadDeDireccion(dirTrim, '');
        const locEnviar = nuevaLocalidad !== undefined
            ? String(nuevaLocalidad || '').trim()
            : (locExtraida || String(pedido.cliente_localidad || '').trim());

        setGuardandoId(pedido.id);
        try {
            const { data } = await client.post(`/remitos/${pedido.id}/geocodificar`, {
                direccion_entrega: dirTrim,
                localidad: locEnviar,
                actualizar_cliente: true
            });

            const remitoActualizado = {
                ...pedido,
                direccion_entrega: data.direccion_entrega ?? dirTrim,
                cliente_localidad: data.cliente_localidad ?? (locEnviar || pedido.cliente_localidad),
                ...(data.ok ? { lat: data.lat, lng: data.lng } : {})
            };

            if (!remitosProp) {
                setRemitosLocal((prev) =>
                    prev.map((r) => (r.id === pedido.id ? { ...r, ...remitoActualizado } : r))
                );
            }
            if (onOrdersChange) {
                onOrdersChange({ type: 'ubicacion', remito: remitoActualizado });
            }

            if (data.ok) {
                const precLabel = data.precision === 'exacta' ? 'ubicación exacta' : 'centro de localidad';
                mostrarAviso(`📍 ${pedido.numero} ubicado (${precLabel}${data.fuente ? ` · ${data.fuente}` : ''}).`, 'success');
                setFitTrigger((n) => n + 1);
                return true;
            }

            mostrarAviso(
                data.motivo || 'Dirección guardada, pero no se encontró en el mapa. Podés usar 📌 Ubicar para arrastrar el pin.',
                'info'
            );
            return false;
        } catch (err) {
            mostrarAviso(err.response?.data?.error || 'No se pudo geocodificar la dirección.', 'error');
            return false;
        } finally {
            setGuardandoId(null);
        }
    }, [remitosProp, onOrdersChange, mostrarAviso]);

    // Geocodificar pedidos pendientes vía motor Argentina v2 (Georef + Photon + Nominatim)
    const handleGeocodificarPendientes = async () => {
        if (geocodificando) return;
        setGeocodificando(true);
        mostrarAviso('🌍 Buscando en el mapa las direcciones faltantes…', 'info');
        try {
            const { data } = await client.post('/remitos/geocodificar-pendientes', { limite: 50 });
            await cargarDatosInternos();
            if (onOrdersChange) onOrdersChange({ type: 'geocodificar', result: data });
            if (data.geocodificados > 0) {
                setFitTrigger((n) => n + 1);
            }
            mostrarAviso(
                `✅ Geocodificación lista: ${data.geocodificados} ubicados, ${data.sin_resultados} sin coincidencia.`,
                data.geocodificados > 0 ? 'success' : 'info'
            );
        } catch (err) {
            mostrarAviso(err.response?.data?.error || 'No se pudieron buscar las direcciones faltantes.', 'error');
        } finally {
            setGeocodificando(false);
        }
    };

    return (
        <div className="card" style={{ padding: 16, borderRadius: 14, background: '#FFFFFF', border: '1px solid var(--color-border)' }}>
            <div style={{ marginBottom: 12 }}>
                <GuiaRapidaBox
                    storageKey="mapa_pedidos"
                    titulo="¿Cómo se usa el Mapa de Pedidos?"
                    resumen="Mirá de un vistazo dónde está cada pedido y organizá por zona desde el mapa:"
                    pasos={[
                        { titulo: '1. Tocá cualquier marca', texto: 'Cada color es un chofer (amarillo = sin chofer). Al tocarla ves el cliente y podés asignarle chofer en 1 clic.' },
                        { titulo: '2. Corregí una dirección mal ubicada', texto: 'Tocá la marca → "📌 Ajustar ubicación" y arrastrala hasta la esquina o cuadra exacta.' },
                        { titulo: '3. Asigná una zona entera', texto: 'Usá la barra de abajo para elegir una localidad y un chofer y asignar todos esos pedidos juntos.' }
                    ]}
                />
            </div>

            {/* ENCABEZADO Y ACCIONES DEL MAPA */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                <div>
                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--color-primary-dark, #1A382B)' }}>
                        🗺️ Mapa Interactivo de Pedidos Activos
                    </h2>
                    <div className="text-xs muted" style={{ marginTop: 2 }}>
                        {pedidosConCoords.length} en mapa · {pedidosSinCoords.length} sin ubicación en mapa · Tocá una marca para asignar chofer o corregir el lugar
                    </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    {pedidosSinCoords.length > 0 && (
                        <>
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={handleGeocodificarPendientes}
                                disabled={geocodificando}
                                style={{ fontWeight: 700 }}
                            >
                                {geocodificando
                                    ? '⏳ Buscando direcciones...'
                                    : `📍 Ubicar direcciones faltantes (${pedidosSinCoords.length})`}
                            </button>
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setMostrarSinCoords((v) => !v)}
                                style={{ fontWeight: 600 }}
                            >
                                {mostrarSinCoords ? 'Ocultar lista' : `Sin ubicar (${pedidosSinCoords.length})`}
                            </button>
                        </>
                    )}
                    <button
                        type="button"
                        className={`btn btn-sm ${rutaTrazadaActiva ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setTrazarRutaOverride(!rutaTrazadaActiva)}
                        title="Dibujar recorrido sugerido desde Depósito Mix Point"
                        style={{ fontWeight: 700 }}
                    >
                        🛣️ {rutaTrazadaActiva ? 'Ocultar recorrido' : 'Trazar recorrido'}
                    </button>
                    {rutaTrazadaActiva && distanciaRutaKm > 0 && (
                        <span style={{
                            fontSize: 12,
                            fontWeight: 800,
                            background: '#EFF6FF',
                            color: '#1D4ED8',
                            border: '1px solid #BFDBFE',
                            padding: '4px 10px',
                            borderRadius: 999
                        }}>
                            📏 ~{distanciaRutaKm} km estimados
                        </span>
                    )}
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setFitTrigger((n) => n + 1)}
                        title="Encuadrar todos los pedidos visibles"
                    >
                        🎯 Encuadrar
                    </button>
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setCenterDepositTrigger((n) => n + 1)}
                        title="Centrar en Depósito Mix Point (Ituzaingó)"
                    >
                        🏭 Depósito
                    </button>
                </div>
            </div>

            {/* BANNER DE NOTIFICACIONES DEL MAPA */}
            {mensaje && (
                <div
                    style={{
                        marginBottom: 10,
                        padding: '8px 12px',
                        borderRadius: 8,
                        fontSize: 12.5,
                        fontWeight: 700,
                        background: mensaje.tipo === 'error' ? '#FEF2F2' : mensaje.tipo === 'info' ? '#EFF6FF' : '#ECFDF5',
                        color: mensaje.tipo === 'error' ? '#B91C1C' : mensaje.tipo === 'info' ? '#1D4ED8' : '#065F46',
                        border: `1px solid ${mensaje.tipo === 'error' ? '#FECACA' : mensaje.tipo === 'info' ? '#BFDBFE' : '#A7F3D0'}`
                    }}
                >
                    {mensaje.texto}
                </div>
            )}

            {/* LEYENDA VISIBLE CON CONTEO DE PEDIDOS Y BULTOS POR USUARIO */}
            <div style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                padding: '10px 12px',
                background: '#F8FAFC',
                borderRadius: 10,
                border: '1px solid #E2E8F0',
                marginBottom: 12,
                alignItems: 'center'
            }}>
                <button
                    type="button"
                    onClick={() => setFiltroActivo('todos')}
                    style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '5px 10px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: filtroActivo === 'todos' ? '2px solid #1A382B' : '1px solid #CBD5E1',
                        background: filtroActivo === 'todos' ? '#1A382B' : '#FFFFFF',
                        color: filtroActivo === 'todos' ? '#FFFFFF' : '#334155'
                    }}
                >
                    <span>Todos ({pedidosActivos.length})</span>
                </button>

                {/* Sin asignar */}
                <button
                    type="button"
                    onClick={() => setFiltroActivo(filtroActivo === 'sin_asignar' ? 'todos' : 'sin_asignar')}
                    style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '5px 10px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        border: filtroActivo === 'sin_asignar' ? `2px solid ${UNASSIGNED_COLOR.hex}` : `1px solid ${UNASSIGNED_COLOR.border}`,
                        background: UNASSIGNED_COLOR.bg,
                        color: UNASSIGNED_COLOR.text
                    }}
                >
                    <span style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: UNASSIGNED_COLOR.accentHex,
                        border: `1.5px solid ${UNASSIGNED_COLOR.hex}`,
                        display: 'inline-block'
                    }} />
                    <span>Sin asignar:</span>
                    <span>{leyendaResumen.sinAsignar.pedidos} ped · {leyendaResumen.sinAsignar.bultos} bultos</span>
                </button>

                {/* Cada usuario activo con su color fijo */}
                {leyendaResumen.porUsuario.map(({ usuario, color, pedidos, bultos }) => {
                    const activo = String(filtroActivo) === String(usuario.id);
                    return (
                        <button
                            key={usuario.id}
                            type="button"
                            onClick={() => setFiltroActivo(activo ? 'todos' : String(usuario.id))}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '5px 10px',
                                borderRadius: 999,
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: 'pointer',
                                border: activo ? `2px solid ${color.hex}` : `1px solid ${color.border}`,
                                background: activo ? color.hex : color.bg,
                                color: activo ? '#FFFFFF' : color.text,
                                opacity: pedidos === 0 && !activo ? 0.72 : 1
                            }}
                            title={`Filtrar pedidos asignados a ${usuario.nombre}`}
                        >
                            <span style={{
                                width: 10,
                                height: 10,
                                borderRadius: '50%',
                                background: activo ? '#FFFFFF' : color.hex,
                                display: 'inline-block'
                            }} />
                            <span>{usuario.nombre}:</span>
                            <span>{pedidos} ped · {bultos} bultos</span>
                        </button>
                    );
                })}
            </div>

            {/* ASIGNACIÓN RÁPIDA EN LOTE POR LOCALIDAD / ZONA */}
            {localidadesDisponibles.length > 0 && (
                <div style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 8,
                    alignItems: 'center',
                    padding: '8px 12px',
                    background: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: 10,
                    marginBottom: 12
                }}>
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#1A382B' }}>📍 Asignar zona:</span>
                    <select
                        value={zonaSeleccionada}
                        onChange={(e) => setZonaSeleccionada(e.target.value)}
                        style={{ padding: '5px 8px', fontSize: 12.5, borderRadius: 6, border: '1px solid #CBD5E1', minWidth: 165 }}
                    >
                        <option value="">Elegir localidad…</option>
                        {localidadesDisponibles.map((l) => (
                            <option key={l.nombre} value={l.nombre}>
                                {l.nombre} ({l.cantidad})
                            </option>
                        ))}
                    </select>
                    <select
                        value={repartidorZona}
                        onChange={(e) => setRepartidorZona(e.target.value)}
                        style={{ padding: '5px 8px', fontSize: 12.5, borderRadius: 6, border: '1px solid #CBD5E1', minWidth: 160 }}
                    >
                        <option value="">🟡 Sin asignar</option>
                        {usuarios.map((u) => (
                            <option key={u.id} value={u.id}>
                                {u.nombre} ({u.rol})
                            </option>
                        ))}
                    </select>
                    <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!zonaSeleccionada || asignandoZona}
                        onClick={handleAsignarZona}
                        style={{ fontWeight: 700, fontSize: 12 }}
                    >
                        {asignandoZona ? 'Asignando...' : 'Asignar zona'}
                    </button>
                </div>
            )}

            {/* BANDEJA OPCIONAL DE PEDIDOS SIN COORDENADAS */}
            {mostrarSinCoords && pedidosSinCoords.length > 0 && (
                <div style={{
                    marginBottom: 12,
                    padding: 12,
                    background: '#FFFBEB',
                    border: '1px solid #FDE68A',
                    borderRadius: 10
                }}>
                    <div style={{ fontSize: 12.5, fontWeight: 800, color: '#92400E', marginBottom: 8 }}>
                        ⚠️ Pedidos activos sin coordenadas ({pedidosSinCoords.length}) — corregí la dirección para buscar o ubicalos manualmente:
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 8 }}>
                        {pedidosSinCoords.map((p) => {
                            const dirActual = p.direccion_entrega || p.cliente_direccion || '';
                            const valorInput = unlocatedEdits[p.id] ?? dirActual;
                            return (
                                <div
                                    key={p.id}
                                    style={{
                                        background: '#FFFFFF',
                                        border: '1px solid #FDE68A',
                                        borderRadius: 8,
                                        padding: '8px 10px',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: 6
                                    }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                                        <div style={{ fontSize: 12, fontWeight: 800, color: '#1E293B', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            {p.numero} · {p.cliente_nombre}
                                        </div>
                                        {p.cliente_localidad && (
                                            <span style={{ fontSize: 10.5, fontWeight: 700, color: '#64748B', flexShrink: 0 }}>
                                                {p.cliente_localidad}
                                            </span>
                                        )}
                                    </div>
                                    <input
                                        type="text"
                                        value={valorInput}
                                        placeholder="Calle Altura, Localidad"
                                        onChange={(e) => setUnlocatedEdits((prev) => ({ ...prev, [p.id]: e.target.value }))}
                                        style={{
                                            width: '100%',
                                            padding: '5px 8px',
                                            fontSize: 12,
                                            borderRadius: 6,
                                            border: '1px solid #CBD5E1',
                                            boxSizing: 'border-box'
                                        }}
                                    />
                                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                                        <button
                                            type="button"
                                            className="btn btn-primary btn-xs"
                                            disabled={guardandoId === p.id || !valorInput.trim()}
                                            onClick={async () => {
                                                const ok = await handleRegeocodificarPedido(p, valorInput);
                                                if (ok) {
                                                    setUnlocatedEdits((prev) => {
                                                        const copy = { ...prev };
                                                        delete copy[p.id];
                                                        return copy;
                                                    });
                                                }
                                            }}
                                            style={{ fontSize: 11, fontWeight: 700 }}
                                        >
                                            {guardandoId === p.id ? '⏳...' : '🔍 Buscar'}
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-xs"
                                            onClick={() => handleUbicarManualmente(p)}
                                            disabled={guardandoId === p.id}
                                            style={{ whiteSpace: 'nowrap', fontSize: 11, fontWeight: 700 }}
                                        >
                                            📌 Ubicar
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* AVISO CUANDO HAY MODO ARRASTRE ACTIVO */}
            {draggableId && (
                <div style={{
                    marginBottom: 10,
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: '#FEF3C7',
                    border: '1.5px solid #F59E0B',
                    color: '#92400E',
                    fontSize: 12.5,
                    fontWeight: 700,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8
                }}>
                    <span>✋ Modo ajuste manual activo: arrastrá el pin resaltado a la altura correcta y soltalo para guardar las coordenadas.</span>
                    <button
                        type="button"
                        className="btn btn-xs btn-secondary"
                        onClick={() => setDraggableId(null)}
                    >
                        Cancelar
                    </button>
                </div>
            )}

            {/* CONTENEDOR LEAFLET + OPENSTREETMAP */}
            {cargando ? (
                <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F8FAFC', borderRadius: 10 }} className="muted">
                    Cargando mapa logístico...
                </div>
            ) : (
                <div style={{
                    height,
                    width: '100%',
                    borderRadius: 12,
                    overflow: 'hidden',
                    border: '1px solid #CBD5E1',
                    position: 'relative',
                    zIndex: 1
                }}>
                    <MapContainer
                        center={[DEPOSITO_MIXPOINT.lat, DEPOSITO_MIXPOINT.lng]}
                        zoom={12}
                        scrollWheelZoom={true}
                        style={{ height: '100%', width: '100%' }}
                    >
                        <TileLayer
                            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                        />

                        <MapViewportController
                            fitTrigger={fitTrigger}
                            targetPoints={targetPoints}
                            centerDepositTrigger={centerDepositTrigger}
                            height={height}
                        />

                        {/* MARCADOR FIJO DEL DEPÓSITO MIX POINT (ITUZAINGÓ) */}
                        <Marker
                            position={[DEPOSITO_MIXPOINT.lat, DEPOSITO_MIXPOINT.lng]}
                            icon={depositIcon}
                            zIndexOffset={1000}
                        >
                            <Popup>
                                <div style={{ fontFamily: 'Poppins, system-ui, sans-serif', fontSize: 12.5 }}>
                                    <div style={{ fontWeight: 900, color: '#1A382B', fontSize: 14 }}>
                                        🏭 Depósito Mix Point
                                    </div>
                                    <div style={{ color: '#475569', marginTop: 2 }}>
                                        Ituzaingó, Buenos Aires (Base de salida)
                                    </div>
                                    <div style={{ fontSize: 11, color: '#64748B', marginTop: 4, fontFamily: 'IBM Plex Mono, monospace' }}>
                                        {DEPOSITO_MIXPOINT.lat}, {DEPOSITO_MIXPOINT.lng}
                                    </div>
                                </div>
                            </Popup>
                        </Marker>

                        {/* RUTA SUGERIDA TRAZADA DESDE DEPÓSITO */}
                        {polylinePositions.length >= 2 && (
                            <Polyline
                                positions={polylinePositions}
                                pathOptions={{
                                    color: '#1A73E8',
                                    weight: 4,
                                    opacity: 0.85,
                                    dashArray: '8 6'
                                }}
                            />
                        )}

                        {/* MARCADORES DE PEDIDOS ACTIVOS */}
                        {pedidosVisiblesConJitter.map((pedido) => (
                            <OrderMarker
                                key={pedido.id}
                                pedido={pedido}
                                colorInfo={getDriverColor(pedido.repartidor_asignado_id, usuarios)}
                                usuarios={usuarios}
                                isDraggable={draggableId === pedido.id}
                                guardandoId={guardandoId}
                                onToggleDraggable={(id) => setDraggableId((prev) => (prev === id ? null : id))}
                                onAssignDriver={handleAssignDriver}
                                onSaveCoords={handleSaveCoords}
                                onRegeocodificar={handleRegeocodificarPedido}
                                onVerRemito={onVerRemito}
                            />
                        ))}
                    </MapContainer>
                </div>
            )}
        </div>
    );
}
