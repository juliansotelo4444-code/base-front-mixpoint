import { useEffect, useState, useMemo } from 'react';
import Modal from './Modal';
import client from '../api/client';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(Number(n) || 0);

const URGENCIA_BADGE = {
    critica: { label: '🔴 Crítico', bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA' },
    alta: { label: '🟠 Alta', bg: '#FFEDD5', color: '#C2410C', border: '#FDBA74' },
    media: { label: '🟡 Media', bg: '#FEF3C7', color: '#92400E', border: '#FDE68A' }
};

export default function SugeridorComprasModal({ onClose }) {
    const [data, setData] = useState(null);
    const [diasCobertura, setDiasCobertura] = useState(21);
    const [proveedorFiltro, setProveedorFiltro] = useState('todos');
    const [loading, setLoading] = useState(true);
    const [copiado, setCopiado] = useState('');

    useEffect(() => {
        let activo = true;
        async function cargar() {
            setLoading(true);
            try {
                const res = await client.get('/productos/sugerencias-compra', {
                    params: { dias_cobertura: diasCobertura }
                });
                if (activo) setData(res.data);
            } catch (err) {
                console.error('Error cargando sugerencias de compra:', err);
            } finally {
                if (activo) setLoading(false);
            }
        }
        cargar();
        return () => { activo = false; };
    }, [diasCobertura]);

    const sugerencias = useMemo(() => data?.sugerencias || [], [data?.sugerencias]);

    const proveedoresDisponibles = useMemo(() => {
        const set = new Set();
        for (const s of sugerencias) {
            if (s.proveedor_nombre) set.add(s.proveedor_nombre);
        }
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [sugerencias]);

    const filtradas = useMemo(() => {
        if (proveedorFiltro === 'todos') return sugerencias;
        return sugerencias.filter((s) => s.proveedor_nombre === proveedorFiltro);
    }, [sugerencias, proveedorFiltro]);

    const inversionFiltrada = useMemo(
        () => Math.round(filtradas.reduce((acc, s) => acc + (Number(s.inversion_estimada) || 0), 0) * 100) / 100,
        [filtradas]
    );

    const copiarPedidoWhatsApp = async () => {
        if (filtradas.length === 0) return;
        const titulo = proveedorFiltro !== 'todos' ? `Pedido Mix Point para *${proveedorFiltro}*` : 'Lista de Reposición *Mix Point*';
        const lineas = filtradas.map(
            (s) => `• ${s.nombre}: *${s.cantidad_sugerida} ${s.unidad_medida}* (Stock actual: ${s.stock_actual})`
        );
        const texto = `${titulo}\n\n${lineas.join('\n')}\n\n¡Muchas gracias!`;
        await navigator.clipboard?.writeText(texto);
        setCopiado('ok');
        setTimeout(() => setCopiado(''), 3000);
    };

    return (
        <Modal title="🛒 Sugeridor Inteligente de Compras" onClose={onClose} width={920}>
            <div className="stack gap-md">
                {/* CONTROLES Y RESUMEN */}
                <div className="spread" style={{ flexWrap: 'wrap', gap: 10, padding: '10px 14px', background: '#F8FAFC', borderRadius: 10, border: '1px solid #E2E8F0' }}>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                        <label style={{ fontSize: 12.5, fontWeight: 700, color: '#1E293B' }}>
                            Cobertura objetivo:
                            <select
                                value={diasCobertura}
                                onChange={(e) => setDiasCobertura(Number(e.target.value))}
                                style={{ marginLeft: 6, padding: '5px 8px', borderRadius: 6, border: '1px solid #CBD5E1' }}
                            >
                                <option value={14}>14 días</option>
                                <option value={21}>21 días</option>
                                <option value={30}>30 días</option>
                                <option value={45}>45 días</option>
                            </select>
                        </label>

                        <label style={{ fontSize: 12.5, fontWeight: 700, color: '#1E293B' }}>
                            Proveedor:
                            <select
                                value={proveedorFiltro}
                                onChange={(e) => setProveedorFiltro(e.target.value)}
                                style={{ marginLeft: 6, padding: '5px 8px', borderRadius: 6, border: '1px solid #CBD5E1', maxWidth: 220 }}
                            >
                                <option value="todos">Todos ({sugerencias.length})</option>
                                {proveedoresDisponibles.map((p) => (
                                    <option key={p} value={p}>{p}</option>
                                ))}
                            </select>
                        </label>
                    </div>

                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#1A382B' }}>
                            Inversión estimada: <span className="mono">{fmtMoney(inversionFiltrada)}</span>
                        </div>
                        {filtradas.length > 0 && (
                            <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={copiarPedidoWhatsApp}
                                style={{ fontWeight: 700 }}
                            >
                                {copiado ? '✓ Pedido copiado' : '📋 Copiar pedido WhatsApp'}
                            </button>
                        )}
                    </div>
                </div>

                {/* TABLA DE SUGERENCIAS */}
                {loading ? (
                    <div className="muted" style={{ padding: 32, textAlign: 'center' }}>
                        Analizando rotación de stock y ventas de los últimos 30 días…
                    </div>
                ) : filtradas.length === 0 ? (
                    <div className="empty-state" style={{ padding: 36 }}>
                        <div className="icon">✅</div>
                        <p>No hay productos necesitando reposición para {diasCobertura} días de cobertura.</p>
                    </div>
                ) : (
                    <div className="table-wrap" style={{ maxHeight: 440, overflowY: 'auto' }}>
                        <table className="data-table" style={{ fontSize: 12.5 }}>
                            <thead>
                                <tr>
                                    <th>Urgencia</th>
                                    <th>Producto</th>
                                    <th>Proveedor habitual</th>
                                    <th className="text-right">Stock</th>
                                    <th className="text-right">Venta 30d</th>
                                    <th className="text-right">Sugerido</th>
                                    <th className="text-right">Est. ($)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtradas.map((s) => {
                                    const badge = URGENCIA_BADGE[s.urgencia] || URGENCIA_BADGE.media;
                                    return (
                                        <tr key={s.id}>
                                            <td>
                                                <span style={{
                                                    fontSize: 11,
                                                    fontWeight: 800,
                                                    padding: '2px 7px',
                                                    borderRadius: 6,
                                                    background: badge.bg,
                                                    color: badge.color,
                                                    border: `1px solid ${badge.border}`,
                                                    whiteSpace: 'nowrap'
                                                }}>
                                                    {badge.label}
                                                </span>
                                            </td>
                                            <td>
                                                <div style={{ fontWeight: 700 }}>{s.nombre}</div>
                                                <div className="text-xs muted">{s.categoria_nombre} · Mín: {s.stock_minimo} {s.unidad_medida}</div>
                                            </td>
                                            <td>{s.proveedor_nombre}</td>
                                            <td className="text-right mono">{s.stock_actual} {s.unidad_medida}</td>
                                            <td className="text-right mono muted">
                                                {s.vendido_30d} {s.unidad_medida}
                                                {s.dias_cobertura < 999 && (
                                                    <div style={{ fontSize: 10.5 }}>({s.dias_cobertura}d)</div>
                                                )}
                                            </td>
                                            <td className="text-right mono" style={{ fontWeight: 900, color: '#1A382B', fontSize: 13 }}>
                                                +{s.cantidad_sugerida} {s.unidad_medida}
                                            </td>
                                            <td className="text-right mono">{fmtMoney(s.inversion_estimada)}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </Modal>
    );
}
