import React, { useState, useEffect, useMemo } from 'react';
import Modal from './Modal';
import client from '../api/client';
import { useAuth } from '../context/AuthContext';
import { buildGoogleMapsRouteUrl, esPedidoFragil } from '../utils/geocoding';
import { getLocalOrderById, getMeta } from '../db/localDb';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(n || 0);

async function buildLocalHojaDeRuta(remitoIds) {
    const orders = (await Promise.all(remitoIds.map((id) => getLocalOrderById(id)))).filter(Boolean);
    const equipo = (await getMeta('equipo')) || [];
    const pickMap = new Map();

    for (const r of orders) {
        const items = Array.isArray(r.items) ? r.items : [];
        for (const it of items) {
            const key = Number(it.producto_id);
            if (!Number.isFinite(key)) continue;
            const prev = pickMap.get(key) || {
                producto_id: key,
                codigo: it.producto_codigo || it.codigo || '',
                producto_nombre: it.producto_nombre || `Producto #${key}`,
                unidad_medida: it.unidad_medida || 'kg',
                total_cantidad: 0,
                pedidosSet: new Set()
            };
            prev.total_cantidad += Number(it.cantidad) || 0;
            prev.pedidosSet.add(r.id);
            pickMap.set(key, prev);
        }
    }

    const picking = Array.from(pickMap.values()).map((p) => ({
        producto_id: p.producto_id,
        codigo: p.codigo,
        producto_nombre: p.producto_nombre,
        unidad_medida: p.unidad_medida,
        cantidad_pedidos: p.pedidosSet.size,
        total_cantidad: Math.round(p.total_cantidad * 100) / 100
    }));

    const totalKilos = Math.round(orders.reduce((acc, r) => acc + (Number(r.peso_kg) || 0), 0) * 100) / 100;
    const totalImporte = Math.round(orders.reduce((acc, r) => acc + (Number(r.total) || 0), 0) * 100) / 100;

    return {
        data: {
            remitos: orders,
            picking,
            totales: {
                cantidad_remitos: orders.length,
                total_kilos: totalKilos,
                total_importe: totalImporte
            }
        },
        equipo,
        isLocalFallback: true
    };
}

export default function HojaDeRutaModal({ remitoIds, onClose }) {
    const { usuario } = useAuth();
    const [data, setData] = useState(null);
    const [usuariosEquipo, setUsuariosEquipo] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [modoLocal, setModoLocal] = useState(false);
    const [tab, setTab] = useState('ambos'); // 'ambos', 'picking', 'reparto'
    const [filtroDriver, setFiltroDriver] = useState('todos'); // 'todos' | 'mio' | 'sin_asignar' | userId

    useEffect(() => {
        async function cargar() {
            setLoading(true);
            setError('');
            setModoLocal(false);

            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                const local = await buildLocalHojaDeRuta(remitoIds);
                if (local.data.remitos.length > 0) {
                    setData(local.data);
                    setUsuariosEquipo(local.equipo);
                    setModoLocal(true);
                } else {
                    setError('Sin conexión y sin pedidos guardados localmente.');
                }
                setLoading(false);
                return;
            }

            try {
                const [res, resUsers] = await Promise.all([
                    client.post('/remitos/hoja-de-ruta', { remito_ids: remitoIds }),
                    client.get('/usuarios/equipo').catch(() => ({ data: [] }))
                ]);
                setData(res.data);
                setUsuariosEquipo(Array.isArray(resUsers.data) ? resUsers.data : []);
            } catch (err) {
                const local = await buildLocalHojaDeRuta(remitoIds);
                if (local.data.remitos.length > 0) {
                    setData(local.data);
                    setUsuariosEquipo(local.equipo);
                    setModoLocal(true);
                } else {
                    setError(err.response?.data?.error || 'Error al generar la hoja de ruta.');
                }
            } finally {
                setLoading(false);
            }
        }
        if (remitoIds && remitoIds.length) {
            cargar();
        }
    }, [remitoIds]);

    const remitosFiltrados = useMemo(() => {
        const base = data?.remitos || [];
        if (filtroDriver === 'todos') return base;
        if (filtroDriver === 'sin_asignar') return base.filter((r) => !r.repartidor_asignado_id);
        if (filtroDriver === 'mio') return base.filter((r) => Number(r.repartidor_asignado_id) === Number(usuario?.id));
        return base.filter((r) => Number(r.repartidor_asignado_id) === Number(filtroDriver));
    }, [data?.remitos, filtroDriver, usuario?.id]);

    const googleMapsUrl = useMemo(() => buildGoogleMapsRouteUrl(remitosFiltrados), [remitosFiltrados]);

    const totalesFiltrados = useMemo(() => {
        const totalImporte = remitosFiltrados.reduce((acc, r) => acc + Number(r.total || 0), 0);
        const totalKilos = remitosFiltrados.reduce((acc, r) => acc + Number(r.peso_kg || 0), 0);
        return {
            cantidad_remitos: remitosFiltrados.length,
            total_kilos: filtroDriver === 'todos' ? (data?.totales?.total_kilos ?? Math.round(totalKilos * 100) / 100) : Math.round(totalKilos * 100) / 100,
            total_importe: Math.round(totalImporte * 100) / 100
        };
    }, [remitosFiltrados, filtroDriver, data?.totales?.total_kilos]);

    const nombreRepartidorSeleccionado = useMemo(() => {
        if (filtroDriver === 'todos') return '____________________';
        if (filtroDriver === 'sin_asignar') return 'Sin asignar';
        if (filtroDriver === 'mio') return usuario?.nombre || 'Mi Ruta';
        const u = usuariosEquipo.find((x) => String(x.id) === String(filtroDriver));
        return u?.nombre || '____________________';
    }, [filtroDriver, usuario?.nombre, usuariosEquipo]);

    function handlePrint() {
        window.print();
    }

    if (loading) {
        return (
            <Modal title="Generando Hoja de Ruta..." onClose={onClose} width={800}>
                <p className="muted" style={{ padding: 20, textAlign: 'center' }}>Consolidando productos y remitos seleccionados…</p>
            </Modal>
        );
    }

    if (error || !data) {
        return (
            <Modal title="Error" onClose={onClose} width={500}>
                <div className="alert-banner error">{error || 'No se pudieron obtener los datos.'}</div>
            </Modal>
        );
    }

    const { picking } = data;

    return (
        <Modal
            title={`Hoja de Ruta y Picking (${remitosFiltrados.length} remitos)`}
            onClose={onClose}
            width={940}
        >
            <div className="stack gap-md">
                {modoLocal && (
                    <div className="no-print" style={{ background: '#FEF3C7', color: '#92400E', border: '1px solid #FDE68A', borderRadius: 8, padding: '8px 12px', fontSize: 12.5, fontWeight: 700 }}>
                        📡 Vista generada 100% en local desde IndexedDB (sin conexión al servidor).
                    </div>
                )}
                {/* Selector de repartidor + Google Maps (no se imprime) */}
                <div className="spread no-print" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 10, background: '#F8FAFC', border: '1px solid #E2E8F0', padding: '10px 14px', borderRadius: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <label htmlFor="hoja-ruta-driver-filter" style={{ fontSize: 12.5, fontWeight: 800, color: '#1A382B' }}>
                            🚚 Ver ruta de:
                        </label>
                        <select
                            id="hoja-ruta-driver-filter"
                            value={filtroDriver}
                            onChange={(e) => setFiltroDriver(e.target.value)}
                            style={{
                                padding: '6px 10px',
                                fontSize: 13,
                                fontWeight: 700,
                                borderRadius: 6,
                                border: '1.5px solid #CBD5E1',
                                background: '#FFFFFF',
                                color: '#0F172A'
                            }}
                        >
                            <option value="todos">Todos ({data.remitos.length})</option>
                            <option value="mio">Mi Ruta ({usuario?.nombre || 'Yo'})</option>
                            <option value="sin_asignar">🟡 Sin asignar</option>
                            {usuariosEquipo
                                .filter((u) => Number(u.id) !== Number(usuario?.id))
                                .map((u) => (
                                    <option key={u.id} value={String(u.id)}>
                                        {u.nombre} ({u.rol})
                                    </option>
                                ))}
                        </select>
                    </div>

                    {googleMapsUrl && (
                        <a
                            href={googleMapsUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-sm"
                            style={{
                                background: '#1A73E8',
                                color: '#FFFFFF',
                                border: 'none',
                                fontWeight: 700,
                                textDecoration: 'none'
                            }}
                        >
                            🧭 Abrir ruta en Google Maps ({Math.min(10, remitosFiltrados.length)})
                        </a>
                    )}
                </div>

                {/* Barra de acciones en pantalla (no se imprime) */}
                <div className="spread no-print" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 8, background: 'var(--color-surface-sunken)', padding: '10px 16px', borderRadius: 8 }}>
                    <div className="row gap-xs">
                        <button
                            type="button"
                            className={`btn btn-sm ${tab === 'ambos' ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setTab('ambos')}
                        >
                            Ver Todo
                        </button>
                        <button
                            type="button"
                            className={`btn btn-sm ${tab === 'picking' ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setTab('picking')}
                        >
                            📦 Solo Picking Depósito
                        </button>
                        <button
                            type="button"
                            className={`btn btn-sm ${tab === 'reparto' ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setTab('reparto')}
                        >
                            🚚 Solo Hoja de Reparto
                        </button>
                    </div>
                    <button type="button" className="btn btn-primary btn-sm" onClick={handlePrint}>
                        🖨️ Imprimir A4
                    </button>
                </div>

                {/* Resumen de métricas */}
                <div className="dashboard-stats-grid no-print" style={{ gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                    <div className="card card-pad text-center" style={{ padding: 12 }}>
                        <div className="muted text-xs">Total de Pedidos</div>
                        <div style={{ fontSize: 20, fontWeight: 700 }}>{totalesFiltrados.cantidad_remitos}</div>
                    </div>
                    <div className="card card-pad text-center" style={{ padding: 12 }}>
                        <div className="muted text-xs">Kilos Consolidados</div>
                        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-primary)' }}>{totalesFiltrados.total_kilos} kg</div>
                    </div>
                    <div className="card card-pad text-center" style={{ padding: 12 }}>
                        <div className="muted text-xs">Cobranza Prevista</div>
                        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-accent)' }}>{fmtMoney(totalesFiltrados.total_importe)}</div>
                    </div>
                </div>

                {/* CONTENIDO IMPRIMIBLE */}
                <div id="hoja-de-ruta-impresion" className="hoja-ruta-print-area stack gap-lg">
                    {/* 1. SECCIÓN DE PICKING (DEPÓSITO) */}
                    {(tab === 'ambos' || tab === 'picking') && (
                        <div className="card card-pad" style={{ background: '#fff', border: '1px solid #cbd5e1' }}>
                            <div className="spread" style={{ borderBottom: '2px solid #1a382b', paddingBottom: 8, marginBottom: 12 }}>
                                <div>
                                    <h3 style={{ margin: 0, color: '#1a382b', fontSize: 16 }}>
                                        📦 PLANILLA DE PICKING CONSOLIDADO (DEPÓSITO)
                                    </h3>
                                    <span className="muted text-xs">Mix Point Distribuidora Mayorista · Fecha: {new Date().toLocaleDateString('es-AR')}</span>
                                </div>
                                <div style={{ textAlign: 'right', fontSize: 12, fontWeight: 600 }}>
                                    Total a Cargar: <span style={{ color: '#1a382b' }}>{totalesFiltrados.total_kilos} kg</span> ({picking.length} productos)
                                </div>
                            </div>

                            <div className="table-wrap">
                                <table className="data-table" style={{ fontSize: 12 }}>
                                    <thead>
                                        <tr style={{ background: '#f8fafc' }}>
                                            <th style={{ width: 40 }}>OK</th>
                                            <th>Código</th>
                                            <th>Producto</th>
                                            <th className="text-center">En Pedidos</th>
                                            <th className="text-right">Cantidad Total a Subir</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {picking.map(p => (
                                            <tr key={p.producto_id}>
                                                <td style={{ textAlign: 'center' }}>
                                                    <input type="checkbox" style={{ width: 16, height: 16, cursor: 'pointer' }} />
                                                </td>
                                                <td className="mono muted">{p.codigo || '—'}</td>
                                                <td style={{ fontWeight: 600 }}>{p.producto_nombre}</td>
                                                <td className="text-center mono">{p.cantidad_pedidos}</td>
                                                <td className="text-right mono" style={{ fontWeight: 700, fontSize: 13, color: '#1a382b' }}>
                                                    {p.total_cantidad} {p.unidad_medida}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* 2. SECCIÓN HOJA DE REPARTO (CHOFER / LOGÍSTICA) */}
                    {(tab === 'ambos' || tab === 'reparto') && (
                        <div className="card card-pad" style={{ background: '#fff', border: '1px solid #cbd5e1' }}>
                            <div className="spread" style={{ borderBottom: '2px solid #1a382b', paddingBottom: 8, marginBottom: 12 }}>
                                <div>
                                    <h3 style={{ margin: 0, color: '#1a382b', fontSize: 16 }}>
                                        🚚 HOJA DE RUTA DE REPARTO
                                    </h3>
                                    <span className="muted text-xs">{totalesFiltrados.cantidad_remitos} entregas programadas · Repartidor: <strong>{nombreRepartidorSeleccionado}</strong></span>
                                </div>
                                <div style={{ textAlign: 'right', fontSize: 12, fontWeight: 600 }}>
                                    Cobranza de Entregas: <span style={{ color: '#c88a35' }}>{fmtMoney(totalesFiltrados.total_importe)}</span>
                                </div>
                            </div>

                            <div className="table-wrap">
                                <table className="data-table" style={{ fontSize: 11.5 }}>
                                    <thead>
                                        <tr style={{ background: '#f8fafc' }}>
                                            <th style={{ width: 30 }}>#</th>
                                            <th>Remito</th>
                                            <th>Cliente & Teléfono</th>
                                            <th>Dirección / Localidad</th>
                                            <th>Resumen de Mercadería</th>
                                            <th className="text-right">Cobrar ($)</th>
                                            <th style={{ width: 100 }}>Firma / Estado</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {remitosFiltrados.map((r, idx) => (
                                            <tr key={r.id}>
                                                <td className="mono muted text-center">{idx + 1}</td>
                                                <td className="mono" style={{ fontWeight: 700 }}>
                                                    {r.numero}
                                                    {esPedidoFragil(r) && <div style={{ color: '#B91C1C', fontSize: 10, fontWeight: 800 }}>⚠️ FRÁGIL</div>}
                                                    {r.repartidor_nombre && <div style={{ color: '#2563EB', fontSize: 10 }}>{r.repartidor_nombre}</div>}
                                                </td>
                                                <td>
                                                    <div style={{ fontWeight: 600 }}>{r.cliente_nombre}</div>
                                                    {r.cliente_telefono && <div className="muted text-xs mono">📞 {r.cliente_telefono}</div>}
                                                </td>
                                                <td>
                                                    <div>{r.direccion_entrega || r.cliente_direccion_base || 'Retiro en depósito'}</div>
                                                    {r.cliente_localidad && <span className="muted text-xs">({r.cliente_localidad})</span>}
                                                </td>
                                                <td>
                                                    <div style={{ maxWidth: 240, fontSize: 11, lineHeight: 1.35 }}>
                                                        {r.items?.map((it, itemIdx) => {
                                                            const cantNum = Number(it.cantidad);
                                                            const destacar = Number.isFinite(cantNum) && cantNum > 0 && Math.abs(cantNum - 1) > 1e-9;
                                                            return (
                                                                <span key={it.id || `${r.id}-${it.producto_id}-${itemIdx}`}>
                                                                    {itemIdx > 0 && ', '}
                                                                    <span
                                                                        style={destacar ? {
                                                                            background: '#FEF08A',
                                                                            border: '1.5px solid #0F172A',
                                                                            color: '#0F172A',
                                                                            fontWeight: 800,
                                                                            padding: '0 4px',
                                                                            borderRadius: 3,
                                                                            display: 'inline-block'
                                                                        } : undefined}
                                                                    >
                                                                        {`${it.producto_nombre} x${it.cantidad}${it.unidad_medida}`}
                                                                    </span>
                                                                </span>
                                                            );
                                                        })}
                                                    </div>
                                                </td>
                                                <td className="text-right mono" style={{ fontWeight: 700, fontSize: 12.5, color: '#15803d' }}>
                                                    {fmtMoney(r.total)}
                                                </td>
                                                <td style={{ borderBottom: '1px dashed #cbd5e1' }}>
                                                    <div style={{ height: 26 }}></div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </Modal>
    );
}
