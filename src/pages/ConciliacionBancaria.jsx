import { useState, useEffect } from 'react';
import api from '../services/api';
import { IconBanco, IconCheck, IconClose, IconAlerta } from '../components/Icons';

export default function ConciliacionBancaria() {
    const [movimientos, setMovimientos] = useState([]);
    const [metricas, setMetricas] = useState({
        monto_pendiente: 0,
        cantidad_pendientes: 0,
        monto_pendiente_entradas: 0,
        cantidad_pendientes_entradas: 0,
        monto_pendiente_salidas: 0,
        cantidad_pendientes_salidas: 0,
        monto_conciliado_mes: 0,
        cantidad_conciliados_mes: 0
    });
    const [clientes, setClientes] = useState([]);
    const [estadoFiltro, setEstadoFiltro] = useState('pendiente');
    const [tipoFiltro, setTipoFiltro] = useState('todos');
    const [cuentaFiltro, setCuentaFiltro] = useState('');
    const [cargando, setCargando] = useState(false);
    const [importando, setImportando] = useState(false);
    const [mostrarImportador, setMostrarImportador] = useState(false);

    // Formulario de importación
    const [cuentaOrigen, setCuentaOrigen] = useState('mercadopago');
    const [contenidoTexto, setContenidoTexto] = useState('');
    const [feedback, setFeedback] = useState(null);

    // Mapeo local de selección de cliente por fila
    const [clientesSeleccionados, setClientesSeleccionados] = useState({});

    // Configuración e integración en vivo de Mercado Pago
    const [mpConfig, setMpConfig] = useState({
        configurado: false,
        token_enmascarado: '',
        cuenta_info: null,
        auto_sync: true,
        ultimo_sync: null
    });
    const [esAdminMp, setEsAdminMp] = useState(false);
    const [mostrarConfigMp, setMostrarConfigMp] = useState(false);
    const [mpTokenInput, setMpTokenInput] = useState('');
    const [mpAutoSyncInput, setMpAutoSyncInput] = useState(true);
    const [sincronizandoMp, setSincronizandoMp] = useState(false);
    const [probandoMp, setProbandoMp] = useState(false);
    const [guardandoMp, setGuardandoMp] = useState(false);
    const [webhookCopiado, setWebhookCopiado] = useState(false);

    const apiBaseUrl = (import.meta.env.VITE_API_URL || `http://${typeof window !== 'undefined' ? window.location.hostname : 'localhost'}:4000/api`).replace(/\/$/, '');
    const mpWebhookUrl = `${apiBaseUrl}/mercadopago/webhook`;

    async function cargarConfigMp() {
        try {
            const data = await api.get('/mercadopago/config');
            setMpConfig(data);
            setMpAutoSyncInput(data.auto_sync !== false);
            setEsAdminMp(true);
        } catch (err) {
            if (err.response?.status === 403) {
                setEsAdminMp(false);
            }
        }
    }

    async function cargarDatos() {
        setCargando(true);
        try {
            const params = new URLSearchParams({ estado: estadoFiltro });
            if (cuentaFiltro) params.set('cuenta_origen', cuentaFiltro);
            if (tipoFiltro !== 'todos') params.set('tipo_movimiento', tipoFiltro);

            const [metData, movData] = await Promise.all([
                api.get('/conciliacion/metricas'),
                api.get(`/conciliacion?${params.toString()}`)
            ]);
            setMetricas(metData);
            setMovimientos(movData);
        } catch (err) {
            console.error('Error cargando conciliaciones:', err);
        } finally {
            setCargando(false);
        }
    }

    useEffect(() => {
        cargarConfigMp();
        api.get('/clientes').then(setClientes).catch(err => console.error('Error cargando clientes:', err));
    }, []);

    useEffect(() => {
        cargarDatos();
    }, [estadoFiltro, tipoFiltro, cuentaFiltro]);

    async function handleSincronizarMp() {
        setSincronizandoMp(true);
        setFeedback(null);
        try {
            const res = await api.post('/mercadopago/sincronizar', { dias: 7 });
            setFeedback({
                tipo: 'exito',
                texto: res.importados > 0
                    ? `Mercado Pago sincronizado: ${res.importados} cobro(s) nuevo(s) importado(s) de ${res.total_api} consultados.`
                    : `Mercado Pago al día: se verificaron ${res.total_api} cobros recientes y no hay pendientes nuevos.`
            });
            cargarConfigMp();
            cargarDatos();
        } catch (err) {
            setFeedback({
                tipo: 'error',
                texto: err.response?.data?.error || err.message || 'No se pudo sincronizar Mercado Pago. Verificá tu Access Token.'
            });
        } finally {
            setSincronizandoMp(false);
        }
    }

    async function handleProbarMp() {
        setProbandoMp(true);
        setFeedback(null);
        try {
            const res = await api.post('/mercadopago/probar-conexion', {
                access_token: mpTokenInput.trim() || undefined
            });
            if (res.ok) {
                setFeedback({
                    tipo: 'exito',
                    texto: `✅ Conexión exitosa con Mercado Pago (${res.cuenta?.nickname || res.cuenta?.email || res.cuenta?.id}).`
                });
                cargarConfigMp();
            } else {
                setFeedback({ tipo: 'error', texto: `❌ Error de conexión: ${res.error}` });
            }
        } catch (err) {
            setFeedback({ tipo: 'error', texto: err.response?.data?.error || err.message || 'Error probando conexión.' });
        } finally {
            setProbandoMp(false);
        }
    }

    async function handleGuardarConfigMp(e) {
        e.preventDefault();
        setGuardandoMp(true);
        setFeedback(null);
        try {
            const payload = {
                auto_sync: mpAutoSyncInput
            };
            if (mpTokenInput.trim()) {
                payload.access_token = mpTokenInput.trim();
            }
            const res = await api.post('/mercadopago/config', payload);
            setMpConfig(res.config);
            setMpTokenInput('');
            if (res.prueba && !res.prueba.ok) {
                setFeedback({ tipo: 'error', texto: `Configuración guardada, pero la prueba de token falló: ${res.prueba.error}` });
            } else if (res.prueba?.ok) {
                setFeedback({ tipo: 'exito', texto: `✅ Mercado Pago conectado a ${res.prueba.cuenta?.nickname || res.prueba.cuenta?.email} y configuración guardada.` });
            } else {
                setFeedback({ tipo: 'exito', texto: 'Configuración de Mercado Pago guardada correctamente.' });
            }
        } catch (err) {
            setFeedback({ tipo: 'error', texto: err.response?.data?.error || err.message || 'Error guardando configuración.' });
        } finally {
            setGuardandoMp(false);
        }
    }

    async function handleImportar(e) {
        e.preventDefault();
        if (!contenidoTexto.trim()) return;

        setImportando(true);
        setFeedback(null);
        try {
            const res = await api.post('/conciliacion/importar', {
                contenido: contenidoTexto,
                cuenta_origen: cuentaOrigen
            });
            setFeedback({
                tipo: 'exito',
                texto: `Se importaron y cruzaron ${res.importados} movimientos de un total de ${res.total_procesados}.`
            });
            setContenidoTexto('');
            setMostrarImportador(false);
            cargarDatos();
        } catch (err) {
            setFeedback({ tipo: 'error', texto: err.message || 'Error al procesar extracto.' });
        } finally {
            setImportando(false);
        }
    }

    async function handleConciliarIndividual(id, clienteIdDefault, remitoIdDefault) {
        const clienteFinal = clientesSeleccionados[id] || clienteIdDefault;
        if (!clienteFinal) {
            alert('Por favor seleccioná a qué cliente corresponde este pago.');
            return;
        }

        try {
            await api.post('/conciliacion/conciliar', {
                conciliacion_id: id,
                cliente_id: clienteFinal,
                remito_id: remitoIdDefault
            });
            cargarDatos();
        } catch (err) {
            alert('Error al conciliar: ' + (err.message || ''));
        }
    }

    async function handleConciliarMasivo() {
        if (!window.confirm('¿Deseás conciliar automáticamente todos los movimientos con sugerencia de cliente?')) return;
        try {
            const res = await api.post('/conciliacion/conciliar-masivo');
            alert(`Se conciliaron ${res.conciliados} de ${res.total_procesados} movimientos.`);
            cargarDatos();
        } catch (err) {
            alert('Error en conciliación masiva: ' + (err.message || ''));
        }
    }

    async function handleDescartar(id) {
        const motivo = prompt('Motivo del descarte (opcional):', 'Movimiento no correspondiente a ventas');
        if (motivo === null) return;
        try {
            await api.post('/conciliacion/descartar', { conciliacion_id: id, motivo });
            cargarDatos();
        } catch (err) {
            alert('Error descartando: ' + (err.message || ''));
        }
    }

    const fmtDinero = n => `$ ${Number(n || 0).toLocaleString('es-AR')}`;

    return (
        <div className="page-container">
            <div className="page-header">
                <div>
                    <h1 className="page-title">Conciliación Bancaria y Billeteras</h1>
                    <p className="page-subtitle">
                        Cruce automático de transferencias bancarias y Mercado Pago con remitos y cuentas corrientes.
                    </p>
                </div>
                <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        className="btn"
                        onClick={handleSincronizarMp}
                        disabled={sincronizandoMp}
                        style={{ background: '#009EE3', color: '#FFFFFF', fontWeight: 700, border: 'none' }}
                    >
                        {sincronizandoMp ? '⏳ Sincronizando MP...' : '⚡ Sincronizar Mercado Pago'}
                    </button>
                    {esAdminMp && (
                        <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => setMostrarConfigMp(!mostrarConfigMp)}
                        >
                            ⚙️ {mostrarConfigMp ? 'Cerrar Config MP' : 'Configurar Mercado Pago'}
                        </button>
                    )}
                    <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setMostrarImportador(!mostrarImportador)}
                    >
                        <IconBanco /> {mostrarImportador ? 'Cerrar Importador' : 'Importar Extracto'}
                    </button>
                    {estadoFiltro === 'pendiente' && movimientos.some(m => m.cliente_id && m.tipo_movimiento !== 'salida') && (
                        <button
                            type="button"
                            className="btn btn-primary"
                            onClick={handleConciliarMasivo}
                        >
                            <IconCheck /> Conciliar Sugerencias (1 Clic)
                        </button>
                    )}
                </div>
            </div>

            {/* PANEL DE CONFIGURACIÓN MERCADO PAGO */}
            {mostrarConfigMp && esAdminMp && (
                <div className="card" style={{ padding: 20, marginBottom: 24, background: '#F0F9FF', border: '1.5px solid #7DD3FC' }}>
                    <div className="spread" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                        <div>
                            <h2 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: '#0369A1' }}>
                                💳 Conexión API Mercado Pago (Cobros en Tiempo Real)
                            </h2>
                            <p style={{ fontSize: 12, margin: '3px 0 0', color: '#0C4A6E' }}>
                                Sincroniza transferencias CVU, cobros QR y links para que el reparto valide pagos al instante.
                            </p>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{
                                padding: '4px 10px',
                                borderRadius: 20,
                                fontSize: 11.5,
                                fontWeight: 700,
                                background: mpConfig.configurado ? '#DCFCE7' : '#FEF3C7',
                                color: mpConfig.configurado ? '#166534' : '#92400E',
                                border: `1px solid ${mpConfig.configurado ? '#86EFAC' : '#FDE68A'}`
                            }}>
                                {mpConfig.configurado
                                    ? `✅ Conectado${mpConfig.cuenta_info?.nickname ? `: ${mpConfig.cuenta_info.nickname}` : ''}`
                                    : '⚪ Sin configurar'}
                            </span>
                        </div>
                    </div>

                    <form onSubmit={handleGuardarConfigMp} className="stack gap-md">
                        <div style={{ background: '#FFFFFF', padding: '10px 14px', borderRadius: 8, border: '1px solid #BAE6FD', fontSize: 12, lineHeight: 1.5, color: '#1E293B' }}>
                            <strong>¿Cómo obtener el Access Token en 2 minutos?</strong>
                            <ol style={{ margin: '5px 0 0 18px', padding: 0 }}>
                                <li>Ingresá a <a href="https://www.mercadopago.com.ar/developers/panel/app" target="_blank" rel="noreferrer" style={{ color: '#0284C7', fontWeight: 700 }}>mercadopago.com.ar/developers</a> con la cuenta de Mix Point.</li>
                                <li>Elegí o creá una app (ej. <em>Mix Point Gestión</em>) y entrá a <strong>Credenciales de producción</strong>.</li>
                                <li>Copiá el <strong>Access Token</strong> (empieza con <code>APP_USR-...</code>) y pegalo abajo.</li>
                            </ol>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
                            <div>
                                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4, color: '#0F172A' }}>
                                    Access Token de Producción {mpConfig.configurado && `(Actual: ${mpConfig.token_enmascarado})`}
                                </label>
                                <input
                                    type="password"
                                    className="form-control"
                                    value={mpTokenInput}
                                    onChange={(e) => setMpTokenInput(e.target.value)}
                                    placeholder={mpConfig.configurado ? 'Dejar vacío para conservar el actual' : 'APP_USR-1234567890...'}
                                    style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid #94A3B8', background: '#FFFFFF' }}
                                />
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4, color: '#0F172A' }}>
                                    URL de Webhook (Notificaciones instantáneas)
                                </label>
                                <div className="row gap-xs">
                                    <input
                                        type="text"
                                        readOnly
                                        value={mpWebhookUrl}
                                        style={{ flex: 1, padding: '8px 10px', fontSize: 11.5, borderRadius: 6, border: '1px solid #CBD5E1', background: '#F8FAFC', fontFamily: 'monospace' }}
                                    />
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => {
                                            navigator.clipboard.writeText(mpWebhookUrl);
                                            setWebhookCopiado(true);
                                            setTimeout(() => setWebhookCopiado(false), 2500);
                                        }}
                                    >
                                        {webhookCopiado ? '✓ Copiado' : 'Copiar'}
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="spread" style={{ flexWrap: 'wrap', gap: 12 }}>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: '#0F172A', cursor: 'pointer' }}>
                                <input
                                    type="checkbox"
                                    checked={mpAutoSyncInput}
                                    onChange={(e) => setMpAutoSyncInput(e.target.checked)}
                                />
                                Sincronizar cobros automáticamente cada 3 minutos
                                {mpConfig.ultimo_sync && (
                                    <span className="muted text-xs mono">
                                        (Último sync: {new Date(mpConfig.ultimo_sync).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })})
                                    </span>
                                )}
                            </label>

                            <div className="row gap-sm">
                                <button
                                    type="button"
                                    className="btn btn-secondary"
                                    onClick={handleProbarMp}
                                    disabled={probandoMp}
                                >
                                    {probandoMp ? 'Probando...' : '🔌 Probar Conexión'}
                                </button>
                                <button
                                    type="submit"
                                    className="btn btn-primary"
                                    disabled={guardandoMp}
                                    style={{ background: '#009EE3', borderColor: '#009EE3', fontWeight: 700 }}
                                >
                                    {guardandoMp ? 'Guardando...' : '💾 Guardar Configuración'}
                                </button>
                            </div>
                        </div>
                    </form>
                </div>
            )}

            {/* TARJETAS KPI */}
            <div className="stats-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 20 }}>
                <div className="card stat-card" style={{ padding: 18, borderLeft: '4px solid #059669', background: '#FFFFFF' }}>
                    <div className="stat-label" style={{ fontSize: 12, color: '#047857', textTransform: 'uppercase', fontWeight: 700 }}>⬇️ Entradas Pendientes</div>
                    <div className="stat-value mono" style={{ fontSize: 22, fontWeight: 800, color: '#047857', marginTop: 4 }}>
                        + {fmtDinero(metricas.monto_pendiente_entradas ?? metricas.monto_pendiente)}
                    </div>
                    <div className="stat-sub" style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 2 }}>
                        {metricas.cantidad_pendientes_entradas ?? metricas.cantidad_pendientes} cobro(s) por conciliar
                    </div>
                </div>

                <div className="card stat-card" style={{ padding: 18, borderLeft: '4px solid #DC2626', background: '#FFFFFF' }}>
                    <div className="stat-label" style={{ fontSize: 12, color: '#B91C1C', textTransform: 'uppercase', fontWeight: 700 }}>⬆️ Salidas Detectadas</div>
                    <div className="stat-value mono" style={{ fontSize: 22, fontWeight: 800, color: '#B91C1C', marginTop: 4 }}>
                        - {fmtDinero(metricas.monto_pendiente_salidas)}
                    </div>
                    <div className="stat-sub" style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 2 }}>
                        {metricas.cantidad_pendientes_salidas || 0} transferencia(s)/pago(s) enviados
                    </div>
                </div>

                <div className="card stat-card" style={{ padding: 18, borderLeft: '4px solid #10b981', background: '#FFFFFF' }}>
                    <div className="stat-label" style={{ fontSize: 12, color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Conciliado este Mes</div>
                    <div className="stat-value mono" style={{ fontSize: 22, fontWeight: 800, color: '#047857', marginTop: 4 }}>
                        {fmtDinero(metricas.monto_conciliado_mes)}
                    </div>
                    <div className="stat-sub" style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 2 }}>
                        {metricas.cantidad_conciliados_mes} cobros imputados a saldo
                    </div>
                </div>
            </div>

            {/* MODAL / PANEL DE IMPORTACIÓN DE EXTRACTOS */}
            {mostrarImportador && (
                <div className="card" style={{ padding: 20, marginBottom: 24, background: '#FFFFFF', border: '1px solid var(--color-border)' }}>
                    <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, color: 'var(--color-text)' }}>
                        Importar Extracto Bancario o Mercado Pago
                    </h2>
                    <form onSubmit={handleImportar}>
                        <div className="row gap-md" style={{ marginBottom: 12 }}>
                            <div style={{ minWidth: 200 }}>
                                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--color-text-muted)' }}>Cuenta / Entidad</label>
                                <select
                                    className="form-control"
                                    value={cuentaOrigen}
                                    onChange={(e) => setCuentaOrigen(e.target.value)}
                                    style={{ width: '100%', padding: '8px 12px', borderRadius: 6, border: '1px solid var(--color-border-strong)' }}
                                >
                                    <option value="mercadopago">Mercado Pago</option>
                                    <option value="banco_galicia">Banco Galicia</option>
                                    <option value="banco_santander">Banco Santander</option>
                                    <option value="banco_nacion">Banco Nación</option>
                                    <option value="banco_macro">Banco Macro</option>
                                    <option value="banco_bbva">Banco BBVA</option>
                                    <option value="otro">Otra Billetera / Banco</option>
                                </select>
                            </div>
                        </div>

                        <div style={{ marginBottom: 14 }}>
                            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--color-text-muted)' }}>
                                Pegar líneas del extracto (CSV o texto copiado de la tabla bancaria)
                            </label>
                            <textarea
                                className="form-control"
                                rows={5}
                                value={contenidoTexto}
                                onChange={(e) => setContenidoTexto(e.target.value)}
                                placeholder="Fecha,Concepto,Monto,Comprobante,Titular..."
                                style={{ width: '100%', padding: '10px 12px', borderRadius: 6, fontFamily: 'monospace', fontSize: 12, border: '1px solid var(--color-border-strong)', background: '#FAF9F4' }}
                            />
                            <div style={{ fontSize: 11.5, color: 'var(--color-text-muted)', marginTop: 4 }}>
                                Podés copiar y pegar directamente las filas desde tu home banking o el archivo CSV descargado.
                            </div>
                        </div>

                        <div className="row gap-sm">
                            <button type="submit" className="btn btn-primary" disabled={importando || !contenidoTexto.trim()}>
                                {importando ? 'Analizando...' : 'Analizar y Cruzar con Mix Point'}
                            </button>
                            <button type="button" className="btn btn-ghost" onClick={() => setMostrarImportador(false)}>
                                Cancelar
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {feedback && (
                <div style={{
                    padding: '12px 16px',
                    borderRadius: 8,
                    marginBottom: 20,
                    background: feedback.tipo === 'exito' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                    border: `1px solid ${feedback.tipo === 'exito' ? '#10b981' : '#ef4444'}`,
                    color: feedback.tipo === 'exito' ? '#10b981' : '#ef4444',
                    fontSize: 13
                }}>
                    {feedback.texto}
                </div>
            )}

            {/* PESTAÑAS DE FILTRO + SENTIDO ENTRADA/SALIDA */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, borderBottom: '1px solid var(--color-border)', marginBottom: 16, paddingBottom: 4 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {[
                        { id: 'pendiente', label: `Pendientes (${metricas.cantidad_pendientes})` },
                        { id: 'conciliado', label: 'Conciliados' },
                        { id: 'descartado', label: 'Descartados' },
                        { id: 'todos', label: 'Todos los Movimientos' }
                    ].map(tab => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setEstadoFiltro(tab.id)}
                            style={{
                                background: 'none',
                                border: 'none',
                                padding: '10px 16px',
                                color: estadoFiltro === tab.id ? 'var(--color-primary-dark)' : 'var(--color-text-muted)',
                                borderBottom: estadoFiltro === tab.id ? '2px solid var(--color-primary)' : '2px solid transparent',
                                fontWeight: estadoFiltro === tab.id ? 700 : 500,
                                cursor: 'pointer',
                                fontSize: 13
                            }}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: 6 }}>
                    <div style={{ display: 'inline-flex', background: '#F1F5F9', padding: 3, borderRadius: 8, border: '1px solid var(--color-border)' }}>
                        {[
                            { id: 'todos', label: 'Todos' },
                            { id: 'entrada', label: '⬇️ Entradas' },
                            { id: 'salida', label: '⬆️ Salidas' }
                        ].map((opt) => (
                            <button
                                key={opt.id}
                                type="button"
                                onClick={() => setTipoFiltro(opt.id)}
                                style={{
                                    border: 'none',
                                    borderRadius: 6,
                                    padding: '5px 10px',
                                    fontSize: 12,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    background: tipoFiltro === opt.id ? '#FFFFFF' : 'transparent',
                                    color: tipoFiltro === opt.id ? '#0F172A' : '#64748B',
                                    boxShadow: tipoFiltro === opt.id ? '0 1px 2px rgba(0,0,0,0.08)' : 'none'
                                }}
                            >
                                {opt.label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* TABLA DE MOVIMIENTOS */}
            <div className="card" style={{ padding: 16, background: '#FFFFFF' }}>
                {movimientos.length === 0 ? (
                    <div style={{ padding: '36px 16px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13.5 }}>
                        {cargando ? 'Cargando movimientos...' : 'No hay transferencias en este estado.'}
                    </div>
                ) : (
                    <div className="table-wrap">
                        <table className="data-table" style={{ width: '100%', fontSize: 12.5 }}>
                            <thead>
                                <tr>
                                    <th>Fecha</th>
                                    <th>Tipo</th>
                                    <th>Origen</th>
                                    <th>Detalle / Titular</th>
                                    <th className="text-right">Monto</th>
                                    <th>Cruce Sugerido (Cliente)</th>
                                    <th>Estado</th>
                                    <th style={{ textAlign: 'center' }}>Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                {movimientos.map(m => {
                                    const esPendiente = m.estado === 'pendiente';
                                    const esSalida = m.tipo_movimiento === 'salida';

                                    return (
                                        <tr key={m.id}>
                                            <td className="mono text-xs" style={{ whiteSpace: 'nowrap' }}>
                                                {m.fecha_movimiento}
                                            </td>
                                            <td>
                                                <span style={{
                                                    padding: '2px 8px',
                                                    borderRadius: 10,
                                                    fontSize: 10.5,
                                                    fontWeight: 800,
                                                    background: esSalida ? '#FEE2E2' : '#DCFCE7',
                                                    color: esSalida ? '#B91C1C' : '#166534',
                                                    border: `1px solid ${esSalida ? '#FECACA' : '#86EFAC'}`,
                                                    whiteSpace: 'nowrap'
                                                }}>
                                                    {esSalida ? '⬆️ SALIDA' : '⬇️ ENTRADA'}
                                                </span>
                                            </td>
                                            <td>
                                                <span style={{
                                                    padding: '2px 8px',
                                                    borderRadius: 10,
                                                    fontSize: 10.5,
                                                    fontWeight: 600,
                                                    background: m.cuenta_origen.includes('mercado') ? '#DBEAFE' : '#FEF3C7',
                                                    color: m.cuenta_origen.includes('mercado') ? '#1E40AF' : '#92400E',
                                                    textTransform: 'uppercase'
                                                }}>
                                                    {m.cuenta_origen.replace('_', ' ')}
                                                </span>
                                            </td>
                                            <td>
                                                <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>{m.titular || m.descripcion || 'Transferencia'}</div>
                                                {m.comprobante_nro && (
                                                    <div className="muted mono" style={{ fontSize: 11 }}>Comp: {m.comprobante_nro}</div>
                                                )}
                                            </td>
                                            <td className="text-right mono" style={{ fontWeight: 800, color: esSalida ? '#B91C1C' : '#047857', fontSize: 13.5, whiteSpace: 'nowrap' }}>
                                                {esSalida ? `- ${fmtDinero(m.monto)}` : `+ ${fmtDinero(m.monto)}`}
                                            </td>
                                            <td>
                                                {esSalida ? (
                                                    <span className="muted" style={{ fontSize: 11.5 }}>
                                                        Egreso / Transferencia saliente
                                                    </span>
                                                ) : esPendiente ? (
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                                        <select
                                                            className="form-control"
                                                            value={clientesSeleccionados[m.id] || m.cliente_id || ''}
                                                            onChange={(e) => setClientesSeleccionados({
                                                                ...clientesSeleccionados,
                                                                [m.id]: parseInt(e.target.value) || null
                                                            })}
                                                            style={{ fontSize: 12, padding: '4px 8px', borderRadius: 4, maxWidth: 220, border: '1px solid var(--color-border-strong)' }}
                                                        >
                                                            <option value="">-- Seleccionar cliente --</option>
                                                            {clientes.map(c => (
                                                                <option key={c.id} value={c.id}>
                                                                    {c.razon_social} (Debe {fmtDinero(c.saldo_cuenta)})
                                                                </option>
                                                            ))}
                                                        </select>
                                                        {m.observaciones && (
                                                            <div style={{ fontSize: 10.5, color: '#B45309' }}>
                                                                {m.observaciones}
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <div>
                                                        <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>{m.cliente_nombre || 'Cliente no asignado'}</div>
                                                        {m.remito_numero && (
                                                            <div className="muted mono" style={{ fontSize: 11 }}>Remito: {m.remito_numero}</div>
                                                        )}
                                                    </div>
                                                )}
                                            </td>
                                            <td>
                                                <span style={{
                                                    padding: '2px 8px',
                                                    borderRadius: 12,
                                                    fontSize: 10.5,
                                                    fontWeight: 600,
                                                    background: m.estado === 'conciliado' ? 'rgba(16, 185, 129, 0.15)' : (m.estado === 'descartado' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(245, 158, 11, 0.15)'),
                                                    color: m.estado === 'conciliado' ? '#10b981' : (m.estado === 'descartado' ? '#ef4444' : '#f59e0b'),
                                                    textTransform: 'uppercase'
                                                }}>
                                                    {m.estado}
                                                </span>
                                            </td>
                                            <td style={{ padding: '10px', textAlign: 'center' }}>
                                                {esPendiente ? (
                                                    <div className="row gap-xs" style={{ justifyContent: 'center' }}>
                                                        {!esSalida && (
                                                            <button
                                                                className="btn btn-primary btn-sm"
                                                                onClick={() => handleConciliarIndividual(m.id, m.cliente_id, m.remito_id)}
                                                                title="Imputar pago a cuenta corriente"
                                                                style={{ padding: '4px 8px', fontSize: 11 }}
                                                            >
                                                                <IconCheck style={{ width: 14, height: 14 }} /> Conciliar
                                                            </button>
                                                        )}
                                                        <button
                                                            className="btn btn-ghost btn-sm"
                                                            onClick={() => handleDescartar(m.id)}
                                                            title={esSalida ? 'Archivar / descartar egreso' : 'Descartar movimiento'}
                                                            style={{ color: '#ef4444', padding: '4px 6px' }}
                                                        >
                                                            <IconClose style={{ width: 14, height: 14 }} />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span style={{ color: '#64748b', fontSize: 11 }}>Listo</span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
