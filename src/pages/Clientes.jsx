import { useEffect, useState, useMemo, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import client from '../api/client';
import Modal from '../components/Modal';
import CuentaCorrienteModal from '../components/CuentaCorrienteModal';
import { IconPlus, IconBuscar, IconEditar, IconBaja } from '../components/Icons';
import { exportToCsv } from '../utils/csvExport';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(n || 0);

function buildWaCobroUrl(c) {
    let tel = String(c.telefono || '').replace(/\D/g, '');
    if (tel.startsWith('0')) tel = tel.slice(1);
    if (tel.startsWith('15')) tel = '11' + tel.slice(2);
    if (!tel.startsWith('549') && tel.length >= 10) tel = '549' + tel;
    const msg = `Hola *${c.razon_social}*! Te escribimos desde *Mix Point Distribuidora*.\n\nTe recordamos que tu saldo pendiente en cuenta corriente es de *${fmtMoney(c.saldo_cuenta)}*.\nDatos para transferencia: Alias *mixpoint2026*\n\n¡Muchas gracias!`;
    return tel.length >= 10 ? `https://wa.me/${tel}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

function diasDesde(fechaStr) {
    if (!fechaStr) return null;
    const d = new Date(fechaStr);
    if (Number.isNaN(d.getTime())) return null;
    return Math.max(0, Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24)));
}

const LISTA_NOMBRES = {
    kg: 'Minorista (1kg)',
    cincoKg: 'Lista 5kg',
    diezKg: 'Dietéticas (10kg)',
    veinticincoKg: 'Mayorista (25kg)',
    treintaKg: 'Bulto (30kg)',
    general: 'General'
};

const emptyForm = {
    razon_social: '',
    cuit: '',
    condicion_iva: 'Consumidor Final',
    direccion: '',
    localidad: '',
    telefono: '',
    email: '',
    lista_precio: 'kg',
    limite_credito: '',
    plazo_dias: '',
    observaciones: ''
};

export default function Clientes() {
    const [searchParams] = useSearchParams();
    const urlQ = searchParams.get('q') || '';
    const urlTab = searchParams.get('tab') || '';
    const [clientes, setClientes] = useState([]);
    const [q, setQ] = useState(urlQ);
    const [listaFiltro, setListaFiltro] = useState('');
    const [loading, setLoading] = useState(true);
    const [tabVista, setTabVista] = useState(() => (urlTab === 'deudores' ? 'deudores' : 'todos')); // 'todos' | 'deudores' | 'limite'
    const [modalOpen, setModalOpen] = useState(false);
    const [clienteCtaCte, setClienteCtaCte] = useState(null);
    const [editando, setEditando] = useState(null);
    const [form, setForm] = useState(emptyForm);
    const [error, setError] = useState('');
    const [guardando, setGuardando] = useState(false);
    const reqSeqRef = useRef(0);

    async function cargar() {
        const seq = ++reqSeqRef.current;
        setLoading(true);
        try {
            const { data } = await client.get('/clientes', { params: { q: q || undefined, activo: 1 } });
            if (seq !== reqSeqRef.current) return;
            setClientes(data);
        } catch (err) {
            if (seq === reqSeqRef.current) console.error('Error cargando clientes:', err);
        } finally {
            if (seq === reqSeqRef.current) setLoading(false);
        }
    }

    useEffect(() => {
        if (urlQ) setQ(prev => (prev === urlQ ? prev : urlQ));
    }, [urlQ]);

    useEffect(() => {
        if (urlTab === 'deudores') setTabVista('deudores');
        else if (urlTab === 'todos') setTabVista('todos');
    }, [urlTab]);

    useEffect(() => { const t = setTimeout(cargar, 350); return () => clearTimeout(t); }, [q]);

    function abrirNuevo() {
        setEditando(null);
        setForm(emptyForm);
        setError('');
        setModalOpen(true);
    }

    function abrirEditar(cliente) {
        setEditando(cliente);
        setForm({
            ...emptyForm,
            ...cliente,
            lista_precio: cliente.lista_precio || 'kg',
            limite_credito: cliente.limite_credito ? Number(cliente.limite_credito) : '',
            plazo_dias: cliente.plazo_dias ? Number(cliente.plazo_dias) : ''
        });
        setError('');
        setModalOpen(true);
    }

    async function guardar(e) {
        e.preventDefault();
        if (guardando) return;
        setError('');
        setGuardando(true);
        try {
            if (editando) {
                const { data } = await client.put(`/clientes/${editando.id}`, form);
                setClientes(prev => prev.map(c => (Number(c.id) === Number(editando.id) ? { ...c, ...form, ...(data?.id ? data : {}) } : c)));
            } else {
                const { data } = await client.post('/clientes', form);
                if (data?.id) setClientes(prev => [data, ...prev]);
                else await cargar();
            }
            setModalOpen(false);
        } catch (err) {
            setError(err.response?.data?.error || 'Error al guardar el cliente.');
        } finally {
            setGuardando(false);
        }
    }

    async function darDeBaja(cliente) {
        if (!confirm(`¿Dar de baja a "${cliente.razon_social}"? No se elimina, pero deja de aparecer en las listas activas.`)) return;
        await client.delete(`/clientes/${cliente.id}`);
        cargar();
    }

    const clientesConDeuda = useMemo(
        () => clientes
            .filter(c => Number(c.saldo_cuenta) > 0)
            .sort((a, b) => Number(b.saldo_cuenta) - Number(a.saldo_cuenta)),
        [clientes]
    );

    const clientesSuperanLimite = useMemo(
        () => clientes
            .filter(c => Number(c.limite_credito) > 0 && Number(c.saldo_cuenta) > Number(c.limite_credito))
            .sort((a, b) => (Number(b.saldo_cuenta) - Number(b.limite_credito)) - (Number(a.saldo_cuenta) - Number(a.limite_credito))),
        [clientes]
    );

    const totalDeudaCalle = useMemo(
        () => clientesConDeuda.reduce((acc, c) => acc + (Number(c.saldo_cuenta) || 0), 0),
        [clientesConDeuda]
    );

    const baseLista = tabVista === 'deudores'
        ? clientesConDeuda
        : tabVista === 'limite'
            ? clientesSuperanLimite
            : clientes;

    const listaMostrar = useMemo(
        () => (listaFiltro ? baseLista.filter(c => (c.lista_precio || 'kg') === listaFiltro) : baseLista),
        [baseLista, listaFiltro]
    );

    function exportarClientesCsv() {
        exportToCsv(
            'clientes_mixpoint',
            ['Razón Social', 'CUIT', 'Condición IVA', 'Localidad', 'Dirección', 'Teléfono', 'Email', 'Lista de Precio', 'Saldo Cta. Cte.', 'Límite Crédito'],
            listaMostrar.map(c => [
                c.razon_social || '',
                c.cuit || '',
                c.condicion_iva || '',
                c.localidad || '',
                c.direccion || '',
                c.telefono || '',
                c.email || '',
                LISTA_NOMBRES[c.lista_precio] || c.lista_precio || 'General',
                Number(c.saldo_cuenta || 0).toFixed(2).replace('.', ','),
                Number(c.limite_credito || 0).toFixed(2).replace('.', ',')
            ])
        );
    }

    return (
        <div className="stack gap-lg">
            <div className="spread page-header" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                    <h1 style={{ fontSize: 26 }}>Clientes</h1>
                    <p className="muted text-sm" style={{ marginTop: 4 }}>
                        {clientes.length} clientes activos · Deuda total en la calle:{' '}
                        <strong style={{ color: totalDeudaCalle > 0 ? '#B91C1C' : '#047857' }}>{fmtMoney(totalDeudaCalle)}</strong>
                    </p>
                </div>
                <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={exportarClientesCsv}
                        disabled={listaMostrar.length === 0}
                    >
                        📥 Exportar CSV
                    </button>
                    <button className="btn btn-primary" onClick={abrirNuevo}><IconPlus /> Nuevo cliente</button>
                </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                    type="button"
                    className={`btn btn-sm ${tabVista === 'todos' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setTabVista('todos')}
                    style={{ fontWeight: 700 }}
                >
                    📇 Todos los clientes ({clientes.length})
                </button>
                <button
                    type="button"
                    className={`btn btn-sm ${tabVista === 'deudores' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setTabVista('deudores')}
                    style={{ fontWeight: 700 }}
                >
                    💸 Cuentas a Cobrar ({clientesConDeuda.length})
                </button>
                {clientesSuperanLimite.length > 0 && (
                    <button
                        type="button"
                        className={`btn btn-sm ${tabVista === 'limite' ? 'btn-danger' : 'btn-secondary'}`}
                        onClick={() => setTabVista('limite')}
                        style={{ fontWeight: 700, borderColor: '#FCA5A5', color: tabVista === 'limite' ? '#FFFFFF' : '#B91C1C' }}
                    >
                        ⚠️ Superan límite ({clientesSuperanLimite.length})
                    </button>
                )}
            </div>

            <div className="card">
                <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div className="row gap-sm" style={{ flex: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                        <div className="row gap-sm" style={{ maxWidth: 340, flex: 1, minWidth: 200 }}>
                            <IconBuscar style={{ color: 'var(--color-text-muted)', flexShrink: 0 }} />
                            <input
                                placeholder="Buscar por razón social, CUIT o email…"
                                value={q}
                                onChange={e => setQ(e.target.value)}
                                style={{ border: 'none', outline: 'none', width: '100%', fontSize: 14, background: 'transparent' }}
                            />
                        </div>
                        <select
                            value={listaFiltro}
                            onChange={e => setListaFiltro(e.target.value)}
                            style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--color-border-strong)', fontSize: 13 }}
                            title="Filtrar por lista de precio"
                        >
                            <option value="">Todas las listas</option>
                            {Object.entries(LISTA_NOMBRES).map(([key, label]) => (
                                <option key={key} value={key}>{label}</option>
                            ))}
                        </select>
                        {(q || listaFiltro) && (
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => { setQ(''); setListaFiltro(''); }}
                                style={{ color: 'var(--color-danger)', fontWeight: 700 }}
                            >
                                ✕ Limpiar
                            </button>
                        )}
                    </div>
                    {(tabVista === 'deudores' || tabVista === 'limite') && (
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#B91C1C' }}>
                            Total a cobrar: <span className="mono">{fmtMoney(totalDeudaCalle)}</span>
                        </div>
                    )}
                </div>

                <div className="table-wrap">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Razón social</th><th>CUIT</th><th>Localidad</th><th>Lista de precio</th>
                                <th className="text-right">Saldo cta. cte.</th><th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {listaMostrar.map(c => {
                                const dias = diasDesde(c.ultima_actividad_deuda);
                                const vencido = Number(c.plazo_dias) > 0 && dias !== null && dias > Number(c.plazo_dias) && Number(c.saldo_cuenta) > 0;
                                return (
                                <tr key={c.id}>
                                    <td>
                                        <div style={{ fontWeight: 600 }}>{c.razon_social}</div>
                                        {tabVista === 'deudores' && dias !== null && (
                                            <div className="text-xs" style={{ color: vencido ? '#B91C1C' : '#64748B', fontWeight: vencido ? 700 : 400 }}>
                                                {vencido ? `⏰ Vencido (${dias} días · plazo ${c.plazo_dias}d)` : `Últ. movimiento hace ${dias} días`}
                                            </div>
                                        )}
                                    </td>
                                    <td className="mono muted">{c.cuit || '—'}</td>
                                    <td>{c.localidad || '—'}</td>
                                    <td>
                                        <span className="badge badge-primary" style={{ fontSize: 11.5, background: 'rgba(92,107,52,0.12)', color: 'var(--color-primary)' }}>
                                            {LISTA_NOMBRES[c.lista_precio] || c.lista_precio || 'General'}
                                        </span>
                                    </td>
                                    <td>
                                        <div
                                            className={`text-right mono ${Number(c.saldo_cuenta) > 0 ? 'text-danger' : 'muted'}`}
                                            style={{ cursor: 'pointer', fontWeight: Number(c.saldo_cuenta) > 0 ? 700 : 400 }}
                                            onClick={() => setClienteCtaCte(c)}
                                            title="Click para ver cuenta corriente"
                                        >
                                            {fmtMoney(c.saldo_cuenta)}
                                        </div>
                                        {Number(c.limite_credito) > 0 && (
                                            <div className="text-right" style={{ marginTop: 2, fontSize: 11 }}>
                                                {Number(c.saldo_cuenta) > Number(c.limite_credito) ? (
                                                    <span className="badge badge-danger" style={{ padding: '2px 6px', fontSize: 10 }}>
                                                        ⚠️ Supera límite
                                                    </span>
                                                ) : (
                                                    <span className="muted">Máx: {fmtMoney(c.limite_credito)}</span>
                                                )}
                                            </div>
                                        )}
                                    </td>
                                    <td>
                                        <div className="row gap-xs" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                                            <Link
                                                to={`/remitos?nuevo=1&cliente_id=${c.id}`}
                                                className="btn btn-secondary btn-sm"
                                                style={{ textDecoration: 'none', fontWeight: 600 }}
                                                title="Emitir un nuevo remito para este cliente"
                                            >
                                                🧾 Remito
                                            </Link>
                                            {Number(c.saldo_cuenta) > 0 && (
                                                <a
                                                    href={buildWaCobroUrl(c)}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="btn btn-sm"
                                                    style={{ background: '#ECFDF5', color: '#047857', border: '1px solid #A7F3D0', fontWeight: 700, textDecoration: 'none' }}
                                                    title="Enviar recordatorio de saldo por WhatsApp"
                                                >
                                                    💬 Cobrar WA
                                                </a>
                                            )}
                                            <button className="btn btn-secondary btn-sm" onClick={() => setClienteCtaCte(c)} title="Ver cuenta corriente y registrar cobros">
                                                💳 Cta. Cte.
                                            </button>
                                            <button className="btn btn-ghost btn-sm" onClick={() => abrirEditar(c)}><IconEditar /></button>
                                            <button className="btn btn-ghost btn-sm" onClick={() => darDeBaja(c)}><IconBaja /></button>
                                        </div>
                                    </td>
                                </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    {!loading && listaMostrar.length === 0 && (
                        <div className="empty-state">
                            <div className="icon">📇</div>
                            <p>{tabVista === 'deudores' ? 'No hay clientes con saldo pendiente.' : 'No hay clientes que coincidan con la búsqueda.'}</p>
                        </div>
                    )}
                </div>
            </div>

            {modalOpen && (
                <Modal title={editando ? 'Editar cliente' : 'Nuevo cliente'} onClose={() => setModalOpen(false)} width={660}>
                    <form onSubmit={guardar} className="stack gap-md">
                        {error && <div className="alert-banner error">{error}</div>}
                        <div className="field">
                            <label>Razón social *</label>
                            <input required value={form.razon_social} onChange={e => setForm({ ...form, razon_social: e.target.value })} />
                        </div>
                        <div className="form-grid">
                            <div className="field">
                                <label>CUIT</label>
                                <input value={form.cuit || ''} onChange={e => setForm({ ...form, cuit: e.target.value })} placeholder="Ej: 30-71234567-8" />
                            </div>
                            <div className="field">
                                <label>Condición IVA</label>
                                <select value={form.condicion_iva} onChange={e => setForm({ ...form, condicion_iva: e.target.value })}>
                                    <option>Consumidor Final</option>
                                    <option>Responsable Inscripto</option>
                                    <option>Monotributista</option>
                                    <option>Exento</option>
                                </select>
                            </div>
                            <div className="field">
                                <label>Dirección de entrega</label>
                                <input value={form.direccion || ''} onChange={e => setForm({ ...form, direccion: e.target.value })} />
                            </div>
                            <div className="field">
                                <label>Localidad / Zona</label>
                                <input value={form.localidad || ''} onChange={e => setForm({ ...form, localidad: e.target.value })} placeholder="Ej: Belgrano / CABA" />
                            </div>
                            <div className="field">
                                <label>Teléfono (con código de área)</label>
                                <input value={form.telefono || ''} onChange={e => setForm({ ...form, telefono: e.target.value })} placeholder="Ej: 11-4567-8901" />
                            </div>
                            <div className="field">
                                <label>Email</label>
                                <input type="email" value={form.email || ''} onChange={e => setForm({ ...form, email: e.target.value })} />
                            </div>
                        </div>

                        {/* Configuración Comercial Mayorista */}
                        <div style={{ background: 'var(--color-surface-sunken)', padding: 14, borderRadius: 8, border: '1px solid var(--color-border)' }}>
                            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 10, color: 'var(--color-primary)' }}>
                                🏷️ Condiciones Comerciales y Precios
                            </div>
                            <div className="form-grid">
                                <div className="field">
                                    <label>Lista de Precios Predeterminada</label>
                                    <select value={form.lista_precio || 'kg'} onChange={e => setForm({ ...form, lista_precio: e.target.value })}>
                                        <option value="kg">Minorista / Por Kg</option>
                                        <option value="cincoKg">Lista 5 Kg (Medio mayorista)</option>
                                        <option value="diezKg">Lista 10 Kg (Dietéticas y Almacenes)</option>
                                        <option value="veinticincoKg">Lista 25 Kg (Distribución / Bulto)</option>
                                        <option value="treintaKg">Lista 30 Kg (Gran volumen / Fábrica)</option>
                                    </select>
                                </div>
                                <div className="field">
                                    <label>Límite de Crédito ($) <span className="muted text-xs">(0 = sin límite)</span></label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="1000"
                                        placeholder="0 = Sin límite"
                                        value={form.limite_credito}
                                        onChange={e => setForm({ ...form, limite_credito: e.target.value })}
                                    />
                                </div>
                                <div className="field">
                                    <label>Plazo de Pago <span className="muted text-xs">(días)</span></label>
                                    <input
                                        type="number"
                                        min="0"
                                        placeholder="0 = Contado"
                                        value={form.plazo_dias}
                                        onChange={e => setForm({ ...form, plazo_dias: e.target.value })}
                                    />
                                </div>
                            </div>
                        </div>
                        <div className="field">
                            <label>Observaciones</label>
                            <textarea rows={2} value={form.observaciones || ''} onChange={e => setForm({ ...form, observaciones: e.target.value })} />
                        </div>
                        <div className="row gap-sm" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
                            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancelar</button>
                            <button type="submit" className="btn btn-primary" disabled={guardando}>
                                {guardando ? 'Guardando…' : 'Guardar cliente'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {clienteCtaCte && (
                <CuentaCorrienteModal
                    entidadTipo="cliente"
                    entidad={clienteCtaCte}
                    onClose={() => setClienteCtaCte(null)}
                    onActualizar={cargar}
                />
            )}
        </div>
    );
}
