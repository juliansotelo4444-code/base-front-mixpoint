import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import client from '../api/client';
import { useAuth } from '../context/AuthContext';
import useKanbanSocket from '../hooks/useKanbanSocket';
import OrganizadorPedidosPanel from '../components/OrganizadorPedidosPanel';
import SalidaMaterialesPanel from '../components/SalidaMaterialesPanel';
import RutasPredeterminadasPanel from '../components/RutasPredeterminadasPanel';
import ActiveOrdersMap from '../components/ActiveOrdersMap';
import HojaDeRutaModal from '../components/HojaDeRutaModal';
import RemitoImprimible from '../components/RemitoImprimible';
import EtiquetaDespachoModal from '../components/EtiquetaDespachoModal';
import { getLocalOrderById } from '../db/localDb';

const VISTAS_VALIDAS = ['organizar', 'materiales', 'rutas', 'mapa'];

export default function OrganizacionLogistica() {
    const { tienePermiso } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();
    const vistaQuery = searchParams.get('vista');
    const [vistaActual, setVistaActual] = useState(() => (
        VISTAS_VALIDAS.includes(vistaQuery) ? vistaQuery : 'organizar'
    ));

    const [remitos, setRemitos] = useState([]);
    const [usuariosEquipo, setUsuariosEquipo] = useState([]);
    const [rutasPredeterminadas, setRutasPredeterminadas] = useState([]);
    const [loading, setLoading] = useState(true);
    const [materialesFiltro, setMaterialesFiltro] = useState({ remitos: null, titulo: '' });
    const [hojaDeRutaIds, setHojaDeRutaIds] = useState(null);
    const [filtroMapaDriver, setFiltroMapaDriver] = useState('todos');
    const [remitoImprimir, setRemitoImprimir] = useState(null);
    const [etiquetaTarget, setEtiquetaTarget] = useState(null);
    const lastLocalMutationRef = useRef(0);
    const socketTimerRef = useRef(null);

    useEffect(() => {
        if (VISTAS_VALIDAS.includes(vistaQuery) && vistaQuery !== vistaActual) {
            setVistaActual(vistaQuery);
        }
    }, [vistaQuery, vistaActual]);

    const cambiarVista = useCallback((nextVista) => {
        setVistaActual(nextVista);
        setSearchParams(nextVista === 'organizar' ? {} : { vista: nextVista }, { replace: true });
    }, [setSearchParams]);

    const cargarEquipoYRutas = useCallback(async () => {
        const [resUsuarios, resRutas] = await Promise.all([
            client.get('/usuarios/equipo').catch(() => ({ data: [] })),
            client.get('/rutas-predeterminadas').catch(() => ({ data: [] }))
        ]);
        setUsuariosEquipo(Array.isArray(resUsuarios.data) ? resUsuarios.data : []);
        setRutasPredeterminadas(Array.isArray(resRutas.data) ? resRutas.data : []);
    }, []);

    const cargar = useCallback(async () => {
        try {
            const resRemitos = await client.get('/remitos');
            setRemitos(Array.isArray(resRemitos.data) ? resRemitos.data : []);
        } catch (err) {
            console.error('Error cargando organización logística:', err);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        cargarEquipoYRutas();
        cargar();
        return () => {
            if (socketTimerRef.current) clearTimeout(socketTimerRef.current);
        };
    }, [cargarEquipoYRutas, cargar]);

    const recargarRutas = useCallback(async () => {
        const { data } = await client.get('/rutas-predeterminadas').catch(() => ({ data: [] }));
        setRutasPredeterminadas(Array.isArray(data) ? data : []);
    }, []);

    const handleSocketEvento = useCallback((evento) => {
        if ([
            'remito:creado',
            'remito:editado',
            'remito:estado_cambiado',
            'remito:pago_cambiado',
            'remito:repartidor_asignado',
            'remito:ubicacion_actualizada',
            'remito:programacion_actualizada',
            'kanban:movido',
            'kanban:batch_actualizado',
            'remito:asignado',
            'remito:liberado'
        ].includes(evento)) {
            if (Date.now() - lastLocalMutationRef.current < 1500) return;
            if (socketTimerRef.current) clearTimeout(socketTimerRef.current);
            socketTimerRef.current = setTimeout(() => {
                cargar();
            }, 500);
        }
    }, [cargar]);

    useKanbanSocket(handleSocketEvento);

    const remitosActivos = useMemo(
        () => remitos.filter((r) => ['en_camino', 'en_preparacion', 'pendiente', 'esperando_pago'].includes(r.estado)),
        [remitos]
    );

    const kpis = useMemo(() => {
        const totalBultos = remitosActivos.reduce((acc, r) => acc + Math.max(1, Number(r.bultos) || 1), 0);
        const totalKg = Math.round(remitosActivos.reduce((acc, r) => acc + (Number(r.peso_kg) || 0), 0) * 100) / 100;
        const programados = remitosActivos.filter((r) => Boolean(r.fecha_entrega_programada)).length;
        const sinDia = remitosActivos.length - programados;
        const sinRepartidor = remitosActivos.filter((r) => !r.repartidor_asignado_id).length;
        return {
            activos: remitosActivos.length,
            totalBultos,
            totalKg,
            programados,
            sinDia,
            sinRepartidor
        };
    }, [remitosActivos]);

    const handleMapOrdersChange = useCallback((evt) => {
        if ((evt?.type === 'repartidor' || evt?.type === 'ubicacion') && evt.remito) {
            setRemitos((prev) => prev.map((r) => (r.id === evt.remito.id ? { ...r, ...evt.remito } : r)));
        } else {
            cargar();
        }
    }, [cargar]);

    async function abrirDetalleRemito(r) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            setRemitoImprimir((await getLocalOrderById(r.id)) || r);
            return;
        }
        try {
            const { data } = await client.get(`/remitos/${r.id}`, { params: { _t: Date.now() } });
            setRemitoImprimir(data);
        } catch {
            setRemitoImprimir((await getLocalOrderById(r.id)) || r);
        }
    }

    return (
        <div className="stack gap-lg">
            {/* CABECERA */}
            <div className="spread page-header" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                    <h1 style={{ fontSize: 26, fontWeight: 800, margin: 0, color: 'var(--color-primary-dark)' }}>
                        📦 Organización Logística y Despacho
                    </h1>
                    <p className="muted text-sm" style={{ marginTop: 4 }}>
                        Planificación por Zona / Día / Horario, Salida de Materiales consolidada y Rutas Predeterminadas a Google Maps
                    </p>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    {tienePermiso('/deposito-kanban') && (
                        <Link to="/deposito-kanban" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none', fontWeight: 700 }}>
                            📋 Depósito Kanban
                        </Link>
                    )}
                    {tienePermiso('/mi-ruta') && (
                        <Link to="/mi-ruta" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none', fontWeight: 700 }}>
                            🚚 Vista Repartidor (Mi Ruta)
                        </Link>
                    )}
                    {tienePermiso('/remitos') && (
                        <Link to="/remitos" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none', fontWeight: 700 }}>
                            📄 Remitos
                        </Link>
                    )}
                    <button type="button" className="btn btn-secondary btn-sm" onClick={cargar}>
                        🔄 Actualizar
                    </button>
                </div>
            </div>

            {/* BARRA DE KPIs LOGÍSTICOS */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                <div className="card card-pad" style={{ padding: '12px 14px', borderLeft: '4px solid #1A382B' }}>
                    <div className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Pedidos Activos</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: '#1A382B', marginTop: 2 }}>{kpis.activos}</div>
                    <div className="text-xs muted">{kpis.totalBultos} bultos · {kpis.totalKg} kg</div>
                </div>
                <div className="card card-pad" style={{ padding: '12px 14px', borderLeft: '4px solid #2563EB' }}>
                    <div className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Programados vs Sin Día</div>
                    <div style={{ fontSize: 20, fontWeight: 900, color: '#1D4ED8', marginTop: 2 }}>
                        {kpis.programados} prog. · {kpis.sinDia} sin día
                    </div>
                    <div className="text-xs muted">Planificación por fecha</div>
                </div>
                <div className="card card-pad" style={{
                    padding: '12px 14px',
                    borderLeft: `4px solid ${kpis.sinRepartidor > 0 ? '#F59E0B' : '#10B981'}`
                }}>
                    <div className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Sin Repartidor</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: kpis.sinRepartidor > 0 ? '#B45309' : '#047857', marginTop: 2 }}>
                        {kpis.sinRepartidor}
                    </div>
                    <div className="text-xs muted">
                        {kpis.sinRepartidor > 0 ? 'Pendientes de asignar chofer' : 'Todos los pedidos asignados'}
                    </div>
                </div>
                <div className="card card-pad" style={{ padding: '12px 14px', borderLeft: '4px solid #0D9488' }}>
                    <div className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Rutas Predeterminadas</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: '#0F766E', marginTop: 2 }}>{rutasPredeterminadas.length}</div>
                    <div className="text-xs muted">Plantillas configuradas</div>
                </div>
            </div>

            {/* PESTAÑAS PRINCIPALES DEL ÁREA LOGÍSTICA */}
            <div style={{
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
                padding: 6,
                borderRadius: 12,
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)'
            }}>
                {[
                    { id: 'organizar', label: `🗂️ Organizar (Zona / Día / Horario) (${remitosActivos.length})` },
                    { id: 'materiales', label: '📦 Salida de Materiales' },
                    { id: 'rutas', label: `🧭 Rutas Predeterminadas (${rutasPredeterminadas.length})` },
                    { id: 'mapa', label: '🗺️ Mapa de Asignación' }
                ].map((tabItem) => (
                    <button
                        key={tabItem.id}
                        type="button"
                        className={`btn btn-sm ${vistaActual === tabItem.id ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => cambiarVista(tabItem.id)}
                        style={{ flex: 1, minWidth: 160, justifyContent: 'center', fontWeight: 800 }}
                    >
                        {tabItem.label}
                    </button>
                ))}
            </div>

            {loading ? (
                <div className="card card-pad muted" style={{ textAlign: 'center', padding: 36 }}>
                    Cargando organización logística...
                </div>
            ) : (
                <>
                    {vistaActual === 'organizar' && (
                        <OrganizadorPedidosPanel
                            remitos={remitosActivos}
                            usuariosEquipo={usuariosEquipo}
                            rutasPredeterminadas={rutasPredeterminadas}
                            onUpdated={(actualizado) => {
                                lastLocalMutationRef.current = Date.now();
                                if (actualizado && actualizado.id) {
                                    setRemitos((prev) => prev.map((r) => (Number(r.id) === Number(actualizado.id) ? { ...r, ...actualizado } : r)));
                                } else {
                                    cargar();
                                }
                            }}
                            onVerMaterialesGrupo={(lista, titulo) => {
                                setMaterialesFiltro({ remitos: lista, titulo });
                                cambiarVista('materiales');
                            }}
                        />
                    )}

                    {vistaActual === 'materiales' && (
                        <SalidaMaterialesPanel
                            remitos={materialesFiltro.remitos || remitosActivos}
                            tituloFiltro={materialesFiltro.titulo}
                            onLimpiarFiltro={() => setMaterialesFiltro({ remitos: null, titulo: '' })}
                            onAbrirHojaA4={(ids) => setHojaDeRutaIds(ids)}
                        />
                    )}

                    {vistaActual === 'rutas' && (
                        <RutasPredeterminadasPanel
                            remitosActivos={remitosActivos}
                            usuariosEquipo={usuariosEquipo}
                            rutas={rutasPredeterminadas}
                            onRutasChange={recargarRutas}
                            onOrdersChange={() => cargar()}
                            onVerMaterialesRuta={(lista, titulo) => {
                                setMaterialesFiltro({ remitos: lista, titulo });
                                cambiarVista('materiales');
                            }}
                        />
                    )}

                    {vistaActual === 'mapa' && (
                        <ActiveOrdersMap
                            remitos={remitosActivos}
                            usuarios={usuariosEquipo}
                            selectedDriverFilter={filtroMapaDriver}
                            onSelectDriverFilter={setFiltroMapaDriver}
                            onOrdersChange={handleMapOrdersChange}
                            onVerRemito={(r) => abrirDetalleRemito(r)}
                            height={540}
                        />
                    )}
                </>
            )}

            {/* MODAL HOJA DE RUTA / PICKING A4 */}
            {Array.isArray(hojaDeRutaIds) && hojaDeRutaIds.length > 0 && (
                <HojaDeRutaModal
                    remitoIds={hojaDeRutaIds}
                    onClose={() => setHojaDeRutaIds(null)}
                />
            )}

            {/* MODAL REMITO IMPRIMIBLE */}
            {remitoImprimir && (
                <RemitoImprimible
                    remito={remitoImprimir}
                    onClose={() => setRemitoImprimir(null)}
                    onAbrirEtiquetas={(r) => {
                        setRemitoImprimir(null);
                        setEtiquetaTarget(r);
                    }}
                />
            )}

            {/* MODAL ETIQUETAS DE DESPACHO */}
            {etiquetaTarget && (
                <EtiquetaDespachoModal
                    remito={etiquetaTarget}
                    onClose={() => setEtiquetaTarget(null)}
                    onUpdated={() => cargar()}
                />
            )}
        </div>
    );
}
