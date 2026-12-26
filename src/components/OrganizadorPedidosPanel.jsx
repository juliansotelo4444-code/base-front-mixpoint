import { useState, useMemo, useEffect, useRef } from 'react';
import client from '../api/client';
import { getFechaHoyLocal, formatearFecha } from '../utils/fechas';
import {
    ZONAS_MACRO,
    FRANJAS_HORARIAS,
    DEPOSITO_MIXPOINT,
    getFranjaInfo,
    clasificarMacroZona,
    extraerLocalidadDeDireccion,
    ordenarParadasMixtasDesdeDeposito,
    buildGoogleMapsTramosEnOrden
} from '../utils/geocoding';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0
}).format(Number(n) || 0);

const MAPA_COLORS = [
    { border: '#2563EB', bg: '#EFF6FF', badge: '#1D4ED8', text: '#1E3A8A' },
    { border: '#059669', bg: '#ECFDF5', badge: '#047857', text: '#065F46' },
    { border: '#7C3AED', bg: '#F5F3FF', badge: '#6D28D9', text: '#4C1D95' },
    { border: '#EA580C', bg: '#FFF7ED', badge: '#C2410C', text: '#7C2D12' }
];

const ESTADOS_CHIP = {
    pendiente: { label: '🟡 Pendiente', bg: '#FEF3C7', color: '#92400E' },
    en_preparacion: { label: '🔵 En Prep.', bg: '#DBEAFE', color: '#1E40AF' },
    esperando_pago: { label: '🟣 Esp. Pago', bg: '#EDE9FE', color: '#5B21B6' },
    en_camino: { label: '🟠 En Camino', bg: '#FFEDD5', color: '#C2410C' }
};

function sinAcentos(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

function hasCoords(r) {
    const lat = r?.lat !== null && r?.lat !== undefined && r?.lat !== '' ? Number(r.lat) : NaN;
    const lng = r?.lng !== null && r?.lng !== undefined && r?.lng !== '' ? Number(r.lng) : NaN;
    return Number.isFinite(lat) && Number.isFinite(lng);
}

function getDireccionCompleta(r) {
    const dir = String(r?.direccion_entrega || r?.cliente_direccion || '').trim() || 'Sin dirección';
    const loc = extraerLocalidadDeDireccion(dir, r?.cliente_localidad || '');
    if (loc && !sinAcentos(dir).includes(sinAcentos(loc))) {
        return `${dir} · ${loc}`;
    }
    return dir;
}

export default function OrganizadorPedidosPanel({
    remitos = [],
    usuariosEquipo = [],
    rutasPredeterminadas = [],
    onUpdated,
    onMarcarEntregado,
    onVerMaterialesGrupo,
    onEnviarConductor,
    onAbrirHojaA4,
    onVerRemito
}) {
    const [zonaActiva, setZonaActiva] = useState('');
    const [busqueda, setBusqueda] = useState('');
    const [soloSinChofer, setSoloSinChofer] = useState(false);
    const [editandoId, setEditandoId] = useState(null);
    const [guardandoFilaId, setGuardandoFilaId] = useState(null);
    const [horariosDraft, setHorariosDraft] = useState({});
    const [direccionesDraft, setDireccionesDraft] = useState({});
    const [ubicandoFilaId, setUbicandoFilaId] = useState(null);
    const [ubicandoTodos, setUbicandoTodos] = useState(false);

    // Estado del viaje que se arma en la columna derecha
    const [paradaIds, setParadaIds] = useState([]);
    const [driverViaje, setDriverViaje] = useState('');
    const [fechaViaje, setFechaViaje] = useState('');
    const [autoDistancia, setAutoDistancia] = useState(true);
    const [marcarEnCamino, setMarcarEnCamino] = useState(false);
    const [guardandoViaje, setGuardandoViaje] = useState(false);
    const [aviso, setAviso] = useState('');
    const tripPanelRef = useRef(null);

    const hoy = getFechaHoyLocal();

    const mostrarAviso = (txt) => {
        setAviso(txt);
        setTimeout(() => setAviso(''), 4000);
    };

    // Contadores de zonas
    const zonasInfo = useMemo(() => {
        const counts = new Map();
        for (const r of remitos) {
            const z = clasificarMacroZona(r);
            counts.set(z, (counts.get(z) || 0) + 1);
        }
        const list = ZONAS_MACRO
            .filter((z) => counts.has(z))
            .map((z) => ({
                key: z,
                label: z === 'Interior / Otros' ? 'Otros' : z,
                count: counts.get(z)
            }));
        for (const [z, c] of counts.entries()) {
            if (!ZONAS_MACRO.includes(z)) {
                list.push({ key: z, label: z, count: c });
            }
        }
        return list;
    }, [remitos]);

    // Elegir la primera zona con pedidos por defecto (nunca apilar todas)
    useEffect(() => {
        if (zonasInfo.length === 0) return;
        if (zonaActiva === '__todos__') return;
        if (!zonasInfo.some((z) => z.key === zonaActiva)) {
            setZonaActiva(zonasInfo[0].key);
        }
    }, [zonasInfo, zonaActiva]);

    // Choferes que ya tienen pedidos asignados (para cargar su viaje en 1 clic)
    const choferesConPedidos = useMemo(() => {
        const map = new Map();
        for (const r of remitos) {
            if (!r.repartidor_asignado_id) continue;
            const key = String(r.repartidor_asignado_id);
            const prev = map.get(key) || { id: key, nombre: r.repartidor_nombre || `Chofer #${key}`, count: 0 };
            prev.count += 1;
            map.set(key, prev);
        }
        return Array.from(map.values());
    }, [remitos]);

    // Mapa rápido de remitos vivos por ID (mantiene datos frescos al actualizar filas)
    const remitosMap = useMemo(() => {
        const m = new Map();
        for (const r of remitos) m.set(Number(r.id), r);
        return m;
    }, [remitos]);

    // Si un pedido se marca entregado (acá o vía Socket.IO), sacarlo del viaje actual
    useEffect(() => {
        setParadaIds((prev) => {
            if (prev.length === 0) return prev;
            const next = prev.filter((id) => remitosMap.has(Number(id)));
            return next.length === prev.length ? prev : next;
        });
    }, [remitosMap]);

    // Paradas actuales del viaje en la columna derecha
    const paradas = useMemo(
        () => paradaIds.map((id) => remitosMap.get(Number(id))).filter(Boolean),
        [paradaIds, remitosMap]
    );

    const posicionEnViaje = useMemo(() => {
        const m = new Map();
        paradas.forEach((p, idx) => m.set(Number(p.id), idx + 1));
        return m;
    }, [paradas]);

    // Pedidos visibles en la columna izquierda
    const pedidosVisibles = useMemo(() => {
        const qNorm = sinAcentos(busqueda);
        return remitos.filter((r) => {
            if (zonaActiva && zonaActiva !== '__todos__' && clasificarMacroZona(r) !== zonaActiva) return false;
            if (soloSinChofer && r.repartidor_asignado_id) return false;
            if (qNorm) {
                const hay = (
                    sinAcentos(r.direccion_entrega).includes(qNorm) ||
                    sinAcentos(r.cliente_direccion).includes(qNorm) ||
                    sinAcentos(r.cliente_localidad).includes(qNorm) ||
                    sinAcentos(r.cliente_nombre).includes(qNorm) ||
                    sinAcentos(r.numero).includes(qNorm) ||
                    sinAcentos(r.repartidor_nombre).includes(qNorm)
                );
                if (!hay) return false;
            }
            return true;
        });
    }, [remitos, zonaActiva, soloSinChofer, busqueda]);

    // Tramos/Mapas en orden exacto (máx. 10 paradas por link de Google Maps)
    const mapasViaje = useMemo(
        () => buildGoogleMapsTramosEnOrden(paradas, DEPOSITO_MIXPOINT, 10),
        [paradas]
    );

    const totalBultosViaje = useMemo(
        () => paradas.reduce((acc, r) => acc + Math.max(1, Number(r.bultos) || 1), 0),
        [paradas]
    );

    const totalKgViaje = useMemo(
        () => Math.round(paradas.reduce((acc, r) => acc + (Number(r.peso_kg) || 0), 0) * 10) / 10,
        [paradas]
    );

    const resumenPagoViaje = useMemo(() => {
        let aCobrarCount = 0;
        let aCobrarMonto = 0;
        let pagosCount = 0;
        for (const r of paradas) {
            const yaPago = Boolean(r.pago_validado || r.estado_pago === 'pagado' || r.estado_pago === 'bonificado');
            if (yaPago) {
                pagosCount += 1;
            } else {
                aCobrarCount += 1;
                aCobrarMonto += Number(r.total) || 0;
            }
        }
        return { aCobrarCount, aCobrarMonto, pagosCount };
    }, [paradas]);

    const sinCoordsCount = useMemo(
        () => remitos.filter((r) => !hasCoords(r)).length,
        [remitos]
    );

    const totalKmViaje = useMemo(
        () => Math.round(mapasViaje.reduce((acc, tr) => acc + (Number(tr.distanciaKm) || 0), 0) * 10) / 10,
        [mapasViaje]
    );

    const tituloViaje = useMemo(() => {
        if (driverViaje) {
            const nombre = usuariosEquipo.find((u) => String(u.id) === String(driverViaje))?.nombre;
            if (nombre) return `Viaje de ${nombre}`;
        }
        if (zonaActiva && zonaActiva !== '__todos__') {
            return `Viaje ${zonaActiva === 'Interior / Otros' ? 'Otros' : zonaActiva}`;
        }
        return 'Viaje armado';
    }, [driverViaje, usuariosEquipo, zonaActiva]);

    const aplicarOrdenSiAuto = (ids, usarAuto = autoDistancia) => {
        if (!usarAuto || ids.length <= 1) return ids;
        const objs = ids.map((id) => remitosMap.get(Number(id))).filter(Boolean);
        const { ordenados } = ordenarParadasMixtasDesdeDeposito(objs, DEPOSITO_MIXPOINT);
        return ordenados.map((p) => Number(p.id));
    };

    const toggleParada = (id) => {
        const numId = Number(id);
        setParadaIds((prev) => {
            const next = prev.includes(numId) ? prev.filter((x) => x !== numId) : [...prev, numId];
            return aplicarOrdenSiAuto(next, autoDistancia);
        });
    };

    const sumarTodaLaZona = () => {
        const ids = pedidosVisibles.map((r) => Number(r.id));
        if (ids.length === 0) return;
        setParadaIds((prev) => {
            const merged = Array.from(new Set([...prev, ...ids]));
            return aplicarOrdenSiAuto(merged, autoDistancia);
        });
        mostrarAviso(
            autoDistancia
                ? '✅ Pedidos sumados y ordenados por distancia más corta.'
                : '✅ Se sumaron los pedidos visibles al viaje.'
        );
    };

    const cargarViajeDeChofer = (choferId) => {
        if (!choferId) return;
        const delChofer = remitos
            .filter((r) => String(r.repartidor_asignado_id) === String(choferId))
            .sort((a, b) => {
                const oa = Number(a.orden_entrega) > 0 ? Number(a.orden_entrega) : 999999;
                const ob = Number(b.orden_entrega) > 0 ? Number(b.orden_entrega) : 999999;
                if (oa !== ob) return oa - ob;
                return Number(a.id) - Number(b.id);
            });
        const tieneOrdenGuardado = delChofer.some((r) => Number(r.orden_entrega) > 0);
        const ids = delChofer.map((r) => Number(r.id));
        if (tieneOrdenGuardado) {
            setAutoDistancia(false);
            setParadaIds(ids);
        } else {
            setAutoDistancia(true);
            setParadaIds(aplicarOrdenSiAuto(ids, true));
        }
        setDriverViaje(String(choferId));
    };

    const ordenarMasCorto = () => {
        if (paradas.length <= 1) return;
        const { ordenados, distanciaKm: km, sinCoordsCount } = ordenarParadasMixtasDesdeDeposito(paradas, DEPOSITO_MIXPOINT);
        setAutoDistancia(true);
        setParadaIds(ordenados.map((p) => Number(p.id)));
        mostrarAviso(
            sinCoordsCount > 0
                ? `⚡ Ordenado por distancia (~${km} km). ${sinCoordsCount} sin ubicación en el mapa quedaron al final.`
                : `⚡ Ordenado por distancia más corta (~${km} km estimados).`
        );
    };

    const moverParada = (idx, delta) => {
        const dest = idx + delta;
        if (dest < 0 || dest >= paradas.length) return;
        setAutoDistancia(false);
        setParadaIds((prev) => {
            const copy = [...prev];
            const [item] = copy.splice(idx, 1);
            copy.splice(dest, 0, item);
            return copy;
        });
    };

    const guardarViaje = async () => {
        if (paradas.length === 0 || guardandoViaje) return;
        setGuardandoViaje(true);
        try {
            const payload = {
                orden: paradas.map((p, idx) => ({ id: Number(p.id), orden_entrega: idx + 1 }))
            };
            if (driverViaje) payload.repartidor_asignado_id = Number(driverViaje);
            if (fechaViaje) payload.fecha_entrega_programada = fechaViaje;
            if (marcarEnCamino) payload.marcar_en_camino = true;

            await client.post('/remitos/ordenar-tramo', payload);
            mostrarAviso(
                marcarEnCamino
                    ? `✅ Viaje guardado (${paradas.length} paradas) y pasado a "En Camino". Ya aparece ordenado en Mi Ruta.`
                    : `✅ Viaje guardado (${paradas.length} paradas). Ya aparece ordenado en Mi Ruta.`
            );
            setMarcarEnCamino(false);
            if (onUpdated) onUpdated(null);
        } catch (err) {
            mostrarAviso(`⚠️ ${err.response?.data?.error || 'No se pudo guardar el viaje.'}`);
        } finally {
            setGuardandoViaje(false);
        }
    };

    const ubicarSinPinLote = async () => {
        if (ubicandoTodos || sinCoordsCount === 0) return;
        setUbicandoTodos(true);
        try {
            const { data } = await client.post('/remitos/geocodificar-pendientes', { limite: 40 });
            const okCount = Number(data?.geocodificados) || 0;
            const failCount = Number(data?.sin_resultados) || 0;
            if (okCount > 0) {
                mostrarAviso(
                    failCount > 0
                        ? `📍 Se ubicaron ${okCount} pedido(s) en el mapa (${failCount} requieren revisar la dirección desde ⚙️).`
                        : `📍 ¡Listo! Se ubicaron ${okCount} pedido(s) en el mapa.`
                );
            } else {
                mostrarAviso('⚠️ No se encontraron pines nuevos automáticamente. Probá corregir la calle/localidad desde ⚙️ en cada pedido.');
            }
            if (onUpdated) onUpdated(null);
        } catch (err) {
            mostrarAviso(`⚠️ ${err.response?.data?.error || 'No se pudieron ubicar los pedidos sin dirección en el mapa.'}`);
        } finally {
            setUbicandoTodos(false);
        }
    };

    const guardarYUbicarDireccion = async (remito) => {
        const dirActual = remito.direccion_entrega || remito.cliente_direccion || '';
        const nuevaDir = String(direccionesDraft[remito.id] !== undefined ? direccionesDraft[remito.id] : dirActual).trim();
        if (!nuevaDir) {
            mostrarAviso('⚠️ Escribí una dirección (ej: "Calle Altura, Localidad").');
            return;
        }
        setUbicandoFilaId(remito.id);
        try {
            const { data } = await client.post(`/remitos/${remito.id}/geocodificar`, {
                direccion_entrega: nuevaDir,
                actualizar_cliente: true
            });
            if (data?.ok) {
                if (onUpdated) {
                    onUpdated({
                        id: remito.id,
                        direccion_entrega: data.direccion_entrega || nuevaDir,
                        cliente_localidad: data.cliente_localidad || remito.cliente_localidad,
                        lat: data.lat,
                        lng: data.lng
                    });
                }
                setDireccionesDraft((prev) => {
                    const copy = { ...prev };
                    delete copy[remito.id];
                    return copy;
                });
                mostrarAviso(`📍 Dirección guardada y ubicada en el mapa para ${remito.numero}.`);
            } else {
                if (onUpdated) {
                    onUpdated({
                        id: remito.id,
                        direccion_entrega: data?.direccion_entrega || nuevaDir,
                        cliente_localidad: data?.cliente_localidad || remito.cliente_localidad
                    });
                }
                mostrarAviso(`⚠️ ${data?.motivo || 'No se encontró esa dirección en el mapa. Probá agregar la localidad.'}`);
            }
        } catch (err) {
            mostrarAviso(`⚠️ ${err.response?.data?.error || 'No se pudo ubicar esa dirección.'}`);
        } finally {
            setUbicandoFilaId(null);
        }
    };

    const actualizarPedido = async (remito, patch) => {
        setGuardandoFilaId(remito.id);
        try {
            const { data } = await client.put(`/remitos/${remito.id}/programacion`, patch);
            if (onUpdated) onUpdated(data);
        } catch (err) {
            mostrarAviso(`⚠️ ${err.response?.data?.error || 'No se pudo guardar el cambio.'}`);
        } finally {
            setGuardandoFilaId(null);
        }
    };

    const marcarEntregadoFila = async (remito) => {
        if (!onMarcarEntregado || guardandoFilaId === remito.id) return;
        const ok = window.confirm(
            `¿Marcar ${remito.numero} (${remito.cliente_nombre}) como ENTREGADO? Va a salir de Logística.`
        );
        if (!ok) return;
        setGuardandoFilaId(remito.id);
        try {
            const exito = await onMarcarEntregado(remito);
            if (exito) {
                setParadaIds((prev) => prev.filter((id) => Number(id) !== Number(remito.id)));
                mostrarAviso(`✅ ${remito.numero} marcado como entregado.`);
            }
        } finally {
            setGuardandoFilaId(null);
        }
    };

    return (
        <div className="stack gap-sm">
            {aviso && (
                <div className="alert-banner" style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46', fontWeight: 700 }}>
                    {aviso}
                </div>
            )}

            <div className="logistica-workspace">
                {/* COLUMNA IZQUIERDA — 1. ELEGÍ LOS PEDIDOS */}
                <div className="stack gap-sm">
                    <div className="card card-pad stack gap-sm" style={{ padding: '12px 14px' }}>
                        <div>
                            <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--color-primary-dark)' }}>
                                1. Elegí los pedidos (por dirección)
                            </div>
                            <div className="text-xs muted" style={{ marginTop: 2 }}>
                                Tocá una zona arriba y después <strong>+ Sumar →</strong> para armar el viaje. Íconos: <strong>✅</strong> ya entregado · <strong>📲</strong> mandar solo ese por WhatsApp · <strong>⚙️</strong> corregir dirección, chofer u horario.
                            </div>
                        </div>

                        {/* UNA FILA DE BOTONES DE ZONA */}
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {zonasInfo.map((z) => {
                                const activa = zonaActiva === z.key;
                                return (
                                    <button
                                        key={z.key}
                                        type="button"
                                        className={`btn btn-sm ${activa ? 'btn-primary' : 'btn-secondary'}`}
                                        onClick={() => setZonaActiva(z.key)}
                                        style={{ fontWeight: 800, padding: '6px 12px' }}
                                    >
                                        {z.label} ({z.count})
                                    </button>
                                );
                            })}
                            <button
                                type="button"
                                className={`btn btn-sm ${zonaActiva === '__todos__' ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setZonaActiva('__todos__')}
                                style={{ fontWeight: 700, padding: '6px 12px' }}
                            >
                                Todos ({remitos.length})
                            </button>
                        </div>

                        {/* BUSCADOR + 1 FILTRO + SUMAR ZONA + UBICAR SIN PIN */}
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <input
                                type="text"
                                value={busqueda}
                                onChange={(e) => setBusqueda(e.target.value)}
                                placeholder="🔍 Buscar por calle, barrio o cliente…"
                                style={{ flex: 1, minWidth: 200, padding: '7px 10px', fontSize: 13.5 }}
                            />
                            <button
                                type="button"
                                className={`btn btn-sm ${soloSinChofer ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setSoloSinChofer((prev) => !prev)}
                                style={{ fontWeight: 700 }}
                            >
                                🟡 Sin chofer
                            </button>
                            {sinCoordsCount > 0 && (
                                <button
                                    type="button"
                                    className="btn btn-sm"
                                    disabled={ubicandoTodos}
                                    onClick={ubicarSinPinLote}
                                    style={{
                                        background: '#FFFBEB',
                                        color: '#92400E',
                                        border: '1px solid #FCD34D',
                                        fontWeight: 700
                                    }}
                                    title="Busca automáticamente en el mapa las direcciones de los pedidos que todavía no tienen ubicación"
                                >
                                    {ubicandoTodos ? 'Buscando…' : `📍 Ubicar ${sinCoordsCount} faltantes`}
                                </button>
                            )}
                            {pedidosVisibles.length > 0 && (
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={sumarTodaLaZona}
                                    style={{ fontWeight: 700 }}
                                >
                                    + Sumar estos {pedidosVisibles.length}
                                </button>
                            )}
                        </div>
                        {sinCoordsCount > 0 && (
                            <div className="text-xs muted">
                                Hay <strong>{sinCoordsCount}</strong> pedido(s) sin ubicación en el mapa (quedan al final al ordenar). Tocá <strong>📍 Ubicar {sinCoordsCount} faltantes</strong> para buscarlos solos, o corregí la calle en <strong>⚙️</strong>.
                            </div>
                        )}
                    </div>

                    {/* LISTA LIMPIA DE PEDIDOS (DIRECCIÓN PRIMERO, NUNCA RECORTADA) */}
                    {pedidosVisibles.length === 0 ? (
                        <div className="card card-pad muted" style={{ textAlign: 'center', padding: 30 }}>
                            No hay pedidos con esa búsqueda. Probá tocando <strong>Todos</strong> o limpiando el texto.
                        </div>
                    ) : (
                        <div className="stack gap-xs">
                            {pedidosVisibles.map((r) => {
                                const pos = posicionEnViaje.get(Number(r.id));
                                const enViaje = Boolean(pos);
                                const dirCompleta = getDireccionCompleta(r);
                                const geoOk = hasCoords(r);
                                const fechaVal = r.fecha_entrega_programada ? String(r.fecha_entrega_programada).slice(0, 10) : '';
                                const fechaRemito = r.fecha ? String(r.fecha).slice(0, 10) : '';
                                const estadoChip = ESTADOS_CHIP[String(r.estado || '').trim().toLowerCase()] || null;
                                const horarioVal = horariosDraft[r.id] !== undefined ? horariosDraft[r.id] : (r.horario_entrega || '');
                                const editando = editandoId === r.id;

                                return (
                                    <div
                                        key={r.id}
                                        className="card"
                                        style={{
                                            padding: '12px 14px',
                                            borderRadius: 12,
                                            border: enViaje ? '2px solid #16A34A' : '1px solid var(--color-border)',
                                            background: enViaje ? '#F0FDF4' : 'var(--color-surface)'
                                        }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                            {/* DIRECCIÓN PRIMERO Y EN GRANDE */}
                                            <div style={{ flex: 1, minWidth: 230 }}>
                                                <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--color-text)', lineHeight: 1.35 }}>
                                                    📍 {dirCompleta}
                                                    {!geoOk && (
                                                        <span className="badge badge-warning" style={{ fontSize: 10, marginLeft: 6, verticalAlign: 'middle' }}>
                                                            ⚠️ Sin ubicación
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-xs muted" style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', marginTop: 4 }}>
                                                    <strong style={{ color: 'var(--color-text)', fontSize: 12.5 }}>{r.cliente_nombre}</strong>
                                                    <button
                                                        type="button"
                                                        onClick={() => onVerRemito && onVerRemito(r)}
                                                        className="mono"
                                                        style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--color-primary-dark)', fontWeight: 700, fontSize: 12 }}
                                                        title="Ver remito completo"
                                                    >
                                                        {r.numero}
                                                    </button>
                                                    {estadoChip && (
                                                        <span style={{
                                                            background: estadoChip.bg,
                                                            color: estadoChip.color,
                                                            borderRadius: 999,
                                                            padding: '1px 7px',
                                                            fontSize: 10.5,
                                                            fontWeight: 800
                                                        }}>
                                                            {estadoChip.label}
                                                        </span>
                                                    )}
                                                    {fechaRemito && (
                                                        <span title="Fecha del remito" style={{ fontWeight: 600 }}>
                                                            🗓️ {formatearFecha(fechaRemito)}
                                                        </span>
                                                    )}
                                                    <span>📦 {Math.max(1, Number(r.bultos) || 1)} bulto(s)</span>
                                                    <span className="mono">{fmtMoney(r.total)}</span>
                                                    <span className={`badge ${r.repartidor_asignado_id ? 'badge-success' : 'badge-warning'}`} style={{ fontSize: 10.5, padding: '1px 6px' }}>
                                                        {r.repartidor_asignado_id ? `🚚 ${r.repartidor_nombre || 'Asignado'}` : 'Sin chofer'}
                                                    </span>
                                                    {fechaVal && (
                                                        <span style={{ color: '#1D4ED8', fontWeight: 700 }}>
                                                            📅 {formatearFecha(fechaVal)}
                                                        </span>
                                                    )}
                                                    {(r.horario_entrega || r.franja_horaria) && (
                                                        <span style={{ color: '#92400E', fontWeight: 700 }}>
                                                            ⏰ {r.horario_entrega || getFranjaInfo(r.franja_horaria).corto}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* BOTÓN PRINCIPAL + 3 ÍCONOS DISCRETOS */}
                                            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                                                <button
                                                    type="button"
                                                    className="btn btn-sm"
                                                    onClick={() => toggleParada(r.id)}
                                                    style={{
                                                        background: enViaje ? '#16A34A' : 'var(--color-primary)',
                                                        color: '#FFFFFF',
                                                        border: 'none',
                                                        fontWeight: 800,
                                                        minWidth: 104,
                                                        justifyContent: 'center'
                                                    }}
                                                    title={enViaje ? 'Sacar este pedido del viaje' : 'Sumar este pedido al viaje'}
                                                >
                                                    {enViaje ? `✓ En viaje #${pos}` : '+ Sumar →'}
                                                </button>
                                                {onMarcarEntregado && (
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-sm"
                                                        disabled={guardandoFilaId === r.id}
                                                        onClick={() => marcarEntregadoFila(r)}
                                                        style={{ padding: '5px 8px', background: '#ECFDF5', borderColor: '#A7F3D0', color: '#047857', fontWeight: 800 }}
                                                        title="Marcar como Entregado y sacar de logística"
                                                    >
                                                        ✅
                                                    </button>
                                                )}
                                                {onEnviarConductor && (
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-sm"
                                                        onClick={() => onEnviarConductor(
                                                            [r],
                                                            `${r.numero} · ${r.cliente_nombre}`,
                                                            r.repartidor_asignado_id ? String(r.repartidor_asignado_id) : ''
                                                        )}
                                                        style={{ padding: '5px 8px', background: '#ECFDF5', borderColor: '#A7F3D0', color: '#047857' }}
                                                        title="Mandar este pedido solo al chofer por WhatsApp"
                                                    >
                                                        📲
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    className={`btn btn-sm ${editando ? 'btn-primary' : 'btn-ghost'}`}
                                                    onClick={() => setEditandoId(editando ? null : r.id)}
                                                    style={{ padding: '5px 8px' }}
                                                    title="Cambiar chofer, día, horario o zona"
                                                >
                                                    ⚙️
                                                </button>
                                            </div>
                                        </div>

                                        {/* EDICIÓN RÁPIDA OPCIONAL (OCULTA HASTA TOCAR ⚙️) */}
                                        {editando && (
                                            <div style={{
                                                marginTop: 10,
                                                paddingTop: 10,
                                                borderTop: '1px solid var(--color-border)'
                                            }}>
                                                <div className="text-xs muted" style={{ marginBottom: 8 }}>
                                                    💡 Los cambios de chofer, día, horario o zona se guardan al instante. Si la dirección no tiene pin o está mal escrita, corregila abajo y tocá <strong>📍 Guardar y ubicar</strong>.
                                                </div>
                                                <div style={{
                                                    display: 'flex',
                                                    gap: 6,
                                                    flexWrap: 'wrap',
                                                    alignItems: 'flex-end',
                                                    marginBottom: 10,
                                                    padding: '8px 10px',
                                                    borderRadius: 8,
                                                    background: 'var(--color-surface-sunken)',
                                                    border: '1px solid var(--color-border)'
                                                }}>
                                                    <div className="field" style={{ flex: 1, minWidth: 220 }}>
                                                        <label>Dirección de entrega (corregir y ubicar en mapa)</label>
                                                        <input
                                                            type="text"
                                                            value={direccionesDraft[r.id] !== undefined ? direccionesDraft[r.id] : (r.direccion_entrega || r.cliente_direccion || '')}
                                                            disabled={ubicandoFilaId === r.id}
                                                            placeholder="Ej: Rivadavia 1234, Morón"
                                                            onChange={(e) => setDireccionesDraft((prev) => ({ ...prev, [r.id]: e.target.value }))}
                                                        />
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="btn btn-primary btn-sm"
                                                        disabled={ubicandoFilaId === r.id}
                                                        onClick={() => guardarYUbicarDireccion(r)}
                                                        style={{ fontWeight: 800, whiteSpace: 'nowrap', padding: '7px 12px' }}
                                                    >
                                                        {ubicandoFilaId === r.id ? 'Ubicando…' : '📍 Guardar y ubicar'}
                                                    </button>
                                                </div>
                                                <div style={{
                                                    display: 'grid',
                                                    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                                                    gap: 8
                                                }}>
                                                <div className="field">
                                                    <label>Chofer</label>
                                                    <select
                                                        value={r.repartidor_asignado_id ?? ''}
                                                        disabled={guardandoFilaId === r.id}
                                                        onChange={(e) => actualizarPedido(r, { repartidor_asignado_id: e.target.value === '' ? null : Number(e.target.value) })}
                                                    >
                                                        <option value="">Sin chofer</option>
                                                        {usuariosEquipo.map((u) => (
                                                            <option key={u.id} value={u.id}>{u.nombre}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div className="field">
                                                    <label>Día</label>
                                                    <input
                                                        type="date"
                                                        value={fechaVal}
                                                        disabled={guardandoFilaId === r.id}
                                                        onChange={(e) => actualizarPedido(r, { fecha_entrega_programada: e.target.value || null })}
                                                    />
                                                </div>
                                                <div className="field">
                                                    <label>Horario</label>
                                                    <input
                                                        type="text"
                                                        value={horarioVal}
                                                        disabled={guardandoFilaId === r.id}
                                                        placeholder="Ej: 10:30"
                                                        onChange={(e) => setHorariosDraft((prev) => ({ ...prev, [r.id]: e.target.value }))}
                                                        onBlur={() => {
                                                            if (horariosDraft[r.id] !== undefined && horariosDraft[r.id] !== (r.horario_entrega || '')) {
                                                                actualizarPedido(r, { horario_entrega: horariosDraft[r.id] || null });
                                                            }
                                                        }}
                                                    />
                                                </div>
                                                <div className="field">
                                                    <label>Franja</label>
                                                    <select
                                                        value={r.franja_horaria || ''}
                                                        disabled={guardandoFilaId === r.id}
                                                        onChange={(e) => actualizarPedido(r, { franja_horaria: e.target.value || null })}
                                                    >
                                                        <option value="">Sin franja</option>
                                                        {FRANJAS_HORARIAS.map((f) => (
                                                            <option key={f.value} value={f.value}>{f.corto}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div className="field">
                                                    <label>Zona</label>
                                                    <select
                                                        value={r.zona_entrega || ''}
                                                        disabled={guardandoFilaId === r.id}
                                                        onChange={(e) => actualizarPedido(r, { zona_entrega: e.target.value || null })}
                                                    >
                                                        <option value="">Auto</option>
                                                        {ZONAS_MACRO.map((z) => (
                                                            <option key={z} value={z}>{z}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                {rutasPredeterminadas.length > 0 && (
                                                    <div className="field">
                                                        <label>Ruta fija</label>
                                                        <select
                                                            value={r.ruta_predeterminada_id ?? ''}
                                                            disabled={guardandoFilaId === r.id}
                                                            onChange={(e) => actualizarPedido(r, { ruta_predeterminada_id: e.target.value === '' ? null : Number(e.target.value) })}
                                                        >
                                                            <option value="">Ninguna</option>
                                                            {rutasPredeterminadas.map((rp) => (
                                                                <option key={rp.id} value={rp.id}>{rp.nombre}</option>
                                                            ))}
                                                        </select>
                                                    </div>
                                                )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* COLUMNA DERECHA (FIJA) — 2. EL VIAJE QUE ESTÁS ARMANDO */}
                <div ref={tripPanelRef} className="card card-pad stack gap-sm logistica-trip-panel" style={{ border: '2px solid var(--color-primary)' }}>
                    <div className="spread" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <div>
                            <div style={{ fontWeight: 900, fontSize: 16, color: 'var(--color-primary-dark)' }}>
                                2. Tu Viaje ({paradas.length})
                            </div>
                            <div className="text-xs muted">
                                {paradas.length > 0
                                    ? `${totalBultosViaje} bulto(s)${totalKgViaje > 0 ? ` · ${totalKgViaje} kg` : ''}${totalKmViaje > 0 ? ` · ~${totalKmViaje} km` : ''}`
                                    : 'Listo para sumar paradas'}
                            </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            {choferesConPedidos.length > 0 && (
                                <select
                                    value=""
                                    onChange={(e) => cargarViajeDeChofer(e.target.value)}
                                    style={{ padding: '4px 8px', fontSize: 11.5, maxWidth: 165 }}
                                    title="Cargar los pedidos que ya tiene un chofer"
                                >
                                    <option value="">Cargar de chofer…</option>
                                    {choferesConPedidos.map((c) => (
                                        <option key={c.id} value={c.id}>{c.nombre} ({c.count})</option>
                                    ))}
                                </select>
                            )}
                            {paradas.length > 0 && (
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => { setParadaIds([]); setAutoDistancia(true); }}
                                    style={{ color: 'var(--color-danger)', fontWeight: 700, padding: '4px 8px' }}
                                >
                                    Vaciar
                                </button>
                            )}
                        </div>
                    </div>

                    {/* QUIÉN MANEJA Y CUÁNDO */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <div className="field">
                            <label>¿Quién maneja?</label>
                            <select value={driverViaje} onChange={(e) => setDriverViaje(e.target.value)}>
                                <option value="">Elegir chofer…</option>
                                {usuariosEquipo.map((u) => (
                                    <option key={u.id} value={u.id}>{u.nombre}</option>
                                ))}
                            </select>
                        </div>
                        <div className="field">
                            <div className="spread">
                                <label>📅 Día</label>
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => setFechaViaje(hoy)}
                                    style={{ padding: '0 4px', fontSize: 11, fontWeight: 700, color: 'var(--color-primary-dark)' }}
                                >
                                    Hoy
                                </button>
                            </div>
                            <input type="date" value={fechaViaje} onChange={(e) => setFechaViaje(e.target.value)} />
                        </div>
                    </div>

                    {paradas.length === 0 ? (
                        <div style={{
                            padding: '28px 16px',
                            borderRadius: 10,
                            border: '1.5px dashed var(--color-border-strong)',
                            background: 'var(--color-surface-sunken)',
                            textAlign: 'center',
                            color: 'var(--color-text-muted)',
                            fontSize: 13.5,
                            lineHeight: 1.5
                        }}>
                            <div style={{ fontSize: 30, marginBottom: 6 }}>👈</div>
                            Tocá <strong>+ Sumar →</strong> en los pedidos de la izquierda para armar un viaje.
                        </div>
                    ) : (
                        <>
                            {/* RESUMEN DE CARGA Y COBRO DEL VIAJE */}
                            <div style={{
                                padding: '8px 10px',
                                borderRadius: 9,
                                background: '#F8FAFC',
                                border: '1px solid #E2E8F0',
                                fontSize: 12,
                                lineHeight: 1.4
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, fontWeight: 800, color: '#0F172A' }}>
                                    <span>
                                        💵 A cobrar: <span style={{ color: '#B45309' }}>{fmtMoney(resumenPagoViaje.aCobrarMonto)}</span> ({resumenPagoViaje.aCobrarCount} ped.)
                                    </span>
                                    <span style={{ color: '#047857' }}>
                                        ✅ Ya pagos: {resumenPagoViaje.pagosCount}
                                    </span>
                                </div>
                                <div className="text-xs muted" style={{ marginTop: 2 }}>
                                    Resumen para que el chofer sepa el peso total y cuánto tiene que cobrar en el viaje.
                                </div>
                            </div>

                            {paradas.length > 1 && (
                                <div className="stack gap-xs">
                                    <button
                                        type="button"
                                        className="btn btn-sm"
                                        onClick={() => {
                                            if (autoDistancia) {
                                                setAutoDistancia(false);
                                                mostrarAviso('Modo manual activado: usá ↑/↓ para cambiar el orden.');
                                            } else {
                                                ordenarMasCorto();
                                            }
                                        }}
                                        style={{
                                            justifyContent: 'center',
                                            fontWeight: 800,
                                            background: autoDistancia ? '#ECFDF5' : 'var(--color-surface-sunken)',
                                            color: autoDistancia ? '#047857' : 'var(--color-text)',
                                            border: autoDistancia ? '1px solid #86EFAC' : '1px solid var(--color-border-strong)'
                                        }}
                                        title="Google Maps no reordena solo: este sistema arma los tramos por distancia más corta antes de abrir Maps"
                                    >
                                        {autoDistancia ? '📏 Auto por distancia: SÍ (clic para manual)' : '⚡ Ordenar por distancia'}
                                    </button>
                                    <div className="text-xs muted">
                                        Ordena desde <strong>San Isidro 2135 (Ituzaingó)</strong> por recorrido más corto. Google Maps respeta este orden exacto; si usás ↑/↓ pasás a orden manual.
                                    </div>
                                </div>
                            )}

                            {/* AVISO SIMPLE SI SUPERA 10 PARADAS */}
                            {mapasViaje.length > 1 && (
                                <div style={{
                                    padding: '8px 10px',
                                    borderRadius: 8,
                                    background: '#EFF6FF',
                                    border: '1px solid #BFDBFE',
                                    color: '#1E3A8A',
                                    fontSize: 12
                                }}>
                                    Google Maps acepta hasta <strong>10 paradas por link</strong>, por eso se dividió solo en <strong>{mapasViaje.length} mapas</strong>.
                                </div>
                            )}

                            {/* LISTA DE PARADAS (SIMPLE SI <= 10, CON MAPA 1 / MAPA 2 SI > 10) */}
                            <div className="stack gap-xs" style={{ maxHeight: 330, overflowY: 'auto', paddingRight: 2 }}>
                                {mapasViaje.map((tr) => {
                                    const esMultiple = mapasViaje.length > 1;
                                    const pal = MAPA_COLORS[(tr.tramo - 1) % MAPA_COLORS.length];
                                    return (
                                        <div
                                            key={tr.tramo}
                                            style={esMultiple ? {
                                                border: `1.5px solid ${pal.border}`,
                                                borderRadius: 10,
                                                overflow: 'hidden'
                                            } : undefined}
                                        >
                                            {esMultiple && (
                                                <div style={{
                                                    padding: '6px 10px',
                                                    background: pal.bg,
                                                    borderBottom: `1px solid ${pal.border}55`,
                                                    display: 'flex',
                                                    justifyContent: 'space-between',
                                                    alignItems: 'center',
                                                    gap: 6,
                                                    flexWrap: 'wrap'
                                                }}>
                                                    <span style={{ fontSize: 12, fontWeight: 800, color: pal.text }}>
                                                        🗺️ Mapa {tr.tramo} (paradas {tr.desde} a {tr.hasta}){tr.distanciaKm > 0 ? ` · ~${tr.distanciaKm} km` : ''}
                                                    </span>
                                                    <div style={{ display: 'flex', gap: 4 }}>
                                                        {tr.url && (
                                                            <a
                                                                href={tr.url}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="btn btn-sm"
                                                                style={{ padding: '2px 7px', fontSize: 11, background: '#1A73E8', color: '#FFFFFF', border: 'none', textDecoration: 'none', fontWeight: 700 }}
                                                            >
                                                                Abrir
                                                            </a>
                                                        )}
                                                        {onEnviarConductor && (
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm"
                                                                onClick={() => onEnviarConductor(tr.paradas, `${tituloViaje} · Mapa ${tr.tramo}`, driverViaje, [tr])}
                                                                style={{ padding: '2px 7px', fontSize: 11, background: '#16A34A', color: '#FFFFFF', border: 'none', fontWeight: 700 }}
                                                            >
                                                                📲 Mandar
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            )}

                                            {tr.paradas.map((p, localIdx) => {
                                                const globalIdx = (tr.desde - 1) + localIdx;
                                                const dir = getDireccionCompleta(p);
                                                return (
                                                    <div
                                                        key={p.id}
                                                        style={{
                                                            padding: '8px 10px',
                                                            borderTop: localIdx > 0 ? '1px solid var(--color-border)' : (esMultiple ? 'none' : undefined),
                                                            border: esMultiple ? undefined : '1px solid var(--color-border)',
                                                            borderRadius: esMultiple ? 0 : 8,
                                                            marginBottom: esMultiple ? 0 : 5,
                                                            background: 'var(--color-surface)',
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'space-between',
                                                            gap: 8
                                                        }}
                                                    >
                                                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, flex: 1, minWidth: 0 }}>
                                                            <span
                                                                className="mono"
                                                                style={{
                                                                    width: 22,
                                                                    height: 22,
                                                                    borderRadius: 999,
                                                                    background: esMultiple ? pal.badge : 'var(--color-primary)',
                                                                    color: '#FFFFFF',
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center',
                                                                    justifyContent: 'center',
                                                                    fontSize: 11,
                                                                    fontWeight: 800,
                                                                    flexShrink: 0,
                                                                    marginTop: 1
                                                                }}
                                                            >
                                                                {globalIdx + 1}
                                                            </span>
                                                            <div style={{ minWidth: 0, flex: 1 }}>
                                                                <div style={{ fontSize: 12.5, fontWeight: 700, lineHeight: 1.25 }}>{dir}</div>
                                                                <div className="text-xs muted">
                                                                    {p.cliente_nombre} · 📦 {Math.max(1, Number(p.bultos) || 1)}
                                                                    {p._distKmDesdeAnterior != null ? ` · ~${p._distKmDesdeAnterior} km` : ' · ⚠️ Sin ubicación'}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div style={{ display: 'flex', gap: 2, flexShrink: 0 }}>
                                                            <button
                                                                type="button"
                                                                className="btn btn-ghost btn-sm"
                                                                disabled={globalIdx === 0}
                                                                onClick={() => moverParada(globalIdx, -1)}
                                                                style={{ padding: '2px 5px', fontSize: 12 }}
                                                                title="Subir"
                                                            >
                                                                ↑
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="btn btn-ghost btn-sm"
                                                                disabled={globalIdx === paradas.length - 1}
                                                                onClick={() => moverParada(globalIdx, 1)}
                                                                style={{ padding: '2px 5px', fontSize: 12 }}
                                                                title="Bajar"
                                                            >
                                                                ↓
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="btn btn-ghost btn-sm"
                                                                onClick={() => toggleParada(p.id)}
                                                                style={{ padding: '2px 5px', fontSize: 12, color: 'var(--color-danger)' }}
                                                                title="Quitar"
                                                            >
                                                                ✕
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    );
                                })}
                            </div>

                            {/* 3 BOTONES GRANDES Y OBVIOS */}
                            <div className="stack gap-xs" style={{ paddingTop: 8, borderTop: '1px solid var(--color-border)' }}>
                                {mapasViaje.length === 1 && mapasViaje[0]?.url ? (
                                    <a
                                        href={mapasViaje[0].url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="btn"
                                        style={{ background: '#1A73E8', color: '#FFFFFF', border: 'none', justifyContent: 'center', fontWeight: 800, textDecoration: 'none' }}
                                    >
                                        🗺️ Abrir en Google Maps
                                    </a>
                                ) : mapasViaje.length > 1 ? (
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 6 }}>
                                        {mapasViaje.map((tr) => tr.url && (
                                            <a
                                                key={tr.tramo}
                                                href={tr.url}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="btn btn-sm"
                                                style={{ background: '#1A73E8', color: '#FFFFFF', border: 'none', justifyContent: 'center', fontWeight: 800, textDecoration: 'none' }}
                                            >
                                                🗺️ Mapa {tr.tramo} ({tr.desde}–{tr.hasta})
                                            </a>
                                        ))}
                                    </div>
                                ) : null}
                                <div className="text-xs muted">
                                    Abre el recorrido exacto saliendo desde San Isidro 2135.
                                </div>

                                {onEnviarConductor && (
                                    <>
                                        <button
                                            type="button"
                                            className="btn"
                                            onClick={() => onEnviarConductor(paradas, tituloViaje, driverViaje, mapasViaje)}
                                            style={{ background: '#16A34A', color: '#FFFFFF', border: 'none', justifyContent: 'center', fontWeight: 800 }}
                                        >
                                            📲 Mandar al Chofer (WhatsApp)
                                        </button>
                                        <div className="text-xs muted">
                                            Envía dirección, teléfono, productos, pago y links de Google Maps (todo junto o uno por uno).
                                        </div>
                                    </>
                                )}

                                <label style={{
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: 8,
                                    padding: '7px 9px',
                                    borderRadius: 8,
                                    background: marcarEnCamino ? '#FFF7ED' : 'var(--color-surface-sunken)',
                                    border: marcarEnCamino ? '1px solid #FDBA74' : '1px solid var(--color-border)',
                                    cursor: 'pointer',
                                    marginTop: 2
                                }}>
                                    <input
                                        type="checkbox"
                                        checked={marcarEnCamino}
                                        onChange={(e) => setMarcarEnCamino(e.target.checked)}
                                        style={{ marginTop: 2 }}
                                    />
                                    <span style={{ fontSize: 12, lineHeight: 1.35 }}>
                                        <strong style={{ display: 'block', color: marcarEnCamino ? '#9A3412' : 'var(--color-text)' }}>
                                            🚚 Pasar estas paradas a "En Camino" al guardar
                                        </strong>
                                        <span className="muted">
                                            Tildalo cuando la camioneta ya sale a repartir para actualizar todas las paradas juntas.
                                        </span>
                                    </span>
                                </label>

                                <button
                                    type="button"
                                    className="btn btn-primary"
                                    onClick={guardarViaje}
                                    disabled={guardandoViaje}
                                    style={{ justifyContent: 'center', fontWeight: 800 }}
                                >
                                    {guardandoViaje ? 'Guardando…' : '💾 Guardar viaje'}
                                </button>
                                <div className="text-xs muted">
                                    Guarda este orden (#1, #2, #3…) y asigna el chofer y día para que lo vea igual en <strong>Mi Ruta</strong>.
                                </div>

                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, paddingTop: 4 }}>
                                    {onVerMaterialesGrupo && (
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => onVerMaterialesGrupo(paradas, tituloViaje)}
                                            style={{ fontWeight: 700, fontSize: 12 }}
                                            title="Ver la suma total de kilos y productos de este viaje"
                                        >
                                            📦 Qué cargar (kilos)
                                        </button>
                                    )}
                                    {onAbrirHojaA4 && (
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => onAbrirHojaA4(paradas.map((p) => p.id))}
                                            style={{ fontWeight: 700, fontSize: 12 }}
                                            title="Abrir hoja de ruta lista para imprimir en A4"
                                        >
                                            🖨️ Imprimir hoja A4
                                        </button>
                                    )}
                                </div>
                                <div className="text-xs muted">
                                    <strong>Qué cargar</strong> suma kilos solo de este viaje · <strong>Imprimir hoja A4</strong> genera la planilla en papel.
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {paradas.length > 0 && (
                <div className="logistica-mobile-jump">
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => tripPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                        style={{ borderRadius: 999, padding: '11px 18px', fontWeight: 800, fontSize: 14 }}
                    >
                        🚚 Ver tu viaje ({paradas.length} {paradas.length === 1 ? 'parada' : 'paradas'}) ↓
                    </button>
                </div>
            )}
        </div>
    );
}
