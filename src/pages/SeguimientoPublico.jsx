import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { formatearFecha } from '../utils/fechas';

const API_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:4000/api`;
const fmtMoney = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(Number(n) || 0);

const PASOS = [
    { key: 'pendiente', label: 'Pedido Recibido', icon: '📝' },
    { key: 'en_preparacion', label: 'Armando en Depósito', icon: '📦' },
    { key: 'en_camino', label: 'En Camino', icon: '🚚' },
    { key: 'entregado', label: 'Entregado', icon: '✅' }
];

function getPasoIndex(estado) {
    if (estado === 'entregado' || estado === 'facturado') return 3;
    if (estado === 'en_camino') return 2;
    if (estado === 'en_preparacion' || estado === 'esperando_pago') return 1;
    return 0;
}

export default function SeguimientoPublico() {
    const { token } = useParams();
    const [pedido, setPedido] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [aliasCopiado, setAliasCopiado] = useState(false);

    useEffect(() => {
        let activo = true;
        async function cargar() {
            setLoading(true);
            setError('');
            try {
                const { data } = await axios.get(`${API_URL}/public/tracking/${encodeURIComponent(token)}`);
                if (activo) setPedido(data);
            } catch (err) {
                if (activo) {
                    setError(err.response?.data?.error || 'No se pudo cargar el seguimiento del pedido.');
                }
            } finally {
                if (activo) setLoading(false);
            }
        }
        if (token) cargar();
        return () => { activo = false; };
    }, [token]);

    const copiarAlias = () => {
        if (!pedido?.alias_transferencia) return;
        navigator.clipboard?.writeText(pedido.alias_transferencia);
        setAliasCopiado(true);
        setTimeout(() => setAliasCopiado(false), 2500);
    };

    if (loading) {
        return (
            <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F7F4EA', padding: 20 }}>
                <div style={{ textAlign: 'center', color: '#1A382B', fontWeight: 700 }}>
                    Cargando seguimiento de tu pedido…
                </div>
            </div>
        );
    }

    if (error || !pedido) {
        return (
            <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F7F4EA', padding: 20 }}>
                <div className="card card-pad" style={{ maxWidth: 420, width: '100%', textAlign: 'center', background: '#FFFFFF' }}>
                    <div style={{ fontSize: 42, marginBottom: 8 }}>📦</div>
                    <h2 style={{ margin: '0 0 8px 0', color: '#1A382B' }}>Seguimiento no disponible</h2>
                    <p className="muted text-sm">{error || 'El enlace no corresponde a ningún pedido activo.'}</p>
                </div>
            </div>
        );
    }

    const cancelado = ['cancelado', 'anulado'].includes(pedido.estado);
    const pasoActual = getPasoIndex(pedido.estado);
    const waText = encodeURIComponent(`Hola Mix Point! Consulto por mi pedido #${pedido.numero}.`);
    const waLink = `https://wa.me/549${String(pedido.whatsapp_oficial || '1167873243').replace(/\D/g, '')}?text=${waText}`;

    return (
        <div style={{ minHeight: '100vh', background: '#F7F4EA', padding: '20px 14px 40px' }}>
            <div style={{ maxWidth: 560, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* MARCA */}
                <div style={{
                    background: '#1A382B',
                    color: '#FFFFFF',
                    borderRadius: 14,
                    padding: '16px 20px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12
                }}>
                    <div>
                        <div style={{ fontWeight: 900, fontSize: 18, letterSpacing: '0.04em' }}>MIX POINT</div>
                        <div style={{ fontSize: 11.5, color: '#D1FAE5' }}>Seguimiento de Entrega en Vivo</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                        <div className="mono" style={{ fontWeight: 900, fontSize: 17, color: '#FACC15' }}>{pedido.numero}</div>
                        <div style={{ fontSize: 11, color: '#E2E8F0' }}>{formatearFecha(pedido.fecha)}</div>
                    </div>
                </div>

                {/* ESTADO ACTUAL (STEPPER) */}
                <div className="card card-pad" style={{ background: '#FFFFFF', borderRadius: 14 }}>
                    {cancelado ? (
                        <div style={{ padding: 12, borderRadius: 10, background: '#FEF2F2', color: '#B91C1C', fontWeight: 800, textAlign: 'center' }}>
                            🔴 Este pedido se encuentra {pedido.estado.toUpperCase()}.
                        </div>
                    ) : (
                        <>
                            <div style={{ fontSize: 13, fontWeight: 800, color: '#1A382B', marginBottom: 14 }}>
                                Estado de tu pedido
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                                {PASOS.map((paso, idx) => {
                                    const hecho = idx <= pasoActual;
                                    const esActual = idx === pasoActual;
                                    return (
                                        <div key={paso.key} style={{ textAlign: 'center' }}>
                                            <div style={{
                                                width: 40,
                                                height: 40,
                                                margin: '0 auto 6px',
                                                borderRadius: '50%',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                fontSize: 18,
                                                background: hecho ? '#1A382B' : '#E2E8F0',
                                                color: hecho ? '#FFFFFF' : '#64748B',
                                                boxShadow: esActual ? '0 0 0 4px rgba(26, 56, 43, 0.2)' : 'none'
                                            }}>
                                                {paso.icon}
                                            </div>
                                            <div style={{
                                                fontSize: 11,
                                                fontWeight: esActual ? 800 : 600,
                                                color: hecho ? '#1A382B' : '#94A3B8',
                                                lineHeight: 1.2
                                            }}>
                                                {paso.label}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}

                    {pedido.recibido_por && (
                        <div style={{ marginTop: 14, padding: '8px 12px', borderRadius: 8, background: '#ECFDF5', color: '#065F46', fontSize: 12.5, fontWeight: 700 }}>
                            ✓ Entregado · Recibió: {pedido.recibido_por}
                        </div>
                    )}
                </div>

                {/* DATOS DE ENTREGA Y BULTOS */}
                <div className="card card-pad" style={{ background: '#FFFFFF', borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontSize: 15, fontWeight: 800, color: '#0F172A' }}>{pedido.cliente_nombre}</div>
                    {(pedido.direccion_entrega || pedido.localidad) && (
                        <div style={{ fontSize: 13, color: '#475569' }}>
                            📍 {pedido.direccion_entrega || ''}{pedido.localidad ? ` (${pedido.localidad})` : ''}
                        </div>
                    )}
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 12.5, color: '#334155', marginTop: 2 }}>
                        <span>📦 <strong>{pedido.bultos}</strong> bulto{Number(pedido.bultos) === 1 ? '' : 's'}</span>
                        {pedido.peso_kg > 0 && <span>⚖️ <strong>{pedido.peso_kg} kg</strong></span>}
                        <span>🚚 {pedido.transportista}</span>
                    </div>
                </div>

                {/* DETALLE DE PRODUCTOS */}
                <div className="card card-pad" style={{ background: '#FFFFFF', borderRadius: 14 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: '#1A382B', marginBottom: 8 }}>
                        Detalle del pedido ({pedido.items?.length || 0} productos)
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {(pedido.items || []).map((it, i) => (
                            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, paddingBottom: 5, borderBottom: '1px solid #F1F5F9' }}>
                                <span style={{ color: '#1E293B', fontWeight: 600 }}>{it.producto_nombre}</span>
                                <span className="mono" style={{ fontWeight: 700, color: '#1A382B' }}>
                                    {it.cantidad} {it.unidad_medida}
                                </span>
                            </div>
                        ))}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 8, borderTop: '2px solid #E2E8F0' }}>
                        <span style={{ fontSize: 13, fontWeight: 700, color: '#475569' }}>
                            Total ({pedido.estado_pago === 'pagado' ? '✓ Pagado' : 'Pendiente / Cta. Cte.'})
                        </span>
                        <span className="mono" style={{ fontSize: 19, fontWeight: 900, color: '#1A382B' }}>
                            {fmtMoney(pedido.total)}
                        </span>
                    </div>
                </div>

                {/* PAGO POR TRANSFERENCIA Y CONTACTO */}
                <div className="card card-pad" style={{ background: '#FFFFFF', borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {pedido.estado_pago !== 'pagado' && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, background: '#FFFBEB', border: '1px solid #FDE68A', padding: '10px 12px', borderRadius: 10 }}>
                            <div>
                                <div style={{ fontSize: 11.5, color: '#92400E', fontWeight: 700 }}>Transferencia bancaria</div>
                                <div className="mono" style={{ fontSize: 14, fontWeight: 900, color: '#1E293B' }}>
                                    Alias: {pedido.alias_transferencia}
                                </div>
                            </div>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={copiarAlias}>
                                {aliasCopiado ? '✓ Copiado' : '📋 Copiar alias'}
                            </button>
                        </div>
                    )}

                    <a
                        href={waLink}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-primary"
                        style={{ justifyContent: 'center', textDecoration: 'none', background: '#16A34A', borderColor: '#16A34A', fontWeight: 800 }}
                    >
                        💬 Consultar por WhatsApp ({pedido.whatsapp_oficial})
                    </a>
                </div>
            </div>
        </div>
    );
}
