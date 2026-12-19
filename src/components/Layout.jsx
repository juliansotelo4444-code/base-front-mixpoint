import { useState, useEffect, useMemo } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import {
    IconDashboard, IconRemito, IconCarrito, IconRecepcion, IconProducto,
    IconClientes, IconProveedores, IconGastos, IconUsuarios, IconLogout,
    IconMenu, IconClose, IconMix, IconBanco, IconReporte, IconFlyer,
    IconManual, IconCamion
} from './Icons';
import NotificacionesDropdown from './NotificacionesDropdown';
import JarvisWidget from './JarvisWidget';
import OfflineBanner from './OfflineBanner';
import OfflineStatusPill from './OfflineStatusPill';
import PwaUpdateBanner from './PwaUpdateBanner';
import PreferenciasModal from './PreferenciasModal';
import QuickSearchModal from './QuickSearchModal';

const NAV_GROUPS = [
    {
        id: 'inicio',
        label: 'Principal',
        items: [
            { to: '/', label: 'Panel', icon: IconDashboard, end: true, keywords: 'inicio dashboard resumen kpi ventas balance' }
        ]
    },
    {
        id: 'ventas_logistica',
        label: 'Ventas y Logística',
        items: [
            { to: '/remitos', label: 'Remitos', icon: IconRemito, keywords: 'pedidos ventas facturas etiquetas a4 repetir' },
            { to: '/logistica', label: 'Organización Logística', icon: IconRecepcion, keywords: 'zonas horarios salida materiales rutas predeterminadas google maps mapa' },
            { to: '/deposito-kanban', label: 'Preparación & Despacho', icon: IconCamion, keywords: 'kanban armado picking galpon deposito' },
            { to: '/mi-ruta', label: 'Mi Ruta de Reparto', icon: IconCamion, keywords: 'chofer repartidor entregas calle mapa hoja de ruta' },
            { to: '/pedidos-web', label: 'Pedidos Web', icon: IconCarrito, keywords: 'tienda online ecommerce web carrito' }
        ]
    },
    {
        id: 'deposito_stock',
        label: 'Depósito e Inventario',
        items: [
            { to: '/productos', label: 'Productos y stock', icon: IconProducto, keywords: 'precios listas stock bajo minimo catalogo frutos secos' },
            { to: '/recepciones', label: 'Recepción de mercadería', icon: IconRecepcion, keywords: 'ingresos compras lotes vencimiento fefo costos' },
            { to: '/produccion', label: 'Armado de Mixes', icon: IconMix, keywords: 'recetas formulas produccion fraccionamiento' },
            { to: '/proveedores', label: 'Proveedores', icon: IconProveedores, keywords: 'compras productores importadores' }
        ]
    },
    {
        id: 'finanzas',
        label: 'Finanzas y Clientes',
        items: [
            { to: '/clientes', label: 'Clientes', icon: IconClientes, keywords: 'dieteticas cuenta corriente deuda saldos cuit' },
            { to: '/pagos-mp', label: 'Pagos Mercado Pago', icon: IconBanco, keywords: 'mp transferencias cobros entradas salidas qr link' },
            { to: '/conciliacion', label: 'Conciliación Bancaria', icon: IconBanco, keywords: 'bancos transferencias extracto validar pagos' },
            { to: '/gastos', label: 'Gastos', icon: IconGastos, keywords: 'egresos fletes combustible caja' },
            { to: '/reportes-diarios', label: 'Reportes 8:00 AM', icon: IconReporte, keywords: 'excel backup exportacion whatsapp resumen diario' }
        ]
    },
    {
        id: 'marketing',
        label: 'Marketing y Catálogo',
        items: [
            { to: '/catalogo-flyers', label: 'Catálogo y Flyers', icon: IconFlyer, keywords: 'folletos promos pdf imagenes difusion' },
            { to: '/carrusel-ofertas', label: 'Carrusel de Ofertas', icon: IconMix, keywords: 'promociones destacados tienda' },
            { to: '/retencion', label: 'Retención y Cupones', icon: IconCarrito, keywords: 'descuentos recompra fidelizacion clientes' }
        ]
    },
    {
        id: 'sistema',
        label: 'Sistema y Ayuda',
        items: [
            { to: '/auditoria', label: 'Historial / Auditoría', icon: IconReporte, keywords: 'logs seguridad movimientos cambios' },
            { to: '/manual', label: 'Manual de Uso', icon: IconManual, keywords: 'ayuda guia tutorial video instrucciones' },
            { to: '/usuarios', label: 'Usuarios', icon: IconUsuarios, adminOnly: true, keywords: 'permisos roles contraseñas equipo' }
        ]
    }
];

const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items.map((item) => ({ ...item, groupId: g.id, groupLabel: g.label })));

const SIDEBAR_COLLAPSED_KEY = 'mixpoint_sidebar_collapsed';

function leerGruposColapsados() {
    try {
        const raw = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

export default function Layout() {
    const { usuario, logout, tienePermiso } = useAuth();
    const { preferences, updatePreferences } = usePreferences();
    const navigate = useNavigate();
    const location = useLocation();

    const [menuAbierto, setMenuAbierto] = useState(false);
    const [modalPrefsAbierto, setModalPrefsAbierto] = useState(false);
    const [quickSearchOpen, setQuickSearchOpen] = useState(false);
    const [collapsedGroups, setCollapsedGroups] = useState(leerGruposColapsados);
    const [esMovil, setEsMovil] = useState(() => (
        typeof window !== 'undefined' && window.matchMedia('(max-width: 991px)').matches
    ));

    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return undefined;
        const mq = window.matchMedia('(max-width: 991px)');
        const onChange = (e) => setEsMovil(e.matches);
        setEsMovil(mq.matches);
        if (mq.addEventListener) mq.addEventListener('change', onChange);
        else mq.addListener(onChange);
        return () => {
            if (mq.removeEventListener) mq.removeEventListener('change', onChange);
            else mq.removeListener(onChange);
        };
    }, []);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const onKeyDown = (e) => {
            if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') {
                e.preventDefault();
                setQuickSearchOpen((prev) => !prev);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    // Expandir automáticamente el grupo al que pertenece la ruta actual
    useEffect(() => {
        const activeGroup = NAV_GROUPS.find((g) =>
            g.items.some((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)))
        );
        if (!activeGroup) return;
        setCollapsedGroups((prev) => {
            if (!prev[activeGroup.id]) return prev;
            const next = { ...prev, [activeGroup.id]: false };
            try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, JSON.stringify(next)); } catch {}
            return next;
        });
    }, [location.pathname]);

    function toggleGroup(groupId) {
        setCollapsedGroups((prev) => {
            const next = { ...prev, [groupId]: !prev[groupId] };
            try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, JSON.stringify(next)); } catch {}
            return next;
        });
    }

    const visibleGroups = useMemo(() => (
        NAV_GROUPS.map((g) => ({
            ...g,
            items: g.items.filter((item) => (
                item.adminOnly ? usuario?.rol === 'admin' : tienePermiso(item.to)
            ))
        })).filter((g) => g.items.length > 0)
    ), [usuario?.rol, tienePermiso]);

    const highVisibility = Boolean(preferences?.highVisibility);

    function toggleHighVisibility() {
        if (highVisibility) {
            updatePreferences({ highVisibility: false, fontSize: 'md' });
        } else {
            updatePreferences({
                highVisibility: true,
                fontSize: 'xl',
                tableDensity: 'spacious',
                fontFamily: 'modern'
            });
        }
    }

    function handleLogout() {
        logout();
        navigate('/login');
    }

    function cerrarMenu() {
        setMenuAbierto(false);
    }

    const fechaHoyFormato = new Intl.DateTimeFormat('es-AR', {
        weekday: 'short',
        day: 'numeric',
        month: 'short'
    }).format(new Date());

    const densityClass = `density-${preferences?.tableDensity || 'comfortable'}`;
    const hudClass = preferences?.hudMode === 'tactical' ? 'tactical-theme' : '';
    const pinnedShortcuts = (preferences?.shortcuts || []).map(path =>
        NAV_ITEMS.find(item => item.to === path)
    ).filter(item => Boolean(item) && tienePermiso(item.to));

    return (
        <div className={`app-root-layout ${hudClass}`}>
            <OfflineBanner />
            <PwaUpdateBanner />

            {/* BARRA SUPERIOR EXCLUSIVA PARA MÓVIL */}
            <header className="mobile-topbar no-print">
                <div className="row gap-sm">
                    <button
                        className="mobile-menu-btn"
                        onClick={() => setMenuAbierto(true)}
                        aria-label="Abrir menú"
                    >
                        <IconMenu />
                    </button>
                    <div className="row gap-xs" style={{ cursor: 'pointer' }} onClick={() => navigate('/')}>
                        <img
                            src="/logo-mixpoint.png"
                            alt="Mix Point"
                            className="mobile-topbar-logo"
                            onError={(e) => { e.target.style.display = 'none'; }}
                        />
                        <span className="mobile-topbar-brand">MIX POINT</span>
                    </div>
                </div>
                <div className="row gap-xs" style={{ alignItems: 'center' }}>
                    {esMovil && <OfflineStatusPill compact />}
                    <button
                        type="button"
                        onClick={() => setQuickSearchOpen(true)}
                        style={{
                            background: 'transparent',
                            border: '1px solid rgba(255,255,255,0.2)',
                            color: 'var(--color-text-on-dark)',
                            borderRadius: 6,
                            cursor: 'pointer',
                            fontSize: 13,
                            padding: '3px 7px'
                        }}
                        title="Buscador rápido (Ctrl+K)"
                        aria-label="Abrir buscador rápido"
                    >
                        🔍
                    </button>
                    <button
                        type="button"
                        onClick={toggleHighVisibility}
                        style={{
                            background: highVisibility ? '#FACC15' : 'transparent',
                            border: highVisibility ? '1px solid #FACC15' : '1px solid rgba(255,255,255,0.2)',
                            color: highVisibility ? '#000000' : 'var(--color-text-on-dark)',
                            borderRadius: 6,
                            cursor: 'pointer',
                            fontSize: 13,
                            fontWeight: 700,
                            padding: '3px 7px'
                        }}
                        title={highVisibility ? 'Desactivar Modo Alta Visibilidad' : 'Activar Modo Alta Visibilidad (Lectura Fácil)'}
                    >
                        👁️
                    </button>
                    <button
                        type="button"
                        onClick={() => setModalPrefsAbierto(true)}
                        style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--color-text-on-dark-muted)',
                            cursor: 'pointer',
                            fontSize: 16,
                            padding: '4px 6px'
                        }}
                        title="Personalizar interfaz"
                    >
                        ⚙️
                    </button>
                    {esMovil && <NotificacionesDropdown />}
                    <div className="user-avatar-pill" title={usuario?.nombre || 'Usuario'}>
                        {(usuario?.nombre || 'U').charAt(0).toUpperCase()}
                    </div>
                </div>
            </header>

            {/* FONDO OSCURO DE TELÓN PARA MÓVIL (BACKDROP) */}
            {menuAbierto && (
                <div className="sidebar-backdrop no-print" onClick={cerrarMenu} />
            )}

            {/* BARRA LATERAL (DESKTOP) / CAJÓN DESLIZANTE (MÓVIL) */}
            <aside className={`app-sidebar ${menuAbierto ? 'open' : ''} no-print`}>
                <div className="sidebar-header">
                    <div className="row gap-sm">
                        <img
                            src="/logo-mixpoint.png"
                            alt="Mix Point"
                            className="sidebar-logo"
                            onError={(e) => { e.target.style.display = 'none'; }}
                        />
                        <div>
                            <div className="sidebar-brand-name">MIX POINT</div>
                            <div className="sidebar-brand-sub">DISTRIBUIDORA MAYORISTA</div>
                        </div>
                    </div>
                    <button className="sidebar-close-btn" onClick={cerrarMenu} aria-label="Cerrar menú">
                        <IconClose />
                    </button>
                </div>

                <nav className="sidebar-nav">
                    {/* SECCIÓN ACCESOS RÁPIDOS FIJADOS POR USUARIO */}
                    {pinnedShortcuts.length > 0 && (
                        <div style={{ marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>
                            <div style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                letterSpacing: '0.08em',
                                color: 'var(--color-primary)',
                                padding: '4px 14px',
                                textTransform: 'uppercase',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center'
                            }}>
                                <span>📌 Accesos Rápidos</span>
                                <button
                                    type="button"
                                    onClick={() => setModalPrefsAbierto(true)}
                                    style={{ background: 'transparent', border: 'none', color: '#A9A79B', cursor: 'pointer', fontSize: 11 }}
                                    title="Configurar accesos rápidos"
                                >
                                    Editar
                                </button>
                            </div>
                            {pinnedShortcuts.map(({ to, label, icon: Icon, end }) => (
                                <NavLink
                                    key={`pin-${to}`}
                                    to={to}
                                    end={end}
                                    onClick={cerrarMenu}
                                    className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                                    style={{ paddingLeft: 16 }}
                                >
                                    <Icon />
                                    <span>{label}</span>
                                </NavLink>
                            ))}
                        </div>
                    )}

                    {visibleGroups.map((group) => {
                        const isCollapsed = Boolean(collapsedGroups[group.id]);
                        const showHeader = group.id !== 'inicio';
                        return (
                            <div key={group.id} style={{ marginBottom: showHeader ? 6 : 4 }}>
                                {showHeader && (
                                    <button
                                        type="button"
                                        className="sidebar-group-toggle"
                                        onClick={() => toggleGroup(group.id)}
                                        aria-expanded={!isCollapsed}
                                    >
                                        <span>{group.label}</span>
                                        <span className={`sidebar-group-chevron ${isCollapsed ? 'collapsed' : ''}`} aria-hidden="true">
                                            ▾
                                        </span>
                                    </button>
                                )}
                                {(!showHeader || !isCollapsed) && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                        {group.items.map(({ to, label, icon: Icon, end }) => (
                                            <NavLink
                                                key={to}
                                                to={to}
                                                end={end}
                                                onClick={cerrarMenu}
                                                className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                                            >
                                                <Icon />
                                                <span>{label}</span>
                                            </NavLink>
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </nav>

                <div className="sidebar-footer">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <div>
                            <div style={{ fontSize: 12.5, fontWeight: 600 }}>{usuario?.nombre}</div>
                            <div style={{ fontSize: 11, color: 'var(--color-text-on-dark-muted)', textTransform: 'capitalize' }}>
                                {usuario?.rol}
                            </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <button
                                type="button"
                                onClick={toggleHighVisibility}
                                className="btn btn-ghost btn-xs"
                                style={{
                                    background: highVisibility ? '#FACC15' : 'transparent',
                                    color: highVisibility ? '#000000' : 'var(--color-text-on-dark-muted)',
                                    padding: '4px 7px',
                                    fontSize: 12,
                                    fontWeight: 700
                                }}
                                title={highVisibility ? 'Desactivar Lectura Fácil' : 'Activar Modo Alta Visibilidad'}
                            >
                                👁️
                            </button>
                            <button
                                type="button"
                                onClick={() => setModalPrefsAbierto(true)}
                                className="btn btn-ghost btn-xs"
                                style={{ color: 'var(--color-text-on-dark-muted)', padding: '4px 8px', fontSize: 12 }}
                                title="Personalización y preferencias"
                            >
                                ⚙️
                            </button>
                        </div>
                    </div>

                    <button
                        onClick={handleLogout}
                        className="btn btn-ghost btn-sm"
                        style={{ color: 'var(--color-text-on-dark-muted)', width: '100%', justifyContent: 'flex-start' }}
                    >
                        <IconLogout /> Cerrar sesión
                    </button>
                </div>
            </aside>

            {/* CONTENIDO PRINCIPAL */}
            <main className={`main-content ${densityClass}`} style={{ display: 'flex', flexDirection: 'column' }}>
                {/* BARRA SUPERIOR PARA DESKTOP */}
                <div className="desktop-topbar no-print" style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 16,
                    padding: '8px 24px',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                    background: 'rgba(17, 20, 29, 0.6)'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <button
                            type="button"
                            className="quick-search-trigger"
                            onClick={() => setQuickSearchOpen(true)}
                            title="Buscar módulos, clientes, productos o remitos (Ctrl+K)"
                        >
                            <span>🔍 Buscar…</span>
                            <kbd className="quick-search-kbd">Ctrl+K</kbd>
                        </button>
                        {preferences?.hudMode === 'tactical' && (
                            <span style={{
                                fontSize: 11,
                                fontWeight: 700,
                                color: '#FF9800',
                                letterSpacing: '0.08em',
                                background: 'rgba(255, 152, 0, 0.12)',
                                padding: '2px 8px',
                                borderRadius: 4,
                                border: '1px solid rgba(255, 152, 0, 0.3)'
                            }}>
                                ⚡ TACTICAL HUD
                            </span>
                        )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {!esMovil && <OfflineStatusPill />}
                        <div style={{ fontSize: 12.5, color: 'var(--color-text-on-dark-muted)', fontWeight: 500, textTransform: 'capitalize' }}>
                            📅 {fechaHoyFormato}
                        </div>
                        <button
                            type="button"
                            onClick={toggleHighVisibility}
                            className="btn btn-ghost btn-sm"
                            style={{
                                background: highVisibility ? '#FACC15' : 'transparent',
                                color: highVisibility ? '#000000' : 'var(--color-text-on-dark)',
                                borderColor: highVisibility ? '#FACC15' : 'rgba(255, 255, 255, 0.22)',
                                fontSize: 12,
                                fontWeight: 700,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5
                            }}
                            title="Activar/Desactivar contraste alto y letras más grandes para mejor lectura"
                        >
                            👁️ {highVisibility ? 'Lectura Fácil ✓' : 'Lectura Fácil'}
                        </button>
                        <button
                            type="button"
                            onClick={() => setModalPrefsAbierto(true)}
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--color-text-on-dark)', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                            ⚙️ Preferencias
                        </button>
                        {!esMovil && <NotificacionesDropdown />}
                    </div>
                </div>

                <div key={location.pathname} className="page-enter" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <Outlet />
                </div>
            </main>

            {/* ASISTENTE INTELIGENTE CON VOZ "JARVIS" (OMNIPRESENTE) */}
            <JarvisWidget />

            {/* MODAL DE PREFERENCIAS */}
            <PreferenciasModal
                isOpen={modalPrefsAbierto}
                onClose={() => setModalPrefsAbierto(false)}
            />

            {/* BUSCADOR RÁPIDO GLOBAL (CTRL+K) */}
            <QuickSearchModal
                isOpen={quickSearchOpen}
                onClose={() => setQuickSearchOpen(false)}
                navItems={NAV_ITEMS}
                tienePermiso={tienePermiso}
                usuario={usuario}
                toggleHighVisibility={toggleHighVisibility}
                highVisibility={highVisibility}
            />

            {/* BARRA INFERIOR DE ACCESO RÁPIDO PARA CELULARES */}
            <nav className="mobile-bottom-bar no-print">
                <NavLink to="/" end className={({ isActive }) => `bottom-tab ${isActive ? 'active' : ''}`}>
                    <IconDashboard />
                    <span>Panel</span>
                </NavLink>
                {usuario?.rol === 'repartidor' ? (
                    <>
                        <NavLink to="/mi-ruta" className={({ isActive }) => `bottom-tab ${isActive ? 'active' : ''}`}>
                            <IconCamion />
                            <span>Mi Ruta</span>
                        </NavLink>
                        <NavLink to="/pagos-mp" className={({ isActive }) => `bottom-tab ${isActive ? 'active' : ''}`}>
                            <IconBanco />
                            <span>Pagos MP</span>
                        </NavLink>
                        <NavLink to="/remitos" className={({ isActive }) => `bottom-tab ${isActive ? 'active' : ''}`}>
                            <IconRemito />
                            <span>Remitos</span>
                        </NavLink>
                    </>
                ) : usuario?.rol === 'deposito' ? (
                    <>
                        <NavLink to="/deposito-kanban" className={({ isActive }) => `bottom-tab ${isActive ? 'active' : ''}`}>
                            <IconCamion />
                            <span>Depósito</span>
                        </NavLink>
                        <NavLink to="/logistica" className={({ isActive }) => `bottom-tab ${isActive ? 'active' : ''}`}>
                            <IconRecepcion />
                            <span>Logística</span>
                        </NavLink>
                        <NavLink to="/productos" className={({ isActive }) => `bottom-tab ${isActive ? 'active' : ''}`}>
                            <IconProducto />
                            <span>Stock</span>
                        </NavLink>
                    </>
                ) : (
                    <>
                        <NavLink to="/remitos" className={({ isActive }) => `bottom-tab ${isActive ? 'active' : ''}`}>
                            <IconRemito />
                            <span>Remitos</span>
                        </NavLink>
                        {tienePermiso('/logistica') ? (
                            <NavLink to="/logistica" className={({ isActive }) => `bottom-tab ${isActive ? 'active' : ''}`}>
                                <IconRecepcion />
                                <span>Logística</span>
                            </NavLink>
                        ) : (
                            <NavLink to="/pedidos-web" className={({ isActive }) => `bottom-tab ${isActive ? 'active' : ''}`}>
                                <IconCarrito />
                                <span>Pedidos</span>
                            </NavLink>
                        )}
                        <NavLink to="/productos" className={({ isActive }) => `bottom-tab ${isActive ? 'active' : ''}`}>
                            <IconProducto />
                            <span>Stock</span>
                        </NavLink>
                    </>
                )}
                <button
                    type="button"
                    className={`bottom-tab ${menuAbierto ? 'active' : ''}`}
                    onClick={() => setMenuAbierto(!menuAbierto)}
                >
                    <IconMenu />
                    <span>Más</span>
                </button>
            </nav>
        </div>
    );
}
