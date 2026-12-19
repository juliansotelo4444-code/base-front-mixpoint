import { useEffect, useState, useMemo } from 'react';
import client from '../api/client';
import Modal from '../components/Modal';
import { IconPlus, IconBuscar } from '../components/Icons';
import { getFechaHoyLocal } from '../utils/fechas';
import { exportToCsv } from '../utils/csvExport';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(n || 0);

function getMesAnteriorPrefix(fechaHoy) {
    const [y, m] = fechaHoy.split('-').map(Number);
    if (m === 1) return `${y - 1}-12`;
    return `${y}-${String(m - 1).padStart(2, '0')}`;
}

export default function Gastos() {
    const [gastos, setGastos] = useState([]);
    const [categorias, setCategorias] = useState([]);
    const [proveedores, setProveedores] = useState([]);
    const [q, setQ] = useState('');
    const [categoriaFiltro, setCategoriaFiltro] = useState('');
    const [periodoFiltro, setPeriodoFiltro] = useState('mes'); // 'mes' | 'mes_anterior' | 'todos'
    const [loading, setLoading] = useState(true);
    const [modalOpen, setModalOpen] = useState(false);
    const [nuevaCategoriaOpen, setNuevaCategoriaOpen] = useState(false);
    const [nuevaCategoriaNombre, setNuevaCategoriaNombre] = useState('');
    const [form, setForm] = useState(() => ({
        categoria_id: '',
        proveedor_id: '',
        fecha: getFechaHoyLocal(),
        descripcion: '',
        monto: '',
        metodo_pago: 'efectivo',
        numero_comprobante: ''
    }));
    const [editando, setEditando] = useState(null);
    const [error, setError] = useState('');
    const [guardando, setGuardando] = useState(false);
    const [guardandoCat, setGuardandoCat] = useState(false);

    async function cargar() {
        setLoading(true);
        const { data } = await client.get('/gastos', { params: { categoria_id: categoriaFiltro || undefined } });
        setGastos(data);
        setLoading(false);
    }
    async function cargarCategorias() {
        const { data } = await client.get('/gastos/categorias');
        setCategorias(data);
    }

    useEffect(() => {
        cargarCategorias();
        client.get('/proveedores', { params: { activo: 1 } }).then(r => setProveedores(r.data));
    }, []);
    useEffect(() => { cargar(); }, [categoriaFiltro]);

    const mesActual = getFechaHoyLocal().slice(0, 7);
    const mesAnterior = getMesAnteriorPrefix(getFechaHoyLocal());

    const gastosPorPeriodo = useMemo(() => {
        if (periodoFiltro === 'todos') return gastos;
        const prefix = periodoFiltro === 'mes_anterior' ? mesAnterior : mesActual;
        return gastos.filter(g => String(g.fecha || '').slice(0, 7) === prefix);
    }, [gastos, periodoFiltro, mesActual, mesAnterior]);

    const desgloseCategorias = useMemo(() => {
        const map = new Map();
        for (const g of gastosPorPeriodo) {
            const key = String(g.categoria_id || 'sin');
            const prev = map.get(key) || {
                id: key,
                nombre: g.categoria_nombre || 'Sin categoría',
                total: 0,
                cantidad: 0
            };
            prev.total += Number(g.monto) || 0;
            prev.cantidad += 1;
            map.set(key, prev);
        }
        return Array.from(map.values()).sort((a, b) => b.total - a.total);
    }, [gastosPorPeriodo]);

    const filtrados = q
        ? gastosPorPeriodo.filter(g => (g.descripcion || '').toLowerCase().includes(q.toLowerCase()) || (g.numero || '').toLowerCase().includes(q.toLowerCase()))
        : gastosPorPeriodo;
    const totalFiltrado = filtrados.reduce((acc, g) => acc + (Number(g.monto) || 0), 0);

    function abrirNuevo() {
        setEditando(null);
        setForm({
            categoria_id: '',
            proveedor_id: '',
            fecha: getFechaHoyLocal(),
            descripcion: '',
            monto: '',
            metodo_pago: 'efectivo',
            numero_comprobante: ''
        });
        setError('');
        setModalOpen(true);
    }

    function abrirEditar(g) {
        setEditando(g);
        setForm({
            categoria_id: String(g.categoria_id || ''),
            proveedor_id: g.proveedor_id ? String(g.proveedor_id) : '',
            fecha: g.fecha ? String(g.fecha).slice(0, 10) : getFechaHoyLocal(),
            descripcion: g.descripcion || '',
            monto: g.monto !== undefined && g.monto !== null ? String(g.monto) : '',
            metodo_pago: g.metodo_pago || 'efectivo',
            numero_comprobante: g.numero_comprobante || ''
        });
        setError('');
        setModalOpen(true);
    }

    async function guardar(e) {
        e.preventDefault();
        if (guardando) return;
        setError('');
        if (!form.categoria_id || !form.descripcion || !form.monto) {
            setError('Completá categoría, descripción y monto.');
            return;
        }
        setGuardando(true);
        try {
            const payload = {
                ...form,
                categoria_id: Number(form.categoria_id),
                proveedor_id: form.proveedor_id ? Number(form.proveedor_id) : null,
                monto: Number(form.monto)
            };
            if (editando) {
                await client.put(`/gastos/${editando.id}`, payload);
            } else {
                await client.post('/gastos', payload);
            }
            setModalOpen(false);
            cargar();
        } catch (err) {
            setError(err.response?.data?.error || 'Error al registrar el gasto.');
        } finally {
            setGuardando(false);
        }
    }

    async function crearCategoria(e) {
        e.preventDefault();
        if (guardandoCat || !nuevaCategoriaNombre.trim()) return;
        setGuardandoCat(true);
        try {
            await client.post('/gastos/categorias', { nombre: nuevaCategoriaNombre.trim() });
            setNuevaCategoriaNombre('');
            setNuevaCategoriaOpen(false);
            cargarCategorias();
        } catch (err) {
            alert(err.response?.data?.error || 'Error al crear la categoría.');
        } finally {
            setGuardandoCat(false);
        }
    }

    async function eliminar(g) {
        if (!confirm(`¿Eliminar el gasto "${g.descripcion}"?`)) return;
        await client.delete(`/gastos/${g.id}`);
        cargar();
    }

    function exportarGastosCsv() {
        exportToCsv(
            'gastos_mixpoint',
            ['Número', 'Fecha', 'Categoría', 'Proveedor', 'Descripción', 'Método de Pago', 'Comprobante', 'Monto'],
            filtrados.map((g) => [
                g.numero || '',
                g.fecha || '',
                g.categoria_nombre || '',
                g.proveedor_nombre || '',
                g.descripcion || '',
                g.metodo_pago || '',
                g.numero_comprobante || '',
                Number(g.monto || 0).toFixed(2).replace('.', ',')
            ])
        );
    }

    return (
        <div className="stack gap-lg">
            <div className="spread page-header" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                    <h1 style={{ fontSize: 26 }}>Gastos generales</h1>
                    <p className="muted text-sm" style={{ marginTop: 4 }}>{filtrados.length} registros · Total: <span className="mono" style={{ fontWeight: 600 }}>{fmtMoney(totalFiltrado)}</span></p>
                </div>
                <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-secondary" onClick={exportarGastosCsv} disabled={filtrados.length === 0}>
                        📥 Exportar CSV
                    </button>
                    <button className="btn btn-secondary" onClick={() => setNuevaCategoriaOpen(true)}>+ Categoría</button>
                    <button className="btn btn-primary" onClick={abrirNuevo}><IconPlus /> Nuevo gasto</button>
                </div>
            </div>

            <div className="spread" style={{ flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <div style={{ display: 'inline-flex', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: 3, gap: 3 }}>
                    {[
                        { key: 'mes', label: '📅 Este mes' },
                        { key: 'mes_anterior', label: '⏪ Mes anterior' },
                        { key: 'todos', label: '📑 Todo' }
                    ].map((p) => (
                        <button
                            key={p.key}
                            type="button"
                            className={`btn btn-sm ${periodoFiltro === p.key ? 'btn-primary' : 'btn-ghost'}`}
                            onClick={() => setPeriodoFiltro(p.key)}
                            style={{ fontWeight: 700 }}
                        >
                            {p.label}
                        </button>
                    ))}
                </div>
                {desgloseCategorias.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, flex: 1, justifyContent: 'flex-end' }}>
                        {desgloseCategorias.map((cat) => {
                            const activa = String(categoriaFiltro) === String(cat.id);
                            return (
                                <button
                                    key={cat.id}
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => setCategoriaFiltro(activa ? '' : (cat.id === 'sin' ? '' : cat.id))}
                                    style={{
                                        background: activa ? 'var(--color-primary)' : 'var(--color-surface)',
                                        color: activa ? '#FFFFFF' : 'var(--color-text)',
                                        border: `1px solid ${activa ? 'var(--color-primary)' : 'var(--color-border-strong)'}`,
                                        fontWeight: 600,
                                        fontSize: 12,
                                        padding: '4px 10px'
                                    }}
                                    title={activa ? 'Quitar filtro de categoría' : `Filtrar por ${cat.nombre}`}
                                >
                                    {cat.nombre}: <span className="mono">{fmtMoney(cat.total)}</span> ({cat.cantidad})
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            <div className="card">
                <div className="spread" style={{ padding: '14px 18px', borderBottom: '1px solid var(--color-border)' }}>
                    <div className="row gap-sm" style={{ maxWidth: 320 }}>
                        <IconBuscar style={{ color: 'var(--color-text-muted)', flexShrink: 0 }} />
                        <input placeholder="Buscar por descripción o número…" value={q} onChange={e => setQ(e.target.value)}
                               style={{ border: 'none', outline: 'none', width: '100%', fontSize: 14, background: 'transparent' }} />
                    </div>
                    <select value={categoriaFiltro} onChange={e => setCategoriaFiltro(e.target.value)} style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--color-border-strong)' }}>
                        <option value="">Todas las categorías</option>
                        {categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                    </select>
                </div>
                <div className="table-wrap">
                    <table className="data-table">
                        <thead><tr><th>Número</th><th>Fecha</th><th>Categoría</th><th>Descripción</th><th>Método</th><th className="text-right">Monto</th><th></th></tr></thead>
                        <tbody>
                            {filtrados.map(g => (
                                <tr key={g.id}>
                                    <td className="mono muted">{g.numero}</td>
                                    <td className="mono">{g.fecha}</td>
                                    <td><span className="badge badge-accent">{g.categoria_nombre}</span></td>
                                    <td>{g.descripcion}{g.proveedor_nombre && <span className="muted text-sm"> · {g.proveedor_nombre}</span>}</td>
                                    <td className="text-sm muted" style={{ textTransform: 'capitalize' }}>{g.metodo_pago}</td>
                                    <td className="text-right mono">{fmtMoney(g.monto)}</td>
                                    <td style={{ whiteSpace: 'nowrap' }}>
                                        <button className="btn btn-ghost btn-sm" onClick={() => abrirEditar(g)} title="Editar gasto">✏️</button>
                                        <button className="btn btn-ghost btn-sm" onClick={() => eliminar(g)} title="Eliminar gasto" style={{ color: 'var(--color-danger)' }}>✕</button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {!loading && filtrados.length === 0 && (
                        <div className="empty-state"><div className="icon">💸</div><p>No hay gastos que coincidan.</p></div>
                    )}
                </div>
            </div>

            {modalOpen && (
                <Modal title={editando ? `Editar gasto #${editando.numero}` : "Nuevo gasto"} onClose={() => setModalOpen(false)} width={520}>
                    <form onSubmit={guardar} className="stack gap-md">
                        {error && <div className="alert-banner error">{error}</div>}
                        <div className="form-grid">
                            <div className="field">
                                <label>Categoría *</label>
                                <select required value={form.categoria_id} onChange={e => setForm({ ...form, categoria_id: e.target.value })}>
                                    <option value="">Seleccionar…</option>
                                    {categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                                </select>
                            </div>
                            <div className="field">
                                <label>Fecha</label>
                                <input type="date" value={form.fecha} onChange={e => setForm({ ...form, fecha: e.target.value })} />
                            </div>
                            <div className="field">
                                <label>Monto *</label>
                                <input required type="number" step="0.01" value={form.monto} onChange={e => setForm({ ...form, monto: e.target.value })} />
                            </div>
                            <div className="field">
                                <label>Método de pago</label>
                                <select value={form.metodo_pago} onChange={e => setForm({ ...form, metodo_pago: e.target.value })}>
                                    <option value="efectivo">Efectivo</option>
                                    <option value="transferencia">Transferencia</option>
                                    <option value="tarjeta">Tarjeta</option>
                                    <option value="cheque">Cheque</option>
                                    <option value="otro">Otro</option>
                                </select>
                            </div>
                            <div className="field">
                                <label>Proveedor (opcional)</label>
                                <select value={form.proveedor_id} onChange={e => setForm({ ...form, proveedor_id: e.target.value })}>
                                    <option value="">Ninguno</option>
                                    {proveedores.map(p => <option key={p.id} value={p.id}>{p.razon_social}</option>)}
                                </select>
                            </div>
                            <div className="field">
                                <label>N° comprobante</label>
                                <input value={form.numero_comprobante} onChange={e => setForm({ ...form, numero_comprobante: e.target.value })} />
                            </div>
                        </div>
                        <div className="field">
                            <label>Descripción *</label>
                            <input required value={form.descripcion} onChange={e => setForm({ ...form, descripcion: e.target.value })} />
                        </div>
                        <div className="row gap-sm" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
                            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancelar</button>
                            <button type="submit" className="btn btn-primary" disabled={guardando}>
                                {guardando ? 'Guardando…' : 'Guardar gasto'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {nuevaCategoriaOpen && (
                <Modal title="Nueva categoría de gasto" onClose={() => setNuevaCategoriaOpen(false)} width={400}>
                    <form onSubmit={crearCategoria} className="stack gap-md">
                        <div className="field">
                            <label>Nombre</label>
                            <input autoFocus value={nuevaCategoriaNombre} onChange={e => setNuevaCategoriaNombre(e.target.value)} />
                        </div>
                        <div className="row gap-sm" style={{ justifyContent: 'flex-end' }}>
                            <button type="button" className="btn btn-secondary" onClick={() => setNuevaCategoriaOpen(false)}>Cancelar</button>
                            <button type="submit" className="btn btn-primary" disabled={guardandoCat}>
                                {guardandoCat ? 'Creando…' : 'Crear'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}
        </div>
    );
}
