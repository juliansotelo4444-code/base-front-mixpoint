import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { localDb } from '../db/localDb';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0
}).format(n || 0);

const ESTADOS_CORTO = {
    pendiente: 'Pendiente',
    en_preparacion: 'En Prep.',
    esperando_pago: 'Esp. Pago',
    en_camino: 'En Camino',
    entregado: 'Entregado',
    facturado: 'Facturado',
    cancelado: 'Cancelado',
    anulado: 'Anulado'
};

function normalizar(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

export default function QuickSearchModal({
    isOpen,
    onClose,
    navItems = [],
    tienePermiso,
    usuario,
    toggleHighVisibility,
    highVisibility
}) {
    const navigate = useNavigate();
    const inputRef = useRef(null);
    const activeRowRef = useRef(null);
    const [query, setQuery] = useState('');
    const [activeIndex, setActiveIndex] = useState(0);
    const [localData, setLocalData] = useState({ orders: [], customers: [], products: [] });
    const [cargandoLocal, setCargandoLocal] = useState(false);

    useEffect(() => {
        if (!isOpen) return undefined;
        setQuery('');
        setActiveIndex(0);
        const t = setTimeout(() => inputRef.current?.focus(), 20);

        let cancelado = false;
        setCargandoLocal(true);
        Promise.all([
            localDb.orders.toArray().catch(() => []),
            localDb.customers.toArray().catch(() => []),
            localDb.products.toArray().catch(() => [])
        ]).then(([orders, customers, products]) => {
            if (cancelado) return;
            const sortedOrders = [...orders].sort((a, b) => {
                const fa = String(a.fecha || '');
                const fb = String(b.fecha || '');
                if (fa !== fb) return fb.localeCompare(fa);
                return Number(b.id) - Number(a.id);
            });
            setLocalData({
                orders: sortedOrders,
                customers,
                products
            });
        }).finally(() => {
            if (!cancelado) setCargandoLocal(false);
        });

        return () => {
            cancelado = true;
            clearTimeout(t);
        };
    }, [isOpen]);

    const qNorm = useMemo(() => normalizar(query), [query]);

    const canRemitos = tienePermiso ? tienePermiso('/remitos') : false;
    const canLogistica = tienePermiso ? tienePermiso('/logistica') : false;
    const canDeposito = tienePermiso ? tienePermiso('/deposito-kanban') : false;
    const canMiRuta = tienePermiso ? tienePermiso('/mi-ruta') : false;
    const canClientes = tienePermiso ? tienePermiso('/clientes') : false;
    const canProductos = tienePermiso ? tienePermiso('/productos') : false;

    const secciones = useMemo(() => {
        const result = [];

        // 1. Acciones rápidas
        const acciones = [
            canRemitos && {
                id: 'act-nuevo-remito',
                label: 'Nuevo Remito',
                sub: 'Abrir formulario de emisión',
                icon: '➕',
                keywords: 'crear pedido venta factura nuevo remito',
                action: () => navigate('/remitos?nuevo=1')
            },
            canLogistica && {
                id: 'act-materiales',
                label: 'Salida de Materiales',
                sub: 'Kilos consolidados por producto',
                icon: '📦',
                keywords: 'picking kg fraccionar deposito materiales carga',
                action: () => navigate('/logistica?vista=materiales')
            },
            canLogistica && {
                id: 'act-rutas',
                label: 'Rutas Predeterminadas',
                sub: 'Plantillas de zona y Google Maps',
                icon: '🧭',
                keywords: 'google maps plantilla zona recorrido tramo',
                action: () => navigate('/logistica?vista=rutas')
            },
            canDeposito && {
                id: 'act-kanban',
                label: 'Preparación & Despacho',
                sub: 'Tablero Kanban en vivo',
                icon: '🏭',
                keywords: 'kanban tablero armado despacho deposito',
                action: () => navigate('/deposito-kanban')
            },
            canMiRuta && {
                id: 'act-mi-ruta',
                label: 'Mi Ruta de Reparto',
                sub: 'Hoja de ruta móvil del chofer',
                icon: '🚚',
                keywords: 'chofer repartidor mapa entregas calle',
                action: () => navigate('/mi-ruta')
            },
            typeof toggleHighVisibility === 'function' && {
                id: 'act-lectura-facil',
                label: highVisibility ? 'Desactivar Lectura Fácil' : 'Activar Lectura Fácil',
                sub: 'Alta visibilidad y letras grandes',
                icon: '👁️',
                keywords: 'alta visibilidad accesibilidad zoom contraste letra grande',
                action: () => toggleHighVisibility()
            }
        ].filter(Boolean).filter((a) => {
            if (!qNorm) return true;
            return normalizar(`${a.label} ${a.sub} ${a.keywords}`).includes(qNorm);
        });

        if (acciones.length > 0) {
            result.push({ key: 'acciones', titulo: 'Acciones rápidas', items: acciones });
        }

        // 2. Módulos del sistema
        const modulos = navItems
            .filter((item) => {
                if (item.adminOnly) return usuario?.rol === 'admin';
                return tienePermiso ? tienePermiso(item.to) : true;
            })
            .filter((item) => {
                if (!qNorm) return false;
                return normalizar(`${item.label} ${item.groupLabel || ''} ${item.keywords || ''} ${item.to}`).includes(qNorm);
            })
            .slice(0, 8)
            .map((item) => {
                const Icon = item.icon;
                return {
                    id: `mod-${item.to}`,
                    label: item.label,
                    sub: item.groupLabel || item.to,
                    iconEl: Icon ? <Icon /> : null,
                    icon: Icon ? null : '📄',
                    action: () => navigate(item.to)
                };
            });

        if (modulos.length > 0) {
            result.push({ key: 'modulos', titulo: 'Módulos del sistema', items: modulos });
        }

        // 3. Remitos locales (Dexie)
        if (canRemitos) {
            const matchedOrders = (qNorm
                ? localData.orders.filter((o) => normalizar(
                    `${o.numero} ${o.cliente_nombre} ${o.zona_entrega} ${o.direccion_entrega} ${o.estado}`
                ).includes(qNorm)).slice(0, 6)
                : localData.orders.slice(0, 4)
            ).map((o) => ({
                id: `rem-${o.id}`,
                label: `${o.numero || `#${o.id}`} — ${o.cliente_nombre || 'Sin cliente'}`,
                sub: `${ESTADOS_CORTO[o.estado] || o.estado || ''}${o.zona_entrega ? ` · ${o.zona_entrega}` : ''}`,
                right: fmtMoney(o.total),
                icon: '🧾',
                action: () => navigate(`/remitos?ver=${o.id}`)
            }));

            if (matchedOrders.length > 0) {
                result.push({
                    key: 'remitos',
                    titulo: qNorm ? 'Remitos (caché local)' : 'Remitos recientes (caché local)',
                    items: matchedOrders
                });
            }
        }

        // 4. Clientes locales (Dexie)
        if (canClientes && qNorm) {
            const matchedCustomers = localData.customers
                .filter((c) => normalizar(
                    `${c.razon_social} ${c.cuit} ${c.localidad} ${c.telefono}`
                ).includes(qNorm))
                .slice(0, 6)
                .map((c) => ({
                    id: `cli-${c.id}`,
                    label: c.razon_social || `Cliente #${c.id}`,
                    sub: [c.localidad, c.telefono].filter(Boolean).join(' · ') || 'Cliente activo',
                    right: Number(c.saldo_cuenta) > 0 ? `Debe ${fmtMoney(c.saldo_cuenta)}` : '',
                    rightTone: Number(c.saldo_cuenta) > 0 ? 'warning' : undefined,
                    icon: '👤',
                    action: () => navigate(`/clientes?q=${encodeURIComponent(c.razon_social || '')}`)
                }));

            if (matchedCustomers.length > 0) {
                result.push({ key: 'clientes', titulo: 'Clientes (caché local)', items: matchedCustomers });
            }
        }

        // 5. Productos locales (Dexie)
        if (canProductos && qNorm) {
            const matchedProducts = localData.products
                .filter((p) => normalizar(
                    `${p.nombre} ${p.codigo} ${p.categoria_nombre || p.categoria || ''}`
                ).includes(qNorm))
                .slice(0, 6)
                .map((p) => ({
                    id: `prod-${p.id}`,
                    label: p.nombre || `Producto #${p.id}`,
                    sub: `Stock: ${p.stock_actual ?? 0} ${p.unidad_medida || 'kg'}${p.codigo ? ` · ${p.codigo}` : ''}`,
                    right: fmtMoney(p.precio_venta),
                    icon: '🌰',
                    action: () => navigate(`/productos?q=${encodeURIComponent(p.nombre || '')}`)
                }));

            if (matchedProducts.length > 0) {
                result.push({ key: 'productos', titulo: 'Productos (caché local)', items: matchedProducts });
            }
        }

        return result;
    }, [
        qNorm,
        navItems,
        tienePermiso,
        usuario?.rol,
        localData,
        canRemitos,
        canLogistica,
        canDeposito,
        canMiRuta,
        canClientes,
        canProductos,
        highVisibility,
        toggleHighVisibility,
        navigate
    ]);

    const flatItems = useMemo(
        () => secciones.flatMap((s) => s.items),
        [secciones]
    );

    useEffect(() => {
        setActiveIndex(0);
    }, [qNorm]);

    useEffect(() => {
        if (activeRowRef.current) {
            activeRowRef.current.scrollIntoView({ block: 'nearest' });
        }
    }, [activeIndex]);

    useEffect(() => {
        if (!isOpen) return undefined;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onClose();
                return;
            }
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((prev) => (flatItems.length === 0 ? 0 : (prev + 1) % flatItems.length));
                return;
            }
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((prev) => (flatItems.length === 0 ? 0 : (prev - 1 + flatItems.length) % flatItems.length));
                return;
            }
            if (e.key === 'Enter' && flatItems[activeIndex]) {
                e.preventDefault();
                flatItems[activeIndex].action();
                onClose();
            }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [isOpen, flatItems, activeIndex, onClose]);

    if (!isOpen || typeof document === 'undefined') return null;

    let runningIndex = -1;

    return createPortal(
        <div
            className="modal-backdrop quick-search-backdrop"
            style={{ zIndex: 1200, paddingTop: 'min(10vh, 72px)' }}
            onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
            <div
                className="modal quick-search-dialog"
                style={{
                    maxWidth: 'min(640px, calc(100vw - 24px))',
                    padding: 0,
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    maxHeight: 'min(76vh, 600px)'
                }}
                role="dialog"
                aria-modal="true"
                aria-label="Buscador rápido"
            >
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '14px 16px',
                        borderBottom: '1px solid var(--color-border)',
                        background: 'var(--color-surface)'
                    }}
                >
                    <span style={{ fontSize: 18, opacity: 0.75 }} aria-hidden="true">🔍</span>
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Buscar módulo, acción, cliente, producto o remito…"
                        style={{
                            flex: 1,
                            border: 'none',
                            outline: 'none',
                            background: 'transparent',
                            fontSize: 15.5,
                            color: 'var(--color-text)',
                            padding: '4px 2px'
                        }}
                    />
                    {query && (
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => { setQuery(''); inputRef.current?.focus(); }}
                            style={{ padding: '2px 7px', fontSize: 12 }}
                            title="Limpiar búsqueda"
                        >
                            Limpiar
                        </button>
                    )}
                    <button
                        type="button"
                        className="quick-search-kbd"
                        onClick={onClose}
                        title="Cerrar (Esc)"
                        style={{ cursor: 'pointer' }}
                    >
                        Esc
                    </button>
                </div>

                <div style={{ overflowY: 'auto', padding: '8px 10px 12px', flex: 1 }}>
                    {secciones.length === 0 ? (
                        <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 13.5 }}>
                            {cargandoLocal
                                ? 'Buscando en datos locales…'
                                : `Sin resultados para "${query}". Probá con otro término o módulo.`}
                        </div>
                    ) : (
                        secciones.map((sec) => (
                            <div key={sec.key} style={{ marginBottom: 10 }}>
                                <div
                                    style={{
                                        fontSize: 10.5,
                                        fontWeight: 700,
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.06em',
                                        color: 'var(--color-text-muted)',
                                        padding: '6px 10px 4px'
                                    }}
                                >
                                    {sec.titulo}
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                    {sec.items.map((item) => {
                                        runningIndex += 1;
                                        const idx = runningIndex;
                                        const isActive = idx === activeIndex;
                                        return (
                                            <button
                                                key={item.id}
                                                ref={isActive ? activeRowRef : null}
                                                type="button"
                                                className={`quick-search-item ${isActive ? 'active' : ''}`}
                                                onMouseEnter={() => setActiveIndex(idx)}
                                                onClick={() => {
                                                    item.action();
                                                    onClose();
                                                }}
                                            >
                                                <span className="quick-search-item-icon" aria-hidden="true">
                                                    {item.iconEl || item.icon}
                                                </span>
                                                <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                                                    <span style={{ display: 'block', fontWeight: 600, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                        {item.label}
                                                    </span>
                                                    {item.sub && (
                                                        <span style={{ display: 'block', fontSize: 11.5, color: 'var(--color-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                            {item.sub}
                                                        </span>
                                                    )}
                                                </span>
                                                {item.right && (
                                                    <span
                                                        className="mono"
                                                        style={{
                                                            fontSize: 11.5,
                                                            fontWeight: 700,
                                                            flexShrink: 0,
                                                            padding: '2px 7px',
                                                            borderRadius: 6,
                                                            background: item.rightTone === 'warning' ? 'rgba(217, 119, 6, 0.14)' : 'var(--color-surface-sunken)',
                                                            color: item.rightTone === 'warning' ? '#B45309' : 'var(--color-text)'
                                                        }}
                                                    >
                                                        {item.right}
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ))
                    )}
                </div>

                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 14px',
                        borderTop: '1px solid var(--color-border)',
                        background: 'var(--color-surface-sunken)',
                        fontSize: 11.5,
                        color: 'var(--color-text-muted)',
                        gap: 8,
                        flexWrap: 'wrap'
                    }}
                >
                    <span>
                        <kbd className="quick-search-kbd">↑</kbd> <kbd className="quick-search-kbd">↓</kbd> navegar ·{' '}
                        <kbd className="quick-search-kbd">Enter</kbd> abrir ·{' '}
                        <kbd className="quick-search-kbd">Esc</kbd> cerrar
                    </span>
                    <span>
                        ⚡ Funciona 100% offline (IndexedDB)
                    </span>
                </div>
            </div>
        </div>,
        document.body
    );
}
