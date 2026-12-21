import { useState, useEffect, useMemo } from 'react';
import client from '../api/client';
import { getFechaHoyLocal } from '../utils/fechas';
import {
    ZONAS_MACRO,
    FRANJAS_HORARIAS,
    DEPOSITO_MIXPOINT,
    clasificarMacroZona,
    extraerLocalidadDeDireccion,
    ordenarParadasMixtasDesdeDeposito,
    buildGoogleMapsTramosEnOrden
} from '../utils/geocoding';

const TRAMO_COLORS = [
    { border: '#2563EB', bg: '#EFF6FF', badgeBg: '#1D4ED8', badgeText: '#FFFFFF', title: '#1E3A8A' },
    { border: '#059669', bg: '#ECFDF5', badgeBg: '#047857', badgeText: '#FFFFFF', title: '#065F46' },
    { border: '#7C3AED', bg: '#F5F3FF', badgeBg: '#6D28D9', badgeText: '#FFFFFF', title: '#4C1D95' },
    { border: '#EA580C', bg: '#FFF7ED', badgeBg: '#C2410C', badgeText: '#FFFFFF', title: '#7C2D12' }
];

async function copiarTextoSeguro(texto) {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(texto);
            return true;
        }
    } catch {
        // fallback HTTP / móvil
    }
    try {
        const textarea = document.createElement('textarea');
        textarea.value = texto;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        return Boolean(ok);
    } catch {
        return false;
    }
}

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

export default function ArmadorTramosPanel({
    remitosActivos = [],
    remitosIniciales = null,
    tituloInicial = '',
    usuariosEquipo = [],
    onSaved,
    onEnviarConductor,
    onAbrirHojaA4
}) {
    const [paradas, setParadas] = useState([]);
    const [tituloViaje, setTituloViaje] = useState(tituloInicial || '');
    const [maxPorTramo, setMaxPorTramo] = useState(10);
    const [driverId, setDriverId] = useState('');
    const [fechaProg, setFechaProg] = useState('');
    const [franjaProg, setFranjaProg] = useState('');
    const [distanciaTotalKm, setDistanciaTotalKm] = useState(null);
    const [busquedaDisponibles, setBusquedaDisponibles] = useState('');
    const [filtroZonaDisp, setFiltroZonaDisp] = useState('todas');
    const [mostrarDisponibles, setMostrarDisponibles] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const [aviso, setAviso] = useState('');

    // Precargar cuando se entra desde Organizador ("Armar Tramos de Mapa")
    useEffect(() => {
        if (Array.isArray(remitosIniciales) && remitosIniciales.length > 0) {
            const conOrden = [...remitosIniciales].sort((a, b) => {
                const oa = Number(a.orden_entrega) > 0 ? Number(a.orden_entrega) : 999999;
                const ob = Number(b.orden_entrega) > 0 ? Number(b.orden_entrega) : 999999;
                if (oa !== ob) return oa - ob;
                return Number(a.id) - Number(b.id);
            });
            setParadas(conOrden);
            setTituloViaje(tituloInicial || '');
            setDistanciaTotalKm(null);
            const firstDriver = conOrden.find((r) => r.repartidor_asignado_id)?.repartidor_asignado_id;
            setDriverId(firstDriver ? String(firstDriver) : '');
        }
    }, [remitosIniciales, tituloInicial]);

    const mostrarAviso = (msg) => {
        setAviso(msg);
        setTimeout(() => setAviso(''), 4000);
    };

    const fuentesRapidas = useMemo(() => {
        const zonasMap = new Map();
        const choferMap = new Map();
        let sinChofer = 0;

        for (const r of remitosActivos) {
            const z = clasificarMacroZona(r);
            const arrZ = zonasMap.get(z) || [];
            arrZ.push(r);
            zonasMap.set(z, arrZ);

            if (r.repartidor_asignado_id) {
                const key = String(r.repartidor_asignado_id);
                const prev = choferMap.get(key) || { id: key, nombre: r.repartidor_nombre || `Chofer #${key}`, lista: [] };
                prev.lista.push(r);
                choferMap.set(key, prev);
            } else {
                sinChofer += 1;
            }
        }

        const zonas = ZONAS_MACRO
            .filter((z) => zonasMap.has(z))
            .map((z) => ({ key: `z-${z}`, label: `📍 ${z}`, titulo: z, lista: zonasMap.get(z) }));

        for (const [z, lista] of zonasMap.entries()) {
            if (!ZONAS_MACRO.includes(z)) {
                zonas.push({ key: `z-${z}`, label: `📍 ${z}`, titulo: z, lista });
            }
        }

        const choferes = Array.from(choferMap.values()).map((c) => ({
            key: `c-${c.id}`,
            label: `🚚 ${c.nombre}`,
            titulo: c.nombre,
            driverId: c.id,
            lista: c.lista
        }));

        return { zonas, choferes, sinChofer };
    }, [remitosActivos]);

    const paradasIds = useMemo(() => new Set(paradas.map((p) => Number(p.id))), [paradas]);

    const disponiblesParaAgregar = useMemo(
        () => remitosActivos.filter((r) => !paradasIds.has(Number(r.id))),
        [remitosActivos, paradasIds]
    );

    const tramos = useMemo(
        () => buildGoogleMapsTramosEnOrden(paradas, DEPOSITO_MIXPOINT, maxPorTramo),
        [paradas, maxPorTramo]
    );

    const sinCoordsCount = useMemo(
        () => paradas.filter((p) => !hasCoords(p)).length,
        [paradas]
    );

    const cargarGrupo = (lista, titulo, driverDefault = '') => {
        const ordenados = [...lista].sort((a, b) => {
            const oa = Number(a.orden_entrega) > 0 ? Number(a.orden_entrega) : 999999;
            const ob = Number(b.orden_entrega) > 0 ? Number(b.orden_entrega) : 999999;
            if (oa !== ob) return oa - ob;
            return Number(a.id) - Number(b.id);
        });
        setParadas(ordenados);
        setTituloViaje(titulo);
        setDistanciaTotalKm(null);
        setDriverId(driverDefault || (ordenados.find((r) => r.repartidor_asignado_id)?.repartidor_asignado_id ? String(ordenados.find((r) => r.repartidor_asignado_id).repartidor_asignado_id) : ''));
    };

    const disponiblesFiltrados = useMemo(() => {
        const qNorm = sinAcentos(busquedaDisponibles);
        return disponiblesParaAgregar.filter((r) => {
            if (filtroZonaDisp !== 'todas' && clasificarMacroZona(r) !== filtroZonaDisp) return false;
            if (!qNorm) return true;
            return (
                sinAcentos(r.direccion_entrega).includes(qNorm) ||
                sinAcentos(r.cliente_direccion).includes(qNorm) ||
                sinAcentos(r.cliente_localidad).includes(qNorm) ||
                sinAcentos(r.zona_entrega).includes(qNorm) ||
                sinAcentos(r.cliente_nombre).includes(qNorm) ||
                sinAcentos(r.numero).includes(qNorm) ||
                sinAcentos(r.repartidor_nombre).includes(qNorm)
            );
        });
    }, [disponiblesParaAgregar, busquedaDisponibles, filtroZonaDisp]);

    const listaAbierta = mostrarDisponibles || Boolean(busquedaDisponibles.trim()) || paradas.length === 0;

    const sumarParada = (pedido) => {
        if (!pedido) return;
        setParadas((prev) => {
            if (prev.some((p) => Number(p.id) === Number(pedido.id))) return prev;
            return [...prev, pedido];
        });
        setDistanciaTotalKm(null);
    };

    const handleAutoOrdenar = () => {
        if (paradas.length <= 1) return;
        const { ordenados, distanciaKm, sinCoordsCount: sinC } = ordenarParadasMixtasDesdeDeposito(paradas, DEPOSITO_MIXPOINT);
        setParadas(ordenados);
        setDistanciaTotalKm(distanciaKm);
        mostrarAviso(
            sinC > 0
                ? `⚡ Ordenado desde Depósito (~${distanciaKm} km). ${sinC} pedido(s) sin pin GPS quedaron al final.`
                : `⚡ Ordenado por ruta más corta desde Depósito (~${distanciaKm} km estimados).`
        );
    };

    const moverParada = (idx, dir) => {
        const target = idx + dir;
        if (target < 0 || target >= paradas.length) return;
        setParadas((prev) => {
            const copy = [...prev];
            const [item] = copy.splice(idx, 1);
            copy.splice(target, 0, item);
            return copy;
        });
        setDistanciaTotalKm(null);
    };

    const quitarParada = (id) => {
        setParadas((prev) => prev.filter((p) => Number(p.id) !== Number(id)));
        setDistanciaTotalKm(null);
    };

    const handleGuardarOrden = async () => {
        if (paradas.length === 0 || guardando) return;
        setGuardando(true);
        try {
            const payload = {
                orden: paradas.map((p, idx) => ({ id: Number(p.id), orden_entrega: idx + 1 }))
            };
            if (driverId !== '') {
                payload.repartidor_asignado_id = driverId === '__none__' ? null : Number(driverId);
            }
            if (fechaProg) payload.fecha_entrega_programada = fechaProg;
            if (franjaProg) payload.franja_horaria = franjaProg;

            await client.post('/remitos/ordenar-tramo', payload);
            mostrarAviso(`✅ Orden guardado para ${paradas.length} parada(s). Ya está actualizado en Mi Ruta.`);
            if (onSaved) onSaved();
        } catch (err) {
            mostrarAviso(`⚠️ ${err.response?.data?.error || 'No se pudo guardar el orden.'}`);
        } finally {
            setGuardando(false);
        }
    };

    const handleCopiarLink = async (url, tramoNum) => {
        const ok = await copiarTextoSeguro(url);
        mostrarAviso(ok ? `📋 Link del Tramo ${tramoNum} copiado.` : '⚠️ No se pudo copiar el link.');
    };

    const hoy = getFechaHoyLocal();

    return (
        <div className="stack gap-md">
            {/* GUÍA BREVE EN 1 LÍNEA */}
            <div style={{
                padding: '10px 14px',
                borderRadius: 10,
                background: '#EFF6FF',
                border: '1px solid #BFDBFE',
                color: '#1E3A8A',
                fontSize: 13,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap'
            }}>
                <span>
                    💡 <strong>¿Cómo funcionan los tramos?</strong> Google Maps acepta hasta <strong>10 paradas por link</strong>. Elegí los pedidos del viaje, ordenalos y abrí o mandá cada tramo al conductor.
                </span>
                {tituloViaje && (
                    <span className="badge" style={{ background: '#DBEAFE', color: '#1E40AF', fontWeight: 700 }}>
                        Viaje actual: {tituloViaje} ({paradas.length})
                    </span>
                )}
            </div>

            {aviso && (
                <div className="alert-banner" style={{ background: '#ECFDF5', color: '#065F46', border: '1px solid #A7F3D0', fontWeight: 700 }}>
                    {aviso}
                </div>
            )}

            {/* PASO 1: ELEGIR PEDIDOS DEL VIAJE */}
            <div className="card card-pad stack gap-sm">
                <div className="spread" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ fontWeight: 800, fontSize: 14.5, color: 'var(--color-primary-dark)' }}>
                        1️⃣ Elegí los pedidos del viaje
                    </div>
                    {paradas.length > 0 && (
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => { setParadas([]); setTituloViaje(''); setDistanciaTotalKm(null); }}
                            style={{ color: 'var(--color-danger)', fontWeight: 700 }}
                        >
                            🗑️ Limpiar lista ({paradas.length})
                        </button>
                    )}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    {fuentesRapidas.zonas.map((z) => (
                        <button
                            key={z.key}
                            type="button"
                            className={`btn btn-sm ${tituloViaje === z.titulo ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => cargarGrupo(z.lista, z.titulo)}
                            style={{ fontWeight: 700 }}
                        >
                            {z.label} ({z.lista.length})
                        </button>
                    ))}
                    {fuentesRapidas.choferes.map((c) => (
                        <button
                            key={c.key}
                            type="button"
                            className={`btn btn-sm ${tituloViaje === c.titulo ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => cargarGrupo(c.lista, c.titulo, c.driverId)}
                            style={{ fontWeight: 700 }}
                        >
                            {c.label} ({c.lista.length})
                        </button>
                    ))}
                    {fuentesRapidas.sinChofer > 0 && (
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => cargarGrupo(
                                remitosActivos.filter((r) => !r.repartidor_asignado_id),
                                'Sin chofer'
                            )}
                            style={{ fontWeight: 700, borderColor: '#F59E0B', color: '#92400E', background: '#FFFBEB' }}
                        >
                            🟡 Sin chofer ({fuentesRapidas.sinChofer})
                        </button>
                    )}
                </div>

                {disponiblesParaAgregar.length > 0 && (
                    <div style={{ paddingTop: 8, borderTop: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                            <input
                                type="text"
                                value={busquedaDisponibles}
                                onChange={(e) => {
                                    setBusquedaDisponibles(e.target.value);
                                    if (!mostrarDisponibles) setMostrarDisponibles(true);
                                }}
                                placeholder="🔍 Buscar por dirección, localidad, cliente o remito para sumar…"
                                style={{ flex: 1, minWidth: 240, padding: '6px 10px', fontSize: 13 }}
                            />
                            <select
                                value={filtroZonaDisp}
                                onChange={(e) => {
                                    setFiltroZonaDisp(e.target.value);
                                    if (!mostrarDisponibles) setMostrarDisponibles(true);
                                }}
                                style={{ padding: '6px 10px', fontSize: 12.5, fontWeight: 600 }}
                            >
                                <option value="todas">Todas las zonas</option>
                                {ZONAS_MACRO.map((z) => (
                                    <option key={z} value={z}>{z}</option>
                                ))}
                            </select>
                            {(busquedaDisponibles || filtroZonaDisp !== 'todas') && (
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => { setBusquedaDisponibles(''); setFiltroZonaDisp('todas'); }}
                                    style={{ color: 'var(--color-danger)', fontWeight: 700 }}
                                >
                                    ✕ Limpiar
                                </button>
                            )}
                            <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setMostrarDisponibles((prev) => !prev)}
                                style={{ fontWeight: 700 }}
                            >
                                {listaAbierta ? `▴ Ocultar disponibles (${disponiblesFiltrados.length})` : `▾ Ver disponibles (${disponiblesFiltrados.length})`}
                            </button>
                        </div>

                        {listaAbierta && (
                            <div style={{
                                maxHeight: 270,
                                overflowY: 'auto',
                                border: '1px solid var(--color-border)',
                                borderRadius: 10,
                                background: 'var(--color-surface)'
                            }}>
                                {disponiblesFiltrados.length === 0 ? (
                                    <div className="muted text-sm" style={{ padding: 16, textAlign: 'center' }}>
                                        No hay pedidos disponibles que coincidan con esa búsqueda.
                                    </div>
                                ) : (
                                    disponiblesFiltrados.map((r, i) => {
                                        const dirDisp = r.direccion_entrega || r.cliente_direccion || 'Sin dirección';
                                        const locDisp = extraerLocalidadDeDireccion(dirDisp, r.cliente_localidad);
                                        const zonaDisp = clasificarMacroZona(r);
                                        const geoDisp = hasCoords(r);
                                        return (
                                            <div
                                                key={r.id}
                                                style={{
                                                    padding: '9px 12px',
                                                    borderTop: i > 0 ? '1px solid var(--color-border)' : 'none',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    gap: 10,
                                                    flexWrap: 'wrap'
                                                }}
                                            >
                                                <div style={{ minWidth: 220, flex: 1 }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                                        <span className="mono text-xs" style={{ fontWeight: 800, color: 'var(--color-primary-dark)' }}>{r.numero}</span>
                                                        <strong style={{ fontSize: 13 }}>{r.cliente_nombre}</strong>
                                                        <span className="badge badge-neutral" style={{ fontSize: 10.5 }}>📍 {zonaDisp}</span>
                                                        <span className="text-xs muted">📦 {Math.max(1, Number(r.bultos) || 1)} bulto(s)</span>
                                                        <span className={`badge ${r.repartidor_asignado_id ? 'badge-success' : 'badge-warning'}`} style={{ fontSize: 10.5 }}>
                                                            {r.repartidor_asignado_id ? `🚚 ${r.repartidor_nombre || 'Asignado'}` : '🟡 Sin chofer'}
                                                        </span>
                                                    </div>
                                                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--color-text)', marginTop: 3, lineHeight: 1.35 }}>
                                                        📍 {dirDisp}{locDisp ? ` · ${locDisp}` : ''}
                                                        {!geoDisp && (
                                                            <span className="badge badge-warning" style={{ fontSize: 10, marginLeft: 6 }}>
                                                                ⚠️ Sin pin GPS
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    className="btn btn-primary btn-sm"
                                                    onClick={() => sumarParada(r)}
                                                    style={{ fontWeight: 700, flexShrink: 0 }}
                                                >
                                                    + Sumar
                                                </button>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* PASO 2: ORDENAR PARADAS Y ARMAR TRAMOS */}
            {paradas.length === 0 ? (
                <div className="card card-pad" style={{ textAlign: 'center', padding: '42px 20px' }}>
                    <div style={{ fontSize: 38, marginBottom: 8 }}>🗺️</div>
                    <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 4 }}>Todavía no elegiste pedidos para armar el recorrido</div>
                    <div className="muted text-sm">
                        Tocá cualquier botón de zona o chofer arriba (ej: <strong>📍 Zona Oeste</strong>) para cargar sus pedidos y dividirlos automáticamente en Tramos de Google Maps.
                    </div>
                </div>
            ) : (
                <>
                    <div className="card card-pad stack gap-sm">
                        <div className="spread" style={{ flexWrap: 'wrap', gap: 10 }}>
                            <div style={{ fontWeight: 800, fontSize: 14.5, color: 'var(--color-primary-dark)' }}>
                                2️⃣ Ordená las paradas y asigná el viaje ({paradas.length} parada{paradas.length === 1 ? '' : 's'} → {tramos.length} tramo{tramos.length === 1 ? '' : 's'})
                                {distanciaTotalKm !== null && (
                                    <span className="badge badge-success mono" style={{ marginLeft: 8 }}>
                                        ~{distanciaTotalKm} km estimados
                                    </span>
                                )}
                                {sinCoordsCount > 0 && (
                                    <span className="badge badge-warning" style={{ marginLeft: 8 }}>
                                        ⚠️ {sinCoordsCount} sin pin GPS
                                    </span>
                                )}
                            </div>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                                <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={handleAutoOrdenar}
                                    disabled={paradas.length <= 1}
                                    style={{ fontWeight: 700 }}
                                >
                                    ⚡ Auto-ordenar más corto
                                </button>
                                <label className="row gap-xs text-xs" style={{ fontWeight: 700 }}>
                                    <span>Máx. por tramo:</span>
                                    <select
                                        value={maxPorTramo}
                                        onChange={(e) => setMaxPorTramo(Number(e.target.value))}
                                        style={{ padding: '4px 8px', fontSize: 12 }}
                                    >
                                        <option value={10}>10 paradas</option>
                                        <option value={8}>8 paradas</option>
                                        <option value={6}>6 paradas</option>
                                    </select>
                                </label>
                            </div>
                        </div>

                        <div style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                            gap: 8,
                            paddingTop: 8,
                            borderTop: '1px solid var(--color-border)',
                            alignItems: 'end'
                        }}>
                            <div className="field">
                                <label>Conductor del viaje</label>
                                <select value={driverId} onChange={(e) => setDriverId(e.target.value)}>
                                    <option value="">No cambiar chofer</option>
                                    <option value="__none__">Dejar sin asignar</option>
                                    {usuariosEquipo.map((u) => (
                                        <option key={u.id} value={u.id}>{u.nombre}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="field">
                                <label>Día de entrega</label>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    <input
                                        type="date"
                                        value={fechaProg}
                                        onChange={(e) => setFechaProg(e.target.value)}
                                        style={{ flex: 1, minWidth: 0 }}
                                    />
                                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFechaProg(hoy)}>
                                        Hoy
                                    </button>
                                </div>
                            </div>
                            <div className="field">
                                <label>Franja horaria</label>
                                <select value={franjaProg} onChange={(e) => setFranjaProg(e.target.value)}>
                                    <option value="">No cambiar franja</option>
                                    {FRANJAS_HORARIAS.map((f) => (
                                        <option key={f.value} value={f.value}>{f.label}</option>
                                    ))}
                                </select>
                            </div>
                            <button
                                type="button"
                                className="btn btn-primary"
                                onClick={handleGuardarOrden}
                                disabled={guardando}
                                style={{ fontWeight: 800, height: 38, justifyContent: 'center' }}
                            >
                                {guardando ? 'Guardando…' : '💾 Guardar orden y chofer'}
                            </button>
                        </div>
                    </div>

                    {/* TARJETAS VISUALES POR TRAMO */}
                    <div className="stack gap-md">
                        {tramos.map((tr) => {
                            const palette = TRAMO_COLORS[(tr.tramo - 1) % TRAMO_COLORS.length];
                            return (
                                <div
                                    key={tr.tramo}
                                    className="card"
                                    style={{
                                        border: `2px solid ${palette.border}`,
                                        borderRadius: 12,
                                        overflow: 'hidden'
                                    }}
                                >
                                    <div style={{
                                        padding: '12px 16px',
                                        background: palette.bg,
                                        borderBottom: `1px solid ${palette.border}55`,
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        flexWrap: 'wrap',
                                        gap: 10
                                    }}>
                                        <div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                                <span style={{
                                                    background: palette.badgeBg,
                                                    color: palette.badgeText,
                                                    padding: '3px 10px',
                                                    borderRadius: 999,
                                                    fontSize: 12,
                                                    fontWeight: 800
                                                }}>
                                                    🧭 TRAMO {tr.tramo}
                                                </span>
                                                <strong style={{ color: palette.title, fontSize: 14.5 }}>
                                                    Paradas {tr.desde} a {tr.hasta}
                                                </strong>
                                                <span className="text-xs muted" style={{ fontWeight: 700 }}>
                                                    · {tr.totalBultos} bulto(s){tr.totalKg > 0 ? ` · ${tr.totalKg} kg` : ''}
                                                </span>
                                            </div>
                                            <div className="text-xs" style={{ color: palette.title, opacity: 0.85, marginTop: 3 }}>
                                                Sale desde: <strong>{tr.origenLabel}</strong>
                                            </div>
                                        </div>

                                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                            {tr.url && (
                                                <>
                                                    <a
                                                        href={tr.url}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="btn btn-sm"
                                                        style={{ background: '#1A73E8', color: '#FFFFFF', border: 'none', textDecoration: 'none', fontWeight: 700 }}
                                                    >
                                                        🗺️ Abrir Tramo {tr.tramo} en Maps
                                                    </a>
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-sm"
                                                        onClick={() => handleCopiarLink(tr.url, tr.tramo)}
                                                        style={{ fontWeight: 700 }}
                                                    >
                                                        📋 Copiar link
                                                    </button>
                                                </>
                                            )}
                                            {onEnviarConductor && (
                                                <button
                                                    type="button"
                                                    className="btn btn-sm"
                                                    onClick={() => onEnviarConductor(
                                                        tr.paradas,
                                                        `${tituloViaje ? `${tituloViaje} · ` : ''}Tramo ${tr.tramo}`,
                                                        driverId && driverId !== '__none__' ? driverId : '',
                                                        [tr]
                                                    )}
                                                    style={{ background: '#16A34A', color: '#FFFFFF', border: 'none', fontWeight: 700 }}
                                                >
                                                    📲 Enviar Tramo {tr.tramo} al Conductor
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                                        {tr.paradas.map((p, localIdx) => {
                                            const globalIdx = (tr.desde - 1) + localIdx;
                                            const dir = p.direccion_entrega || p.cliente_direccion || 'Sin dirección';
                                            const loc = extraerLocalidadDeDireccion(dir, p.cliente_localidad);
                                            const geoOk = hasCoords(p);
                                            return (
                                                <div
                                                    key={p.id}
                                                    style={{
                                                        padding: '10px 14px',
                                                        borderTop: localIdx > 0 ? '1px solid var(--color-border)' : 'none',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'space-between',
                                                        gap: 10,
                                                        flexWrap: 'wrap',
                                                        background: 'var(--color-surface)'
                                                    }}
                                                >
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 230 }}>
                                                        <span className="mono" style={{
                                                            width: 28,
                                                            height: 28,
                                                            borderRadius: 8,
                                                            background: palette.bg,
                                                            color: palette.title,
                                                            border: `1px solid ${palette.border}`,
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            justifyContent: 'center',
                                                            fontWeight: 800,
                                                            fontSize: 12.5,
                                                            flexShrink: 0
                                                        }}>
                                                            {globalIdx + 1}
                                                        </span>
                                                        <div style={{ minWidth: 0, flex: 1 }}>
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                                                <span className="mono text-xs" style={{ fontWeight: 800, color: 'var(--color-primary-dark)' }}>{p.numero}</span>
                                                                <strong style={{ fontSize: 13.5 }}>{p.cliente_nombre}</strong>
                                                                <span className="text-xs muted">📦 {Math.max(1, Number(p.bultos) || 1)} bulto(s)</span>
                                                                {p._distKmDesdeAnterior != null && (
                                                                    <span className="badge badge-neutral mono" style={{ fontSize: 10.5 }}>
                                                                        ~{p._distKmDesdeAnterior} km
                                                                    </span>
                                                                )}
                                                                {!geoOk && (
                                                                    <span className="badge badge-warning" style={{ fontSize: 10.5 }}>
                                                                        ⚠️ Sin pin GPS
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="text-xs muted" style={{ marginTop: 2, lineHeight: 1.35 }}>
                                                                📍 {dir}{loc ? ` · ${loc}` : ''}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexShrink: 0 }}>
                                                        <button
                                                            type="button"
                                                            className="btn btn-secondary btn-sm"
                                                            disabled={globalIdx === 0}
                                                            onClick={() => moverParada(globalIdx, -1)}
                                                            title="Subir parada"
                                                            style={{ padding: '4px 8px' }}
                                                        >
                                                            ↑
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="btn btn-secondary btn-sm"
                                                            disabled={globalIdx === paradas.length - 1}
                                                            onClick={() => moverParada(globalIdx, 1)}
                                                            title="Bajar parada"
                                                            style={{ padding: '4px 8px' }}
                                                        >
                                                            ↓
                                                        </button>
                                                        {onEnviarConductor && (
                                                            <button
                                                                type="button"
                                                                className="btn btn-secondary btn-sm"
                                                                onClick={() => onEnviarConductor(
                                                                    [p],
                                                                    `${p.numero} · ${p.cliente_nombre}`,
                                                                    driverId && driverId !== '__none__' ? driverId : (p.repartidor_asignado_id ? String(p.repartidor_asignado_id) : ''),
                                                                    null
                                                                )}
                                                                title="Enviar detalle de ESTE pedido al conductor"
                                                                style={{ padding: '4px 8px', color: '#047857', borderColor: '#A7F3D0', background: '#ECFDF5', fontWeight: 700 }}
                                                            >
                                                                📲
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            className="btn btn-ghost btn-sm"
                                                            onClick={() => quitarParada(p.id)}
                                                            title="Quitar de este viaje"
                                                            style={{ padding: '4px 8px', color: 'var(--color-danger)' }}
                                                        >
                                                            ✕
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* PASO 3: ACCIONES GLOBALES DEL VIAJE */}
                    <div className="card card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                        <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--color-primary-dark)' }}>
                            3️⃣ Acciones finales del viaje ({paradas.length} pedidos en {tramos.length} tramo{tramos.length === 1 ? '' : 's'})
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {onEnviarConductor && (
                                <button
                                    type="button"
                                    className="btn"
                                    onClick={() => onEnviarConductor(
                                        paradas,
                                        tituloViaje || 'Viaje completo',
                                        driverId && driverId !== '__none__' ? driverId : '',
                                        tramos
                                    )}
                                    style={{ background: '#16A34A', color: '#FFFFFF', border: 'none', fontWeight: 800 }}
                                >
                                    📲 Enviar viaje completo al Conductor
                                </button>
                            )}
                            {onAbrirHojaA4 && (
                                <button
                                    type="button"
                                    className="btn btn-secondary"
                                    onClick={() => onAbrirHojaA4(paradas.map((p) => p.id))}
                                    style={{ fontWeight: 700 }}
                                >
                                    🖨️ Imprimir Hoja de Ruta A4
                                </button>
                            )}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
