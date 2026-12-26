import { useEffect, useState, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import client from '../api/client';
import { useAuth } from '../context/AuthContext';
import useKanbanSocket from '../hooks/useKanbanSocket';
import Modal from '../components/Modal';
import ProductPicker from '../components/ProductPicker';
import ClientPicker from '../components/ClientPicker';
import RemitoImprimible from '../components/RemitoImprimible';
import HojaDeRutaModal from '../components/HojaDeRutaModal';
import VoiceSearchButton from '../components/VoiceSearchButton';
import EtiquetaDespachoModal from '../components/EtiquetaDespachoModal';
import MercadoPagoLiveModal from '../components/MercadoPagoLiveModal';
import LinkPagoMPModal from '../components/LinkPagoMPModal';
import { IconPlus, IconBuscar } from '../components/Icons';
import { getFechaHoyLocal, formatearFecha, esFechaDeHoy, esFechaDeEsteMes, getNombreMesActual } from '../utils/fechas';
import { ZONAS_MACRO, FRANJAS_HORARIAS, clasificarMacroZona } from '../utils/geocoding';
import { exportarRemitoAWord } from '../utils/remitoWordExport';
import { getLocalOrderById, mirrorOrderDetail } from '../db/localDb';

const REMITOS_VISTA_KEY = 'mixpoint_remitos_vista';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(n || 0);

const esCantidadDistintaDeUno = (cant) => {
    if (cant === '' || cant === null || cant === undefined) return false;
    const n = Number(cant);
    return Number.isFinite(n) && n > 0 && Math.abs(n - 1) > 1e-9;
};

// Definición de los 7 estados del pipeline de pedidos Mix Point
export const ESTADOS = {
    pendiente: { label: 'Pendiente', badgeClass: 'badge-status-pendiente', icon: '🟡' },
    en_preparacion: { label: 'En Preparación', badgeClass: 'badge-status-preparacion', icon: '🔵' },
    esperando_pago: { label: 'Esperando Pago', badgeClass: 'badge-status-esperando-pago', icon: '🟣' },
    en_camino: { label: 'En Camino', badgeClass: 'badge-status-camino', icon: '🟠' },
    entregado: { label: 'Entregado', badgeClass: 'badge-status-entregado', icon: '🟢' },
    facturado: { label: 'Facturado', badgeClass: 'badge-status-facturado', icon: '🔷' },
    cancelado: { label: 'Cancelado', badgeClass: 'badge-status-cancelado', icon: '🔴' },
    anulado: { label: 'Anulado', badgeClass: 'badge-status-cancelado', icon: '🔴' }
};

// Definición de los estados de validación y cobranza de pago
export const ESTADOS_PAGO = {
    pendiente: { label: '⏳ Pago Pendiente', badgeClass: 'badge-pago-pendiente', color: '#B45309', bg: '#FFFBEB', border: '#FDE68A' },
    pagado: { label: '✓ Pagado / Validado', badgeClass: 'badge-pago-validado', color: '#047857', bg: '#ECFDF5', border: '#A7F3D0' },
    parcial: { label: '🌓 Pago Parcial', badgeClass: 'badge-pago-parcial', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
    en_revision: { label: '🔍 En Revisión', badgeClass: 'badge-pago-revision', color: '#6D28D9', bg: '#F5F3FF', border: '#DDD6FE' },
    cuenta_corriente: { label: '📑 A Cuenta Cte.', badgeClass: 'badge-pago-cta', color: '#475569', bg: '#F8FAFC', border: '#CBD5E1' },
    bonificado: { label: '🎁 Bonificado / 100%', badgeClass: 'badge-pago-bonificado', color: '#0D9488', bg: '#F0FDFA', border: '#99F6E4' }
};

export const PIPELINE_STEPS = [
    'pendiente',
    'en_preparacion',
    'esperando_pago',
    'en_camino',
    'entregado',
    'facturado'
];

export function buildWhatsAppLink(remito) {
    let tel = (remito.cliente_telefono || '').replace(/\D/g, '');
    if (tel.startsWith('0')) tel = tel.slice(1);
    if (tel.startsWith('15')) tel = '11' + tel.slice(2);
    if (!tel.startsWith('549') && tel.length >= 10) tel = '549' + tel;
    if (!tel) tel = '5491157077061'; // Línea oficial Mix Point

    const estadoLabel = ESTADOS[remito.estado]?.label || remito.estado;
    const msg = `¡Hola ${remito.cliente_nombre || 'Cliente'}! Tu pedido #${remito.numero} de Mix Point se encuentra en estado: *${estadoLabel.toUpperCase()}*.\nTotal: ${fmtMoney(remito.total)}\nDatos de pago por transferencia:\nAlias: *mixpoint2026*\nLínea oficial WhatsApp: +54 9 11 5707-7061\n¡Muchas gracias por elegir Mix Point!`;

    return `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`;
}

export default function Remitos() {
    const { usuario, tienePermiso } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();
    const [remitos, setRemitos] = useState([]);
    const [clientes, setClientes] = useState([]);
    const [productos, setProductos] = useState([]);
    const [q, setQ] = useState(() => searchParams.get('q') || '');
    const [debouncedQ, setDebouncedQ] = useState(() => (searchParams.get('q') || '').trim().toLowerCase());
    const [estadoFiltro, setEstadoFiltro] = useState(() => searchParams.get('estado') || '');
    const [estadoPagoFiltro, setEstadoPagoFiltro] = useState('');
    const [zonaFiltro, setZonaFiltro] = useState(() => searchParams.get('zona') || '');
    const [filtroPeriodo, setFiltroPeriodo] = useState('mes'); // 'mes' | 'pendientes' | 'preparacion' | 'camino' | 'entregados' | 'hoy' | 'todos'
    const [modoVista, setModoVista] = useState(() => {
        try {
            const saved = localStorage.getItem(REMITOS_VISTA_KEY);
            return saved === 'tabla' || saved === 'tarjetas' ? saved : 'tarjetas';
        } catch {
            return 'tarjetas';
        }
    });
    const [remitoDuplicadoOrigen, setRemitoDuplicadoOrigen] = useState(null);
    const [duplicandoId, setDuplicandoId] = useState(null);
    const [loading, setLoading] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const rowKeyRef = useRef(1);
    const lastLocalMutationRef = useRef(0);
    const socketTimerRef = useRef(null);
    const nextRowKey = useCallback(() => `row_${rowKeyRef.current++}`, []);
    const [modalOpen, setModalOpen] = useState(false);
    const [clienteRapidoOpen, setClienteRapidoOpen] = useState(false);
    const [detalle, setDetalle] = useState(null);
    const [remitoParaImprimir, setRemitoParaImprimir] = useState(null);
    const [hojaDeRutaOpen, setHojaDeRutaOpen] = useState(false);
    const [etiquetaModalRemito, setEtiquetaModalRemito] = useState(null);
    const [mpModalOpen, setMpModalOpen] = useState(false);
    const [mpRemitoTarget, setMpRemitoTarget] = useState(null);
    const [linkMpRemito, setLinkMpRemito] = useState(null);
    const [remitoRecienCreado, setRemitoRecienCreado] = useState(null);
    const [seleccionados, setSeleccionados] = useState([]);
    const [error, setError] = useState('');
    const [cambiandoEstadoId, setCambiandoEstadoId] = useState(null);

    // Formulario de Remito
    const [clienteId, setClienteId] = useState('');
    const [fecha, setFecha] = useState(getFechaHoyLocal());
    const [direccion, setDireccion] = useState('');
    const [transportista, setTransportista] = useState('');
    const [bultosForm, setBultosForm] = useState(1);
    const [pesoKgForm, setPesoKgForm] = useState('');
    const [observaciones, setObservaciones] = useState('');
    const [fechaEntregaProg, setFechaEntregaProg] = useState('');
    const [franjaHorariaForm, setFranjaHorariaForm] = useState('');
    const [horarioEntregaForm, setHorarioEntregaForm] = useState('');
    const [zonaEntregaForm, setZonaEntregaForm] = useState('');
    const [permitirSinStock, setPermitirSinStock] = useState(true);
    const [descuentoPorcentaje, setDescuentoPorcentaje] = useState(0);
    const [tipoDescuento, setTipoDescuento] = useState('porcentaje'); // 'porcentaje' | 'monto'
    const [descuentoMonto, setDescuentoMonto] = useState('');
    const [items, setItems] = useState([{ _rowKey: 'row_init', producto_id: '', cantidad: '', precio_unitario: '', unidad_medida: 'kg' }]);

    // Formulario de Edición de Remito (Transaccional ACID)
    const [remitoParaEditar, setRemitoParaEditar] = useState(null);
    const [editItems, setEditItems] = useState([]);
    const [editForm, setEditForm] = useState({
        cliente_id: '',
        fecha: '',
        direccion_entrega: '',
        transportista: '',
        bultos: 1,
        peso_kg: '',
        valor_declarado: '',
        observaciones: '',
        fecha_entrega_programada: '',
        franja_horaria: '',
        horario_entrega: '',
        zona_entrega: '',
        descuento_porcentaje: 0,
        permitir_sin_stock: true,
        motivo_edicion: ''
    });
    const [guardandoEdicion, setGuardandoEdicion] = useState(false);
    const [errorEdicion, setErrorEdicion] = useState('');

    // Formulario Cliente Rápido al Vuelo
    const [nuevoCliente, setNuevoCliente] = useState({
        razon_social: '',
        telefono: '',
        direccion: '',
        cuit: '',
        lista_precio: 'general',
        segmento: 'Comercio'
    });
    const [guardandoCliente, setGuardandoCliente] = useState(false);
    const [errorClienteRapido, setErrorClienteRapido] = useState('');

    useEffect(() => {
        try { localStorage.setItem(REMITOS_VISTA_KEY, modoVista); } catch {}
    }, [modoVista]);

    useEffect(() => {
        const t = setTimeout(() => setDebouncedQ(q.trim().toLowerCase()), 350);
        return () => clearTimeout(t);
    }, [q]);

    const cargar = useCallback(async () => {
        setLoading(true);
        try {
            const hoy = getFechaHoyLocal();
            const desde = filtroPeriodo === 'todos'
                ? undefined
                : `${hoy.slice(0, 7)}-01`;
            const { data } = await client.get('/remitos', {
                params: {
                    estado: estadoFiltro || undefined,
                    estado_pago: estadoPagoFiltro || undefined,
                    desde
                }
            });
            setRemitos(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error('Error al cargar remitos:', err);
        } finally {
            setLoading(false);
        }
    }, [estadoFiltro, estadoPagoFiltro, filtroPeriodo]);

    async function cargarClientesYProductos() {
        try {
            const [cRes, pRes] = await Promise.all([
                client.get('/clientes', { params: { activo: 1 } }),
                client.get('/productos', { params: { activo: 1, compact: 1 } })
            ]);
            setClientes(cRes.data);
            setProductos(pRes.data);
        } catch (err) {
            console.error('Error al cargar clientes y productos:', err);
        }
    }

    useEffect(() => {
        cargarClientesYProductos();
    }, []);

    useEffect(() => {
        cargar();
    }, [cargar]);

    useEffect(() => () => {
        if (socketTimerRef.current) clearTimeout(socketTimerRef.current);
    }, []);

    const handleSocketRemito = useCallback(async (evento, payload) => {
        if (!['remito:editado', 'remito:creado', 'remito:estado_cambiado'].includes(evento)) return;
        const editedId = payload?.id ? Number(payload.id) : null;
        if (Date.now() - lastLocalMutationRef.current >= 1500) {
            if (socketTimerRef.current) clearTimeout(socketTimerRef.current);
            socketTimerRef.current = setTimeout(() => {
                cargar();
            }, 500);
        }
        if (!editedId) return;

        if ((detalle && Number(detalle.id) === editedId) || (remitoParaImprimir && Number(remitoParaImprimir.id) === editedId)) {
            if (Date.now() - lastLocalMutationRef.current < 1500) return;
            try {
                const { data } = await client.get(`/remitos/${editedId}`, { params: { _t: Date.now() } });
                setDetalle(prev => (prev && Number(prev.id) === editedId ? data : prev));
                setRemitoParaImprimir(prev => (prev && Number(prev.id) === editedId ? data : prev));
            } catch {}
        }
    }, [cargar, detalle, remitoParaImprimir]);

    useKanbanSocket(handleSocketRemito);

    // Métricas del Mes Actual (por defecto muestra todo lo del mes en curso; anulados/cancelados se excluyen del monto facturado)
    const esRemitoActivo = r => !['anulado', 'cancelado'].includes(r.estado);
    const remitosMes = remitos.filter(r => esFechaDeEsteMes(r.fecha));
    const remitosMesActivos = remitosMes.filter(esRemitoActivo);
    const canceladosMes = remitosMes.filter(r => !esRemitoActivo(r));
    const pendientesMes = remitosMes.filter(r => r.estado === 'pendiente');
    const preparacionMes = remitosMes.filter(r => r.estado === 'en_preparacion');
    const caminoMes = remitosMes.filter(r => r.estado === 'en_camino');
    const entregadosMes = remitosMes.filter(r => r.estado === 'entregado');
    const totalMontoMes = remitosMesActivos.reduce((acc, r) => acc + (Number(r.total) || 0), 0);

    // Métricas del Día (Hoy)
    const remitosHoy = remitos.filter(r => esFechaDeHoy(r.fecha));
    const remitosHoyActivos = remitosHoy.filter(esRemitoActivo);
    const canceladosHoy = remitosHoy.filter(r => !esRemitoActivo(r));
    const totalMontoHoy = remitosHoyActivos.reduce((acc, r) => acc + (Number(r.total) || 0), 0);

    let remitosFiltradosPorPeriodo = remitosMes;
    if (filtroPeriodo === 'mes') {
        remitosFiltradosPorPeriodo = remitosMes;
    } else if (filtroPeriodo === 'pendientes') {
        remitosFiltradosPorPeriodo = remitosMes.filter(r => r.estado === 'pendiente');
    } else if (filtroPeriodo === 'preparacion') {
        remitosFiltradosPorPeriodo = remitosMes.filter(r => r.estado === 'en_preparacion');
    } else if (filtroPeriodo === 'camino') {
        remitosFiltradosPorPeriodo = remitosMes.filter(r => r.estado === 'en_camino');
    } else if (filtroPeriodo === 'entregados') {
        remitosFiltradosPorPeriodo = remitosMes.filter(r => r.estado === 'entregado');
    } else if (filtroPeriodo === 'hoy') {
        remitosFiltradosPorPeriodo = remitosHoy;
    } else if (filtroPeriodo === 'todos') {
        remitosFiltradosPorPeriodo = remitos;
    }

    const remitosFiltradosPorZona = zonaFiltro
        ? remitosFiltradosPorPeriodo.filter(r => clasificarMacroZona(r) === zonaFiltro)
        : remitosFiltradosPorPeriodo;

    const remitosFiltrados = debouncedQ
        ? remitosFiltradosPorZona.filter(r => (r.cliente_nombre && r.cliente_nombre.toLowerCase().includes(debouncedQ)) || (r.numero && r.numero.toLowerCase().includes(debouncedQ)))
        : remitosFiltradosPorZona;

    const hayFiltrosActivos = Boolean(q || estadoFiltro || estadoPagoFiltro || zonaFiltro);

    function limpiarFiltros() {
        setQ('');
        setDebouncedQ('');
        setEstadoFiltro('');
        setEstadoPagoFiltro('');
        setZonaFiltro('');
    }

    function abrirNuevo() {
        setRemitoDuplicadoOrigen(null);
        setClienteId('');
        setFecha(getFechaHoyLocal());
        setDireccion('');
        setTransportista('');
        setBultosForm(1);
        setPesoKgForm('');
        setObservaciones('');
        setFechaEntregaProg('');
        setFranjaHorariaForm('');
        setHorarioEntregaForm('');
        setZonaEntregaForm('');
        setPermitirSinStock(true);
        setDescuentoPorcentaje(0);
        setTipoDescuento('porcentaje');
        setDescuentoMonto('');
        setItems([{ _rowKey: nextRowKey(), producto_id: '', cantidad: '', precio_unitario: '', unidad_medida: 'kg' }]);
        setError('');
        setModalOpen(true);
    }

    async function duplicarRemito(r) {
        if (!r?.id || duplicandoId) return;
        setDuplicandoId(r.id);
        setError('');
        try {
            let data = null;
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                data = (await getLocalOrderById(r.id)) || r;
            } else {
                try {
                    const res = await client.get(`/remitos/${r.id}`, { params: { _t: Date.now() } });
                    data = res.data;
                } catch {
                    data = (await getLocalOrderById(r.id)) || r;
                }
            }
            const clienteObj = clientes.find(c => Number(c.id) === Number(data.cliente_id)) || null;
            const descMontoNum = Number(data.descuento_monto) || 0;
            const descPctNum = Number(data.descuento_porcentaje) || 0;
            const usaMontoFijo = descMontoNum > 0 && descPctNum === 0;

            setRemitoDuplicadoOrigen(data.numero || `#${data.id}`);
            setClienteId(data.cliente_id ? String(data.cliente_id) : '');
            setFecha(getFechaHoyLocal());
            setDireccion(data.direccion_entrega || clienteObj?.direccion || '');
            setTransportista(data.transportista || '');
            setBultosForm(Number(data.bultos) || 1);
            setPesoKgForm(data.peso_kg !== null && data.peso_kg !== undefined ? String(data.peso_kg) : '');
            setObservaciones(data.observaciones || '');
            setFechaEntregaProg('');
            setFranjaHorariaForm(data.franja_horaria || '');
            setHorarioEntregaForm(data.horario_entrega || '');
            setZonaEntregaForm(data.zona_entrega || '');
            setPermitirSinStock(true);
            setTipoDescuento(usaMontoFijo ? 'monto' : 'porcentaje');
            setDescuentoPorcentaje(usaMontoFijo ? 0 : descPctNum);
            setDescuentoMonto(usaMontoFijo ? String(descMontoNum) : '');

            if (Array.isArray(data.items) && data.items.length > 0) {
                setItems(data.items.map(it => {
                    const prod = productos.find(p => Number(p.id) === Number(it.producto_id)) || null;
                    const cantNum = Number(it.cantidad) || 0;
                    const precioVigente = prod
                        ? (calcularPrecioSugerido(prod, cantNum, clienteObj) || Number(it.precio_unitario) || 0)
                        : (Number(it.precio_unitario) || 0);
                    return {
                        _rowKey: nextRowKey(),
                        producto_id: String(it.producto_id || ''),
                        cantidad: it.cantidad !== undefined && it.cantidad !== null ? String(it.cantidad) : '',
                        precio_unitario: String(precioVigente),
                        unidad_medida: it.unidad_medida || prod?.unidad_medida || 'kg'
                    };
                }));
            } else {
                setItems([{ _rowKey: nextRowKey(), producto_id: '', cantidad: '', precio_unitario: '', unidad_medida: 'kg' }]);
            }
            setModalOpen(true);
        } catch (err) {
            alert(err.response?.data?.error || 'No se pudo cargar el remito para repetir.');
        } finally {
            setDuplicandoId(null);
        }
    }

    // Sugiere el precio unitario según cliente o cantidad por escala mayorista respetando el Excel base
    function calcularPrecioSugerido(prod, cant, clienteObj) {
        if (!prod) return 0;
        const c = Number(cant) || 0;
        const lista = clienteObj?.lista_precio;

        if (lista === 'treintaKg') {
            if (Number(prod.precio_30kg) > 0) return Number(prod.precio_30kg);
            if (Number(prod.precio_25kg) > 0) return Number(prod.precio_25kg);
            if (Number(prod.precio_10kg) > 0) return Number(prod.precio_10kg);
            if (Number(prod.precio_5kg) > 0) return Number(prod.precio_5kg);
        } else if (lista === 'veinticincoKg') {
            if (Number(prod.precio_25kg) > 0) return Number(prod.precio_25kg);
            if (Number(prod.precio_10kg) > 0) return Number(prod.precio_10kg);
            if (Number(prod.precio_5kg) > 0) return Number(prod.precio_5kg);
        } else if (lista === 'diezKg') {
            if (Number(prod.precio_10kg) > 0) return Number(prod.precio_10kg);
            if (Number(prod.precio_5kg) > 0) return Number(prod.precio_5kg);
        } else if (lista === 'cincoKg') {
            if (Number(prod.precio_5kg) > 0) return Number(prod.precio_5kg);
        }

        // Por volumen si no está forzado por lista
        if (c >= 30 && Number(prod.precio_30kg) > 0) return Number(prod.precio_30kg);
        if (c >= 25 && Number(prod.precio_25kg) > 0) return Number(prod.precio_25kg);
        if (c >= 10 && Number(prod.precio_10kg) > 0) return Number(prod.precio_10kg);
        if (c >= 5 && Number(prod.precio_5kg) > 0) return Number(prod.precio_5kg);

        return Number(prod.precio_venta) || Number(prod.precio_5kg) || 0;
    }

    function handleSelectProducto(index, prodId, prod) {
        const clienteActual = clientes.find(c => c.id === Number(clienteId));
        setItems(prev => prev.map((item, idx) => (
            idx !== index
                ? item
                : {
                    ...item,
                    producto_id: String(prodId),
                    unidad_medida: prod?.unidad_medida || 'kg',
                    precio_unitario: calcularPrecioSugerido(prod, item.cantidad, clienteActual)
                }
        )));
    }

    function actualizarCantidad(index, cant) {
        const clienteActual = clientes.find(c => c.id === Number(clienteId));
        setItems(prev => prev.map((item, idx) => {
            if (idx !== index) return item;
            const prod = productos.find(p => p.id === Number(item.producto_id));
            return {
                ...item,
                cantidad: cant,
                precio_unitario: prod ? calcularPrecioSugerido(prod, cant, clienteActual) : item.precio_unitario
            };
        }));
    }

    function actualizarPrecioManual(index, precio) {
        setItems(prev => prev.map((item, idx) => (idx === index ? { ...item, precio_unitario: precio } : item)));
    }

    function agregarItem() {
        setItems(prev => [...prev, { _rowKey: nextRowKey(), producto_id: '', cantidad: '', precio_unitario: '', unidad_medida: 'kg' }]);
    }

    function quitarItem(i) {
        setItems(prev => prev.filter((_, idx) => idx !== i));
    }

    // Cálculos de totales con soporte para % y monto fijo en $
    const subtotalBruto = items.reduce((acc, it) => acc + (Number(it.cantidad) || 0) * (Number(it.precio_unitario) || 0), 0);
    const montoDescuento = tipoDescuento === 'monto'
        ? Math.min(subtotalBruto, Math.max(0, Number(descuentoMonto) || 0))
        : Math.round((subtotalBruto * (Math.max(0, Math.min(100, Number(descuentoPorcentaje) || 0)) / 100)) * 100) / 100;
    const totalFinal = Math.max(0, subtotalBruto - montoDescuento);

    useEffect(() => {
        const estadoParam = searchParams.get('estado');
        const zonaParam = searchParams.get('zona');
        const qParam = searchParams.get('q');
        const nuevoParam = searchParams.get('nuevo');
        const clienteIdParam = searchParams.get('cliente_id');
        const verParam = searchParams.get('ver');

        if (estadoParam !== null) {
            setEstadoFiltro(estadoParam);
            setFiltroPeriodo(prev => (['pendientes', 'preparacion', 'camino', 'entregados'].includes(prev) ? 'mes' : prev));
        }
        if (zonaParam !== null) {
            setZonaFiltro(zonaParam);
        }
        if (qParam !== null) {
            setQ(qParam);
        }
        if (nuevoParam === '1') {
            abrirNuevo();
            if (clienteIdParam && Number.isFinite(Number(clienteIdParam))) {
                setClienteId(String(clienteIdParam));
                const cMatch = clientes.find(x => Number(x.id) === Number(clienteIdParam));
                if (cMatch?.direccion) setDireccion(cMatch.direccion);
            }
        }
        if (verParam && Number.isFinite(Number(verParam))) {
            verDetalle({ id: Number(verParam) });
        }

        if (nuevoParam === '1' || verParam || clienteIdParam) {
            const next = new URLSearchParams(searchParams);
            next.delete('nuevo');
            next.delete('cliente_id');
            next.delete('ver');
            setSearchParams(next, { replace: true });
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchParams]);

    // Completar dirección si ?nuevo=1&cliente_id=X llegó antes que la lista de clientes
    useEffect(() => {
        if (!modalOpen || !clienteId || direccion) return;
        const cMatch = clientes.find(x => Number(x.id) === Number(clienteId));
        if (cMatch?.direccion) setDireccion(cMatch.direccion);
    }, [modalOpen, clienteId, clientes, direccion]);

    async function guardar(e) {
        e.preventDefault();
        if (guardando) return;
        setError('');
        const itemsValidos = items.filter(it => Number(it.producto_id) > 0 && Number(it.cantidad) > 0);
        if (!clienteId || itemsValidos.length === 0) {
            setError('Elegí un cliente y al menos un producto con cantidad válida.');
            return;
        }

        setGuardando(true);
        try {
            const { data } = await client.post('/remitos', {
                cliente_id: Number(clienteId),
                fecha,
                direccion_entrega: direccion,
                transportista,
                bultos: Number(bultosForm) || 1,
                peso_kg: pesoKgForm ? Number(pesoKgForm) : undefined,
                observaciones,
                fecha_entrega_programada: fechaEntregaProg || undefined,
                franja_horaria: franjaHorariaForm || undefined,
                horario_entrega: horarioEntregaForm || undefined,
                zona_entrega: zonaEntregaForm || undefined,
                permitir_sin_stock: permitirSinStock,
                descuento_porcentaje: tipoDescuento === 'porcentaje' ? (Number(descuentoPorcentaje) || 0) : 0,
                descuento_monto: tipoDescuento === 'monto' ? (Number(descuentoMonto) || 0) : 0,
                items: itemsValidos.map(it => ({
                    producto_id: Number(it.producto_id),
                    cantidad: Number(it.cantidad),
                    precio_unitario: Number(it.precio_unitario) || 0
                }))
            });

            lastLocalMutationRef.current = Date.now();
            setModalOpen(false);
            setRemitoDuplicadoOrigen(null);
            let remitoCompleto = data;
            if (!Array.isArray(data?.items)) {
                try {
                    const resDet = await client.get(`/remitos/${data.id}`);
                    remitoCompleto = resDet.data;
                } catch {}
            }
            mirrorOrderDetail(remitoCompleto).catch(() => {});
            setRemitos(prev => [remitoCompleto, ...prev.filter(r => Number(r.id) !== Number(remitoCompleto.id))]);
            setRemitoRecienCreado(remitoCompleto);
        } catch (err) {
            setError(err.response?.data?.error || 'Error al crear el remito.');
        } finally {
            setGuardando(false);
        }
    }

    async function guardarClienteRapido(e) {
        e.preventDefault();
        setErrorClienteRapido('');
        if (!nuevoCliente.razon_social.trim()) {
            setErrorClienteRapido('La Razón Social o Nombre del cliente es obligatorio.');
            return;
        }

        setGuardandoCliente(true);
        try {
            const { data: creado } = await client.post('/clientes/rapido', nuevoCliente);
            // Recargar lista y auto-seleccionar
            const { data: todos } = await client.get('/clientes', { params: { activo: 1 } });
            setClientes(todos);
            setClienteId(String(creado.id));
            if (creado.direccion) setDireccion(creado.direccion);
            setClienteRapidoOpen(false);
            setNuevoCliente({ razon_social: '', telefono: '', direccion: '', cuit: '', lista_precio: 'general', segmento: 'Comercio' });
        } catch (err) {
            setErrorClienteRapido(err.response?.data?.error || 'Error al crear el cliente.');
        } finally {
            setGuardandoCliente(false);
        }
    }

    async function verDetalle(r) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            const local = (await getLocalOrderById(r.id)) || r;
            setDetalle(local);
            return;
        }
        try {
            const { data } = await client.get(`/remitos/${r.id}`, { params: { _t: Date.now() } });
            setDetalle(data);
        } catch {
            setDetalle((await getLocalOrderById(r.id)) || r);
        }
    }

    async function imprimirRemito(id) {
        const enMemoria = remitos.find((item) => Number(item.id) === Number(id)) || null;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            const local = (await getLocalOrderById(id)) || enMemoria;
            if (local) setRemitoParaImprimir(local);
            return;
        }
        try {
            const { data } = await client.get(`/remitos/${id}`, { params: { _t: Date.now() } });
            setRemitoParaImprimir(data);
        } catch {
            const local = (await getLocalOrderById(id)) || enMemoria;
            if (local) setRemitoParaImprimir(local);
        }
    }

    async function abrirEtiquetas(r) {
        const enMemoria = r?.numero ? r : (remitos.find((item) => Number(item.id) === Number(r?.id)) || r);
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            const local = (await getLocalOrderById(r.id)) || enMemoria;
            setEtiquetaModalRemito(local);
            return;
        }
        try {
            const { data } = await client.get(`/remitos/${r.id}`, { params: { _t: Date.now() } });
            setEtiquetaModalRemito(data);
        } catch {
            setEtiquetaModalRemito((await getLocalOrderById(r.id)) || enMemoria);
        }
    }

    async function cambiarEstado(id, nuevoEstado) {
        if (cambiandoEstadoId) return;
        setCambiandoEstadoId(id);
        try {
            const { data } = await client.put(`/remitos/${id}/estado`, { estado: nuevoEstado });
            lastLocalMutationRef.current = Date.now();
            setRemitos(prev => prev.map(r => (Number(r.id) === Number(id) ? { ...r, estado: nuevoEstado, ...(data?.id ? data : {}) } : r)));
            setDetalle(prev => (prev && Number(prev.id) === Number(id) ? { ...prev, estado: nuevoEstado, ...(data?.id ? data : {}) } : prev));
            setRemitoParaImprimir(prev => (prev && Number(prev.id) === Number(id) ? { ...prev, estado: nuevoEstado, ...(data?.id ? data : {}) } : prev));
        } catch (err) {
            alert(err.response?.data?.error || 'Error al actualizar estado del pedido.');
        } finally {
            setCambiandoEstadoId(null);
        }
    }

    async function cambiarEstadoPago(id, nuevoEstadoPago) {
        if (cambiandoEstadoId) return;
        setCambiandoEstadoId(`pago-${id}`);
        try {
            const { data } = await client.put(`/remitos/${id}/estado-pago`, { estado_pago: nuevoEstadoPago });
            lastLocalMutationRef.current = Date.now();
            const patch = {
                estado_pago: nuevoEstadoPago,
                pago_validado: nuevoEstadoPago === 'pagado',
                ...(data?.id ? data : {})
            };
            setRemitos(prev => prev.map(r => (Number(r.id) === Number(id) ? { ...r, ...patch } : r)));
            setDetalle(prev => (prev && Number(prev.id) === Number(id) ? { ...prev, ...patch } : prev));
            setRemitoParaImprimir(prev => (prev && Number(prev.id) === Number(id) ? { ...prev, ...patch } : prev));
        } catch (err) {
            alert(err.response?.data?.error || 'Error al actualizar estado de pago.');
        } finally {
            setCambiandoEstadoId(null);
        }
    }

    async function exportarRemitoAWordConDatos(r) {
        try {
            const { data } = await client.get(`/remitos/${r.id}`, { params: { _t: Date.now() } });
            exportarRemitoAWord(data);
        } catch (e) {
            exportarRemitoAWord(r);
        }
    }

    async function abrirEditarRemito(r) {
        if (['anulado', 'cancelado'].includes(r.estado)) {
            alert(`No se puede editar el remito #${r.numero} porque está ${r.estado}.`);
            return;
        }
        setErrorEdicion('');
        try {
            const { data } = await client.get(`/remitos/${r.id}`, { params: { _t: Date.now() } });
            const idsFaltantes = (data.items || []).some(it => !productos.some(p => Number(p.id) === Number(it.producto_id)));
            if (idsFaltantes) {
                cargarClientesYProductos();
            }
            setRemitoParaEditar(data);
            const descMontoNum = Number(data.descuento_monto) || 0;
            const descPctNum = Number(data.descuento_porcentaje) || 0;
            const usaMontoFijo = descMontoNum > 0 && descPctNum === 0;
            setEditForm({
                cliente_id: String(data.cliente_id || ''),
                fecha: data.fecha ? String(data.fecha).slice(0, 10) : getFechaHoyLocal(),
                direccion_entrega: data.direccion_entrega || '',
                transportista: data.transportista || '',
                bultos: data.bultos || 1,
                peso_kg: data.peso_kg !== null && data.peso_kg !== undefined ? String(data.peso_kg) : '',
                valor_declarado: data.valor_declarado !== null && data.valor_declarado !== undefined ? String(data.valor_declarado) : '',
                observaciones: data.observaciones || '',
                fecha_entrega_programada: data.fecha_entrega_programada ? String(data.fecha_entrega_programada).slice(0, 10) : '',
                franja_horaria: data.franja_horaria || '',
                horario_entrega: data.horario_entrega || '',
                zona_entrega: data.zona_entrega || '',
                descuento_porcentaje: descPctNum,
                tipo_descuento: usaMontoFijo ? 'monto' : 'porcentaje',
                descuento_monto: usaMontoFijo ? String(descMontoNum) : '',
                permitir_sin_stock: true,
                motivo_edicion: ''
            });
            if (data.items && data.items.length) {
                setEditItems(data.items.map(it => ({
                    _rowKey: nextRowKey(),
                    producto_id: String(it.producto_id),
                    cantidad: it.cantidad,
                    precio_unitario: it.precio_unitario,
                    unidad_medida: it.unidad_medida || 'kg',
                    descripcion: it.descripcion || ''
                })));
            } else {
                setEditItems([{ _rowKey: nextRowKey(), producto_id: '', cantidad: '', precio_unitario: '', unidad_medida: 'kg', descripcion: '' }]);
            }
        } catch (err) {
            alert('Error al cargar datos del remito para editar: ' + (err.response?.data?.error || err.message));
        }
    }

    function agregarEditItem() {
        setEditItems(prev => [...prev, { _rowKey: nextRowKey(), producto_id: '', cantidad: '1', precio_unitario: '', unidad_medida: 'kg', descripcion: '' }]);
    }

    function quitarEditItem(i) {
        setEditItems(prev => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== i)));
    }

    function handleSelectProductoEdit(index, prodId, prod) {
        const clienteActual = clientes.find(c => c.id === Number(editForm.cliente_id || remitoParaEditar?.cliente_id));
        const prodObj = prod || productos.find(p => p.id === Number(prodId));
        setEditItems(prev => prev.map((item, idx) => {
            if (idx !== index) return item;
            const cant = Number(item.cantidad) || 1;
            const sugerido = calcularPrecioSugerido(prodObj, cant, clienteActual);
            return {
                ...item,
                producto_id: String(prodId),
                cantidad: item.cantidad || '1',
                unidad_medida: prodObj?.unidad_medida || 'kg',
                descripcion: '',
                precio_unitario: String(sugerido || prodObj?.precio_venta || prodObj?.precio_compra || '')
            };
        }));
    }

    function actualizarCantidadEdit(index, cant) {
        const clienteActual = clientes.find(c => c.id === Number(editForm.cliente_id || remitoParaEditar?.cliente_id));
        setEditItems(prev => prev.map((item, idx) => {
            if (idx !== index) return item;
            const prod = productos.find(p => p.id === Number(item.producto_id));
            const shouldSuggest = prod && (!item.precio_unitario || item.precio_unitario === '0' || item.precio_unitario === 0);
            const sugerido = shouldSuggest ? calcularPrecioSugerido(prod, cant, clienteActual) : null;
            return {
                ...item,
                cantidad: cant,
                ...(shouldSuggest ? { precio_unitario: String(sugerido || prod.precio_venta || prod.precio_compra || '') } : {})
            };
        }));
    }

    async function guardarEdicion(e) {
        e.preventDefault();
        if (!remitoParaEditar || guardandoEdicion) return;
        setErrorEdicion('');
        setGuardandoEdicion(true);

        try {
            const payload = {
                cliente_id: editForm.cliente_id ? Number(editForm.cliente_id) : remitoParaEditar.cliente_id,
                fecha: editForm.fecha,
                direccion_entrega: editForm.direccion_entrega,
                transportista: editForm.transportista,
                bultos: Number(editForm.bultos) || 1,
                peso_kg: editForm.peso_kg !== '' ? Number(editForm.peso_kg) : undefined,
                valor_declarado: editForm.valor_declarado !== '' ? Number(editForm.valor_declarado) : undefined,
                observaciones: editForm.observaciones,
                fecha_entrega_programada: editForm.fecha_entrega_programada,
                franja_horaria: editForm.franja_horaria,
                horario_entrega: editForm.horario_entrega,
                zona_entrega: editForm.zona_entrega,
                descuento_porcentaje: editForm.tipo_descuento === 'porcentaje' ? (Number(editForm.descuento_porcentaje) || 0) : 0,
                descuento_monto: editForm.tipo_descuento === 'monto' ? (Number(editForm.descuento_monto) || 0) : 0,
                permitir_sin_stock: editForm.permitir_sin_stock,
                motivo_edicion: editForm.motivo_edicion,
                items: editItems.map(it => ({
                    producto_id: Number(it.producto_id),
                    cantidad: Number(it.cantidad) || 0,
                    precio_unitario: Number(it.precio_unitario) || 0,
                    descripcion: it.descripcion || null
                })).filter(it => it.producto_id > 0 && it.cantidad > 0)
            };

            if (!payload.items.length) {
                setErrorEdicion('Debe ingresar al menos un producto con cantidad válida.');
                setGuardandoEdicion(false);
                return;
            }

            const { data } = await client.put(`/remitos/${remitoParaEditar.id}`, payload);
            lastLocalMutationRef.current = Date.now();
            mirrorOrderDetail(data).catch(() => {});
            setDetalle(prev => (prev && Number(prev.id) === Number(data.id) ? data : prev));
            setRemitos(prev => prev.map(r => (Number(r.id) === Number(data.id) ? { ...r, ...data } : r)));
            setRemitoParaEditar(null);
            setRemitoParaImprimir(data);
        } catch (err) {
            setErrorEdicion(err.response?.data?.error || err.message || 'Error guardando edición.');
        } finally {
            setGuardandoEdicion(false);
        }
    }

    return (
        <div className="stack gap-lg">
            {/* CABECERA PRINCIPAL */}
            <div className="spread page-header" style={{ flexWrap: 'wrap', gap: 12 }}>
                <div>
                    <h1 style={{ fontSize: 28, fontWeight: 800, color: 'var(--color-primary-dark)' }}>
                        Pedidos y Remitos
                    </h1>
                    <p className="muted text-sm" style={{ marginTop: 4 }}>
                        Monitoreo logístico y comercial · Mix Point Mayorista
                    </p>
                </div>
                <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
                    {seleccionados.length > 0 && (
                        <>
                            <button
                                className="btn btn-secondary"
                                onClick={() => setHojaDeRutaOpen(true)}
                                style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary)', fontWeight: 600 }}
                            >
                                🚚 Hoja de Ruta ({seleccionados.length})
                            </button>
                            {seleccionados.length === 1 && (
                                <button
                                    className="btn btn-secondary"
                                    onClick={() => abrirEtiquetas({ id: seleccionados[0] })}
                                    style={{ borderColor: 'var(--color-primary-dark)', color: 'var(--color-primary-dark)', fontWeight: 600 }}
                                >
                                    🏷️ Etiqueta de Despacho
                                </button>
                            )}
                        </>
                    )}
                    {tienePermiso('/logistica') && (
                        <Link
                            to="/logistica"
                            className="btn btn-secondary"
                            style={{ fontWeight: 700, textDecoration: 'none' }}
                            title="Ir a Organización Logística, Zonas, Horarios y Materiales"
                        >
                            🗂️ Logística
                        </Link>
                    )}
                    {tienePermiso('/mi-ruta') && (
                        <Link
                            to="/mi-ruta"
                            className="btn btn-secondary"
                            style={{ fontWeight: 700, textDecoration: 'none' }}
                            title="Ir a Mi Ruta de Reparto (Repartidor)"
                        >
                            🚚 Mi Ruta
                        </Link>
                    )}
                    <button
                        type="button"
                        className="btn"
                        onClick={() => {
                            setMpRemitoTarget(null);
                            setMpModalOpen(true);
                        }}
                        style={{ background: '#009EE3', color: '#FFFFFF', fontWeight: 700, border: 'none', fontSize: 13.5, padding: '9px 14px' }}
                        title="Ver cobros recientes de Mercado Pago en tiempo real"
                    >
                        💳 Pagos MP en Vivo
                    </button>
                    <button className="btn btn-primary" onClick={abrirNuevo} style={{ fontSize: 14, fontWeight: 700, padding: '9px 18px' }}>
                        <IconPlus /> Generar nuevo remito
                    </button>
                </div>
            </div>

            {/* PANEL DESTACADO: PEDIDOS DEL MES Y KPIs GRANDES */}
            <div className="card" style={{ padding: '20px 22px', background: 'var(--color-surface)', border: '1.5px solid var(--color-border)', borderRadius: 14 }}>
                <div className="spread" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 16 }}>
                    <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span style={{ fontSize: 28 }}>📦</span>
                            <div>
                                <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0, color: 'var(--color-text)' }}>
                                    {filtroPeriodo === 'todos'
                                        ? 'Histórico General de Remitos'
                                        : (filtroPeriodo === 'hoy'
                                            ? 'Pedidos del Día (Hoy)'
                                            : `Pedidos del Mes (${getNombreMesActual()})`)}
                                </h2>
                                <p style={{ fontSize: 13, color: 'var(--color-text-muted)', margin: '2px 0 0' }}>
                                    {filtroPeriodo === 'todos'
                                        ? `Mostrando los ${remitos.length} remitos históricos registrados`
                                        : (filtroPeriodo === 'hoy'
                                            ? `Resumen de hoy: ${remitosHoyActivos.length} pedidos válidos (${fmtMoney(totalMontoHoy)})${canceladosHoy.length > 0 ? ` · ${canceladosHoy.length} cancelados excluidos del total` : ''}`
                                            : `Resumen de ${getNombreMesActual()}: ${remitosMesActivos.length} pedidos válidos (${fmtMoney(totalMontoMes)})${canceladosMes.length > 0 ? ` · ${canceladosMes.length} cancelados excluidos del total` : ''}`)}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* SELECTORES DE RANGO Y VISTA */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        {/* Selector de Rango Temporal */}
                        <div style={{ background: 'var(--color-bg)', padding: 3, borderRadius: 10, border: '1.5px solid var(--color-border)', display: 'inline-flex', gap: 3 }}>
                            <button
                                type="button"
                                className={`btn btn-sm ${['mes', 'pendientes', 'preparacion', 'camino', 'entregados'].includes(filtroPeriodo) ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setFiltroPeriodo('mes')}
                                style={{ padding: '6px 13px', fontSize: 12.5, fontWeight: 700 }}
                            >
                                📅 Este Mes ({remitosMes.length})
                            </button>
                            <button
                                type="button"
                                className={`btn btn-sm ${filtroPeriodo === 'hoy' ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setFiltroPeriodo('hoy')}
                                style={{ padding: '6px 13px', fontSize: 12.5, fontWeight: 700 }}
                            >
                                ☀️ Hoy ({remitosHoy.length})
                            </button>
                            <button
                                type="button"
                                className={`btn btn-sm ${filtroPeriodo === 'todos' ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setFiltroPeriodo('todos')}
                                style={{ padding: '6px 13px', fontSize: 12.5, fontWeight: 700 }}
                            >
                                📑 Histórico ({remitos.length})
                            </button>
                        </div>

                        {/* Selector Tarjetas vs Tabla */}
                        <div style={{ background: 'var(--color-bg)', padding: 3, borderRadius: 10, border: '1.5px solid var(--color-border)', display: 'inline-flex', gap: 3 }}>
                            <button
                                type="button"
                                className={`btn btn-sm ${modoVista === 'tarjetas' ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setModoVista('tarjetas')}
                                style={{ padding: '6px 14px', fontSize: 13, fontWeight: 700 }}
                            >
                                🎴 Tarjetas Grandes
                            </button>
                            <button
                                type="button"
                                className={`btn btn-sm ${modoVista === 'tabla' ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setModoVista('tabla')}
                                style={{ padding: '6px 14px', fontSize: 13, fontWeight: 700 }}
                            >
                                📋 Tabla Clásica
                            </button>
                        </div>
                    </div>
                </div>

                {/* BOTONES / TARJETAS KPI GRANDES DE ESTADO */}
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                    gap: 12
                }}>
                    {/* TOTAL MES / TOTAL HOY */}
                    <div
                        onClick={() => setFiltroPeriodo(filtroPeriodo === 'hoy' ? 'hoy' : 'mes')}
                        style={{
                            padding: '14px 16px',
                            borderRadius: 12,
                            cursor: 'pointer',
                            background: (filtroPeriodo === 'mes' || filtroPeriodo === 'hoy') ? '#1A382B' : '#FAF9F4',
                            color: (filtroPeriodo === 'mes' || filtroPeriodo === 'hoy') ? '#FFFFFF' : '#1A382B',
                            border: `2px solid ${(filtroPeriodo === 'mes' || filtroPeriodo === 'hoy') ? '#1A382B' : '#E2DAC9'}`,
                            boxShadow: (filtroPeriodo === 'mes' || filtroPeriodo === 'hoy') ? '0 4px 12px rgba(26,56,43,0.25)' : 'none',
                            transition: 'all 0.15s ease'
                        }}
                    >
                        <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.85 }}>
                            {filtroPeriodo === 'hoy' ? '🌟 Total Hoy' : '🌟 Total Mes'}
                        </div>
                        <div style={{ fontSize: 32, fontWeight: 900, lineHeight: 1.15, marginTop: 4 }}>
                            {filtroPeriodo === 'hoy' ? remitosHoyActivos.length : remitosMesActivos.length}
                        </div>
                        <div style={{ fontSize: 12, fontWeight: 700, marginTop: 4, opacity: 0.9 }}>
                            {fmtMoney(filtroPeriodo === 'hoy' ? totalMontoHoy : totalMontoMes)}
                        </div>
                    </div>

                    {/* PENDIENTES */}
                    <div
                        onClick={() => setFiltroPeriodo('pendientes')}
                        style={{
                            padding: '14px 16px',
                            borderRadius: 12,
                            cursor: 'pointer',
                            background: filtroPeriodo === 'pendientes' ? '#FEF3C7' : '#FFFDF7',
                            border: `2px solid ${filtroPeriodo === 'pendientes' ? '#D97706' : '#FDE68A'}`,
                            color: '#92400E',
                            boxShadow: filtroPeriodo === 'pendientes' ? '0 4px 12px rgba(217,119,6,0.2)' : 'none',
                            transition: 'all 0.15s ease'
                        }}
                    >
                        <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            🟡 Pendientes
                        </div>
                        <div style={{ fontSize: 32, fontWeight: 900, lineHeight: 1.15, marginTop: 4, color: '#B45309' }}>
                            {pendientesMes.length}
                        </div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, marginTop: 4, color: '#92400E' }}>
                            Por preparar
                        </div>
                    </div>

                    {/* EN PREPARACIÓN */}
                    <div
                        onClick={() => setFiltroPeriodo('preparacion')}
                        style={{
                            padding: '14px 16px',
                            borderRadius: 12,
                            cursor: 'pointer',
                            background: filtroPeriodo === 'preparacion' ? '#DBEAFE' : '#F8FAFF',
                            border: `2px solid ${filtroPeriodo === 'preparacion' ? '#2563EB' : '#BFDBFE'}`,
                            color: '#1E40AF',
                            boxShadow: filtroPeriodo === 'preparacion' ? '0 4px 12px rgba(37,99,235,0.2)' : 'none',
                            transition: 'all 0.15s ease'
                        }}
                    >
                        <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            🔵 En Prep.
                        </div>
                        <div style={{ fontSize: 32, fontWeight: 900, lineHeight: 1.15, marginTop: 4, color: '#1D4ED8' }}>
                            {preparacionMes.length}
                        </div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, marginTop: 4, color: '#1E40AF' }}>
                            En depósito
                        </div>
                    </div>

                    {/* EN CAMINO */}
                    <div
                        onClick={() => setFiltroPeriodo('camino')}
                        style={{
                            padding: '14px 16px',
                            borderRadius: 12,
                            cursor: 'pointer',
                            background: filtroPeriodo === 'camino' ? '#FFEDD5' : '#FFFBF7',
                            border: `2px solid ${filtroPeriodo === 'camino' ? '#EA580C' : '#FED7AA'}`,
                            color: '#9A3412',
                            boxShadow: filtroPeriodo === 'camino' ? '0 4px 12px rgba(234,88,12,0.2)' : 'none',
                            transition: 'all 0.15s ease'
                        }}
                    >
                        <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            🟠 En Camino
                        </div>
                        <div style={{ fontSize: 32, fontWeight: 900, lineHeight: 1.15, marginTop: 4, color: '#C2410C' }}>
                            {caminoMes.length}
                        </div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, marginTop: 4, color: '#9A3412' }}>
                            En reparto
                        </div>
                    </div>

                    {/* ENTREGADOS */}
                    <div
                        onClick={() => setFiltroPeriodo('entregados')}
                        style={{
                            padding: '14px 16px',
                            borderRadius: 12,
                            cursor: 'pointer',
                            background: filtroPeriodo === 'entregados' ? '#D1FAE5' : '#F6FDF9',
                            border: `2px solid ${filtroPeriodo === 'entregados' ? '#059669' : '#A7F3D0'}`,
                            color: '#065F46',
                            boxShadow: filtroPeriodo === 'entregados' ? '0 4px 12px rgba(5,150,105,0.2)' : 'none',
                            transition: 'all 0.15s ease'
                        }}
                    >
                        <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            🟢 Entregados
                        </div>
                        <div style={{ fontSize: 32, fontWeight: 900, lineHeight: 1.15, marginTop: 4, color: '#047857' }}>
                            {entregadosMes.length}
                        </div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, marginTop: 4, color: '#065F46' }}>
                            Completados
                        </div>
                    </div>

                    {/* HISTÓRICO COMPLETO */}
                    <div
                        onClick={() => setFiltroPeriodo('todos')}
                        style={{
                            padding: '14px 16px',
                            borderRadius: 12,
                            cursor: 'pointer',
                            background: filtroPeriodo === 'todos' ? '#475569' : '#F8FAFC',
                            color: filtroPeriodo === 'todos' ? '#FFFFFF' : '#334155',
                            border: `2px solid ${filtroPeriodo === 'todos' ? '#475569' : '#E2E8F0'}`,
                            boxShadow: filtroPeriodo === 'todos' ? '0 4px 12px rgba(71,85,105,0.2)' : 'none',
                            transition: 'all 0.15s ease'
                        }}
                    >
                        <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            📑 Histórico
                        </div>
                        <div style={{ fontSize: 32, fontWeight: 900, lineHeight: 1.15, marginTop: 4 }}>
                            {remitos.length}
                        </div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, marginTop: 4 }}>
                            Ver todos
                        </div>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="spread" style={{ padding: '14px 18px', borderBottom: '1px solid var(--color-border)', flexWrap: 'wrap', gap: 12 }}>
                    <div className="row gap-sm" style={{ maxWidth: 420, flex: 1, background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '4px 10px' }}>
                        <IconBuscar style={{ color: 'var(--color-text-muted)', flexShrink: 0 }} />
                        <input
                            placeholder="Buscar por cliente o remito…"
                            value={q}
                            onChange={e => setQ(e.target.value)}
                            style={{ border: 'none', outline: 'none', width: '100%', fontSize: 14, background: 'transparent' }}
                        />
                        <VoiceSearchButton onResult={texto => setQ(texto)} placeholder="Hablar para buscar remitos..." />
                    </div>
                    <select
                        value={estadoFiltro}
                        onChange={e => setEstadoFiltro(e.target.value)}
                        style={{ padding: '7px 12px', borderRadius: 6, border: '1px solid var(--color-border-strong)', fontSize: 13 }}
                    >
                        <option value="">Todos los estados logísticos</option>
                        <option value="pendiente">🟡 Pendiente</option>
                        <option value="en_preparacion">🔵 En Preparación</option>
                        <option value="esperando_pago">🟣 Esperando Pago</option>
                        <option value="en_camino">🟠 En Camino</option>
                        <option value="entregado">🟢 Entregado</option>
                        <option value="facturado">🔷 Facturado</option>
                        <option value="cancelado">🔴 Cancelado / Anulado</option>
                    </select>

                    <select
                        value={estadoPagoFiltro}
                        onChange={e => setEstadoPagoFiltro(e.target.value)}
                        style={{ padding: '7px 12px', borderRadius: 6, border: '1px solid var(--color-border-strong)', fontSize: 13 }}
                    >
                        <option value="">Todos los estados de pago</option>
                        <option value="pendiente">⏳ Pago Pendiente</option>
                        <option value="pagado">✓ Pagado / Validado</option>
                        <option value="parcial">🌓 Pago Parcial</option>
                        <option value="cuenta_corriente">📑 A Cuenta Corriente</option>
                        <option value="bonificado">🎁 Bonificado</option>
                    </select>

                    <select
                        value={zonaFiltro}
                        onChange={e => setZonaFiltro(e.target.value)}
                        style={{ padding: '7px 12px', borderRadius: 6, border: '1px solid var(--color-border-strong)', fontSize: 13 }}
                        title="Filtrar por macro-zona de entrega"
                    >
                        <option value="">Todas las zonas</option>
                        {ZONAS_MACRO.map(z => (
                            <option key={z} value={z}>📍 {z}</option>
                        ))}
                    </select>

                    {hayFiltrosActivos && (
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={limpiarFiltros}
                            style={{ fontWeight: 700, color: 'var(--color-danger)' }}
                            title="Quitar búsqueda y filtros activos"
                        >
                            ✕ Limpiar filtros
                        </button>
                    )}
                </div>

                {modoVista === 'tarjetas' ? (
                    /* VISTA DE TARJETAS GRANDES Y LEGIBLES */
                    <div style={{ padding: '16px 18px' }}>
                        {remitosFiltrados.length === 0 ? (
                            <div style={{ padding: 48, textAlign: 'center' }}>
                                <div style={{ fontSize: 44 }}>📦</div>
                                <h3 style={{ fontSize: 19, color: 'var(--color-text)', marginTop: 10, fontWeight: 700 }}>
                                    No hay pedidos en esta selección
                                </h3>
                                <p className="text-sm muted" style={{ marginTop: 4 }}>
                                    Probá seleccionando "🌟 Total Mes" o "📑 Histórico" para ver otros pedidos.
                                </p>
                            </div>
                        ) : (
                            <div style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))',
                                gap: 16
                            }}>
                                {remitosFiltrados.map(r => {
                                    const estadoInfo = ESTADOS[r.estado] || { label: r.estado, badgeClass: 'badge-neutral', icon: '⚪' };
                                    const estadoPagoKey = r.estado_pago || (r.pago_validado ? 'pagado' : 'pendiente');
                                    const infoPago = ESTADOS_PAGO[estadoPagoKey] || ESTADOS_PAGO.pendiente;
                                    const isCambiando = cambiandoEstadoId === r.id;

                                    const colorBordeEstado =
                                        r.estado === 'pendiente' ? '#F59E0B' :
                                        r.estado === 'en_preparacion' ? '#3B82F6' :
                                        r.estado === 'esperando_pago' ? '#8B5CF6' :
                                        r.estado === 'en_camino' ? '#F97316' :
                                        r.estado === 'entregado' ? '#10B981' :
                                        r.estado === 'facturado' ? '#0284C7' : '#EF4444';

                                    return (
                                        <div
                                            key={r.id}
                                            className="card-hover-gold"
                                            style={{
                                                padding: '18px 20px',
                                                borderRadius: 14,
                                                border: '1.5px solid var(--color-border)',
                                                borderLeft: `7px solid ${colorBordeEstado}`,
                                                background: '#FFFFFF',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                justifyContent: 'space-between',
                                                gap: 14,
                                                boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
                                            }}
                                        >
                                            {/* CABECERA DE LA TARJETA */}
                                            <div className="spread" style={{ alignItems: 'flex-start' }}>
                                                <div>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                        <span
                                                            className="mono"
                                                            style={{ fontSize: 17, fontWeight: 900, color: 'var(--color-primary-dark)', cursor: 'pointer' }}
                                                            onClick={() => verDetalle(r)}
                                                            title="Clic para ver detalle completo"
                                                        >
                                                            {r.numero}
                                                        </span>
                                                        <span className="mono muted text-xs" style={{ background: '#F1F5F9', padding: '2px 6px', borderRadius: 4 }}>
                                                            {formatearFecha(r.fecha)}
                                                        </span>
                                                    </div>
                                                </div>

                                                {/* BADGES GRANDES DE ESTADO LOGÍSTICO Y PAGO */}
                                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}>
                                                    <select
                                                        value={r.estado}
                                                        disabled={isCambiando}
                                                        onChange={(e) => cambiarEstado(r.id, e.target.value)}
                                                        className={`badge ${estadoInfo.badgeClass}`}
                                                        style={{
                                                            fontSize: 12.5,
                                                            fontWeight: 800,
                                                            padding: '4px 10px',
                                                            borderRadius: 8,
                                                            cursor: 'pointer',
                                                            border: 'none'
                                                        }}
                                                        title="Clic para cambiar el estado logístico del pedido"
                                                    >
                                                        <option value="pendiente">🟡 PENDIENTE</option>
                                                        <option value="en_preparacion">🔵 EN PREPARACIÓN</option>
                                                        <option value="esperando_pago">🟣 ESPERANDO PAGO</option>
                                                        <option value="en_camino">🟠 EN CAMINO</option>
                                                        <option value="entregado">🟢 ENTREGADO</option>
                                                        <option value="facturado">🔷 FACTURADO</option>
                                                        <option value="cancelado">🔴 CANCELADO</option>
                                                    </select>

                                                    <select
                                                        value={estadoPagoKey}
                                                        disabled={cambiandoEstadoId === `pago-${r.id}`}
                                                        onChange={(e) => cambiarEstadoPago(r.id, e.target.value)}
                                                        style={{
                                                            fontSize: 11,
                                                            fontWeight: 700,
                                                            padding: '3px 8px',
                                                            borderRadius: 6,
                                                            background: infoPago.bg,
                                                            color: infoPago.color,
                                                            border: `1px solid ${infoPago.border}`,
                                                            cursor: 'pointer',
                                                            outline: 'none'
                                                        }}
                                                        title="Clic para cambiar el estado de pago del remito"
                                                    >
                                                        <option value="pendiente">⏳ Pago Pendiente</option>
                                                        <option value="pagado">✓ Pagado / Validado</option>
                                                        <option value="parcial">🟡 Pago Parcial</option>
                                                        <option value="en_revision">🔍 En Revisión</option>
                                                        <option value="cuenta_corriente">📑 A Cuenta Cte.</option>
                                                        <option value="bonificado">🎁 Bonificado</option>
                                                    </select>
                                                </div>
                                            </div>

                                            {/* CUERPO: CLIENTE, TELÉFONO, DIRECCIÓN Y TRANSPORTE */}
                                            <div style={{ cursor: 'pointer' }} onClick={() => verDetalle(r)}>
                                                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--color-text)', lineHeight: 1.25 }}>
                                                    {r.cliente_nombre}
                                                </div>

                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 8, fontSize: 12.5, color: 'var(--color-text-muted)' }}>
                                                    {r.cliente_telefono && (
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                            <span>📞 {r.cliente_telefono}</span>
                                                            <a
                                                                href={buildWhatsAppLink(r)}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                onClick={(e) => e.stopPropagation()}
                                                                style={{
                                                                    fontSize: 11,
                                                                    color: '#047857',
                                                                    background: '#ECFDF5',
                                                                    border: '1px solid #A7F3D0',
                                                                    borderRadius: 5,
                                                                    padding: '2px 7px',
                                                                    textDecoration: 'none',
                                                                    fontWeight: 700
                                                                }}
                                                                title="Abrir chat de WhatsApp con el cliente"
                                                            >
                                                                💬 WhatsApp
                                                            </a>
                                                        </div>
                                                    )}
                                                    {(r.direccion_entrega || r.cliente_direccion) && (
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                                            <span>📍</span>
                                                            <span>{r.direccion_entrega || r.cliente_direccion}</span>
                                                        </div>
                                                    )}
                                                    {r.transportista && (
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                                            <span>🚚 Chofer:</span>
                                                            <strong style={{ color: 'var(--color-text)' }}>{r.transportista}</strong>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            {/* PIE DE TARJETA: TOTAL Y BOTÓN DE AVANCE RÁPIDO */}
                                            <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 12 }}>
                                                <div className="spread" style={{ alignItems: 'center', marginBottom: 10 }}>
                                                    <div>
                                                        <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                                            Total Pedido
                                                        </div>
                                                        <div className="mono" style={{ fontSize: 24, fontWeight: 900, color: 'var(--color-primary-dark)' }}>
                                                            {fmtMoney(r.total)}
                                                        </div>
                                                    </div>

                                                    {/* BOTÓN RÁPIDO 1-CLIC PARA AVANZAR EL ESTADO */}
                                                    <div>
                                                        {r.estado === 'pendiente' && (
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm"
                                                                onClick={() => cambiarEstado(r.id, 'en_preparacion')}
                                                                style={{ background: '#DBEAFE', color: '#1D4ED8', border: '1.5px solid #3B82F6', fontWeight: 800, padding: '7px 14px', fontSize: 12.5, borderRadius: 8 }}
                                                                title="Pasar a preparación en depósito"
                                                            >
                                                                🔵 Preparar ➔
                                                            </button>
                                                        )}
                                                        {r.estado === 'en_preparacion' && (
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm"
                                                                onClick={() => cambiarEstado(r.id, 'en_camino')}
                                                                style={{ background: '#FFEDD5', color: '#C2410C', border: '1.5px solid #F97316', fontWeight: 800, padding: '7px 14px', fontSize: 12.5, borderRadius: 8 }}
                                                                title="Marcar que salió en reparto"
                                                            >
                                                                🟠 Despachar ➔
                                                            </button>
                                                        )}
                                                        {r.estado === 'en_camino' && (
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm"
                                                                onClick={() => cambiarEstado(r.id, 'entregado')}
                                                                style={{ background: '#D1FAE5', color: '#047857', border: '1.5px solid #10B981', fontWeight: 800, padding: '7px 14px', fontSize: 12.5, borderRadius: 8 }}
                                                                title="Confirmar entrega al cliente"
                                                            >
                                                                🟢 Entregado ✓
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* ACCIONES DE DOCUMENTO Y EDICIÓN */}
                                                <div className="row gap-xs" style={{ flexWrap: 'wrap', paddingTop: 4 }}>
                                                    {!r.pago_validado && r.estado_pago !== 'pagado' && !['anulado', 'cancelado'].includes(r.estado) && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                className="btn btn-sm"
                                                                onClick={() => {
                                                                    setMpRemitoTarget(r);
                                                                    setMpModalOpen(true);
                                                                }}
                                                                style={{ padding: '5px 11px', fontSize: 12, background: '#009EE3', color: '#FFFFFF', fontWeight: 700, border: 'none' }}
                                                                title="Verificar en vivo si entró el pago en Mercado Pago"
                                                            >
                                                                💳 Verificar MP
                                                            </button>
                                                            {usuario?.rol !== 'repartidor' && (
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-sm"
                                                                    onClick={() => setLinkMpRemito(r)}
                                                                    style={{ padding: '5px 10px', fontSize: 12, background: '#E0F2FE', color: '#0369A1', fontWeight: 700, border: '1px solid #7DD3FC' }}
                                                                    title="Generar Link de Pago / QR de Mercado Pago para este remito"
                                                                >
                                                                    🔗 Link MP
                                                                </button>
                                                            )}
                                                        </>
                                                    )}
                                                    <button
                                                        className="btn btn-primary btn-sm"
                                                        onClick={() => imprimirRemito(r.id)}
                                                        style={{ padding: '5px 11px', fontSize: 12, fontWeight: 700 }}
                                                        title="Imprimir remito comercial en A4 o PDF"
                                                    >
                                                        🖨️ Remito A4
                                                    </button>
                                                    <button
                                                        className="btn btn-secondary btn-sm"
                                                        onClick={() => exportarRemitoAWordConDatos(r)}
                                                        style={{ padding: '5px 11px', fontSize: 12, borderColor: '#93C5FD', color: '#1E40AF', background: '#EFF6FF', fontWeight: 700 }}
                                                        title="Descargar en Word (.doc) para editarlo a mano"
                                                    >
                                                        📄 Word
                                                    </button>
                                                    <button
                                                        className="btn btn-secondary btn-sm"
                                                        onClick={() => abrirEtiquetas(r)}
                                                        style={{ padding: '5px 10px', fontSize: 12, borderColor: 'var(--color-primary-dark)', color: 'var(--color-primary-dark)', fontWeight: 600 }}
                                                        title="Etiquetas de despacho para bultos"
                                                    >
                                                        🏷️ Etiqueta
                                                    </button>
                                                    <button
                                                        className="btn btn-ghost btn-sm"
                                                        onClick={() => abrirEditarRemito(r)}
                                                        disabled={['anulado', 'cancelado'].includes(r.estado)}
                                                        style={{ padding: '5px 9px', fontSize: 12, color: ['anulado', 'cancelado'].includes(r.estado) ? 'var(--color-text-muted)' : '#B45309', fontWeight: 600, opacity: ['anulado', 'cancelado'].includes(r.estado) ? 0.4 : 1 }}
                                                        title={['anulado', 'cancelado'].includes(r.estado) ? 'No se puede editar un remito anulado o cancelado' : 'Editar cantidades o productos'}
                                                    >
                                                        ✏️ Editar
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-sm"
                                                        onClick={() => duplicarRemito(r)}
                                                        disabled={duplicandoId === r.id}
                                                        style={{ padding: '5px 9px', fontSize: 12, borderColor: '#6366F1', color: '#4338CA', background: '#EEF2FF', fontWeight: 600 }}
                                                        title="Crear un nuevo remito con este mismo cliente y productos (precios vigentes)"
                                                    >
                                                        {duplicandoId === r.id ? '⏳' : '🔁'} Repetir
                                                    </button>
                                                    <button
                                                        className="btn btn-ghost btn-sm"
                                                        onClick={() => verDetalle(r)}
                                                        style={{ padding: '5px 9px', fontSize: 12 }}
                                                        title="Ver detalle del remito"
                                                    >
                                                        👁️
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                ) : (
                    <>
                        {/* VISTA TABLA PARA ESCRITORIO */}
                        <div className="desktop-only-table table-wrap">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th style={{ width: 36, textAlign: 'center' }}>
                                            <input
                                                type="checkbox"
                                                checked={remitosFiltrados.length > 0 && seleccionados.length === remitosFiltrados.length}
                                                onChange={(e) => {
                                                    if (e.target.checked) setSeleccionados(remitosFiltrados.map(r => r.id));
                                                    else setSeleccionados([]);
                                                }}
                                                style={{ cursor: 'pointer', width: 16, height: 16 }}
                                                title="Seleccionar todos"
                                            />
                                        </th>
                                        <th style={{ minWidth: 85, whiteSpace: 'nowrap' }}>Número</th>
                                        <th style={{ minWidth: 150 }}>Cliente</th>
                                        <th style={{ minWidth: 90, whiteSpace: 'nowrap' }}>Fecha</th>
                                        <th style={{ minWidth: 140, whiteSpace: 'nowrap' }}>Estado Tracker</th>
                                        <th style={{ minWidth: 130, whiteSpace: 'nowrap' }}>Validación Pago</th>
                                        <th className="text-right" style={{ minWidth: 100, whiteSpace: 'nowrap' }}>Total</th>
                                        <th className="text-right" style={{ minWidth: 260, whiteSpace: 'nowrap' }}>Acciones Rápidas</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {remitosFiltrados.map(r => {
                                        const estadoInfo = ESTADOS[r.estado] || { label: r.estado, badgeClass: 'badge-neutral', icon: '⚪' };
                                        const isCambiando = cambiandoEstadoId === r.id;

                                        return (
                                            <tr key={r.id}>
                                                <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                                                    <input
                                                        type="checkbox"
                                                        checked={seleccionados.includes(r.id)}
                                                        onChange={(e) => {
                                                            if (e.target.checked) setSeleccionados([...seleccionados, r.id]);
                                                            else setSeleccionados(seleccionados.filter(id => id !== r.id));
                                                        }}
                                                        style={{ cursor: 'pointer', width: 16, height: 16 }}
                                                    />
                                                </td>
                                                <td className="mono" style={{ fontWeight: 600, cursor: 'pointer', color: 'var(--color-primary-dark)', whiteSpace: 'nowrap' }} onClick={() => verDetalle(r)}>
                                                    {r.numero}
                                                </td>
                                                <td style={{ fontWeight: 600, cursor: 'pointer' }} onClick={() => verDetalle(r)}>
                                                    <div>{r.cliente_nombre}</div>
                                                    {r.cliente_telefono && (
                                                        <div style={{ marginTop: 2 }}>
                                                            <a
                                                                href={buildWhatsAppLink(r)}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                onClick={(e) => e.stopPropagation()}
                                                                style={{
                                                                    fontSize: 11,
                                                                    color: '#059669',
                                                                    textDecoration: 'none',
                                                                    fontWeight: 600,
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center',
                                                                    gap: 4
                                                                }}
                                                                title="Abrir chat de WhatsApp con el cliente"
                                                            >
                                                                💬 {r.cliente_telefono}
                                                            </a>
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="mono" style={{ whiteSpace: 'nowrap' }}>{formatearFecha(r.fecha)}</td>
                                                <td style={{ whiteSpace: 'nowrap' }}>
                                                    <div className="row gap-xs">
                                                        <select
                                                            value={r.estado}
                                                            disabled={isCambiando}
                                                            onChange={(e) => cambiarEstado(r.id, e.target.value)}
                                                            className={`badge ${estadoInfo.badgeClass}`}
                                                            style={{ border: 'none', cursor: 'pointer', padding: '4px 8px', fontWeight: 600, appearance: 'none', WebkitAppearance: 'none' }}
                                                            title="Hacé clic para cambiar estado del pedido"
                                                        >
                                                            <option value="pendiente">🟡 Pendiente</option>
                                                            <option value="en_preparacion">🔵 En Preparación</option>
                                                            <option value="esperando_pago">🟣 Esperando Pago</option>
                                                            <option value="en_camino">🟠 En Camino</option>
                                                            <option value="entregado">🟢 Entregado</option>
                                                            <option value="facturado">🔷 Facturado</option>
                                                            <option value="cancelado">🔴 Cancelado</option>
                                                        </select>
                                                    </div>
                                                </td>
                                                <td style={{ whiteSpace: 'nowrap' }}>
                                                    {(() => {
                                                        const estadoPagoKey = r.estado_pago || (r.pago_validado ? 'pagado' : 'pendiente');
                                                        const infoPago = ESTADOS_PAGO[estadoPagoKey] || ESTADOS_PAGO.pendiente;
                                                        const isCambiandoPago = cambiandoEstadoId === `pago-${r.id}`;

                                                        return (
                                                            <select
                                                                value={estadoPagoKey}
                                                                disabled={isCambiandoPago}
                                                                onChange={(e) => cambiarEstadoPago(r.id, e.target.value)}
                                                                className={`badge ${infoPago.badgeClass}`}
                                                                style={{
                                                                    border: `1px solid ${infoPago.border}`,
                                                                    background: infoPago.bg,
                                                                    color: infoPago.color,
                                                                    cursor: 'pointer',
                                                                    padding: '4px 8px',
                                                                    fontWeight: 600,
                                                                    appearance: 'none',
                                                                    WebkitAppearance: 'none'
                                                                }}
                                                                title="Clic para cambiar el estado de pago del pedido"
                                                            >
                                                                <option value="pendiente">⏳ Pago Pendiente</option>
                                                                <option value="pagado">✓ Pagado / Validado</option>
                                                                <option value="parcial">🌓 Pago Parcial</option>
                                                                <option value="en_revision">🔍 En Revisión</option>
                                                                <option value="cuenta_corriente">📑 A Cuenta Cte.</option>
                                                                <option value="bonificado">🎁 Bonificado</option>
                                                            </select>
                                                        );
                                                    })()}
                                                </td>
                                                <td className="text-right mono" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                                                    {fmtMoney(r.total)}
                                                    {Number(r.descuento_porcentaje) > 0 && (
                                                        <div className="text-xs" style={{ color: '#B23A3A' }}>
                                                            (-{r.descuento_porcentaje}%)
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                                                    <div className="row gap-xs" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                                                        {!r.pago_validado && r.estado_pago !== 'pagado' && !['anulado', 'cancelado'].includes(r.estado) && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-sm"
                                                                    onClick={() => {
                                                                        setMpRemitoTarget(r);
                                                                        setMpModalOpen(true);
                                                                    }}
                                                                    style={{ background: '#009EE3', color: '#FFFFFF', border: 'none', padding: '5px 8px', fontSize: 12, fontWeight: 700 }}
                                                                    title="Verificar en vivo si entró el pago en Mercado Pago"
                                                                >
                                                                    💳 MP
                                                                </button>
                                                                {usuario?.rol !== 'repartidor' && (
                                                                    <button
                                                                        type="button"
                                                                        className="btn btn-sm"
                                                                        onClick={() => setLinkMpRemito(r)}
                                                                        style={{ background: '#E0F2FE', color: '#0369A1', border: '1px solid #7DD3FC', padding: '5px 8px', fontSize: 12, fontWeight: 700 }}
                                                                        title="Generar Link / QR Mercado Pago"
                                                                    >
                                                                        🔗
                                                                    </button>
                                                                )}
                                                            </>
                                                        )}
                                                        <a
                                                            href={buildWhatsAppLink(r)}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="btn btn-secondary btn-sm"
                                                            style={{ color: '#047857', borderColor: '#A7F3D0', background: '#ECFDF5', padding: '5px 8px', fontSize: 12 }}
                                                            title="Enviar estado y datos de pago por WhatsApp (11 5707-7061)"
                                                        >
                                                            📲 WA
                                                        </a>
                                                        <button
                                                            className="btn btn-secondary btn-sm"
                                                            onClick={() => abrirEditarRemito(r)}
                                                            disabled={['anulado', 'cancelado'].includes(r.estado)}
                                                            title={['anulado', 'cancelado'].includes(r.estado) ? 'No se puede editar un remito anulado o cancelado' : 'Editar remito y rebalancear stock (ACID)'}
                                                            style={{ borderColor: '#F59E0B', color: ['anulado', 'cancelado'].includes(r.estado) ? 'var(--color-text-muted)' : '#B45309', fontWeight: 600, padding: '5px 8px', fontSize: 12, opacity: ['anulado', 'cancelado'].includes(r.estado) ? 0.4 : 1 }}
                                                        >
                                                            ✏️ Editar
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="btn btn-secondary btn-sm"
                                                            onClick={() => duplicarRemito(r)}
                                                            disabled={duplicandoId === r.id}
                                                            title="Repetir pedido con precios vigentes"
                                                            style={{ borderColor: '#6366F1', color: '#4338CA', background: '#EEF2FF', fontWeight: 600, padding: '5px 8px', fontSize: 12 }}
                                                        >
                                                            {duplicandoId === r.id ? '⏳' : '🔁'}
                                                        </button>
                                                        <button
                                                            className="btn btn-secondary btn-sm"
                                                            onClick={() => imprimirRemito(r.id)}
                                                            title="Imprimir remito con QR mixpoint2026"
                                                            style={{ padding: '5px 8px', fontSize: 12 }}
                                                        >
                                                            🖨️ QR
                                                        </button>
                                                        <button
                                                            className="btn btn-secondary btn-sm"
                                                            onClick={() => exportarRemitoAWordConDatos(r)}
                                                            title="Descargar en Word (.doc)"
                                                            style={{ borderColor: '#93C5FD', color: '#1E40AF', background: '#EFF6FF', fontWeight: 600, padding: '5px 8px', fontSize: 12 }}
                                                        >
                                                            📄 Word
                                                        </button>
                                                        <button
                                                            className="btn btn-secondary btn-sm"
                                                            onClick={() => abrirEtiquetas(r)}
                                                            title="Generar etiquetas de despacho con transporte, bultos y peso"
                                                            style={{ borderColor: 'var(--color-primary-dark)', color: 'var(--color-primary-dark)', fontWeight: 600, padding: '5px 8px', fontSize: 12 }}
                                                        >
                                                            🏷️ Etiqueta
                                                        </button>
                                                        <button
                                                            className="btn btn-ghost btn-sm"
                                                            onClick={() => verDetalle(r)}
                                                            style={{ padding: '5px 8px', fontSize: 12 }}
                                                            title="Ver detalle del remito"
                                                        >
                                                            👁️
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* VISTA DE CARDS OPTIMIZADA PARA CELULARES */}
                        <div className="mobile-only-cards">
                            {remitosFiltrados.map(r => {
                                const estadoInfo = ESTADOS[r.estado] || { label: r.estado, badgeClass: 'badge-neutral', icon: '⚪' };
                                const isCambiando = cambiandoEstadoId === r.id;
                                const estaSel = seleccionados.includes(r.id);

                                return (
                                    <div key={`mob-${r.id}`} className="remito-mobile-card" style={{ borderLeft: `4px solid ${r.pago_validado ? '#10B981' : '#F59E0B'}` }}>
                                        <div className="remito-mobile-header">
                                            <div className="row gap-xs" style={{ alignItems: 'center' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={estaSel}
                                                    onChange={(e) => {
                                                        if (e.target.checked) setSeleccionados([...seleccionados, r.id]);
                                                        else setSeleccionados(seleccionados.filter(id => id !== r.id));
                                                    }}
                                                    style={{ cursor: 'pointer', transform: 'scale(1.2)' }}
                                                />
                                                <strong className="mono" style={{ fontSize: 15, color: 'var(--color-primary-dark)', cursor: 'pointer' }} onClick={() => verDetalle(r)}>
                                                    {r.numero}
                                                </strong>
                                            </div>
                                            <span className="mono muted text-xs">
                                                📅 {formatearFecha(r.fecha)}
                                            </span>
                                        </div>

                                        <div className="remito-mobile-body" onClick={() => verDetalle(r)} style={{ cursor: 'pointer' }}>
                                            <div style={{ fontWeight: 700, fontSize: 14 }}>
                                                {r.cliente_nombre}
                                            </div>
                                            {r.cliente_telefono && (
                                                <div className="text-xs" style={{ color: '#059669', fontWeight: 600 }}>
                                                    💬 {r.cliente_telefono}
                                                </div>
                                            )}
                                        </div>

                                        <div className="spread" style={{ alignItems: 'center', marginTop: 2 }}>
                                            <div className="row gap-xs" style={{ alignItems: 'center' }}>
                                                <select
                                                    value={r.estado}
                                                    disabled={isCambiando}
                                                    onChange={(e) => cambiarEstado(r.id, e.target.value)}
                                                    className={`badge ${estadoInfo.badgeClass}`}
                                                    style={{ border: 'none', cursor: 'pointer', padding: '4px 8px', fontWeight: 600, fontSize: 11 }}
                                                >
                                                    <option value="pendiente">🟡 Pendiente</option>
                                                    <option value="en_preparacion">🔵 En Prep.</option>
                                                    <option value="esperando_pago">🟣 Esp. Pago</option>
                                                    <option value="en_camino">🟠 En Camino</option>
                                                    <option value="entregado">🟢 Entregado</option>
                                                    <option value="facturado">🔷 Facturado</option>
                                                    <option value="cancelado">🔴 Cancelado</option>
                                                </select>
                                                <select
                                                    value={r.estado_pago || (r.pago_validado ? 'pagado' : 'pendiente')}
                                                    disabled={cambiandoEstadoId === `pago-${r.id}`}
                                                    onChange={(e) => cambiarEstadoPago(r.id, e.target.value)}
                                                    className={`badge ${ESTADOS_PAGO[r.estado_pago || (r.pago_validado ? 'pagado' : 'pendiente')]?.badgeClass || 'badge-pago-pendiente'}`}
                                                    style={{ border: 'none', cursor: 'pointer', padding: '4px 6px', fontWeight: 600, fontSize: 10.5 }}
                                                    title="Cambiar estado de pago"
                                                >
                                                    <option value="pendiente">⏳ Pendiente</option>
                                                    <option value="pagado">✓ Pagado</option>
                                                    <option value="parcial">🌓 Parcial</option>
                                                    <option value="en_revision">🔍 Revisión</option>
                                                    <option value="cuenta_corriente">📑 Cta. Cte.</option>
                                                    <option value="bonificado">🎁 Bonif.</option>
                                                </select>
                                            </div>
                                            <div className="text-right mono" style={{ fontWeight: 800, fontSize: 15, color: 'var(--color-text)' }}>
                                                {fmtMoney(r.total)}
                                            </div>
                                        </div>

                                        <div className="remito-mobile-actions">
                                            {!r.pago_validado && r.estado_pago !== 'pagado' && !['anulado', 'cancelado'].includes(r.estado) && (
                                                <button
                                                    type="button"
                                                    className="btn btn-sm"
                                                    onClick={() => {
                                                        setMpRemitoTarget(r);
                                                        setMpModalOpen(true);
                                                    }}
                                                    style={{ background: '#009EE3', color: '#FFFFFF', border: 'none', fontWeight: 700 }}
                                                >
                                                    💳 Verificar MP
                                                </button>
                                            )}
                                            <a
                                                href={buildWhatsAppLink(r)}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="btn btn-secondary btn-sm"
                                                style={{ color: '#047857', borderColor: '#A7F3D0', background: '#ECFDF5' }}
                                            >
                                                📲 WhatsApp
                                            </a>
                                            <button
                                                className="btn btn-secondary btn-sm"
                                                onClick={() => abrirEditarRemito(r)}
                                                disabled={['anulado', 'cancelado'].includes(r.estado)}
                                                style={{ borderColor: '#F59E0B', color: ['anulado', 'cancelado'].includes(r.estado) ? 'var(--color-text-muted)' : '#B45309', fontWeight: 600, opacity: ['anulado', 'cancelado'].includes(r.estado) ? 0.4 : 1 }}
                                                title={['anulado', 'cancelado'].includes(r.estado) ? 'No se puede editar un remito anulado o cancelado' : 'Editar remito'}
                                            >
                                                ✏️ Editar
                                            </button>
                                            <button
                                                className="btn btn-secondary btn-sm"
                                                onClick={() => imprimirRemito(r.id)}
                                            >
                                                🖨️ Remito QR
                                            </button>
                                            <button
                                                className="btn btn-secondary btn-sm"
                                                onClick={() => abrirEtiquetas(r)}
                                                style={{ borderColor: 'var(--color-primary-dark)', color: 'var(--color-primary-dark)', fontWeight: 600 }}
                                            >
                                                🏷️ Etiqueta
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-secondary btn-sm"
                                                onClick={() => duplicarRemito(r)}
                                                disabled={duplicandoId === r.id}
                                                style={{ borderColor: '#6366F1', color: '#4338CA', background: '#EEF2FF', fontWeight: 600 }}
                                            >
                                                {duplicandoId === r.id ? '⏳' : '🔁'} Repetir
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {!loading && remitosFiltrados.length === 0 && (
                            <div className="empty-state">
                                <div className="icon">🧾</div>
                                <p>No hay remitos registrados que coincidan.</p>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* MODAL NUEVO REMITO */}
            {modalOpen && (
                <Modal
                    title={remitoDuplicadoOrigen ? `Nuevo remito (repetir ${remitoDuplicadoOrigen})` : 'Generar nuevo remito'}
                    onClose={() => { setModalOpen(false); setRemitoDuplicadoOrigen(null); }}
                    width={880}
                >
                    <form onSubmit={guardar} className="stack gap-md">
                        {remitoDuplicadoOrigen && (
                            <div
                                className="alert-banner"
                                style={{ background: '#EEF2FF', color: '#3730A3', border: '1px solid #C7D2FE', fontWeight: 600 }}
                            >
                                🔁 Repitiendo pedido basado en {remitoDuplicadoOrigen} · Precios actualizados a la lista vigente
                            </div>
                        )}
                        {error && <div className="alert-banner error">{error}</div>}
                        
                        <div className="form-grid">
                            <div className="field">
                                <div className="spread">
                                    <label>Cliente destinatario *</label>
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        style={{ color: 'var(--color-primary-dark)', padding: '2px 6px', fontWeight: 600 }}
                                        onClick={() => setClienteRapidoOpen(true)}
                                    >
                                        ⚡ + Crear cliente rápido
                                    </button>
                                </div>
                                <ClientPicker
                                    clientes={clientes}
                                    value={clienteId}
                                    onChange={(cId, c) => {
                                        setClienteId(String(cId));
                                        if (c?.direccion) setDireccion(c.direccion);
                                    }}
                                />
                                {(() => {
                                    const clienteSel = clientes.find(x => x.id === Number(clienteId));
                                    if (!clienteSel) return null;
                                    const saldoActual = Number(clienteSel.saldo_cuenta) || 0;
                                    const limite = Number(clienteSel.limite_credito) || 0;
                                    const superaLimite = limite > 0 && (saldoActual + totalFinal) > limite;
                                    if (superaLimite) {
                                        return (
                                            <div style={{
                                                marginTop: 6,
                                                padding: '6px 10px',
                                                borderRadius: 6,
                                                background: '#FEF2F2',
                                                border: '1px solid #FECACA',
                                                color: '#B91C1C',
                                                fontSize: 12,
                                                fontWeight: 700
                                            }}>
                                                ⚠️ Límite de crédito superado: saldo actual ({fmtMoney(saldoActual)}) + este pedido supera el máximo de {fmtMoney(limite)}.
                                            </div>
                                        );
                                    }
                                    if (saldoActual > 0) {
                                        return (
                                            <div style={{
                                                marginTop: 6,
                                                padding: '6px 10px',
                                                borderRadius: 6,
                                                background: '#FFFBEB',
                                                border: '1px solid #FDE68A',
                                                color: '#92400E',
                                                fontSize: 12,
                                                fontWeight: 600
                                            }}>
                                                💳 Cliente con saldo pendiente en Cta. Cte.: <strong>{fmtMoney(saldoActual)}</strong>
                                                {limite > 0 ? ` (Límite: ${fmtMoney(limite)})` : ''}
                                            </div>
                                        );
                                    }
                                    return null;
                                })()}
                            </div>
                            <div className="field">
                                <label>Fecha de emisión</label>
                                <input type="date" value={fecha} onChange={e => setFecha(e.target.value)} />
                            </div>
                            <div className="field">
                                <label>Dirección de entrega</label>
                                <input
                                    placeholder="Ej: Av. Corrientes 4520, CABA o Retiro en depósito"
                                    value={direccion}
                                    onChange={e => setDireccion(e.target.value)}
                                />
                            </div>
                            <div className="field">
                                <label>Transportista / Chofer / Expreso</label>
                                <input
                                    placeholder="Ej: Flete propio / Vía Cargo"
                                    value={transportista}
                                    onChange={e => setTransportista(e.target.value)}
                                />
                            </div>
                            <div className="field">
                                <label>Bultos estimados</label>
                                <input
                                    type="number"
                                    min="1"
                                    placeholder="1"
                                    value={bultosForm}
                                    onChange={e => setBultosForm(e.target.value)}
                                />
                            </div>
                            <div className="field">
                                <label>Peso estimado en kg (opcional)</label>
                                <input
                                    type="number"
                                    step="0.1"
                                    placeholder="Automático según ítems"
                                    value={pesoKgForm}
                                    onChange={e => setPesoKgForm(e.target.value)}
                                />
                            </div>
                        </div>

                        {/* PROGRAMACIÓN DE ENTREGA OPCIONAL (DÍA / FRANJA / HORARIO / ZONA) */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, padding: '10px 12px', background: 'var(--color-surface-sunken)', borderRadius: 8, border: '1px solid var(--color-border)' }}>
                            <div className="field" style={{ margin: 0 }}>
                                <label style={{ fontSize: 11.5 }}>📅 Día de entrega (opc.)</label>
                                <input
                                    type="date"
                                    value={fechaEntregaProg}
                                    onChange={e => setFechaEntregaProg(e.target.value)}
                                />
                            </div>
                            <div className="field" style={{ margin: 0 }}>
                                <label style={{ fontSize: 11.5 }}>⏰ Franja horaria</label>
                                <select
                                    value={franjaHorariaForm}
                                    onChange={e => setFranjaHorariaForm(e.target.value)}
                                >
                                    <option value="">Sin especificar</option>
                                    {FRANJAS_HORARIAS.map((f) => (
                                        <option key={f.value} value={f.value}>{f.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="field" style={{ margin: 0 }}>
                                <label style={{ fontSize: 11.5 }}>🕐 Horario puntual</label>
                                <input
                                    type="text"
                                    placeholder="Ej: 10:00 a 12:00"
                                    value={horarioEntregaForm}
                                    onChange={e => setHorarioEntregaForm(e.target.value)}
                                />
                            </div>
                            <div className="field" style={{ margin: 0 }}>
                                <label style={{ fontSize: 11.5 }}>📍 Zona logística</label>
                                <select
                                    value={zonaEntregaForm}
                                    onChange={e => setZonaEntregaForm(e.target.value)}
                                >
                                    <option value="">Automática según dirección</option>
                                    {ZONAS_MACRO.map((z) => (
                                        <option key={z} value={z}>{z}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* ITEMS DE MERCADERÍA CON EDICIÓN DE PRECIOS */}
                        <div>
                            <div className="spread" style={{ marginBottom: 8, marginTop: 6, flexWrap: 'wrap', gap: 8 }}>
                                <div className="row gap-xs" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                                    <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-primary-dark)' }}>
                                        Mercadería a entregar (Edición de precios por bulto/escala habilitada)
                                    </label>
                                    {items.some((it) => esCantidadDistintaDeUno(it.cantidad)) && (
                                        <span style={{
                                            background: '#FEF08A',
                                            color: '#0F172A',
                                            border: '1.5px solid #D97706',
                                            borderRadius: 999,
                                            padding: '2px 9px',
                                            fontSize: 11.5,
                                            fontWeight: 800
                                        }}>
                                            ⚠️ {items.filter((it) => esCantidadDistintaDeUno(it.cantidad)).length} ítem(s) con cantidad ≠ 1
                                        </span>
                                    )}
                                </div>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={agregarItem}>
                                    <IconPlus /> Agregar producto
                                </button>
                            </div>

                            <div className="stack gap-sm">
                                {items.map((it, i) => {
                                    const prod = productos.find(p => p.id === Number(it.producto_id));
                                    const excedeStock = prod && Number(it.cantidad) > Number(prod.stock_actual);
                                    const cantResaltada = esCantidadDistintaDeUno(it.cantidad);

                                    return (
                                        <div
                                            key={it._rowKey || `new_${i}`}
                                            className="item-row-card"
                                            style={cantResaltada ? {
                                                background: '#FFFBEB',
                                                border: '1.5px solid #F59E0B',
                                                borderLeft: '5px solid #D97706'
                                            } : undefined}
                                        >
                                            <div className="item-row-header">
                                                <div className="item-row-product">
                                                    <ProductPicker
                                                        productos={productos}
                                                        value={it.producto_id}
                                                        onChange={(id, p) => handleSelectProducto(i, id, p)}
                                                    />
                                                </div>
                                                <button
                                                    type="button"
                                                    className="btn btn-ghost btn-sm item-row-delete"
                                                    onClick={() => quitarItem(i)}
                                                    disabled={items.length === 1}
                                                    style={{ color: 'var(--color-danger)' }}
                                                    title="Quitar producto"
                                                >
                                                    ✕
                                                </button>
                                            </div>
                                            <div className="item-row-details">
                                                <div className="item-col-cant">
                                                    <label className="text-xs muted">
                                                        Cantidad ({prod?.unidad_medida || 'kg'})
                                                        {cantResaltada && (
                                                            <span style={{
                                                                marginLeft: 6,
                                                                background: '#0F172A',
                                                                color: '#FFFFFF',
                                                                borderRadius: 4,
                                                                padding: '1px 6px',
                                                                fontSize: 10.5,
                                                                fontWeight: 800
                                                            }}>
                                                                ⚠️ ≠ 1
                                                            </span>
                                                        )}
                                                    </label>
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        placeholder="Cantidad"
                                                        value={it.cantidad}
                                                        onChange={e => actualizarCantidad(i, e.target.value)}
                                                        style={{
                                                            width: '100%',
                                                            padding: '7px 9px',
                                                            borderRadius: 6,
                                                            border: excedeStock && !permitirSinStock
                                                                ? '2px solid var(--color-danger)'
                                                                : cantResaltada
                                                                    ? '2px solid #D97706'
                                                                    : '1px solid var(--color-border-strong)',
                                                            ...(cantResaltada ? {
                                                                background: '#FEF08A',
                                                                fontWeight: 900,
                                                                color: '#0F172A'
                                                            } : {})
                                                        }}
                                                    />
                                                </div>
                                                <div className="item-col-precio">
                                                    <label className="text-xs muted">Precio Unitario ($)</label>
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        placeholder="P. Unitario ($)"
                                                        value={it.precio_unitario}
                                                        onChange={e => actualizarPrecioManual(i, e.target.value)}
                                                        style={{ width: '100%', padding: '7px 9px', borderRadius: 6, border: '1px solid var(--color-border-strong)' }}
                                                    />
                                                </div>
                                                <div className="item-col-subtotal">
                                                    <label className="text-xs muted" style={{ display: 'block', fontWeight: 400 }}>Subtotal</label>
                                                    <div className="mono" style={{ fontWeight: 700, fontSize: 14, paddingTop: 4, color: 'var(--color-primary-dark)' }}>
                                                        {fmtMoney((Number(it.cantidad) || 0) * (Number(it.precio_unitario) || 0))}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* DESCUENTOS Y AJUSTES */}
                        <div className="spread" style={{ background: '#FAF9F4', padding: '12px 16px', borderRadius: 8, border: '1px solid var(--color-border)', alignItems: 'center' }}>
                            <div className="row gap-sm" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                                <label style={{ fontSize: 13, fontWeight: 600 }}>🏷️ Descuento al remito:</label>
                                <div style={{ display: 'inline-flex', borderRadius: 6, overflow: 'hidden', border: '1px solid var(--color-border-strong)' }}>
                                    <button
                                        type="button"
                                        onClick={() => setTipoDescuento('porcentaje')}
                                        style={{
                                            padding: '4px 10px',
                                            border: 'none',
                                            background: tipoDescuento === 'porcentaje' ? 'var(--color-primary)' : 'var(--color-surface)',
                                            color: tipoDescuento === 'porcentaje' ? '#FFFFFF' : 'var(--color-text)',
                                            fontWeight: 600,
                                            fontSize: 12,
                                            cursor: 'pointer'
                                        }}
                                    >
                                        % Porcentaje
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setTipoDescuento('monto')}
                                        style={{
                                            padding: '4px 10px',
                                            border: 'none',
                                            borderLeft: '1px solid var(--color-border-strong)',
                                            background: tipoDescuento === 'monto' ? 'var(--color-primary)' : 'var(--color-surface)',
                                            color: tipoDescuento === 'monto' ? '#FFFFFF' : 'var(--color-text)',
                                            fontWeight: 600,
                                            fontSize: 12,
                                            cursor: 'pointer'
                                        }}
                                    >
                                        $ Monto Fijo
                                    </button>
                                </div>

                                {tipoDescuento === 'porcentaje' ? (
                                    <div className="row gap-xs" style={{ alignItems: 'center' }}>
                                        <input
                                            type="number"
                                            min="0"
                                            max="100"
                                            step="0.5"
                                            placeholder="0%"
                                            value={descuentoPorcentaje}
                                            onChange={e => setDescuentoPorcentaje(e.target.value)}
                                            style={{ width: 80, padding: '5px 8px', borderRadius: 6, border: '1px solid var(--color-border-strong)' }}
                                        />
                                        <span className="text-xs muted">%</span>
                                    </div>
                                ) : (
                                    <div className="row gap-xs" style={{ alignItems: 'center' }}>
                                        <input
                                            type="number"
                                            min="0"
                                            step="100"
                                            placeholder="$ Monto"
                                            value={descuentoMonto}
                                            onChange={e => setDescuentoMonto(e.target.value)}
                                            style={{ width: 110, padding: '5px 8px', borderRadius: 6, border: '1px solid var(--color-border-strong)' }}
                                        />
                                    </div>
                                )}
                            </div>
                            <div style={{ textAlign: 'right' }}>
                                {montoDescuento > 0 && (
                                    <div className="text-sm" style={{ color: '#B23A3A', marginBottom: 2 }}>
                                        Descuento {tipoDescuento === 'porcentaje' ? `(${descuentoPorcentaje}%)` : 'fijo'}: -{fmtMoney(montoDescuento)}
                                    </div>
                                )}
                                <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-primary-dark)' }}>
                                    Total: {fmtMoney(totalFinal)}
                                </div>
                            </div>
                        </div>

                        <div className="spread" style={{ background: '#f6f3eb', padding: '10px 14px', borderRadius: 6 }}>
                            <label className="row gap-xs text-sm" style={{ cursor: 'pointer', margin: 0 }}>
                                <input
                                    type="checkbox"
                                    checked={permitirSinStock}
                                    onChange={e => setPermitirSinStock(e.target.checked)}
                                />
                                <span>Permitir emitir remito sin stock previo (mercadería física en depósito / en tránsito)</span>
                            </label>
                        </div>

                        <div className="field">
                            <label>Observaciones del remito</label>
                            <textarea
                                rows={2}
                                placeholder="Anotaciones de entrega..."
                                value={observaciones}
                                onChange={e => setObservaciones(e.target.value)}
                            />
                        </div>

                        <div className="row gap-sm" style={{ justifyContent: 'flex-end', paddingTop: 10, borderTop: '1px solid var(--color-border)' }}>
                            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                                Cancelar
                            </button>
                            <button type="submit" className="btn btn-primary" disabled={guardando} style={{ padding: '10px 22px' }}>
                                {guardando ? '⏳ Emitiendo remito...' : '✅ Emitir Remito y Abrir QR'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {/* MINI MODAL CREAR CLIENTE RÁPIDO AL VUELO */}
            {clienteRapidoOpen && (
                <Modal title="Crear nuevo cliente al vuelo" onClose={() => setClienteRapidoOpen(false)} width={500}>
                    <form onSubmit={guardarClienteRapido} className="stack gap-md">
                        {errorClienteRapido && <div className="alert-banner error">{errorClienteRapido}</div>}
                        <div className="field">
                            <label>Razón Social / Nombre Fantasía *</label>
                            <input
                                required
                                placeholder="Ej: Dietética Naturalis / Juan Pérez"
                                value={nuevoCliente.razon_social}
                                onChange={e => setNuevoCliente({ ...nuevoCliente, razon_social: e.target.value })}
                            />
                        </div>
                        <div className="form-grid">
                            <div className="field">
                                <label>Teléfono / WhatsApp</label>
                                <input
                                    placeholder="Ej: 1123456789"
                                    value={nuevoCliente.telefono}
                                    onChange={e => setNuevoCliente({ ...nuevoCliente, telefono: e.target.value })}
                                />
                            </div>
                            <div className="field">
                                <label>CUIT / DNI</label>
                                <input
                                    placeholder="Ej: 20-33444555-9"
                                    value={nuevoCliente.cuit}
                                    onChange={e => setNuevoCliente({ ...nuevoCliente, cuit: e.target.value })}
                                />
                            </div>
                        </div>
                        <div className="field">
                            <label>Dirección de Entrega</label>
                            <input
                                placeholder="Ej: Billinghurst 1240, CABA"
                                value={nuevoCliente.direccion}
                                onChange={e => setNuevoCliente({ ...nuevoCliente, direccion: e.target.value })}
                            />
                        </div>
                        <div className="form-grid">
                            <div className="field">
                                <label>Lista de Precios</label>
                                <select
                                    value={nuevoCliente.lista_precio}
                                    onChange={e => setNuevoCliente({ ...nuevoCliente, lista_precio: e.target.value })}
                                >
                                    <option value="general">General (1-5 kg)</option>
                                    <option value="cincoKg">Mayorista 5 kg</option>
                                    <option value="diezKg">Mayorista 10 kg</option>
                                    <option value="veinticincoKg">Mayorista 25 kg</option>
                                    <option value="treintaKg">Mayorista 30 kg</option>
                                </select>
                            </div>
                            <div className="field">
                                <label>Segmento</label>
                                <select
                                    value={nuevoCliente.segmento}
                                    onChange={e => setNuevoCliente({ ...nuevoCliente, segmento: e.target.value })}
                                >
                                    <option value="Comercio">Comercio</option>
                                    <option value="Dietética">Dietética</option>
                                    <option value="Mayorista">Distribuidor Mayorista</option>
                                    <option value="Particular">Particular / Consumo</option>
                                </select>
                            </div>
                        </div>
                        <div className="row gap-sm" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
                            <button type="button" className="btn btn-secondary" onClick={() => setClienteRapidoOpen(false)}>
                                Cancelar
                            </button>
                            <button type="submit" className="btn btn-primary" disabled={guardandoCliente}>
                                {guardandoCliente ? 'Guardando...' : 'Crear y Asignar'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {/* MODAL DETALLE DE REMITO CON VISUAL PIPELINE TRACKER */}
            {detalle && (
                <Modal title={`Remito ${detalle.numero}`} onClose={() => setDetalle(null)} width={740}>
                    <div className="stack gap-md">
                        {/* VISUAL STEPPER TRACKER DE 7 ESTADOS */}
                        <div className="pipeline-stepper">
                            {PIPELINE_STEPS.map((paso, idx) => {
                                const stepInfo = ESTADOS[paso];
                                const currentIdx = PIPELINE_STEPS.indexOf(detalle.estado);
                                const isCurrent = detalle.estado === paso;
                                const isPassed = currentIdx > idx;

                                return (
                                    <div key={paso} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                        <button
                                            type="button"
                                            onClick={() => cambiarEstado(detalle.id, paso)}
                                            className={`pipeline-step ${stepInfo.badgeClass} ${isCurrent ? 'active' : ''} ${isPassed ? 'completed' : ''}`}
                                            title={`Cambiar a ${stepInfo.label}`}
                                        >
                                            <span>{stepInfo.icon}</span>
                                            <span>{stepInfo.label}</span>
                                        </button>
                                        {idx < PIPELINE_STEPS.length - 1 && (
                                            <span className="pipeline-step-arrow">→</span>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        <div className="spread" style={{ background: '#FAF9F4', padding: '12px 16px', borderRadius: 8, border: '1px solid var(--color-border)' }}>
                            <div>
                                <p style={{ fontWeight: 700, fontSize: 16 }}>{detalle.cliente_nombre}</p>
                                <p className="text-sm muted">
                                    CUIT: {detalle.cliente_cuit || '—'} · Condición: {detalle.cliente_condicion_iva || 'CF'}
                                </p>
                                <p className="text-sm muted">
                                    Fecha: {formatearFecha(detalle.fecha)} {detalle.direccion_entrega && `· Destino: ${detalle.direccion_entrega}`}
                                </p>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                                <span className={`badge ${ESTADOS[detalle.estado]?.badgeClass || 'badge-neutral'}`} style={{ fontSize: 13, marginBottom: 6, display: 'inline-block' }}>
                                    {ESTADOS[detalle.estado]?.label || detalle.estado}
                                </span>
                                <div>
                                    {(() => {
                                        const pKey = detalle.estado_pago || (detalle.pago_validado ? 'pagado' : 'pendiente');
                                        const pInfo = ESTADOS_PAGO[pKey] || ESTADOS_PAGO.pendiente;
                                        return (
                                            <select
                                                value={pKey}
                                                onChange={(e) => cambiarEstadoPago(detalle.id, e.target.value)}
                                                className={`badge ${pInfo.badgeClass}`}
                                                style={{
                                                    border: `1px solid ${pInfo.border}`,
                                                    background: pInfo.bg,
                                                    color: pInfo.color,
                                                    fontSize: 12,
                                                    cursor: 'pointer',
                                                    padding: '5px 10px',
                                                    fontWeight: 700
                                                }}
                                                title="Cambiar estado de cobranza/pago"
                                            >
                                                <option value="pendiente">⏳ Pago Pendiente</option>
                                                <option value="pagado">✓ Pagado / Validado</option>
                                                <option value="parcial">🌓 Pago Parcial</option>
                                                <option value="en_revision">🔍 En Revisión</option>
                                                <option value="cuenta_corriente">📑 A Cuenta Corriente</option>
                                                <option value="bonificado">🎁 Bonificado (100%)</option>
                                            </select>
                                        );
                                    })()}
                                </div>
                                {!detalle.pago_validado && detalle.estado_pago !== 'pagado' && !['anulado', 'cancelado'].includes(detalle.estado) && (
                                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap', marginTop: 6 }}>
                                        <button
                                            type="button"
                                            className="btn btn-sm"
                                            onClick={() => {
                                                setMpRemitoTarget(detalle);
                                                setMpModalOpen(true);
                                            }}
                                            style={{ background: '#009EE3', color: '#FFFFFF', fontWeight: 700, border: 'none' }}
                                        >
                                            💳 Verificar Pago MP en Vivo
                                        </button>
                                        {usuario?.rol !== 'repartidor' && (
                                            <button
                                                type="button"
                                                className="btn btn-sm"
                                                onClick={() => setLinkMpRemito(detalle)}
                                                style={{ background: '#E0F2FE', color: '#0369A1', fontWeight: 700, border: '1px solid #7DD3FC' }}
                                            >
                                                🔗 Link / QR MP
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="table-wrap">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>Código</th>
                                        <th>Producto</th>
                                        <th>Lote FEFO</th>
                                        <th className="text-right">Cant.</th>
                                        <th className="text-right">Precio</th>
                                        <th className="text-right">Subtotal</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {detalle.items.map(it => {
                                        const destacarCant = esCantidadDistintaDeUno(it.cantidad);
                                        return (
                                            <tr
                                                key={it.id}
                                                style={destacarCant ? {
                                                    background: '#FEF08A',
                                                    borderLeft: '4px solid #0F172A'
                                                } : undefined}
                                            >
                                                <td className="mono text-sm">{it.producto_codigo || `MP-${it.producto_id}`}</td>
                                                <td><strong>{it.producto_nombre}</strong></td>
                                                <td className="mono text-xs muted">{it.numero_lote || 'L-GENERAL'}</td>
                                                <td className="text-right mono">
                                                    {destacarCant ? (
                                                        <span style={{
                                                            display: 'inline-block',
                                                            background: '#0F172A',
                                                            color: '#FFFFFF',
                                                            borderRadius: 4,
                                                            padding: '2px 7px',
                                                            fontWeight: 900
                                                        }}>
                                                            {it.cantidad} {it.unidad_medida}
                                                        </span>
                                                    ) : (
                                                        `${it.cantidad} ${it.unidad_medida}`
                                                    )}
                                                </td>
                                                <td className="text-right mono">{fmtMoney(it.precio_unitario)}</td>
                                                <td className="text-right mono" style={{ fontWeight: 600 }}>{fmtMoney(it.subtotal)}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        <div className="spread" style={{ padding: '8px 0', borderTop: '1px solid var(--color-border)' }}>
                            <span className="muted">Total comprobante:</span>
                            <span className="mono" style={{ fontWeight: 700, fontSize: 19, color: 'var(--color-primary-dark)' }}>
                                {fmtMoney(detalle.total)}
                            </span>
                        </div>

                        <div className="spread" style={{ borderTop: '1px solid var(--color-border)', paddingTop: 14 }}>
                            <div className="row gap-xs">
                                <button
                                    className="btn btn-primary btn-sm"
                                    onClick={() => {
                                        const id = detalle.id;
                                        setDetalle(null);
                                        imprimirRemito(id);
                                    }}
                                >
                                    🖨️ Imprimir Remito QR
                                </button>
                                <button
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => exportarRemitoAWord(detalle)}
                                    style={{ borderColor: '#93C5FD', color: '#1E40AF', background: '#EFF6FF', fontWeight: 600 }}
                                    title="Descargar remito editable para Microsoft Word (.doc)"
                                >
                                    📄 Descargar Word (.doc)
                                </button>
                                <button
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => {
                                        const r = detalle;
                                        setDetalle(null);
                                        abrirEtiquetas(r);
                                    }}
                                    style={{ borderColor: 'var(--color-primary-dark)', color: 'var(--color-primary-dark)', fontWeight: 600 }}
                                >
                                    🏷️ Etiqueta de Despacho
                                </button>
                                {detalle.estado !== 'anulado' && detalle.estado !== 'cancelado' && (
                                    <button
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => {
                                            const r = detalle;
                                            setDetalle(null);
                                            abrirEditarRemito(r);
                                        }}
                                        style={{ borderColor: '#F59E0B', color: '#B45309', fontWeight: 600 }}
                                    >
                                        ✏️ Editar Remito
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => {
                                        const r = detalle;
                                        setDetalle(null);
                                        duplicarRemito(r);
                                    }}
                                    style={{ borderColor: '#6366F1', color: '#4338CA', background: '#EEF2FF', fontWeight: 600 }}
                                >
                                    🔁 Repetir Pedido
                                </button>
                                <a
                                    href={buildWhatsAppLink(detalle)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="btn btn-secondary btn-sm"
                                    style={{ color: '#047857', borderColor: '#A7F3D0', background: '#ECFDF5' }}
                                >
                                    📲 WhatsApp (11 5707-7061)
                                </a>
                            </div>

                            {detalle.estado !== 'anulado' && detalle.estado !== 'cancelado' && (
                                <button
                                    className="btn btn-danger btn-sm"
                                    onClick={() => {
                                        if (confirm('¿Cancelar/Anular remito? Si el stock fue descontado al entregar, volverá automáticamente a los lotes.')) {
                                            cambiarEstado(detalle.id, 'cancelado');
                                        }
                                    }}
                                >
                                    ✕ Cancelar Remito
                                </button>
                            )}
                        </div>
                    </div>
                </Modal>
            )}

            {/* MODAL DE CONFIRMACIÓN POST-CREACIÓN DE REMITO */}
            {remitoRecienCreado && (
                <Modal title="🎉 Remito Emitido con Éxito" onClose={() => setRemitoRecienCreado(null)} width={540}>
                    <div className="stack gap-md" style={{ textAlign: 'center', padding: '10px 4px' }}>
                        <div style={{ fontSize: 44 }}>📦</div>
                        <h3 style={{ fontSize: 19, margin: 0, color: 'var(--color-primary-dark)' }}>
                            Remito #{remitoRecienCreado.numero} Emitido
                        </h3>
                        <p className="text-sm muted" style={{ margin: 0 }}>
                            Cliente: <strong>{remitoRecienCreado.cliente_nombre}</strong> · Total: <strong>{fmtMoney(remitoRecienCreado.total)}</strong>
                        </p>

                        <div style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr 1fr',
                            gap: 12,
                            marginTop: 12
                        }}>
                            <button
                                type="button"
                                className="btn btn-secondary"
                                style={{
                                    padding: '16px 12px',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    gap: 8,
                                    borderRadius: 8,
                                    border: '1.5px solid var(--color-border-strong)'
                                }}
                                onClick={() => {
                                    const r = remitoRecienCreado;
                                    setRemitoRecienCreado(null);
                                    imprimirRemito(r.id);
                                }}
                            >
                                <span style={{ fontSize: 26 }}>🖨️</span>
                                <span style={{ fontWeight: 700, fontSize: 13.5 }}>Imprimir Remito A4</span>
                                <span className="text-xs muted">Comprobante comercial con QR</span>
                            </button>

                            <button
                                type="button"
                                className="btn btn-primary"
                                style={{
                                    padding: '16px 12px',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    gap: 8,
                                    borderRadius: 8
                                }}
                                onClick={() => {
                                    const r = remitoRecienCreado;
                                    setRemitoRecienCreado(null);
                                    abrirEtiquetas(r);
                                }}
                            >
                                <span style={{ fontSize: 26 }}>🏷️</span>
                                <span style={{ fontWeight: 700, fontSize: 13.5 }}>Etiquetas de Despacho</span>
                                <span className="text-xs" style={{ opacity: 0.9 }}>Bultos, transporte y peso</span>
                            </button>
                        </div>

                        <div style={{ marginTop: 10 }}>
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => setRemitoRecienCreado(null)}
                            >
                                Continuar en el listado
                            </button>
                        </div>
                    </div>
                </Modal>
            )}

            {/* MODAL EDITAR REMITO (TRANSACCIONAL ACID CON REBALANCEO DE STOCK) */}
            {remitoParaEditar && (
                <Modal title={`✏️ Editar Remito #${remitoParaEditar.numero}`} onClose={() => setRemitoParaEditar(null)} width={880}>
                    <form onSubmit={guardarEdicion} className="stack gap-md">
                        {errorEdicion && <div className="alert-banner error">{errorEdicion}</div>}

                        <div className="alert-banner info" style={{ fontSize: 13, background: '#EFF6FF', border: '1px solid #BFDBFE', color: '#1E40AF' }}>
                            ℹ️ <strong>Lógica Transaccional ACID:</strong> Al guardar, el backend revierte automáticamente el stock anterior en lotes y cuenta corriente, valida la nueva mercadería y descuenta las cantidades actualizadas de manera atómica con registro en auditoría.
                        </div>

                        <div className="form-grid">
                            <div className="field">
                                <label>Cliente destinatario *</label>
                                <ClientPicker
                                    clientes={clientes}
                                    value={editForm.cliente_id}
                                    onChange={(cId, c) => {
                                        setEditForm(prev => ({
                                            ...prev,
                                            cliente_id: String(cId),
                                            direccion_entrega: c?.direccion || prev.direccion_entrega
                                        }));
                                    }}
                                />
                            </div>

                            <div className="field">
                                <label>Fecha de emisión *</label>
                                <input
                                    type="date"
                                    value={editForm.fecha}
                                    onChange={e => setEditForm({ ...editForm, fecha: e.target.value })}
                                    required
                                />
                            </div>

                            <div className="field">
                                <label>Dirección de entrega</label>
                                <input
                                    placeholder="Ej: Av. Rivadavia 1234, Morón"
                                    value={editForm.direccion_entrega}
                                    onChange={e => setEditForm({ ...editForm, direccion_entrega: e.target.value })}
                                />
                            </div>

                            <div className="field">
                                <label>Transporte / Chofer</label>
                                <input
                                    placeholder="Ej: Logística Mix / Flete Propio"
                                    value={editForm.transportista}
                                    onChange={e => setEditForm({ ...editForm, transportista: e.target.value })}
                                />
                            </div>

                            <div className="field">
                                <label>Bultos</label>
                                <input
                                    type="number"
                                    min="1"
                                    value={editForm.bultos}
                                    onChange={e => setEditForm({ ...editForm, bultos: e.target.value })}
                                />
                            </div>

                            <div className="field">
                                <label>Peso estimado (kg)</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    placeholder="Calculado según ítems"
                                    value={editForm.peso_kg}
                                    onChange={e => setEditForm({ ...editForm, peso_kg: e.target.value })}
                                />
                            </div>

                            <div className="field">
                                <label>📅 Día entrega prog.</label>
                                <input
                                    type="date"
                                    value={editForm.fecha_entrega_programada}
                                    onChange={e => setEditForm({ ...editForm, fecha_entrega_programada: e.target.value })}
                                />
                            </div>

                            <div className="field">
                                <label>⏰ Franja horaria</label>
                                <select
                                    value={editForm.franja_horaria}
                                    onChange={e => setEditForm({ ...editForm, franja_horaria: e.target.value })}
                                >
                                    <option value="">Sin especificar</option>
                                    {FRANJAS_HORARIAS.map((f) => (
                                        <option key={f.value} value={f.value}>{f.label}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="field">
                                <label>🕐 Horario puntual</label>
                                <input
                                    type="text"
                                    placeholder="Ej: 10:30"
                                    value={editForm.horario_entrega}
                                    onChange={e => setEditForm({ ...editForm, horario_entrega: e.target.value })}
                                />
                            </div>

                            <div className="field">
                                <label>📍 Zona logística</label>
                                <select
                                    value={editForm.zona_entrega}
                                    onChange={e => setEditForm({ ...editForm, zona_entrega: e.target.value })}
                                >
                                    <option value="">Automática según dirección</option>
                                    {ZONAS_MACRO.map((z) => (
                                        <option key={z} value={z}>{z}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="field">
                                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span>Descuento:</span>
                                    <div style={{ display: 'inline-flex', borderRadius: 4, overflow: 'hidden', border: '1px solid var(--color-border)' }}>
                                        <button
                                            type="button"
                                            onClick={() => setEditForm({ ...editForm, tipo_descuento: 'porcentaje' })}
                                            style={{
                                                padding: '2px 7px',
                                                border: 'none',
                                                fontSize: 11,
                                                fontWeight: 600,
                                                background: (editForm.tipo_descuento || 'porcentaje') === 'porcentaje' ? 'var(--color-primary)' : 'transparent',
                                                color: (editForm.tipo_descuento || 'porcentaje') === 'porcentaje' ? '#FFFFFF' : 'inherit',
                                                cursor: 'pointer'
                                            }}
                                        >
                                            %
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setEditForm({ ...editForm, tipo_descuento: 'monto' })}
                                            style={{
                                                padding: '2px 7px',
                                                border: 'none',
                                                fontSize: 11,
                                                fontWeight: 600,
                                                background: editForm.tipo_descuento === 'monto' ? 'var(--color-primary)' : 'transparent',
                                                color: editForm.tipo_descuento === 'monto' ? '#FFFFFF' : 'inherit',
                                                cursor: 'pointer'
                                            }}
                                        >
                                            $
                                        </button>
                                    </div>
                                </label>
                                {(editForm.tipo_descuento || 'porcentaje') === 'porcentaje' ? (
                                    <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="0.5"
                                        placeholder="0%"
                                        value={editForm.descuento_porcentaje}
                                        onChange={e => setEditForm({ ...editForm, descuento_porcentaje: e.target.value })}
                                    />
                                ) : (
                                    <input
                                        type="number"
                                        min="0"
                                        step="100"
                                        placeholder="$ Monto"
                                        value={editForm.descuento_monto}
                                        onChange={e => setEditForm({ ...editForm, descuento_monto: e.target.value })}
                                    />
                                )}
                            </div>

                            <div className="field">
                                <label>Motivo de edición (para Auditoría) *</label>
                                <input
                                    type="text"
                                    placeholder="Ej: Corrección de cantidad a pedido del cliente"
                                    value={editForm.motivo_edicion}
                                    onChange={e => setEditForm({ ...editForm, motivo_edicion: e.target.value })}
                                    required
                                />
                            </div>
                        </div>

                        {/* LISTA DE ÍTEMS EDITABLES */}
                        <div className="stack gap-xs">
                            <div className="spread">
                                <label style={{ fontWeight: 700 }}>
                                    Mercadería del Remito (Edición de cantidades y precios)
                                </label>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={agregarEditItem}>
                                    <IconPlus /> Agregar producto
                                </button>
                            </div>

                            <div className="stack gap-sm">
                                {editItems.map((it, i) => {
                                    const prod = productos.find(p => p.id === Number(it.producto_id));
                                    const cantResaltada = esCantidadDistintaDeUno(it.cantidad);

                                    return (
                                        <div
                                            key={it._rowKey || `edit_${i}`}
                                            className="item-row-card"
                                            style={cantResaltada ? {
                                                background: '#FFFBEB',
                                                border: '1.5px solid #F59E0B',
                                                borderLeft: '5px solid #D97706'
                                            } : undefined}
                                        >
                                            <div className="item-row-header">
                                                <div className="item-row-product">
                                                    <ProductPicker
                                                        productos={productos}
                                                        value={it.producto_id}
                                                        onChange={(id, p) => handleSelectProductoEdit(i, id, p)}
                                                    />
                                                </div>
                                                <button
                                                    type="button"
                                                    className="btn btn-ghost btn-sm item-row-delete"
                                                    onClick={() => quitarEditItem(i)}
                                                    disabled={editItems.length === 1}
                                                    style={{ color: 'var(--color-danger)' }}
                                                    title="Quitar producto"
                                                >
                                                    ✕
                                                </button>
                                            </div>
                                            <div className="item-row-details">
                                                <div className="item-col-cant">
                                                    <label className="text-xs muted">
                                                        Cantidad ({prod?.unidad_medida || 'kg'})
                                                        {cantResaltada && (
                                                            <span style={{
                                                                marginLeft: 6,
                                                                background: '#0F172A',
                                                                color: '#FFFFFF',
                                                                borderRadius: 4,
                                                                padding: '1px 6px',
                                                                fontSize: 10.5,
                                                                fontWeight: 800
                                                            }}>
                                                                ⚠️ ≠ 1
                                                            </span>
                                                        )}
                                                    </label>
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        placeholder="Cantidad"
                                                        value={it.cantidad}
                                                        onChange={e => actualizarCantidadEdit(i, e.target.value)}
                                                        style={{
                                                            width: '100%',
                                                            padding: '7px 9px',
                                                            borderRadius: 6,
                                                            border: cantResaltada ? '2px solid #D97706' : '1px solid var(--color-border-strong)',
                                                            ...(cantResaltada ? {
                                                                background: '#FEF08A',
                                                                fontWeight: 900,
                                                                color: '#0F172A'
                                                            } : {})
                                                        }}
                                                        required
                                                    />
                                                </div>
                                                <div className="item-col-precio">
                                                    <label className="text-xs muted">Precio Unitario ($)</label>
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        placeholder="P. Unitario ($)"
                                                        value={it.precio_unitario}
                                                        onChange={e => {
                                                            const copy = [...editItems];
                                                            copy[i].precio_unitario = e.target.value;
                                                            setEditItems(copy);
                                                        }}
                                                        style={{ width: '100%', padding: '7px 9px', borderRadius: 6, border: '1px solid var(--color-border-strong)' }}
                                                        required
                                                    />
                                                    {prod && (
                                                        <div style={{ marginTop: 4, fontSize: 11, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                                            <span style={{ color: 'var(--color-text-muted)' }}>
                                                                Costo: <strong style={{ color: 'var(--color-primary-dark)' }}>${fmtMoney(prod.precio_compra || 0)}</strong>
                                                            </span>
                                                            <button
                                                                type="button"
                                                                className="btn btn-ghost btn-xs"
                                                                style={{ padding: '1px 5px', fontSize: 10, height: 18, background: 'var(--color-surface-sunken)', border: '1px solid var(--color-border)' }}
                                                                onClick={() => {
                                                                    const copy = [...editItems];
                                                                    copy[i].precio_unitario = String(prod.precio_compra || 0);
                                                                    setEditItems(copy);
                                                                }}
                                                                title="Establecer al costo de compra"
                                                            >
                                                                Usar Costo
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="btn btn-ghost btn-xs"
                                                                style={{ padding: '1px 5px', fontSize: 10, height: 18, background: 'var(--color-surface-sunken)', border: '1px solid var(--color-border)' }}
                                                                onClick={() => {
                                                                    const copy = [...editItems];
                                                                    const clienteActual = clientes.find(c => c.id === Number(editForm.cliente_id || remitoParaEditar?.cliente_id));
                                                                    const sugerido = calcularPrecioSugerido(prod, copy[i].cantidad || 1, clienteActual) || prod.precio_venta || 0;
                                                                    copy[i].precio_unitario = String(sugerido);
                                                                    setEditItems(copy);
                                                                }}
                                                                title="Establecer precio de venta"
                                                            >
                                                                Usar Venta
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="item-col-subtotal">
                                                    <label className="text-xs muted" style={{ display: 'block', fontWeight: 400 }}>Subtotal</label>
                                                    <div className="mono" style={{ fontWeight: 700, fontSize: 14, paddingTop: 4, color: 'var(--color-primary-dark)' }}>
                                                        {fmtMoney((Number(it.cantidad) || 0) * (Number(it.precio_unitario) || 0))}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Observaciones */}
                        <div className="field">
                            <label>Observaciones / Instrucciones de entrega</label>
                            <textarea
                                rows={2}
                                value={editForm.observaciones}
                                onChange={e => setEditForm({ ...editForm, observaciones: e.target.value })}
                            />
                        </div>

                        {/* RESUMEN ECONÓMICO EN VIVO DE LA EDICIÓN */}
                        {(() => {
                            const subtotalBrutoEdit = editItems.reduce((acc, it) => acc + (Number(it.cantidad) || 0) * (Number(it.precio_unitario) || 0), 0);
                            const descPorc = Math.max(0, Math.min(100, Number(editForm.descuento_porcentaje) || 0));
                            const montoDescEdit = editForm.tipo_descuento === 'monto'
                                ? Math.min(subtotalBrutoEdit, Math.max(0, Number(editForm.descuento_monto) || 0))
                                : Math.round((subtotalBrutoEdit * (descPorc / 100)) * 100) / 100;
                            const nuevoTotalEdit = Math.max(0, subtotalBrutoEdit - montoDescEdit);
                            const totalOriginal = Number(remitoParaEditar.total) || 0;
                            const diffTotal = nuevoTotalEdit - totalOriginal;

                            return (
                                <div className="spread" style={{ background: '#FAF9F4', padding: '12px 16px', borderRadius: 8, border: '1px solid var(--color-border)', alignItems: 'center' }}>
                                    <div className="stack gap-xs">
                                        <div className="text-xs muted">
                                            Subtotal Bruto: <strong>{fmtMoney(subtotalBrutoEdit)}</strong>
                                            {montoDescEdit > 0 && ` · Descuento: -${fmtMoney(montoDescEdit)}`}
                                        </div>
                                        <div className="text-xs" style={{ color: diffTotal > 0 ? '#B45309' : (diffTotal < 0 ? '#047857' : 'inherit') }}>
                                            Total anterior: <strong>{fmtMoney(totalOriginal)}</strong>
                                            {diffTotal !== 0 && (
                                                <span> ({diffTotal > 0 ? `+${fmtMoney(diffTotal)}` : `-${fmtMoney(Math.abs(diffTotal))}`})</span>
                                            )}
                                        </div>
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                        <div className="text-xs muted">Nuevo Total a facturar / cobrar:</div>
                                        <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--color-primary-dark)' }}>
                                            {fmtMoney(nuevoTotalEdit)}
                                        </div>
                                    </div>
                                </div>
                            );
                        })()}

                        {/* RESUMEN Y BOTONES */}
                        <div className="spread" style={{ padding: '12px 0', borderTop: '2px solid var(--color-border)' }}>
                            <div className="row gap-md" style={{ alignItems: 'center' }}>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 13 }}>
                                    <input
                                        type="checkbox"
                                        checked={editForm.permitir_sin_stock}
                                        onChange={e => setEditForm({ ...editForm, permitir_sin_stock: e.target.checked })}
                                    />
                                    Permitir emitir sin stock físico suficiente
                                </label>
                            </div>
                            <div className="row gap-sm">
                                <button type="button" className="btn btn-ghost" onClick={() => setRemitoParaEditar(null)}>
                                    Cancelar
                                </button>
                                <button type="submit" className="btn btn-primary" disabled={guardandoEdicion}>
                                    {guardandoEdicion ? 'Guardando cambios (ACID)...' : '💾 Guardar Cambios y Actualizar Stock'}
                                </button>
                            </div>
                        </div>
                    </form>
                </Modal>
            )}

            {/* VISTA IMPRIMIBLE DE REMITO (A4 / PDF) CON QR Y ALIAS MIXPOINT2026 */}
            {remitoParaImprimir && (
                <RemitoImprimible
                    remito={remitoParaImprimir}
                    onClose={() => setRemitoParaImprimir(null)}
                    onAbrirEtiquetas={(r) => {
                        setRemitoParaImprimir(null);
                        abrirEtiquetas(r);
                    }}
                />
            )}

            {/* MODAL ETIQUETAS DE DESPACHO PARA TRANSPORTE Y BULTOS */}
            {etiquetaModalRemito && (
                <EtiquetaDespachoModal
                    remito={etiquetaModalRemito}
                    onClose={() => setEtiquetaModalRemito(null)}
                    onUpdated={(actualizado) => {
                        setEtiquetaModalRemito(actualizado);
                        cargar();
                    }}
                />
            )}

            {/* HOJA DE RUTA Y PICKING DE DEPÓSITO */}
            {hojaDeRutaOpen && (
                <HojaDeRutaModal
                    remitoIds={seleccionados}
                    onClose={() => setHojaDeRutaOpen(false)}
                />
            )}

            {/* VERIFICACIÓN DE PAGOS MERCADO PAGO EN VIVO */}
            {mpModalOpen && (
                <MercadoPagoLiveModal
                    remitoTarget={mpRemitoTarget}
                    onClose={() => {
                        setMpModalOpen(false);
                        setMpRemitoTarget(null);
                    }}
                    onPagoConfirmado={async () => {
                        await cargar();
                        if (detalle && mpRemitoTarget && Number(detalle.id) === Number(mpRemitoTarget.id)) {
                            try {
                                const { data } = await client.get(`/remitos/${detalle.id}`, { params: { _t: Date.now() } });
                                setDetalle(data);
                            } catch {}
                        }
                    }}
                />
            )}
            {/* LINK / QR DINÁMICO DE PAGO MERCADO PAGO */}
            {linkMpRemito && (
                <LinkPagoMPModal
                    remito={linkMpRemito}
                    onClose={() => setLinkMpRemito(null)}
                    onLinkGenerado={async () => {
                        await cargar();
                    }}
                />
            )}
        </div>
    );
}
