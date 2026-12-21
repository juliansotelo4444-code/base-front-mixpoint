import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import client from '../api/client';
import { useAuth } from '../context/AuthContext';
import useKanbanSocket from '../hooks/useKanbanSocket';
import Modal from '../components/Modal';
import MercadoPagoLiveModal from '../components/MercadoPagoLiveModal';
import ActiveOrdersMap from '../components/ActiveOrdersMap';
import RemitoImprimible from '../components/RemitoImprimible';
import EtiquetaDespachoModal from '../components/EtiquetaDespachoModal';
import HojaDeRutaModal from '../components/HojaDeRutaModal';
import CuentaCorrienteModal from '../components/CuentaCorrienteModal';
import GuiaRapidaBox from '../components/GuiaRapidaBox';
import { esFechaDeHoy, esFechaDeEsteMes, formatearFecha } from '../utils/fechas';
import {
    buildGoogleMapsTramosEnOrden,
    esPedidoFragil,
    getDriverColor,
    ordenarParadasMixtasDesdeDeposito,
    haversineKm,
    DEPOSITO_MIXPOINT,
    extraerLocalidadDeDireccion,
    getFranjaInfo
} from '../utils/geocoding';

const DIAS_PEDIDO_VIEJO = 14;

function esPedidoViejo(r, diasMax = DIAS_PEDIDO_VIEJO) {
    const raw = String(r?.fecha || '').slice(0, 10);
    const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return false;
    const fechaPedido = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const ahora = new Date();
    const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
    return (hoy - fechaPedido) / (1000 * 60 * 60 * 24) > diasMax;
}
import { getPendingEntregas, enqueueEntrega, syncPendingEntregas, OFFLINE_QUEUE_EVENT } from '../utils/offlineQueue';
import { getLocalOrderById } from '../db/localDb';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(Number(n) || 0);

const ESTADOS_BADGE = {
    pendiente: { label: '🟡 Pendiente', bg: '#FEF3C7', color: '#92400E', border: '#FDE68A' },
    en_preparacion: { label: '🔵 En Prep.', bg: '#DBEAFE', color: '#1E40AF', border: '#BFDBFE' },
    esperando_pago: { label: '🟣 Esp. Pago', bg: '#EDE9FE', color: '#5B21B6', border: '#DDD6FE' },
    en_camino: { label: '🟠 En Camino', bg: '#FFEDD5', color: '#C2410C', border: '#FED7AA' },
    entregado: { label: '🟢 Entregado', bg: '#D1FAE5', color: '#065F46', border: '#A7F3D0' },
    facturado: { label: '🔷 Facturado', bg: '#CFFAFE', color: '#0E7490', border: '#A5F3FC' },
    cancelado: { label: '🔴 Cancelado', bg: '#FEE2E2', color: '#991B1B', border: '#FECACA' },
    anulado: { label: '🔴 Anulado', bg: '#FEE2E2', color: '#991B1B', border: '#FECACA' }
};

function formatearTelefonoWa(raw) {
    let tel = String(raw || '').replace(/\D/g, '');
    if (tel.startsWith('0')) tel = tel.slice(1);
    if (tel.startsWith('15')) tel = '11' + tel.slice(2);
    if (!tel.startsWith('549') && tel.length >= 10) tel = '549' + tel;
    return tel;
}

async function copiarTextoSeguro(texto) {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(texto);
            return true;
        }
    } catch {
        // Fallback para HTTP o WebViews móviles sin permiso Clipboard API
    }
    try {
        const textarea = document.createElement('textarea');
        textarea.value = texto;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '-9999px';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(textarea);
        return Boolean(copied);
    } catch {
        return false;
    }
}

function buildMapsUrl(remito) {
    if (remito.lat != null && remito.lng != null && Number.isFinite(Number(remito.lat)) && Number.isFinite(Number(remito.lng))) {
        return `https://www.google.com/maps/search/?api=1&query=${Number(remito.lat)},${Number(remito.lng)}`;
    }
    const dir = remito.direccion_entrega || remito.cliente_direccion || '';
    const loc = remito.cliente_localidad || '';
    const yaTieneProvincia = /(neuqu[eé]n|c[oó]rdoba|santa fe|mendoza|salta|tucum[aá]n|entre r[ií]os|chaco|corrientes|misiones|san juan|san luis|jujuy|chubut|r[ií]o negro|la pampa|santa cruz|tierra del fuego|caba|capital federal|buenos aires|argentina)/i.test(`${dir} ${loc}`);
    const sufijo = yaTieneProvincia ? 'Argentina' : 'Buenos Aires, Argentina';
    const query = [dir, loc, sufijo].filter(Boolean).join(', ');
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query || 'Buenos Aires, Argentina')}`;
}

function buildWaEtaUrl(remito, tipo) {
    const tel = formatearTelefonoWa(remito.cliente_telefono);
    const nombre = remito.cliente_nombre || 'Cliente';
    const trackLine = remito.tracking_token
        ? `\nSeguí tu pedido en vivo acá: ${window.location.origin}/seguimiento/${remito.tracking_token}`
        : '';
    const msg = tipo === 'llegando'
        ? `¡Hola ${nombre}! Somos del reparto de *Distribuidora Mix Point* 🚚. Ya estamos llegando en los próximos minutos con tu pedido *#${remito.numero}*.${trackLine}\n¡Gracias!`
        : `¡Hola ${nombre}! Somos del reparto de *Distribuidora Mix Point* 🚚. Ya salimos en ruta con tu pedido *#${remito.numero}* (Total: ${fmtMoney(remito.total)}).${trackLine}\n¡Cualquier consulta respondé por acá!`;
    return tel.length >= 10
        ? `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`
        : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

async function comprimirImagenFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('Archivo de imagen inválido.'));
            img.onload = () => {
                const maxDim = 900;
                let { width, height } = img;
                if (width > maxDim || height > maxDim) {
                    if (width >= height) {
                        height = Math.round((height * maxDim) / width);
                        width = maxDim;
                    } else {
                        width = Math.round((width * maxDim) / height);
                        height = maxDim;
                    }
                }
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
                resolve(dataUrl);
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

export default function MiRutaReparto() {
    const { usuario, tienePermiso } = useAuth();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const vistaQuery = searchParams.get('vista');
    const [remitos, setRemitos] = useState([]);
    const [usuariosEquipo, setUsuariosEquipo] = useState([]);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState('ruta'); // 'ruta' | 'entregados_hoy' | 'mes'
    const [filtroRuta, setFiltroRuta] = useState(() => (usuario?.rol === 'repartidor' ? 'mio' : 'todos'));
    const [mostrarMapa, setMostrarMapa] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 768 : true));
    const [asignandoId, setAsignandoId] = useState(null);
    const [cambiandoEstadoId, setCambiandoEstadoId] = useState(null);
    const [cargandoDetalleId, setCargandoDetalleId] = useState(null);
    const [trackingCopiadoId, setTrackingCopiadoId] = useState(null);
    const [pendientesOffline, setPendientesOffline] = useState(() => getPendingEntregas());
    const [sincronizandoOffline, setSincronizandoOffline] = useState(false);
    const [avisoRuta, setAvisoRuta] = useState('');
    const [busqueda, setBusqueda] = useState('');
    const [modoOrden, setModoOrden] = useState('auto'); // 'auto' | 'logistica' | 'distancia'
    const [mostrarViejosRuta, setMostrarViejosRuta] = useState(false);
    const [iniciandoRuta, setIniciandoRuta] = useState(false);
    const [editandoDirId, setEditandoDirId] = useState(null);
    const [dirEditTexto, setDirEditTexto] = useState('');
    const [guardandoDirId, setGuardandoDirId] = useState(null);
    const [mpTarget, setMpTarget] = useState(null);

    // Modales integrados con el resto del ERP
    const [remitoImprimir, setRemitoImprimir] = useState(null);
    const [etiquetaTarget, setEtiquetaTarget] = useState(null);
    const [hojaDeRutaOpen, setHojaDeRutaOpen] = useState(false);
    const [ctaCteCliente, setCtaCteCliente] = useState(null);

    // Modal confirmar entrega + foto + cobranza
    const [entregaTarget, setEntregaTarget] = useState(null);
    const [recibidoPor, setRecibidoPor] = useState('');
    const [notasEntrega, setNotasEntrega] = useState('');
    const [fotoPreview, setFotoPreview] = useState(null);
    const [registrarCobro, setRegistrarCobro] = useState(false);
    const [medioPagoCobro, setMedioPagoCobro] = useState('efectivo');
    const [montoCobro, setMontoCobro] = useState('');
    const [comprimiendoFoto, setComprimiendoFoto] = useState(false);
    const [guardandoEntrega, setGuardandoEntrega] = useState(false);
    const [errorEntrega, setErrorEntrega] = useState('');

    // Modal ver foto guardada
    const [fotoVerRemito, setFotoVerRemito] = useState(null);

    // Redirigir enlaces heredados (?vista=organizar|materiales|rutas) a la nueva sección /logistica
    useEffect(() => {
        if (!['organizar', 'materiales', 'rutas'].includes(vistaQuery)) return;
        if (tienePermiso('/logistica')) {
            navigate(`/logistica?vista=${vistaQuery}`, { replace: true });
        } else {
            setSearchParams({}, { replace: true });
        }
    }, [vistaQuery, tienePermiso, navigate, setSearchParams]);

    const lastLocalMutationRef = useRef(0);
    const socketTimerRef = useRef(null);

    const cargarEquipo = useCallback(async () => {
        try {
            const resUsuarios = await client.get('/usuarios/equipo');
            setUsuariosEquipo(Array.isArray(resUsuarios.data) ? resUsuarios.data : []);
        } catch {
            // ignorar
        }
    }, []);

    const cargar = useCallback(async () => {
        try {
            const resRemitos = await client.get('/remitos');
            setRemitos(Array.isArray(resRemitos.data) ? resRemitos.data : []);
        } catch (err) {
            console.error('Error cargando ruta:', err);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        cargarEquipo();
        cargar();
        return () => {
            if (socketTimerRef.current) clearTimeout(socketTimerRef.current);
        };
    }, [cargarEquipo, cargar]);

    const sincronizarColaOffline = useCallback(async () => {
        if (!navigator.onLine || getPendingEntregas().length === 0) return;
        setSincronizandoOffline(true);
        try {
            const { sincronizadas } = await syncPendingEntregas(client);
            setPendientesOffline(getPendingEntregas());
            if (sincronizadas > 0) {
                setAvisoRuta(`✅ ${sincronizadas} entrega(s) offline sincronizadas correctamente.`);
                setTimeout(() => setAvisoRuta(''), 4500);
                await cargar();
            }
        } finally {
            setSincronizandoOffline(false);
        }
    }, [cargar]);

    useEffect(() => {
        const refreshQueue = () => setPendientesOffline(getPendingEntregas());
        window.addEventListener(OFFLINE_QUEUE_EVENT, refreshQueue);
        window.addEventListener('online', sincronizarColaOffline);
        if (navigator.onLine && getPendingEntregas().length > 0) {
            sincronizarColaOffline();
        }
        return () => {
            window.removeEventListener(OFFLINE_QUEUE_EVENT, refreshQueue);
            window.removeEventListener('online', sincronizarColaOffline);
        };
    }, [sincronizarColaOffline]);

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

    // Filtro por repartidor ("Ver ruta de: Todos / Mi Ruta / Sin asignar / Usuario X")
    const remitosPorRepartidor = useMemo(() => {
        if (filtroRuta === 'todos') return remitos;
        if (filtroRuta === 'sin_asignar') return remitos.filter((r) => !r.repartidor_asignado_id);
        if (filtroRuta === 'mio') {
            return remitos.filter((r) => Number(r.repartidor_asignado_id) === Number(usuario?.id));
        }
        return remitos.filter((r) => Number(r.repartidor_asignado_id) === Number(filtroRuta));
    }, [remitos, filtroRuta, usuario?.id]);

    const { enRutaTodos, enRutaRecientes, enRutaViejos } = useMemo(() => {
        const todos = remitosPorRepartidor.filter((r) => ['en_camino', 'en_preparacion', 'pendiente', 'esperando_pago'].includes(r.estado));
        const recientes = [];
        const viejos = [];
        for (const r of todos) {
            if (esPedidoViejo(r, DIAS_PEDIDO_VIEJO)) viejos.push(r);
            else recientes.push(r);
        }
        return { enRutaTodos: todos, enRutaRecientes: recientes, enRutaViejos: viejos };
    }, [remitosPorRepartidor]);

    const enRutaLista = mostrarViejosRuta ? enRutaTodos : enRutaRecientes;
    const entregadosHoyLista = remitosPorRepartidor.filter(r => ['entregado', 'facturado'].includes(r.estado) && esFechaDeHoy(r.fecha));
    const delMesLista = remitosPorRepartidor.filter(r => esFechaDeEsteMes(r.fecha) && !['cancelado', 'anulado'].includes(r.estado));

    const remitosMapaVisibles = useMemo(
        () => (mostrarViejosRuta ? remitos : remitos.filter((r) => !(['en_camino', 'en_preparacion', 'pendiente', 'esperando_pago'].includes(r.estado) && esPedidoViejo(r, DIAS_PEDIDO_VIEJO)))),
        [remitos, mostrarViejosRuta]
    );

    const kpisRuta = useMemo(() => {
        const totalBultos = enRutaLista.reduce((acc, r) => acc + Math.max(1, Number(r.bultos) || 1), 0);
        const totalKg = Math.round(enRutaLista.reduce((acc, r) => acc + (Number(r.peso_kg) || 0), 0) * 100) / 100;
        const aCobrar = enRutaLista.filter((r) => !(r.pago_validado || r.estado_pago === 'pagado'));
        const yaPagados = enRutaLista.filter((r) => Boolean(r.pago_validado || r.estado_pago === 'pagado'));
        return {
            paradas: enRutaLista.length,
            totalBultos,
            totalKg,
            aCobrarCount: aCobrar.length,
            aCobrarMonto: aCobrar.reduce((acc, r) => acc + (Number(r.total) || 0), 0),
            pagadosCount: yaPagados.length,
            pagadosMonto: yaPagados.reduce((acc, r) => acc + (Number(r.total) || 0), 0),
            entregadosHoyCount: entregadosHoyLista.length,
            entregadosHoyMonto: entregadosHoyLista.reduce((acc, r) => acc + (Number(r.total) || 0), 0)
        };
    }, [enRutaLista, entregadosHoyLista]);

    let listaBase = enRutaLista;
    if (tab === 'entregados_hoy') listaBase = entregadosHoyLista;
    else if (tab === 'mes') listaBase = delMesLista;

    const hayOrdenLogistica = useMemo(
        () => enRutaLista.some((r) => Number(r.orden_entrega) > 0),
        [enRutaLista]
    );

    const ordenEfectivo = modoOrden === 'auto'
        ? (hayOrdenLogistica ? 'logistica' : 'distancia')
        : modoOrden;

    const filtrados = useMemo(() => {
        const filtradosBase = listaBase.filter((r) => {
            if (!busqueda.trim()) return true;
            const q = busqueda.toLowerCase();
            return (
                String(r.numero || '').toLowerCase().includes(q) ||
                String(r.cliente_nombre || '').toLowerCase().includes(q) ||
                String(r.repartidor_nombre || '').toLowerCase().includes(q) ||
                String(r.direccion_entrega || r.cliente_direccion || '').toLowerCase().includes(q) ||
                String(r.cliente_localidad || '').toLowerCase().includes(q)
            );
        });

        const anotarParadas = (lista) => lista.map((r, idx) => {
            const hasGps = r?.lat != null && r?.lng != null && Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lng));
            return {
                ...r,
                _paradaNum: idx + 1,
                _kmDesdeDeposito: hasGps
                    ? Math.round(haversineKm(DEPOSITO_MIXPOINT.lat, DEPOSITO_MIXPOINT.lng, Number(r.lat), Number(r.lng)) * 10) / 10
                    : null
            };
        });

        if (tab === 'ruta') {
            if (ordenEfectivo === 'logistica') {
                const conOrden = filtradosBase
                    .filter((r) => Number(r.orden_entrega) > 0)
                    .sort((a, b) => {
                        const diff = Number(a.orden_entrega) - Number(b.orden_entrega);
                        return diff !== 0 ? diff : Number(a.id) - Number(b.id);
                    });
                const sinOrden = filtradosBase.filter((r) => !(Number(r.orden_entrega) > 0));
                const { ordenados: sinOrdenAuto } = ordenarParadasMixtasDesdeDeposito(sinOrden, DEPOSITO_MIXPOINT);
                return anotarParadas([...conOrden, ...sinOrdenAuto]);
            }

            const { ordenados } = ordenarParadasMixtasDesdeDeposito(filtradosBase, DEPOSITO_MIXPOINT);
            return anotarParadas(ordenados);
        }

        return filtradosBase;
    }, [listaBase, busqueda, tab, ordenEfectivo]);

    const pendientesSalidaRuta = useMemo(
        () => (tab === 'ruta' ? filtrados.filter((r) => ['pendiente', 'en_preparacion'].includes(r.estado)) : []),
        [tab, filtrados]
    );

    // Enlaces multi-tramo en Google Maps respetando EXACTAMENTE el orden #1, #2, #3 visible en pantalla
    const googleMapsTramosRuta = useMemo(
        () => buildGoogleMapsTramosEnOrden(tab === 'ruta' ? filtrados : enRutaLista, DEPOSITO_MIXPOINT, 10),
        [tab, filtrados, enRutaLista]
    );

    // Valor sincronizado con la leyenda del ActiveOrdersMap
    const mapDriverFilterValue = filtroRuta === 'mio' ? String(usuario?.id || '') : filtroRuta;

    const handleMapFilterChange = (val) => {
        if (val === 'todos' || val === 'sin_asignar') {
            setFiltroRuta(val);
        } else if (String(val) === String(usuario?.id)) {
            setFiltroRuta('mio');
        } else {
            setFiltroRuta(String(val));
        }
    };

    const handleMapOrdersChange = useCallback((evt) => {
        if (evt?.type === 'repartidor' && evt.remito) {
            setRemitos((prev) => prev.map((r) => (r.id === evt.remito.id ? { ...r, ...evt.remito } : r)));
        } else if (evt?.type === 'ubicacion' && evt.remito) {
            setRemitos((prev) => prev.map((r) => (r.id === evt.remito.id ? { ...r, ...evt.remito } : r)));
        } else {
            cargar();
        }
    }, [cargar]);

    async function handleAsignarRepartidorRapido(remitoId, nuevoDriverId) {
        setAsignandoId(remitoId);
        try {
            const { data } = await client.put(`/remitos/${remitoId}/repartidor`, {
                repartidor_asignado_id: nuevoDriverId === '' ? null : Number(nuevoDriverId)
            });
            lastLocalMutationRef.current = Date.now();
            setRemitos((prev) => prev.map((r) => (r.id === remitoId ? { ...r, ...data } : r)));
        } catch (err) {
            alert(err.response?.data?.error || 'No se pudo asignar el repartidor.');
        } finally {
            setAsignandoId(null);
        }
    }

    async function abrirDetalleRemito(r, modo = 'remito') {
        const applyTarget = (payload) => {
            if (modo === 'etiquetas') setEtiquetaTarget(payload);
            else setRemitoImprimir(payload);
        };
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            applyTarget((await getLocalOrderById(r.id)) || r);
            return;
        }
        setCargandoDetalleId(r.id);
        try {
            const { data } = await client.get(`/remitos/${r.id}`, { params: { _t: Date.now() } });
            applyTarget(data);
        } catch {
            applyTarget((await getLocalOrderById(r.id)) || r);
        } finally {
            setCargandoDetalleId(null);
        }
    }

    function abrirCtaCte(r) {
        if (!r.cliente_id) return;
        setCtaCteCliente({
            id: r.cliente_id,
            razon_social: r.cliente_nombre,
            telefono: r.cliente_telefono,
            saldo_cuenta: Number(r.cliente_saldo_cuenta) || 0
        });
    }

    async function handleMarcarEnCamino(r) {
        if (cambiandoEstadoId) return;
        setCambiandoEstadoId(r.id);
        try {
            const { data } = await client.put(`/remitos/${r.id}/estado`, { estado: 'en_camino' });
            lastLocalMutationRef.current = Date.now();
            setRemitos((prev) => prev.map((it) => (Number(it.id) === Number(r.id) ? { ...it, estado: 'en_camino', ...(data?.id ? data : {}) } : it)));
        } catch (err) {
            alert(err.response?.data?.error || 'No se pudo marcar el pedido en camino.');
        } finally {
            setCambiandoEstadoId(null);
        }
    }

    async function handleSalirConRuta() {
        if (iniciandoRuta || pendientesSalidaRuta.length === 0) return;
        const ok = window.confirm(
            `¿Pasar ${pendientesSalidaRuta.length} pedido(s) visibles de Pendiente / En Prep. a "En Camino"?`
        );
        if (!ok) return;
        setIniciandoRuta(true);
        let actualizados = 0;
        let fallidos = 0;
        try {
            for (const ped of pendientesSalidaRuta) {
                try {
                    await client.put(`/remitos/${ped.id}/estado`, { estado: 'en_camino' });
                    actualizados++;
                } catch {
                    fallidos++;
                }
            }
            await cargar();
            setAvisoRuta(
                fallidos > 0
                    ? `🚚 ${actualizados} pedido(s) pasaron a En Camino (${fallidos} no se pudieron actualizar).`
                    : `🚚 ¡Ruta iniciada! ${actualizados} pedido(s) pasaron a En Camino.`
            );
            setTimeout(() => setAvisoRuta(''), 5000);
        } finally {
            setIniciandoRuta(false);
        }
    }

    async function handleGuardarDireccionCard(e, r) {
        e.preventDefault();
        const nuevaDir = dirEditTexto.trim();
        if (!nuevaDir || guardandoDirId === r.id) return;
        setGuardandoDirId(r.id);
        try {
            const locExtraida = extraerLocalidadDeDireccion(nuevaDir, '');
            const { data } = await client.post(`/remitos/${r.id}/geocodificar`, {
                direccion_entrega: nuevaDir,
                localidad: locExtraida || r.cliente_localidad || '',
                actualizar_cliente: true
            });
            setRemitos((prev) => prev.map((it) => (
                it.id === r.id
                    ? {
                        ...it,
                        direccion_entrega: data.direccion_entrega ?? nuevaDir,
                        cliente_localidad: data.cliente_localidad ?? it.cliente_localidad,
                        ...(data.ok ? { lat: data.lat, lng: data.lng } : {})
                    }
                    : it
            )));
            if (data.ok) {
                setEditandoDirId(null);
                const prec = data.precision === 'exacta' ? 'exacta' : 'por localidad';
                setAvisoRuta(`📍 ${r.numero}: dirección actualizada y ubicada (${prec}${data.fuente ? ` · ${data.fuente}` : ''}).`);
            } else {
                setAvisoRuta(`✏️ ${r.numero}: ${data.motivo || 'Dirección guardada, pero no se encontró en el mapa.'}`);
            }
            setTimeout(() => setAvisoRuta(''), 5000);
        } catch (err) {
            alert(err.response?.data?.error || 'No se pudo actualizar ni geocodificar la dirección.');
        } finally {
            setGuardandoDirId(null);
        }
    }

    async function handleCopiarTracking(r) {
        setCargandoDetalleId(r.id);
        try {
            let token = r.tracking_token;
            if (!token) {
                const { data } = await client.post(`/remitos/${r.id}/tracking-token`);
                token = data.tracking_token;
                setRemitos((prev) => prev.map((it) => (it.id === r.id ? { ...it, tracking_token: token } : it)));
            }
            const url = `${window.location.origin}/seguimiento/${token}`;
            const copiado = await copiarTextoSeguro(url);
            setTrackingCopiadoId(r.id);
            if (copiado) {
                setAvisoRuta(`🔗 Link de seguimiento de ${r.numero} copiado al portapapeles.`);
            } else {
                setAvisoRuta(`🔗 Link de seguimiento de ${r.numero}: ${url}`);
                window.prompt('Copiá este link de seguimiento:', url);
            }
            setTimeout(() => {
                setTrackingCopiadoId((prev) => (prev === r.id ? null : prev));
                setAvisoRuta((prev) => (prev.includes(r.numero) ? '' : prev));
            }, copiado ? 3000 : 8000);
        } catch (err) {
            alert(err.response?.data?.error || 'No se pudo generar el enlace de seguimiento.');
        } finally {
            setCargandoDetalleId(null);
        }
    }

    function abrirModalEntrega(r) {
        setEntregaTarget(r);
        setRecibidoPor(r.datos_despacho?.entrega?.recibido_por || '');
        setNotasEntrega(r.datos_despacho?.entrega?.notas_entrega || '');
        setFotoPreview(r.datos_despacho?.entrega?.foto_entrega || null);
        setRegistrarCobro(false);
        setMedioPagoCobro('efectivo');
        setMontoCobro(String(Number(r.total) || 0));
        setErrorEntrega('');
    }

    async function handleSeleccionarFoto(e) {
        const file = e.target.files?.[0];
        if (!file) return;
        setComprimiendoFoto(true);
        setErrorEntrega('');
        try {
            const compressed = await comprimirImagenFile(file);
            setFotoPreview(compressed);
        } catch (err) {
            setErrorEntrega(err.message || 'No se pudo procesar la foto.');
        } finally {
            setComprimiendoFoto(false);
        }
    }

    async function confirmarEntrega(e) {
        e.preventDefault();
        if (!entregaTarget) return;
        setGuardandoEntrega(true);
        setErrorEntrega('');

        const guardarEnColaOffline = () => {
            enqueueEntrega({
                remitoId: entregaTarget.id,
                numero: entregaTarget.numero,
                clienteId: entregaTarget.cliente_id,
                estadoActual: entregaTarget.estado,
                totalRemito: Number(entregaTarget.total) || 0,
                recibidoPor,
                notasEntrega,
                fotoPreview,
                registrarCobro,
                medioPagoCobro,
                montoCobro
            });
            setPendientesOffline(getPendingEntregas());
            setAvisoRuta(`📡 Sin conexión: entrega de ${entregaTarget.numero} guardada en cola offline. Se enviará al volver la señal.`);
            setTimeout(() => setAvisoRuta(''), 6000);
            setEntregaTarget(null);
        };

        if (!navigator.onLine) {
            guardarEnColaOffline();
            setGuardandoEntrega(false);
            return;
        }

        let entregaMarcada = false;
        try {
            if (recibidoPor.trim() || notasEntrega.trim() || fotoPreview) {
                await client.post(`/remitos/${entregaTarget.id}/comprobante-entrega`, {
                    recibido_por: recibidoPor,
                    notas_entrega: notasEntrega,
                    foto_entrega_base64: fotoPreview
                });
            }
            if (entregaTarget.estado !== 'entregado') {
                await client.put(`/remitos/${entregaTarget.id}/estado`, { estado: 'entregado' });
            }
            entregaMarcada = true;

            const montoNum = Number(montoCobro);
            if (registrarCobro && montoNum > 0) {
                try {
                    await client.post('/cuenta-corriente', {
                        entidad_tipo: 'cliente',
                        entidad_id: entregaTarget.cliente_id,
                        tipo: 'cobro',
                        monto: montoNum,
                        medio_pago: medioPagoCobro,
                        observaciones: `Cobro en entrega remito ${entregaTarget.numero}`
                    });
                    const totalRemito = Number(entregaTarget.total) || 0;
                    await client.put(`/remitos/${entregaTarget.id}/estado-pago`, {
                        estado_pago: montoNum >= totalRemito ? 'pagado' : 'parcial',
                        metodo_pago: medioPagoCobro
                    });
                } catch (cobroErr) {
                    const errMsg = cobroErr.response?.data?.error || cobroErr.message || 'Error al registrar cobro';
                    setEntregaTarget((prev) => (prev ? { ...prev, estado: 'entregado' } : null));
                    await cargar();
                    setErrorEntrega(
                        `El remito quedó ENTREGADO, pero no se pudo registrar el cobro: ${errMsg}. Podés registrarlo desde Cuenta Corriente.`
                    );
                    return;
                }
            }
            setEntregaTarget(null);
            await cargar();
        } catch (err) {
            if (!err.response && !entregaMarcada) {
                guardarEnColaOffline();
            } else {
                setErrorEntrega(err.response?.data?.error || err.message || 'No se pudo registrar la entrega.');
            }
        } finally {
            setGuardandoEntrega(false);
        }
    }

    return (
        <div className="stack gap-lg">
            {/* CABECERA */}
            <div className="spread page-header" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                    <h1 style={{ fontSize: 26, fontWeight: 800, margin: 0, color: 'var(--color-primary-dark)' }}>
                        🚚 Mi Ruta de Reparto
                    </h1>
                    <p className="muted text-sm" style={{ marginTop: 4 }}>
                        Hoja de entregas del repartidor · Mapa en vivo, Google Maps, WhatsApp y comprobante con foto
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    {pendientesSalidaRuta.length > 0 && (
                        <button
                            type="button"
                            className="btn btn-sm"
                            disabled={iniciandoRuta}
                            onClick={handleSalirConRuta}
                            style={{
                                background: '#EA580C',
                                color: '#FFFFFF',
                                border: 'none',
                                fontWeight: 800
                            }}
                            title="Pasar pedidos visibles de Pendiente / En Preparación a En Camino"
                        >
                            {iniciandoRuta ? '⏳ Iniciando...' : `🚚 Salir con ruta (${pendientesSalidaRuta.length})`}
                        </button>
                    )}
                    <button
                        type="button"
                        className={`btn btn-sm ${mostrarMapa ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setMostrarMapa((v) => !v)}
                        style={{ fontWeight: 700 }}
                    >
                        {mostrarMapa ? '🗺️ Ocultar Mapa' : '🗺️ Ver Mapa de Pedidos'}
                    </button>
                    {filtrados.length > 0 && (
                        <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            onClick={() => setHojaDeRutaOpen(true)}
                            style={{ fontWeight: 700, borderColor: 'var(--color-primary)', color: 'var(--color-primary-dark)' }}
                        >
                            📋 Hoja de Ruta / Picking A4 ({filtrados.length})
                        </button>
                    )}
                    {googleMapsTramosRuta.map((tr) => (
                        <a
                            key={tr.tramo}
                            href={tr.url}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-sm"
                            style={{
                                background: '#1A73E8',
                                color: '#FFFFFF',
                                border: 'none',
                                fontWeight: 700,
                                textDecoration: 'none'
                            }}
                        >
                            🧭 {googleMapsTramosRuta.length > 1 ? `Maps Tramo ${tr.tramo} (${tr.desde}–${tr.hasta})` : `Abrir ruta en Google Maps (${tr.cantidad})`}
                        </a>
                    ))}
                    {tienePermiso('/logistica') && (
                        <Link to="/logistica" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none', fontWeight: 700 }}>
                            📦 Organización Logística
                        </Link>
                    )}
                    {tienePermiso('/deposito-kanban') && (
                        <Link to="/deposito-kanban" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none', fontWeight: 600 }}>
                            📦 Ir a Depósito
                        </Link>
                    )}
                    {tienePermiso('/remitos') && (
                        <Link to="/remitos" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none', fontWeight: 600 }}>
                            📄 Ver Remitos
                        </Link>
                    )}
                    {pendientesOffline.length > 0 && (
                        <button
                            type="button"
                            className="btn btn-sm"
                            disabled={sincronizandoOffline}
                            onClick={sincronizarColaOffline}
                            style={{ background: '#1E3A8A', color: '#FFFFFF', border: 'none', fontWeight: 700 }}
                        >
                            {sincronizandoOffline ? '⏳ Sincronizando...' : `📡 Sincronizar offline (${pendientesOffline.length})`}
                        </button>
                    )}
                    <button type="button" className="btn btn-secondary btn-sm" onClick={cargar}>
                        🔄 Actualizar
                    </button>
                </div>
            </div>

            <GuiaRapidaBox
                storageKey="mi_ruta_repartidor"
                titulo="¿Cómo se usa Mi Ruta de Reparto?"
                resumen="Acá ves solo tus paradas para salir a la calle. El orden y los links de Google Maps siempre coinciden:"
                pasos={[
                    { titulo: '1. Revisá el orden de paradas', texto: 'Si Logística ya armó el viaje, se respeta ese orden exacto (#1, #2, #3…). Podés cambiarlo a orden por distancia (2-opt).' },
                    { titulo: '2. Navegá con Google Maps', texto: 'Tocá el botón azul de arriba para abrir el recorrido completo (si hay más de 10 paradas se divide en Tramo 1 y Tramo 2).' },
                    { titulo: '3. Entregá y avisá', texto: 'En cada tarjeta podés llamar, mandar WhatsApp ("Saliendo" / "Llegando") y marcar entregado con foto y cobro, incluso sin señal.' }
                ]}
            />

            {enRutaViejos.length > 0 && (
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    padding: '9px 12px',
                    borderRadius: 10,
                    background: '#FFFBEB',
                    border: '1px solid #FCD34D',
                    color: '#92400E',
                    fontSize: 12.5
                }}>
                    <span>
                        ⚠️ Hay <strong>{enRutaViejos.length} pedido(s) viejo(s)</strong> (más de {DIAS_PEDIDO_VIEJO} días) sin cerrar —{' '}
                        {mostrarViejosRuta ? 'mostrándolos ahora.' : 'ocultos para que veas solo la ruta actual.'}
                    </span>
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setMostrarViejosRuta((prev) => !prev)}
                        style={{ fontWeight: 700, padding: '4px 10px' }}
                    >
                        {mostrarViejosRuta ? '🙈 Ocultar viejos' : `👁️ Ver ${enRutaViejos.length} viejos`}
                    </button>
                </div>
            )}

            {avisoRuta && (
                <div style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: '#EFF6FF',
                    border: '1px solid #BFDBFE',
                    color: '#1E3A8A',
                    fontSize: 13,
                    fontWeight: 700
                }}>
                    {avisoRuta}
                </div>
            )}

            {/* BARRA DE KPIs DE LA RUTA SELECCIONADA */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                <div className="card card-pad" style={{ padding: '12px 14px', borderLeft: '4px solid #1A382B' }}>
                    <div className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Paradas en Ruta</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: '#1A382B', marginTop: 2 }}>{kpisRuta.paradas}</div>
                    <div className="text-xs muted">{kpisRuta.totalBultos} bultos · {kpisRuta.totalKg} kg</div>
                </div>
                <div className="card card-pad" style={{ padding: '12px 14px', borderLeft: '4px solid #F59E0B' }}>
                    <div className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>A Cobrar en Ruta</div>
                    <div className="mono" style={{ fontSize: 20, fontWeight: 900, color: '#B45309', marginTop: 2 }}>{fmtMoney(kpisRuta.aCobrarMonto)}</div>
                    <div className="text-xs muted">{kpisRuta.aCobrarCount} pedido{kpisRuta.aCobrarCount === 1 ? '' : 's'} pendiente{kpisRuta.aCobrarCount === 1 ? '' : 's'} de cobro</div>
                </div>
                <div className="card card-pad" style={{ padding: '12px 14px', borderLeft: '4px solid #10B981' }}>
                    <div className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Ya Pagados</div>
                    <div className="mono" style={{ fontSize: 20, fontWeight: 900, color: '#047857', marginTop: 2 }}>{fmtMoney(kpisRuta.pagadosMonto)}</div>
                    <div className="text-xs muted">{kpisRuta.pagadosCount} pedido{kpisRuta.pagadosCount === 1 ? '' : 's'} validado{kpisRuta.pagadosCount === 1 ? '' : 's'}</div>
                </div>
                <div className="card card-pad" style={{ padding: '12px 14px', borderLeft: '4px solid #2563EB' }}>
                    <div className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Entregados Hoy</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: '#1D4ED8', marginTop: 2 }}>{kpisRuta.entregadosHoyCount}</div>
                    <div className="text-xs muted mono">{fmtMoney(kpisRuta.entregadosHoyMonto)} entregados</div>
                </div>
            </div>

            {/* SELECTOR SUPERIOR: VER RUTA DE (TODOS / MI RUTA / USUARIO X) */}
            <div className="card card-pad" style={{ background: 'var(--color-surface)' }}>
                <div className="stack gap-sm">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <label htmlFor="selector-ruta-repartidor" style={{ fontSize: 13, fontWeight: 800, color: 'var(--color-primary-dark)' }}>
                                🚚 Ver ruta de:
                            </label>
                            <select
                                id="selector-ruta-repartidor"
                                value={filtroRuta}
                                onChange={(e) => setFiltroRuta(e.target.value)}
                                style={{
                                    padding: '7px 12px',
                                    fontSize: 13.5,
                                    fontWeight: 700,
                                    borderRadius: 8,
                                    border: '1.5px solid var(--color-border-strong)',
                                    background: '#FFFFFF',
                                    color: '#0F172A',
                                    minWidth: 210,
                                    cursor: 'pointer'
                                }}
                            >
                                <option value="todos">Todos los pedidos</option>
                                <option value="mio">Mi Ruta ({usuario?.nombre || 'Yo'})</option>
                                <option value="sin_asignar">🟡 Sin asignar</option>
                                {usuariosEquipo
                                    .filter((u) => Number(u.id) !== Number(usuario?.id))
                                    .map((u) => (
                                        <option key={u.id} value={String(u.id)}>
                                            {u.nombre} ({u.rol})
                                        </option>
                                    ))}
                            </select>
                        </div>

                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                className={`btn btn-sm ${tab === 'ruta' ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setTab('ruta')}
                                style={{ fontWeight: 700 }}
                            >
                                🚚 En Ruta / Listos ({enRutaLista.length})
                            </button>
                            <button
                                type="button"
                                className={`btn btn-sm ${tab === 'entregados_hoy' ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setTab('entregados_hoy')}
                                style={{ fontWeight: 700 }}
                            >
                                ✅ Entregados Hoy ({entregadosHoyLista.length})
                            </button>
                            <button
                                type="button"
                                className={`btn btn-sm ${tab === 'mes' ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setTab('mes')}
                                style={{ fontWeight: 700 }}
                            >
                                📋 Todos del Mes ({delMesLista.length})
                            </button>
                        </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <input
                            type="text"
                            placeholder="🔍 Buscar por cliente, dirección, localidad, repartidor o N° remito..."
                            value={busqueda}
                            onChange={(e) => setBusqueda(e.target.value)}
                            style={{
                                flex: 1,
                                minWidth: 220,
                                padding: '10px 14px',
                                fontSize: 14,
                                borderRadius: 8,
                                border: '1.5px solid var(--color-border-strong)',
                                background: '#FFFFFF'
                            }}
                        />
                        {tab === 'ruta' && (
                            <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                onClick={() => setModoOrden(ordenEfectivo === 'logistica' ? 'distancia' : 'logistica')}
                                style={{ fontWeight: 700, padding: '10px 12px', whiteSpace: 'nowrap' }}
                                title="Alternar entre el orden guardado por Logística y el cálculo automático por distancia más corta (2-opt)"
                            >
                                {ordenEfectivo === 'logistica'
                                    ? '🎯 Orden de Logística (cambiar a distancia)'
                                    : '🧭 Orden por distancia (cambiar a Logística)'}
                            </button>
                        )}
                    </div>
                    {tab === 'ruta' && (
                        <div className="text-xs muted">
                            {ordenEfectivo === 'logistica'
                                ? '💡 Respetando el orden exacto (#1, #2, #3…) guardado en Logística. Google Maps abre los tramos en ese mismo orden.'
                                : '💡 Ordenando automáticamente por recorrido más corto (algoritmo 2-opt) desde San Isidro 2135. Google Maps respeta este orden exacto.'}
                        </div>
                    )}
                </div>
            </div>

            {/* MAPA INTERACTIVO DE PEDIDOS ACTIVOS */}
            {mostrarMapa && (
                <ActiveOrdersMap
                    remitos={remitosMapaVisibles}
                    usuarios={usuariosEquipo}
                    selectedDriverFilter={mapDriverFilterValue}
                    onSelectDriverFilter={handleMapFilterChange}
                    onOrdersChange={handleMapOrdersChange}
                    onVerRemito={(r) => abrirDetalleRemito(r, 'remito')}
                    height={480}
                />
            )}

            {/* LISTADO DE ENTREGAS */}
            {loading ? (
                <div className="card card-pad muted" style={{ textAlign: 'center', padding: 36 }}>
                    Cargando hoja de entregas...
                </div>
            ) : filtrados.length === 0 ? (
                <div className="card card-pad" style={{ textAlign: 'center', padding: '42px 20px' }}>
                    <div style={{ fontSize: 40, marginBottom: 8 }}>🚚</div>
                    <p style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>No hay pedidos en esta vista</p>
                    <p className="muted text-sm" style={{ margin: 0 }}>
                        Cambiá el selector de repartidor, la pestaña arriba o limpiá el buscador para ver más entregas.
                    </p>
                </div>
            ) : (
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
                    gap: 14
                }}>
                    {filtrados.map((r) => {
                        const estInfo = ESTADOS_BADGE[r.estado] || ESTADOS_BADGE.pendiente;
                        const estaPagado = Boolean(r.pago_validado || r.estado_pago === 'pagado');
                        const direccionMostrar = r.direccion_entrega || r.cliente_direccion || 'Sin dirección cargada';
                        const tieneFoto = Boolean(r.tiene_foto_entrega || r.datos_despacho?.entrega?.foto_entrega);
                        const fragil = esPedidoFragil(r);
                        const driverColor = getDriverColor(r.repartidor_asignado_id, usuariosEquipo);
                        const telLlamar = String(r.cliente_telefono || '').replace(/[^\d+]/g, '');
                        const sinCoordsPedido = r.lat == null || r.lng == null || !Number.isFinite(Number(r.lat)) || !Number.isFinite(Number(r.lng));

                        return (
                            <div
                                key={r.id}
                                className="card"
                                style={{
                                    padding: '16px',
                                    borderRadius: 12,
                                    borderLeft: `6px solid ${r.repartidor_asignado_id ? driverColor.hex : (estaPagado ? '#10B981' : '#F59E0B')}`,
                                    background: '#FFFFFF',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    justifyContent: 'space-between',
                                    gap: 12
                                }}
                            >
                                {/* CABECERA TARJETA */}
                                <div className="stack gap-xs">
                                    <div className="spread" style={{ alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                            {r._paradaNum != null && (
                                                <span
                                                    title="Orden sugerido desde Depósito Mix Point"
                                                    style={{
                                                        fontSize: 11,
                                                        fontWeight: 900,
                                                        padding: '2px 7px',
                                                        borderRadius: 999,
                                                        background: '#1A382B',
                                                        color: '#FFFFFF'
                                                    }}
                                                >
                                                    #{r._paradaNum}
                                                </span>
                                            )}
                                            <span className="mono" style={{ fontSize: 16, fontWeight: 900, color: 'var(--color-primary-dark)' }}>
                                                {r.numero}
                                            </span>
                                            {r._kmDesdeDeposito != null && (
                                                <span
                                                    className="mono"
                                                    title="Distancia en línea recta desde Depósito Mix Point"
                                                    style={{
                                                        fontSize: 10.5,
                                                        fontWeight: 700,
                                                        padding: '2px 6px',
                                                        borderRadius: 6,
                                                        background: '#EFF6FF',
                                                        color: '#1D4ED8',
                                                        border: '1px solid #BFDBFE'
                                                    }}
                                                >
                                                    ~{r._kmDesdeDeposito} km
                                                </span>
                                            )}
                                            <span className="mono text-xs muted">{formatearFecha(r.fecha)}</span>
                                        </div>
                                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                                            <span style={{
                                                fontSize: 11,
                                                fontWeight: 700,
                                                padding: '3px 8px',
                                                borderRadius: 6,
                                                background: estInfo.bg,
                                                color: estInfo.color,
                                                border: `1px solid ${estInfo.border}`
                                            }}>
                                                {estInfo.label}
                                            </span>
                                            <span style={{
                                                fontSize: 11,
                                                fontWeight: 700,
                                                padding: '3px 8px',
                                                borderRadius: 6,
                                                background: estaPagado ? '#ECFDF5' : '#FFFBEB',
                                                color: estaPagado ? '#047857' : '#B45309',
                                                border: `1px solid ${estaPagado ? '#A7F3D0' : '#FDE68A'}`
                                            }}>
                                                {estaPagado ? '✓ Pagado' : '⏳ Pago Pend.'}
                                            </span>
                                            {fragil && (
                                                <span style={{
                                                    fontSize: 11,
                                                    fontWeight: 800,
                                                    padding: '3px 8px',
                                                    borderRadius: 6,
                                                    background: '#FEF2F2',
                                                    color: '#B91C1C',
                                                    border: '1px solid #FECACA'
                                                }}>
                                                    ⚠️ FRÁGIL
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--color-text)', marginTop: 2 }}>
                                        {r.cliente_nombre}
                                    </div>

                                    {(r.zona_entrega || r.fecha_entrega_programada || r.franja_horaria || r.horario_entrega || r.ruta_nombre) && (
                                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 2 }}>
                                            {r.zona_entrega && (
                                                <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 6, background: '#ECFDF5', color: '#065F46', border: '1px solid #A7F3D0' }}>
                                                    📍 {r.zona_entrega}
                                                </span>
                                            )}
                                            {r.fecha_entrega_programada && (
                                                <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 6, background: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE' }}>
                                                    📅 {formatearFecha(r.fecha_entrega_programada)}
                                                </span>
                                            )}
                                            {(r.franja_horaria || r.horario_entrega) && (() => {
                                                const fInfo = getFranjaInfo(r.franja_horaria);
                                                return (
                                                    <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 6, background: fInfo.bg, color: fInfo.color, border: `1px solid ${fInfo.border}` }}>
                                                        ⏰ {r.horario_entrega || fInfo.corto}
                                                    </span>
                                                );
                                            })()}
                                            {r.ruta_nombre && (
                                                <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 6, background: '#F8FAFC', color: '#334155', border: '1px solid #CBD5E1' }}>
                                                    🧭 {r.ruta_nombre}
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    <div style={{ fontSize: 13, color: 'var(--color-text-muted)', display: 'flex', flexDirection: 'column', gap: 3 }}>
                                        {editandoDirId === r.id ? (
                                            <form
                                                onSubmit={(e) => handleGuardarDireccionCard(e, r)}
                                                style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}
                                            >
                                                <input
                                                    type="text"
                                                    value={dirEditTexto}
                                                    onChange={(e) => setDirEditTexto(e.target.value)}
                                                    placeholder="Calle Altura, Localidad"
                                                    style={{
                                                        flex: 1,
                                                        minWidth: 165,
                                                        padding: '6px 8px',
                                                        fontSize: 12.5,
                                                        borderRadius: 6,
                                                        border: '1.5px solid #93C5FD',
                                                        background: '#FFFFFF',
                                                        color: '#0F172A'
                                                    }}
                                                />
                                                <button
                                                    type="submit"
                                                    className="btn btn-primary btn-xs"
                                                    disabled={guardandoDirId === r.id || !dirEditTexto.trim()}
                                                    style={{ fontWeight: 700, padding: '6px 10px' }}
                                                >
                                                    {guardandoDirId === r.id ? '⏳...' : '🔍 Ubicar'}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-secondary btn-xs"
                                                    onClick={() => setEditandoDirId(null)}
                                                    style={{ padding: '6px 8px' }}
                                                >
                                                    ✕
                                                </button>
                                            </form>
                                        ) : (
                                            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 }}>
                                                <div>
                                                    📍 <strong>{direccionMostrar}</strong>{r.cliente_localidad ? ` · ${r.cliente_localidad}` : ''}
                                                    {sinCoordsPedido && !['entregado', 'facturado', 'cancelado', 'anulado'].includes(r.estado) && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setEditandoDirId(r.id);
                                                                setDirEditTexto(r.direccion_entrega || r.cliente_direccion || '');
                                                            }}
                                                            style={{
                                                                marginLeft: 6,
                                                                fontSize: 10.5,
                                                                fontWeight: 800,
                                                                padding: '1px 7px',
                                                                borderRadius: 999,
                                                                background: '#FEF3C7',
                                                                color: '#92400E',
                                                                border: '1px solid #FDE68A',
                                                                cursor: 'pointer'
                                                            }}
                                                        >
                                                            ⚠️ Sin ubicar · Corregir
                                                        </button>
                                                    )}
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setEditandoDirId(r.id);
                                                        setDirEditTexto(r.direccion_entrega || r.cliente_direccion || '');
                                                    }}
                                                    title="Editar dirección y volver a geocodificar"
                                                    style={{
                                                        flexShrink: 0,
                                                        fontSize: 11,
                                                        fontWeight: 700,
                                                        padding: '2px 7px',
                                                        borderRadius: 6,
                                                        border: '1px solid #CBD5E1',
                                                        background: '#F8FAFC',
                                                        color: '#334155',
                                                        cursor: 'pointer'
                                                    }}
                                                >
                                                    ✏️
                                                </button>
                                            </div>
                                        )}
                                        {r.cliente_telefono && (
                                            <div>📞 {r.cliente_telefono}</div>
                                        )}
                                        <div>
                                            📦 {r.bultos || 1} bulto{Number(r.bultos || 1) === 1 ? '' : 's'}
                                            {Number(r.peso_kg) > 0 ? ` · ${r.peso_kg} kg` : ''}
                                            {r.items_cantidad > 0 ? ` · 🧾 ${r.items_cantidad} producto${r.items_cantidad === 1 ? '' : 's'}` : ''}
                                        </div>
                                        {Number(r.cliente_saldo_cuenta) !== 0 && (
                                            <div>
                                                <button
                                                    type="button"
                                                    onClick={() => abrirCtaCte(r)}
                                                    style={{
                                                        background: Number(r.cliente_saldo_cuenta) > 0 ? '#FEF2F2' : '#EFF6FF',
                                                        color: Number(r.cliente_saldo_cuenta) > 0 ? '#B91C1C' : '#1D4ED8',
                                                        border: `1px solid ${Number(r.cliente_saldo_cuenta) > 0 ? '#FECACA' : '#BFDBFE'}`,
                                                        borderRadius: 6,
                                                        padding: '2px 7px',
                                                        fontSize: 11,
                                                        fontWeight: 700,
                                                        cursor: 'pointer',
                                                        marginTop: 2
                                                    }}
                                                    title="Abrir Cuenta Corriente del cliente"
                                                >
                                                    💰 Cta. Cte.: {Number(r.cliente_saldo_cuenta) > 0 ? `Debe ${fmtMoney(r.cliente_saldo_cuenta)}` : `A favor ${fmtMoney(Math.abs(Number(r.cliente_saldo_cuenta)))}`}
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {/* REPARTIDOR ASIGNADO + REASIGNACIÓN RÁPIDA */}
                                    <div style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: 8,
                                        marginTop: 4,
                                        padding: '6px 8px',
                                        borderRadius: 8,
                                        background: driverColor.bg,
                                        border: `1px solid ${driverColor.border}`
                                    }}>
                                        <span style={{ fontSize: 11.5, fontWeight: 800, color: driverColor.text }}>
                                            🚚 {r.repartidor_nombre || 'Sin asignar'}
                                        </span>
                                        {usuariosEquipo.length > 0 && !['entregado', 'facturado', 'cancelado', 'anulado'].includes(r.estado) && (
                                            <select
                                                value={r.repartidor_asignado_id ?? ''}
                                                disabled={asignandoId === r.id}
                                                onChange={(e) => handleAsignarRepartidorRapido(r.id, e.target.value)}
                                                style={{
                                                    fontSize: 11.5,
                                                    fontWeight: 700,
                                                    padding: '3px 6px',
                                                    borderRadius: 6,
                                                    border: '1px solid #CBD5E1',
                                                    background: '#FFFFFF',
                                                    color: '#0F172A',
                                                    maxWidth: 145
                                                }}
                                                title="Cambiar repartidor asignado"
                                            >
                                                <option value="">Sin asignar</option>
                                                {usuariosEquipo.map((u) => (
                                                    <option key={u.id} value={u.id}>{u.nombre}</option>
                                                ))}
                                            </select>
                                        )}
                                    </div>

                                    <div className="spread" style={{ marginTop: 4, paddingTop: 8, borderTop: '1px solid var(--color-border)' }}>
                                        <span className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Total Pedido</span>
                                        <span className="mono" style={{ fontSize: 20, fontWeight: 900, color: 'var(--color-primary-dark)' }}>
                                            {fmtMoney(r.total)}
                                        </span>
                                    </div>

                                    {r.datos_despacho?.entrega?.recibido_por && (
                                        <div style={{ fontSize: 11.5, background: '#ECFDF5', color: '#065F46', padding: '5px 8px', borderRadius: 6 }}>
                                            ✓ Recibió: <strong>{r.datos_despacho.entrega.recibido_por}</strong>
                                        </div>
                                    )}
                                </div>

                                {/* BOTONERA TÁCTIL GRANDE */}
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                                    <a
                                        href={buildMapsUrl(r)}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="btn btn-secondary btn-sm"
                                        style={{ justifyContent: 'center', fontWeight: 700, padding: '9px 10px', textDecoration: 'none' }}
                                    >
                                        📍 Maps
                                    </a>

                                    {telLlamar.length >= 6 ? (
                                        <a
                                            href={`tel:${telLlamar}`}
                                            className="btn btn-secondary btn-sm"
                                            style={{ justifyContent: 'center', fontWeight: 700, padding: '9px 10px', textDecoration: 'none', background: '#F8FAFC', color: '#0F172A' }}
                                        >
                                            📞 Llamar
                                        </a>
                                    ) : (
                                        <button
                                            type="button"
                                            className="btn btn-sm"
                                            onClick={() => setMpTarget(r)}
                                            style={{ justifyContent: 'center', background: '#009EE3', color: '#FFFFFF', fontWeight: 700, border: 'none', padding: '9px 10px' }}
                                        >
                                            💳 Ver Pago MP
                                        </button>
                                    )}

                                    <a
                                        href={buildWaEtaUrl(r, 'saliendo')}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="btn btn-sm"
                                        style={{ justifyContent: 'center', background: '#ECFDF5', color: '#047857', border: '1px solid #A7F3D0', fontWeight: 700, padding: '9px 10px', textDecoration: 'none' }}
                                    >
                                        💬 Saliendo
                                    </a>

                                    <a
                                        href={buildWaEtaUrl(r, 'llegando')}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="btn btn-sm"
                                        style={{ justifyContent: 'center', background: '#DCFCE7', color: '#166534', border: '1px solid #86EFAC', fontWeight: 700, padding: '9px 10px', textDecoration: 'none' }}
                                    >
                                        💬 Llegando
                                    </a>

                                    {telLlamar.length >= 6 && (
                                        <button
                                            type="button"
                                            className="btn btn-sm"
                                            onClick={() => setMpTarget(r)}
                                            style={{
                                                gridColumn: '1 / -1',
                                                justifyContent: 'center',
                                                background: '#009EE3',
                                                color: '#FFFFFF',
                                                fontWeight: 700,
                                                border: 'none',
                                                padding: '9px 10px'
                                            }}
                                        >
                                            💳 Ver Pago MP
                                        </button>
                                    )}
                                </div>

                                {/* ACCIONES INTEGRADAS CON REMITOS, ETIQUETAS, CTA. CTE. Y DESPACHO */}
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-xs"
                                        disabled={cargandoDetalleId === r.id}
                                        onClick={() => abrirDetalleRemito(r, 'remito')}
                                        style={{ flex: 1, justifyContent: 'center', fontWeight: 700, padding: '6px 8px' }}
                                        title="Ver, imprimir o compartir Remito completo"
                                    >
                                        📄 Remito
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-xs"
                                        disabled={cargandoDetalleId === r.id}
                                        onClick={() => abrirDetalleRemito(r, 'etiquetas')}
                                        style={{ flex: 1, justifyContent: 'center', fontWeight: 700, padding: '6px 8px' }}
                                        title="Imprimir etiquetas de bultos"
                                    >
                                        🏷️ Etiquetas
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-xs"
                                        onClick={() => abrirCtaCte(r)}
                                        style={{ flex: 1, justifyContent: 'center', fontWeight: 700, padding: '6px 8px' }}
                                        title="Ver Cuenta Corriente y registrar cobro"
                                    >
                                        💰 Cta. Cte.
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-xs"
                                        disabled={cargandoDetalleId === r.id}
                                        onClick={() => handleCopiarTracking(r)}
                                        style={{ flex: 1, justifyContent: 'center', fontWeight: 700, padding: '6px 8px' }}
                                        title="Copiar link público de seguimiento para el cliente"
                                    >
                                        {trackingCopiadoId === r.id ? '✓ Copiado' : '🔗 Tracking'}
                                    </button>
                                    {['pendiente', 'en_preparacion', 'esperando_pago'].includes(r.estado) && (
                                        <button
                                            type="button"
                                            className="btn btn-xs"
                                            disabled={cambiandoEstadoId === r.id}
                                            onClick={() => handleMarcarEnCamino(r)}
                                            style={{
                                                flex: 1,
                                                justifyContent: 'center',
                                                fontWeight: 700,
                                                padding: '6px 8px',
                                                background: '#FFEDD5',
                                                color: '#C2410C',
                                                border: '1px solid #FDBA74'
                                            }}
                                            title="Pasar pedido a estado En Camino"
                                        >
                                            {cambiandoEstadoId === r.id ? '...' : '🚚 En Camino'}
                                        </button>
                                    )}
                                </div>

                                {!['entregado', 'facturado', 'cancelado', 'anulado'].includes(r.estado) ? (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                        {pendientesOffline.some((p) => Number(p.remitoId) === Number(r.id)) && (
                                            <div style={{
                                                fontSize: 11.5,
                                                fontWeight: 700,
                                                textAlign: 'center',
                                                padding: '5px 8px',
                                                borderRadius: 6,
                                                background: '#EFF6FF',
                                                color: '#1E3A8A',
                                                border: '1px solid #BFDBFE'
                                            }}>
                                                📡 Entrega guardada offline (pendiente de envío)
                                            </div>
                                        )}
                                        <button
                                            type="button"
                                            className="btn btn-primary"
                                            onClick={() => abrirModalEntrega(r)}
                                            style={{ width: '100%', padding: '11px', fontWeight: 800, fontSize: 14, background: '#059669', borderColor: '#059669' }}
                                        >
                                            📸 Confirmar Entrega (con foto opcional)
                                        </button>
                                    </div>
                                ) : tieneFoto && (
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        disabled={cargandoDetalleId === r.id}
                                        onClick={async () => {
                                            if (r.datos_despacho?.entrega?.foto_entrega) {
                                                setFotoVerRemito(r);
                                                return;
                                            }
                                            setCargandoDetalleId(r.id);
                                            try {
                                                const { data } = await client.get(`/remitos/${r.id}`, { params: { _t: Date.now() } });
                                                setFotoVerRemito(data);
                                            } catch (err) {
                                                alert(err.response?.data?.error || 'No se pudo cargar la foto de entrega.');
                                            } finally {
                                                setCargandoDetalleId(null);
                                            }
                                        }}
                                        style={{ width: '100%', fontWeight: 700 }}
                                    >
                                        {cargandoDetalleId === r.id ? 'Cargando foto...' : '🖼️ Ver foto / comprobante de entrega'}
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* MODAL VERIFICACIÓN SOLO LECTURA DE PAGO MP */}
            {mpTarget && (
                <MercadoPagoLiveModal
                    remitoTarget={mpTarget}
                    onClose={() => setMpTarget(null)}
                    onPagoConfirmado={() => cargar()}
                />
            )}

            {/* MODAL CONFIRMAR ENTREGA + FOTO */}
            {entregaTarget && (
                <Modal title={`📸 Confirmar Entrega · ${entregaTarget.numero}`} onClose={() => setEntregaTarget(null)} width={480}>
                    <form onSubmit={confirmarEntrega} className="stack gap-md">
                        <div style={{ padding: '10px 12px', background: '#F8FAFC', borderRadius: 8, border: '1px solid var(--color-border)' }}>
                            <div style={{ fontWeight: 800, fontSize: 15 }}>{entregaTarget.cliente_nombre}</div>
                            <div className="text-xs muted">{entregaTarget.direccion_entrega || entregaTarget.cliente_direccion || ''}</div>
                        </div>

                        {errorEntrega && <div className="alert-banner error">{errorEntrega}</div>}

                        <div className="field">
                            <label>Recibido por (nombre / puesto)</label>
                            <input
                                type="text"
                                placeholder="Ej: Carlos (Recepción)"
                                value={recibidoPor}
                                onChange={(e) => setRecibidoPor(e.target.value)}
                            />
                        </div>

                        <div className="field">
                            <label>Notas de entrega (opcional)</label>
                            <input
                                type="text"
                                placeholder="Ej: Quedaron 3 bultos completos, pagó por MP"
                                value={notasEntrega}
                                onChange={(e) => setNotasEntrega(e.target.value)}
                            />
                        </div>

                        <div className="field">
                            <label>Foto del remito firmado o mercadería entregada (opcional)</label>
                            <input
                                type="file"
                                accept="image/*"
                                capture="environment"
                                onChange={handleSeleccionarFoto}
                                style={{ padding: '8px', border: '1px dashed var(--color-border-strong)', borderRadius: 8 }}
                            />
                            {comprimiendoFoto && <span className="text-xs muted">Comprimiendo imagen...</span>}
                            {fotoPreview && (
                                <div style={{ marginTop: 8, textAlign: 'center' }}>
                                    <img
                                        src={fotoPreview}
                                        alt="Comprobante entrega"
                                        style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 8, border: '1px solid var(--color-border)' }}
                                    />
                                    <div>
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-xs"
                                            onClick={() => setFotoPreview(null)}
                                            style={{ color: '#EF4444', marginTop: 4 }}
                                        >
                                            ✕ Quitar foto
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* COBRANZA INTEGRADA CON CUENTA CORRIENTE */}
                        <div style={{ padding: '10px 12px', background: '#F8FAFC', borderRadius: 8, border: '1px solid #E2E8F0' }}>
                            {(entregaTarget.pago_validado || entregaTarget.estado_pago === 'pagado') ? (
                                <div style={{ fontSize: 12, fontWeight: 700, color: '#047857', marginBottom: registrarCobro ? 8 : 0 }}>
                                    ✓ Este pedido ya figura pagado ({fmtMoney(entregaTarget.total)}).
                                </div>
                            ) : null}
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', margin: 0 }}>
                                <input
                                    type="checkbox"
                                    checked={registrarCobro}
                                    onChange={(e) => setRegistrarCobro(e.target.checked)}
                                />
                                <span>💵 Registrar cobro en el momento (Cuenta Corriente)</span>
                            </label>

                            {registrarCobro && (
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
                                    <div className="field" style={{ margin: 0 }}>
                                        <label style={{ fontSize: 11.5 }}>Medio de pago</label>
                                        <select
                                            value={medioPagoCobro}
                                            onChange={(e) => setMedioPagoCobro(e.target.value)}
                                        >
                                            <option value="efectivo">Efectivo</option>
                                            <option value="transferencia">Transferencia</option>
                                            <option value="mercadopago">Mercado Pago</option>
                                            <option value="cheque">Cheque</option>
                                        </select>
                                    </div>
                                    <div className="field" style={{ margin: 0 }}>
                                        <label style={{ fontSize: 11.5 }}>Monto cobrado ($)</label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            value={montoCobro}
                                            onChange={(e) => setMontoCobro(e.target.value)}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="row gap-sm" style={{ justifyContent: 'flex-end' }}>
                            <button type="button" className="btn btn-secondary" onClick={() => setEntregaTarget(null)}>
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                className="btn btn-primary"
                                disabled={guardandoEntrega || comprimiendoFoto}
                                style={{ background: '#059669', borderColor: '#059669', fontWeight: 800 }}
                            >
                                {guardandoEntrega ? 'Registrando...' : '✅ Marcar Entregado'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {/* MODAL VER FOTO DE ENTREGA GUARDADA */}
            {fotoVerRemito && (
                <Modal title={`🖼️ Comprobante de Entrega · ${fotoVerRemito.numero}`} onClose={() => setFotoVerRemito(null)} width={500}>
                    <div className="stack gap-md">
                        {fotoVerRemito.datos_despacho?.entrega?.recibido_por && (
                            <div className="text-sm">
                                Recibido por: <strong>{fotoVerRemito.datos_despacho.entrega.recibido_por}</strong>
                            </div>
                        )}
                        {fotoVerRemito.datos_despacho?.entrega?.notas_entrega && (
                            <div className="text-sm muted">
                                Notas: {fotoVerRemito.datos_despacho.entrega.notas_entrega}
                            </div>
                        )}
                        {fotoVerRemito.datos_despacho?.entrega?.foto_entrega && (
                            <img
                                src={fotoVerRemito.datos_despacho.entrega.foto_entrega}
                                alt={`Entrega ${fotoVerRemito.numero}`}
                                style={{ width: '100%', maxHeight: 420, objectFit: 'contain', borderRadius: 10, border: '1px solid var(--color-border)' }}
                            />
                        )}
                    </div>
                </Modal>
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

            {/* MODAL HOJA DE RUTA Y PICKING A4 */}
            {hojaDeRutaOpen && (
                <HojaDeRutaModal
                    remitoIds={filtrados.map((r) => r.id)}
                    onClose={() => setHojaDeRutaOpen(false)}
                />
            )}

            {/* MODAL CUENTA CORRIENTE DEL CLIENTE */}
            {ctaCteCliente && (
                <CuentaCorrienteModal
                    entidadTipo="cliente"
                    entidad={ctaCteCliente}
                    onClose={() => setCtaCteCliente(null)}
                    onActualizar={() => cargar()}
                />
            )}
        </div>
    );
}
