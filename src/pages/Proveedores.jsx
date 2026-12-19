import { useEffect, useState, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import client from '../api/client';
import Modal from '../components/Modal';
import CuentaCorrienteModal from '../components/CuentaCorrienteModal';
import { IconPlus, IconBuscar, IconEditar, IconBaja } from '../components/Icons';
import { exportToCsv } from '../utils/csvExport';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(n || 0);

function buildWaProveedorUrl(p) {
    let tel = String(p.telefono || '').replace(/\D/g, '');
    if (tel.startsWith('0')) tel = tel.slice(1);
    if (tel.startsWith('15')) tel = '11' + tel.slice(2);
    if (!tel.startsWith('54') && tel.length >= 10) tel = '549' + tel;
    const msg = `Hola *${p.razon_social}*, te escribimos desde *Mix Point Distribuidora*.`;
    return tel.length >= 10 ? `https://wa.me/${tel}?text=${encodeURIComponent(msg)}` : '';
}

const emptyForm = { razon_social: '', cuit: '', condicion_iva: 'Responsable Inscripto', direccion: '', localidad: '', telefono: '', email: '', observaciones: '' };

export default function Proveedores() {
    const [searchParams] = useSearchParams();
    const urlQ = searchParams.get('q') || '';
    const [proveedores, setProveedores] = useState([]);
    const [q, setQ] = useState(urlQ);
    const [tabVista, setTabVista] = useState('todos'); // 'todos' | 'deudores'
    const [loading, setLoading] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [modalOpen, setModalOpen] = useState(false);
    const [proveedorCtaCte, setProveedorCtaCte] = useState(null);
    const [editando, setEditando] = useState(null);
    const [form, setForm] = useState(emptyForm);
    const [error, setError] = useState('');
    const reqSeqRef = useRef(0);

    async function cargar() {
        const seq = ++reqSeqRef.current;
        setLoading(true);
        try {
            const { data } = await client.get('/proveedores', { params: { q: q || undefined, activo: 1 } });
            if (seq !== reqSeqRef.current) return;
            setProveedores(data || []);
        } catch (err) {
            if (seq === reqSeqRef.current) console.error('Error cargando proveedores:', err);
        } finally {
            if (seq === reqSeqRef.current) setLoading(false);
        }
    }

    useEffect(() => {
        if (urlQ) setQ((prev) => (prev === urlQ ? prev : urlQ));
    }, [urlQ]);

    useEffect(() => {
        const t = setTimeout(cargar, 300);
        return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [q]);

    const proveedoresConDeuda = useMemo(
        () => proveedores
            .filter((p) => Number(p.saldo_cuenta) > 0)
            .sort((a, b) => Number(b.saldo_cuenta) - Number(a.saldo_cuenta)),
        [proveedores]
    );

    const totalAdeudado = useMemo(
        () => proveedoresConDeuda.reduce((acc, p) => acc + (Number(p.saldo_cuenta) || 0), 0),
        [proveedoresConDeuda]
    );

    const listaMostrar = tabVista === 'deudores' ? proveedoresConDeuda : proveedores;

    function exportarProveedoresCsv() {
        exportToCsv(
            'proveedores_mixpoint',
            ['Razón Social', 'CUIT', 'Condición IVA', 'Localidad', 'Dirección', 'Teléfono', 'Email', 'Saldo Adeudado'],
            listaMostrar.map((p) => [
                p.razon_social || '',
                p.cuit || '',
                p.condicion_iva || '',
                p.localidad || '',
                p.direccion || '',
                p.telefono || '',
                p.email || '',
                Number(p.saldo_cuenta || 0).toFixed(2).replace('.', ',')
            ])
        );
    }

    function abrirNuevo() { setEditando(null); setForm(emptyForm); setError(''); setModalOpen(true); }
    function abrirEditar(p) { setEditando(p); setForm({ ...emptyForm, ...p }); setError(''); setModalOpen(true); }

    async function guardar(e) {
        e.preventDefault();
        if (guardando) return;
        setError('');
        setGuardando(true);
        try {
            if (editando) await client.put(`/proveedores/${editando.id}`, form);
            else await client.post('/proveedores', form);
            setModalOpen(false);
            cargar();
        } catch (err) {
            setError(err.response?.data?.error || 'Error al guardar el proveedor.');
        } finally {
            setGuardando(false);
        }
    }

    async function darDeBaja(p) {
        if (!confirm(`¿Dar de baja a "${p.razon_social}"?`)) return;
        await client.delete(`/proveedores/${p.id}`);
        cargar();
    }

    return (
        <div className="stack gap-lg">
            <div className="spread page-header" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                    <h1 style={{ fontSize: 26 }}>Proveedores</h1>
                    <p className="muted text-sm" style={{ marginTop: 4 }}>
                        {proveedores.length} proveedores activos · Total adeudado:{' '}
                        <strong style={{ color: totalAdeudado > 0 ? '#B91C1C' : '#047857' }}>{fmtMoney(totalAdeudado)}</strong>
                    </p>
                </div>
                <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={exportarProveedoresCsv}
                        disabled={listaMostrar.length === 0}
                    >
                        📥 Exportar CSV
                    </button>
                    <button className="btn btn-primary" onClick={abrirNuevo}><IconPlus /> Nuevo proveedor</button>
                </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                    type="button"
                    className={`btn btn-sm ${tabVista === 'todos' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setTabVista('todos')}
                    style={{ fontWeight: 700 }}
                >
                    📦 Todos ({proveedores.length})
                </button>
                <button
                    type="button"
                    className={`btn btn-sm ${tabVista === 'deudores' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setTabVista('deudores')}
                    style={{ fontWeight: 700 }}
                >
                    💸 Cuentas a Pagar ({proveedoresConDeuda.length})
                </button>
            </div>

            <div className="card">
                <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div className="row gap-sm" style={{ maxWidth: 340, flex: 1 }}>
                        <IconBuscar style={{ color: 'var(--color-text-muted)', flexShrink: 0 }} />
                        <input placeholder="Buscar por razón social, CUIT o email…" value={q} onChange={e => setQ(e.target.value)}
                               style={{ border: 'none', outline: 'none', width: '100%', fontSize: 14, background: 'transparent' }} />
                    </div>
                    {tabVista === 'deudores' && (
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#B91C1C' }}>
                            Total a pagar: <span className="mono">{fmtMoney(totalAdeudado)}</span>
                        </div>
                    )}
                </div>
                <div className="table-wrap">
                    <table className="data-table">
                        <thead>
                            <tr><th>Razón social</th><th>CUIT</th><th>Localidad</th><th>Teléfono</th><th className="text-right">Saldo (les debemos)</th><th></th></tr>
                        </thead>
                        <tbody>
                            {listaMostrar.map(p => {
                                const waUrl = buildWaProveedorUrl(p);
                                return (
                                    <tr key={p.id}>
                                        <td style={{ fontWeight: 600 }}>{p.razon_social}</td>
                                        <td className="mono muted">{p.cuit || '—'}</td>
                                        <td>{p.localidad || '—'}</td>
                                        <td className="mono">{p.telefono || '—'}</td>
                                        <td
                                            className={`text-right mono ${Number(p.saldo_cuenta) > 0 ? 'text-danger' : 'muted'}`}
                                            style={{ cursor: 'pointer', fontWeight: Number(p.saldo_cuenta) > 0 ? 700 : 400 }}
                                            onClick={() => setProveedorCtaCte(p)}
                                            title="Click para ver cuenta corriente"
                                        >
                                            {fmtMoney(p.saldo_cuenta)}
                                        </td>
                                        <td>
                                            <div className="row gap-xs" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                                                {waUrl && (
                                                    <a
                                                        href={waUrl}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="btn btn-sm"
                                                        style={{ background: '#ECFDF5', color: '#047857', border: '1px solid #A7F3D0', fontWeight: 700, textDecoration: 'none' }}
                                                        title="Contactar proveedor por WhatsApp"
                                                    >
                                                        💬 WA
                                                    </a>
                                                )}
                                                <button className="btn btn-secondary btn-sm" onClick={() => setProveedorCtaCte(p)} title="Ver cuenta corriente y registrar pagos">
                                                    💳 Cta. Cte.
                                                </button>
                                                <button className="btn btn-ghost btn-sm" onClick={() => abrirEditar(p)}><IconEditar /></button>
                                                <button className="btn btn-ghost btn-sm" onClick={() => darDeBaja(p)}><IconBaja /></button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    {!loading && listaMostrar.length === 0 && (
                        <div className="empty-state">
                            <div className="icon">📦</div>
                            <p>{tabVista === 'deudores' ? 'No hay saldos pendientes con proveedores.' : 'No hay proveedores que coincidan con la búsqueda.'}</p>
                        </div>
                    )}
                </div>
            </div>

            {modalOpen && (
                <Modal title={editando ? 'Editar proveedor' : 'Nuevo proveedor'} onClose={() => setModalOpen(false)} width={620}>
                    <form onSubmit={guardar} className="stack gap-md">
                        {error && <div className="alert-banner error">{error}</div>}
                        <div className="field">
                            <label>Razón social *</label>
                            <input required value={form.razon_social} onChange={e => setForm({ ...form, razon_social: e.target.value })} />
                        </div>
                        <div className="form-grid">
                            <div className="field">
                                <label>CUIT</label>
                                <input value={form.cuit || ''} onChange={e => setForm({ ...form, cuit: e.target.value })} />
                            </div>
                            <div className="field">
                                <label>Condición IVA</label>
                                <select value={form.condicion_iva} onChange={e => setForm({ ...form, condicion_iva: e.target.value })}>
                                    <option>Responsable Inscripto</option>
                                    <option>Monotributista</option>
                                    <option>Exento</option>
                                </select>
                            </div>
                            <div className="field">
                                <label>Dirección</label>
                                <input value={form.direccion || ''} onChange={e => setForm({ ...form, direccion: e.target.value })} />
                            </div>
                            <div className="field">
                                <label>Localidad</label>
                                <input value={form.localidad || ''} onChange={e => setForm({ ...form, localidad: e.target.value })} />
                            </div>
                            <div className="field">
                                <label>Teléfono</label>
                                <input value={form.telefono || ''} onChange={e => setForm({ ...form, telefono: e.target.value })} />
                            </div>
                            <div className="field">
                                <label>Email</label>
                                <input type="email" value={form.email || ''} onChange={e => setForm({ ...form, email: e.target.value })} />
                            </div>
                        </div>
                        <div className="field">
                            <label>Observaciones</label>
                            <textarea rows={2} value={form.observaciones || ''} onChange={e => setForm({ ...form, observaciones: e.target.value })} />
                        </div>
                        <div className="row gap-sm" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
                            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)} disabled={guardando}>Cancelar</button>
                            <button type="submit" className="btn btn-primary" disabled={guardando}>
                                {guardando ? 'Guardando…' : 'Guardar proveedor'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {proveedorCtaCte && (
                <CuentaCorrienteModal
                    entidadTipo="proveedor"
                    entidad={proveedorCtaCte}
                    onClose={() => setProveedorCtaCte(null)}
                    onActualizar={cargar}
                />
            )}
        </div>
    );
}
