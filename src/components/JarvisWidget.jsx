import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../services/api';
import useKanbanSocket from '../hooks/useKanbanSocket';
import { useAuth } from '../context/AuthContext';
import { IconBot, IconMicrofono, IconClose } from './Icons';

const FUENTE_BADGES = {
    web_dolar: { label: '🌐 DÓLAR EN VIVO', bg: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24' },
    web_clima: { label: '🌦️ CLIMA LOGÍSTICA', bg: 'rgba(6, 182, 212, 0.2)', color: '#38bdf8' },
    web_busqueda: { label: '🌐 BÚSQUEDA WEB', bg: 'rgba(59, 130, 246, 0.2)', color: '#60a5fa' },
    mcp_estrategico: { label: '📊 PULSO ESTRATÉGICO', bg: 'rgba(147, 51, 234, 0.2)', color: '#c084fc' },
    sentry_autonomo: { label: '🛡️ SENTRY 24/7', bg: 'rgba(239, 68, 68, 0.2)', color: '#f87171' },
    red_local: { label: '⚡ RED DE EQUIPO', bg: 'rgba(16, 185, 129, 0.2)', color: '#34d399' },
    mcp_db: { label: '🔒 REMITO MCP', bg: 'rgba(147, 51, 234, 0.2)', color: '#c084fc' },
    mcp_stock_predictivo: { label: '📈 QUIEBRE STOCK', bg: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24' },
    mcp_alertas: { label: '⚠️ AUDITORÍA ERP', bg: 'rgba(239, 68, 68, 0.2)', color: '#f87171' },
    mcp_cuentas_corrientes: { label: '💳 CUENTAS A COBRAR', bg: 'rgba(236, 72, 153, 0.2)', color: '#f472b6' },
    mcp_produccion: { label: '🏭 PRODUCCIÓN', bg: 'rgba(16, 185, 129, 0.2)', color: '#34d399' },
    logistica_rutas: { label: '🚚 MI RUTA Y REPARTOS', bg: 'rgba(14, 165, 233, 0.2)', color: '#38bdf8' },
    accion_logistica: { label: '✅ ACCIÓN LOGÍSTICA', bg: 'rgba(16, 185, 129, 0.2)', color: '#34d399' },
    tracking_logistica: { label: '🔗 TRACKING PÚBLICO', bg: 'rgba(59, 130, 246, 0.2)', color: '#60a5fa' },
    remitos_erp: { label: '📄 REMITOS ERP', bg: 'rgba(139, 92, 246, 0.2)', color: '#a78bfa' },
    clientes_erp: { label: '👤 CLIENTES ERP', bg: 'rgba(236, 72, 153, 0.2)', color: '#f472b6' },
    ecommerce_retencion: { label: '🛒 WEB & RETENCIÓN', bg: 'rgba(249, 115, 22, 0.2)', color: '#fb923c' },
    conciliacion_mp: { label: '💳 MP & CONCILIACIÓN', bg: 'rgba(6, 182, 212, 0.2)', color: '#22d3ee' },
    rentabilidad_compras: { label: '📈 RENTABILIDAD & COMPRAS', bg: 'rgba(16, 185, 129, 0.2)', color: '#34d399' },
    proveedores_erp: { label: '🏭 PROVEEDORES', bg: 'rgba(168, 85, 247, 0.2)', color: '#c084fc' },
    ventas_erp: { label: '💰 VENTAS ERP', bg: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24' },
    finanzas_erp: { label: '💵 FINANZAS & CAJA', bg: 'rgba(16, 185, 129, 0.2)', color: '#34d399' },
    deposito_erp: { label: '📦 DEPÓSITO KANBAN', bg: 'rgba(59, 130, 246, 0.2)', color: '#60a5fa' },
    stock_erp: { label: '🌰 STOCK & PRECIOS', bg: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24' },
    navegacion_erp: { label: '🧭 NAVEGACIÓN', bg: 'rgba(99, 102, 241, 0.2)', color: '#818cf8' },
    memoria_extendida: { label: '🧠 MEMORIA ERP', bg: 'rgba(168, 85, 247, 0.2)', color: '#c084fc' },
    charla_contextual: { label: '💬 CONVERSACIÓN ERP', bg: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24' }
};

const SUGERENCIAS_CACHE = new Map();

const SUGERENCIAS_FALLBACK = [
    '¿Cómo viene el día en Mix Point?',
    '¿Cómo vienen los repartos hoy?',
    '¿Qué productos tengo que comprar urgente?',
    '¿Quiénes son los mayores deudores?',
    'Dólar blue hoy y costo de insumos'
];

function crearSaludoInicial(usuario) {
    const nombre = usuario?.nombre ? ` ${usuario.nombre.split(' ')[0]}` : '';
    return {
        remitente: 'jarvis',
        fuente: 'charla_contextual',
        texto: `¡Hola${nombre}! Soy J.A.R.V.I.S., conectado en vivo a todos los módulos de Mix Point (rutas, depósito, stock, clientes, web, Mercado Pago y finanzas).\nPodés escribirme o activar "🎙️ Charla fluida" para conversar manos libres.`
    };
}

function seleccionarMejorVoz(voces) {
    if (!voces || voces.length === 0) return null;
    const vocesEs = voces.filter((v) => v.lang.startsWith('es') || v.lang === 'es-AR');
    if (vocesEs.length === 0) return null;

    const onlineNatural = vocesEs.find((v) =>
        (v.name.includes('Natural') || v.name.includes('Online')) &&
        (v.name.includes('Tomas') || v.name.includes('Gonzalo') || v.name.includes('Jorge') || v.name.includes('Alonso') || v.name.toLowerCase().includes('male'))
    );
    if (onlineNatural) return onlineNatural;

    const anyNatural = vocesEs.find((v) => v.name.includes('Natural') || v.name.includes('Online'));
    if (anyNatural) return anyNatural;

    const googleEs = vocesEs.find((v) => v.name.includes('Google') || v.name.toLowerCase().includes('español'));
    if (googleEs) return googleEs;

    const maleEs = vocesEs.find((v) => /male|hombre|pablo|raul|carlos/i.test(v.name));
    if (maleEs) return maleEs;

    return vocesEs.find((v) => v.lang === 'es-AR') || vocesEs[0];
}

export default function JarvisWidget() {
    const { usuario } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const [abierto, setAbierto] = useState(false);
    const [mensajes, setMensajes] = useState(() => [crearSaludoInicial(usuario)]);
    const [contextoSesion, setContextoSesion] = useState({});
    const [sugerenciasCtx, setSugerenciasCtx] = useState(SUGERENCIAS_FALLBACK);
    const [inputTexto, setInputTexto] = useState('');
    const [escuchando, setEscuchando] = useState(false);
    const [hablando, setHablando] = useState(false);
    const [vozHabilitada, setVozHabilitada] = useState(true);
    const [modoCharlaFluida, setModoCharlaFluida] = useState(false);
    const [cargando, setCargando] = useState(false);
    const [audioFrecuencia, setAudioFrecuencia] = useState([8, 16, 12, 20, 14, 8]);
    const [alertasBanner, setAlertasBanner] = useState(null);
    const [usuariosOnline, setUsuariosOnline] = useState([]);
    const [consultaPendienteParaMi, setConsultaPendienteParaMi] = useState(null);
    const [respuestaMiTexto, setRespuestaMiTexto] = useState('');
    const [pasosAbiertos, setPasosAbiertos] = useState({});
    const [copiadoIdx, setCopiadoIdx] = useState(null);

    // Estado del motor IA (Local ERP vs Gemini Live)
    const [motorIa, setMotorIa] = useState('local');
    const [configIa, setConfigIa] = useState({ gemini_configurado: false, origen: null, modelo: 'gemini-2.0-flash' });
    const [mostrarConfigIa, setMostrarConfigIa] = useState(false);
    const [apiKeyInput, setApiKeyInput] = useState('');
    const [guardandoConfigIa, setGuardandoConfigIa] = useState(false);
    const [msgConfigIa, setMsgConfigIa] = useState('');

    const recognitionRef = useRef(null);
    const scrollRef = useRef(null);
    const waveIntervalRef = useRef(null);
    const speechTimeoutRef = useRef(null);

    // Refs para evitar closures obsoletos en listeners de voz y sockets
    const abiertoRef = useRef(abierto);
    const vozHabilitadaRef = useRef(vozHabilitada);
    const modoCharlaFluidaRef = useRef(modoCharlaFluida);
    const cargandoRef = useRef(cargando);
    const enviarMensajeRef = useRef(null);

    useEffect(() => { abiertoRef.current = abierto; }, [abierto]);
    useEffect(() => { vozHabilitadaRef.current = vozHabilitada; }, [vozHabilitada]);
    useEffect(() => { modoCharlaFluidaRef.current = modoCharlaFluida; }, [modoCharlaFluida]);
    useEffect(() => { cargandoRef.current = cargando; }, [cargando]);

    const togglePasos = (idx) => {
        setPasosAbiertos((prev) => ({ ...prev, [idx]: !prev[idx] }));
    };

    const detenerVozYEscucha = useCallback(() => {
        if (speechTimeoutRef.current) {
            clearTimeout(speechTimeoutRef.current);
            speechTimeoutRef.current = null;
        }
        if ('speechSynthesis' in window) {
            window.speechSynthesis.cancel();
        }
        setHablando(false);
        try {
            recognitionRef.current?.stop();
        } catch {
            // ignorar si ya estaba detenido
        }
        setEscuchando(false);
    }, []);

    const hablarTexto = useCallback((textoCompleto, textoSintesis = null) => {
        if (!vozHabilitadaRef.current || !('speechSynthesis' in window)) return;
        try {
            window.speechSynthesis.cancel();
            if (speechTimeoutRef.current) {
                clearTimeout(speechTimeoutRef.current);
                speechTimeoutRef.current = null;
            }

            let fraseVocal = textoSintesis;
            if (!fraseVocal || !fraseVocal.trim()) {
                const lineas = (textoCompleto || '').split('\n').filter((l) => l.trim().length > 0);
                const primeraLinea = lineas[0] || '';
                const matchOracion = primeraLinea.split(/(?<=[.!?])\s+/)[0];
                fraseVocal = (matchOracion && matchOracion.length > 12) ? matchOracion : primeraLinea;
            }

            const textoLimpio = fraseVocal
                .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}]/gu, '')
                .replace(/[*#_~•–—|]/g, '')
                .replace(/https?:\/\/\S+/g, '')
                .replace(/\/seguimiento\/\S+/g, 'enlace de seguimiento en pantalla')
                .replace(/\bmp-\d+\b/gi, (m) => `pedido ${m.replace(/[^0-9]/g, '')}`)
                .replace(/\$\s*(\d[\d.,]*)/g, '$1 pesos')
                .replace(/\bkg\b/gi, 'kilos')
                .replace(/\bamba\b/gi, 'Gran Buenos Aires')
                .replace(/\bmcp\b/gi, 'sistema')
                .replace(/\s+/g, ' ')
                .trim();

            if (!textoLimpio) return;

            const utterance = new SpeechSynthesisUtterance(textoLimpio);
            utterance.lang = 'es-AR';
            utterance.rate = 0.98;
            utterance.pitch = 0.94;

            const mejorVoz = seleccionarMejorVoz(window.speechSynthesis.getVoices());
            if (mejorVoz) utterance.voice = mejorVoz;

            utterance.onstart = () => setHablando(true);
            utterance.onend = () => {
                setHablando(false);
                // En modo charla fluida, reabrir el micrófono tras terminar de responder
                if (modoCharlaFluidaRef.current && abiertoRef.current && recognitionRef.current && !cargandoRef.current) {
                    speechTimeoutRef.current = setTimeout(() => {
                        if (modoCharlaFluidaRef.current && abiertoRef.current && !cargandoRef.current) {
                            try {
                                recognitionRef.current.start();
                            } catch {
                                // ignorar si ya está escuchando
                            }
                        }
                    }, 380);
                }
            };
            utterance.onerror = () => setHablando(false);

            window.speechSynthesis.speak(utterance);
        } catch {
            setHablando(false);
        }
    }, []);

    // Conexión Socket.io unificada (sin listeners duplicados)
    const { socket } = useKanbanSocket();

    useEffect(() => {
        if (!socket) return undefined;

        const onUsuariosOnline = (data) => setUsuariosOnline(data || []);
        const onNuevaConsulta = (data) => {
            if (!data.destinatario_id || data.destinatario_id === usuario?.id || (data.destinatario_nombre && data.destinatario_nombre.toLowerCase() === usuario?.rol)) {
                setConsultaPendienteParaMi(data);
                setAbierto(true);
                hablarTexto(`Consulta de Jarvis: ${data.consulta}`);
            }
        };
        const onConsultaRespondida = (data) => {
            setMensajes((prev) => [
                ...prev,
                {
                    remitente: 'jarvis',
                    texto: `⚡ Respuesta de **${data.destinatario_nombre}**: "${data.respuesta}"`,
                    fuente: 'red_local'
                }
            ]);
            hablarTexto(`${data.destinatario_nombre} respondió: ${data.respuesta}`);
            setConsultaPendienteParaMi((prev) => (prev && prev.id === data.id ? null : prev));
        };
        const onAlertaProactiva = (data) => {
            const qCount = data.quiebres_stock?.length || 0;
            const cCount = data.clientes_inactivos?.length || 0;
            const aviso = `🛡️ Alerta Sentry: ${qCount > 0 ? `${qCount} producto(s) críticos. ` : ''}${cCount > 0 ? `${cCount} cliente(s) inactivos >20d.` : ''}`;
            setAlertasBanner(aviso);
            setMensajes((prev) => [
                ...prev,
                {
                    remitente: 'jarvis',
                    texto: `${aviso}\nDetecté estas alertas operativas en segundo plano.`,
                    datos: data,
                    fuente: 'sentry_autonomo',
                    ruta_navegacion: qCount > 0 ? '/productos' : '/clientes',
                    accion_sugerida: qCount > 0 ? 'Ver Productos' : 'Ver Clientes'
                }
            ]);
        };

        socket.on('jarvis:usuarios_online', onUsuariosOnline);
        socket.on('jarvis:nueva_consulta_equipo', onNuevaConsulta);
        socket.on('jarvis:consulta_respondida', onConsultaRespondida);
        socket.on('jarvis:alerta_proactiva', onAlertaProactiva);

        api.get('/jarvis/usuarios-conectados').then(({ data }) => {
            if (data?.online) setUsuariosOnline(data.online);
        }).catch(() => {});

        return () => {
            socket.off('jarvis:usuarios_online', onUsuariosOnline);
            socket.off('jarvis:nueva_consulta_equipo', onNuevaConsulta);
            socket.off('jarvis:consulta_respondida', onConsultaRespondida);
            socket.off('jarvis:alerta_proactiva', onAlertaProactiva);
        };
    }, [socket, usuario?.id, usuario?.rol, hablarTexto]);

    // Cargar estado del motor IA al iniciar
    useEffect(() => {
        if (!usuario?.id) return;
        api.get('/jarvis/config-ia').then(({ data }) => {
            if (data?.ok) {
                setConfigIa(data);
                if (data.gemini_configurado) setMotorIa('gemini');
            }
        }).catch(() => {});
    }, [usuario?.id]);

    // Cargar sugerencias contextuales según la pantalla actual (con caché en memoria por ruta)
    useEffect(() => {
        if (!usuario?.id) return;
        const ruta = location.pathname;
        if (SUGERENCIAS_CACHE.has(ruta)) {
            setSugerenciasCtx(SUGERENCIAS_CACHE.get(ruta));
            return;
        }
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        api.get(`/jarvis/sugerencias?ruta=${encodeURIComponent(ruta)}`)
            .then(({ data }) => {
                if (Array.isArray(data?.sugerencias) && data.sugerencias.length > 0) {
                    SUGERENCIAS_CACHE.set(ruta, data.sugerencias);
                    setSugerenciasCtx(data.sugerencias);
                }
            })
            .catch(() => {
                setSugerenciasCtx(SUGERENCIAS_FALLBACK);
            });
    }, [location.pathname, usuario?.id]);

    // Alertas periódicas del ERP (cada 3 min, pausado si la pestaña está oculta o sin red)
    useEffect(() => {
        async function consultarAlertas() {
            if (typeof document !== 'undefined' && document.hidden) return;
            if (typeof navigator !== 'undefined' && !navigator.onLine) return;
            try {
                const { data } = await api.get('/jarvis/alertas-monitoreo');
                if (data?.stock_critico?.length > 0) {
                    setAlertasBanner(`${data.stock_critico.length} producto(s) con stock crítico`);
                } else {
                    setAlertasBanner(null);
                }
            } catch {
                // ignorar error de polling
            }
        }
        consultarAlertas();
        const interval = setInterval(consultarAlertas, 180000);
        return () => clearInterval(interval);
    }, []);

    // Ondas dinámicas de audio
    useEffect(() => {
        if (hablando || escuchando) {
            waveIntervalRef.current = setInterval(() => {
                setAudioFrecuencia([
                    Math.floor(Math.random() * 22) + 8,
                    Math.floor(Math.random() * 32) + 12,
                    Math.floor(Math.random() * 40) + 15,
                    Math.floor(Math.random() * 34) + 10,
                    Math.floor(Math.random() * 26) + 8,
                    Math.floor(Math.random() * 18) + 6
                ]);
            }, 120);
        } else {
            if (waveIntervalRef.current) clearInterval(waveIntervalRef.current);
            setAudioFrecuencia([6, 12, 9, 14, 10, 6]);
        }
        return () => {
            if (waveIntervalRef.current) clearInterval(waveIntervalRef.current);
        };
    }, [hablando, escuchando]);

    // Inicializar SpeechRecognition una única vez
    useEffect(() => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) return undefined;

        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = 'es-AR';

        recognition.onstart = () => setEscuchando(true);
        recognition.onend = () => setEscuchando(false);
        recognition.onerror = () => setEscuchando(false);
        recognition.onresult = (event) => {
            const transcript = event.results?.[0]?.[0]?.transcript;
            if (transcript && transcript.trim() && enviarMensajeRef.current) {
                setInputTexto('');
                enviarMensajeRef.current(transcript.trim());
            }
        };

        recognitionRef.current = recognition;
        return () => {
            try {
                recognition.stop();
            } catch {
                // ignorar
            }
        };
    }, []);

    // Auto-scroll
    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [mensajes, cargando]);

    function toggleEscucha() {
        if (!recognitionRef.current) {
            alert('El reconocimiento por voz no está disponible en este navegador. Podés escribir.');
            return;
        }
        if (escuchando) {
            setModoCharlaFluida(false);
            detenerVozYEscucha();
        } else {
            if ('speechSynthesis' in window) window.speechSynthesis.cancel();
            setHablando(false);
            try {
                recognitionRef.current.start();
            } catch {
                // ignorar si ya inició
            }
        }
    }

    function toggleCharlaFluida() {
        if (!recognitionRef.current) {
            alert('Tu navegador no soporta reconocimiento por voz.');
            return;
        }
        const proximo = !modoCharlaFluida;
        setModoCharlaFluida(proximo);
        if (proximo) {
            setVozHabilitada(true);
            vozHabilitadaRef.current = true;
            if (!hablando && !escuchando) {
                try {
                    recognitionRef.current.start();
                } catch {
                    // ignorar
                }
            }
        } else {
            detenerVozYEscucha();
        }
    }

    async function enviarMensaje(textoAEnviar = null) {
        const query = (textoAEnviar ?? inputTexto).trim();
        if (!query || cargando) return;

        // Historial reciente para multi-turno (antes de agregar este mensaje nuevo)
        const historialReciente = mensajes
            .slice(-10)
            .map((m) => ({
                rol: m.remitente === 'usuario' ? 'user' : 'jarvis',
                texto: m.texto
            }));

        setInputTexto('');
        setMensajes((prev) => [...prev, { remitente: 'usuario', texto: query }]);
        setCargando(true);

        try {
            const { data } = await api.post('/jarvis/chat', {
                mensaje: query,
                historial: historialReciente,
                ruta_actual: location.pathname,
                contexto_sesion: contextoSesion
            });

            const respuestaJarvis = data.respuesta || 'Listo.';
            const vozJarvis = data.sintesis_voz || null;

            if (data.contexto_sesion) {
                setContextoSesion(data.contexto_sesion);
            }
            if (data.motor_ia) {
                setMotorIa(data.motor_ia);
            }

            setMensajes((prev) => [...prev, {
                remitente: 'jarvis',
                texto: respuestaJarvis,
                sintesis_voz: vozJarvis,
                datos: data.datos,
                razonamiento_pasos: data.razonamiento_pasos,
                fuente: data.fuente,
                motor_ia: data.motor_ia,
                accion_sugerida: data.accion_sugerida,
                ruta_navegacion: data.ruta_navegacion
            }]);

            if (data.auto_navegar && data.ruta_navegacion) {
                navigate(data.ruta_navegacion);
            }

            hablarTexto(respuestaJarvis, vozJarvis);
        } catch {
            const errMsg = 'Hubo un problema al consultar el servidor. Probemos de nuevo en un segundo.';
            setMensajes((prev) => [...prev, { remitente: 'jarvis', texto: errMsg }]);
            hablarTexto(errMsg, 'Hubo un problema de conexión con el servidor.');
        } finally {
            setCargando(false);
        }
    }

    enviarMensajeRef.current = enviarMensaje;

    function reiniciarConversacion() {
        detenerVozYEscucha();
        setModoCharlaFluida(false);
        setContextoSesion({});
        setPasosAbiertos({});
        setMensajes([crearSaludoInicial(usuario)]);
    }

    async function guardarConfigGemini(claveNueva) {
        setGuardandoConfigIa(true);
        setMsgConfigIa('');
        try {
            const { data } = await api.post('/jarvis/config-ia', { api_key: claveNueva });
            setConfigIa(data);
            setMotorIa(data.gemini_configurado ? 'gemini' : 'local');
            setApiKeyInput('');
            setMsgConfigIa(data.gemini_configurado ? '✅ Gemini activado.' : '🧠 Motor Local activado.');
            setTimeout(() => {
                setMsgConfigIa('');
                setMostrarConfigIa(false);
            }, 1400);
        } catch {
            setMsgConfigIa('❌ Error al guardar configuración.');
        } finally {
            setGuardandoConfigIa(false);
        }
    }

    async function responderConsultaEnRed() {
        if (!respuestaMiTexto.trim() || !consultaPendienteParaMi) return;
        try {
            await api.post(`/jarvis/consultas-equipo/${consultaPendienteParaMi.id}/responder`, {
                respuesta: respuestaMiTexto.trim()
            });
            setConsultaPendienteParaMi(null);
            setRespuestaMiTexto('');
        } catch {
            alert('Error al enviar la respuesta.');
        }
    }

    function ejecutarAccion(msg) {
        if (msg?.ruta_navegacion) {
            setAbierto(false);
            navigate(msg.ruta_navegacion);
            return;
        }
        const accion = typeof msg === 'string' ? msg : msg?.accion_sugerida;
        if (!accion) return;
        setAbierto(false);
        if (accion.includes('Logística') || accion.includes('Organiz') || accion.includes('Materiales') || accion.includes('Rutas Predeterminadas')) navigate('/logistica');
        else if (accion.includes('Mi Ruta') || accion.includes('Mapa')) navigate('/mi-ruta');
        else if (accion.includes('Remitos')) navigate('/remitos');
        else if (accion.includes('Producción') || accion.includes('Insumos')) navigate('/produccion');
        else if (accion.includes('Cuentas') || accion.includes('Clientes')) navigate('/clientes');
        else if (accion.includes('Productos') || accion.includes('Inventario') || accion.includes('Stock') || accion.includes('Sugeridor')) navigate('/productos');
        else if (accion.includes('Depósito') || accion.includes('Kanban') || accion.includes('Despacho')) navigate('/deposito-kanban');
        else if (accion.includes('Pedidos Web')) navigate('/pedidos-web');
        else if (accion.includes('Retención')) navigate('/retencion');
        else if (accion.includes('Conciliación')) navigate('/conciliacion');
        else if (accion.includes('Gastos')) navigate('/gastos');
        else if (accion.includes('Reportes')) navigate('/reportes-diarios');
        else if (accion.includes('Proveedores')) navigate('/proveedores');
    }

    function copiarTrackingUrl(urlRelativa, idx) {
        const fullUrl = `${window.location.origin}${urlRelativa}`;
        navigator.clipboard?.writeText(fullUrl).then(() => {
            setCopiadoIdx(idx);
            setTimeout(() => setCopiadoIdx(null), 2000);
        }).catch(() => {});
    }

    const otrosOnline = usuariosOnline.filter((u) => u.id !== usuario?.id);
    const sugerenciasMostradas = [
        ...sugerenciasCtx.slice(0, 4),
        ...(otrosOnline.length > 0 ? [`Preguntale a ${otrosOnline[0].nombre} cómo va todo`] : [])
    ];

    const estadoVozLabel = escuchando
        ? '🔴 Escuchando...'
        : (cargando ? '⏳ Pensando...' : (hablando ? '🔊 Hablando...' : (modoCharlaFluida ? '🎙️ Charla fluida lista' : `${usuariosOnline.length} en red`)));

    return (
        <>
            {/* BOTÓN FLOTANTE TRIGGER */}
            <div className="jarvis-fab-wrapper no-print">
                <button
                    type="button"
                    onClick={() => setAbierto(!abierto)}
                    title="J.A.R.V.I.S. • Copiloto Conversacional Mix Point"
                    style={{
                        width: 60,
                        height: 60,
                        borderRadius: '50%',
                        background: 'radial-gradient(circle, #1a2234 0%, #0c101a 100%)',
                        border: '2px solid rgba(245, 158, 11, 0.6)',
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        boxShadow: '0 8px 30px rgba(0, 0, 0, 0.6), 0 0 20px rgba(245, 158, 11, 0.4)',
                        transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                        transform: abierto ? 'scale(0.92)' : 'scale(1)'
                    }}
                >
                    <div style={{
                        position: 'absolute',
                        inset: -5,
                        borderRadius: '50%',
                        border: '2px dashed rgba(245, 158, 11, 0.45)',
                        animation: 'jarvisOrbRotate 8s linear infinite',
                        pointerEvents: 'none'
                    }} />

                    <div style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        background: 'radial-gradient(circle, #fbbf24 0%, #d97706 70%, #78350f 100%)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#0f131d',
                        boxShadow: '0 0 16px rgba(245, 158, 11, 0.9), inset 0 0 8px #fff'
                    }}>
                        <IconBot style={{ width: 19, height: 19 }} />
                    </div>

                    <span style={{
                        position: 'absolute',
                        bottom: 0,
                        right: 0,
                        width: 14,
                        height: 14,
                        borderRadius: '50%',
                        background: hablando ? '#f59e0b' : (escuchando ? '#ef4444' : '#10b981'),
                        border: '2px solid #0f131d',
                        boxShadow: '0 0 8px currentColor'
                    }} />
                </button>
            </div>

            {/* PANEL PRINCIPAL */}
            {abierto && (
                <div className="jarvis-modal no-print" style={{
                    position: 'fixed',
                    bottom: 84,
                    right: 20,
                    width: 460,
                    maxWidth: '94vw',
                    height: 640,
                    maxHeight: '85vh',
                    borderRadius: 20,
                    background: '#0d111a',
                    border: '1.5px solid rgba(245, 158, 11, 0.4)',
                    boxShadow: '0 20px 50px rgba(0,0,0,0.85), 0 0 30px rgba(245, 158, 11, 0.25)',
                    display: 'flex',
                    flexDirection: 'column',
                    zIndex: 99999,
                    overflow: 'hidden'
                }}>
                    {/* CABECERA */}
                    <div style={{
                        padding: '12px 16px',
                        background: 'linear-gradient(180deg, rgba(26, 34, 52, 0.95) 0%, rgba(15, 19, 29, 0.95) 100%)',
                        borderBottom: '1px solid rgba(245, 158, 11, 0.25)'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                <div
                                    className={`jarvis-arc-reactor ${hablando ? 'jarvis-orb-speaking' : ''} ${escuchando ? 'jarvis-orb-listening' : ''}`}
                                    onClick={toggleEscucha}
                                    title={escuchando ? 'Detener escucha' : 'Tocar para hablar'}
                                    style={{
                                        width: 46,
                                        height: 46,
                                        borderRadius: '50%',
                                        position: 'relative',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        cursor: 'pointer',
                                        background: 'radial-gradient(circle, #1e293b 0%, #0a0e17 100%)',
                                        boxShadow: hablando
                                            ? '0 0 25px rgba(245, 158, 11, 0.7), inset 0 0 15px rgba(245, 158, 11, 0.5)'
                                            : (escuchando ? '0 0 30px rgba(239, 68, 68, 0.8), inset 0 0 15px rgba(239, 68, 68, 0.6)' : '0 0 15px rgba(245, 158, 11, 0.3)')
                                    }}
                                >
                                    <div style={{
                                        position: 'absolute',
                                        inset: -3,
                                        borderRadius: '50%',
                                        border: '2px dashed #C9A227',
                                        animation: 'jarvisOrbRotate 6s linear infinite'
                                    }} />
                                    <div style={{
                                        position: 'absolute',
                                        inset: 3,
                                        borderRadius: '50%',
                                        border: '1px solid rgba(255, 255, 255, 0.2)',
                                        borderTopColor: '#f59e0b',
                                        borderBottomColor: '#f59e0b',
                                        animation: 'jarvisOrbRotateReverse 3s linear infinite'
                                    }} />
                                    <div style={{
                                        width: 24,
                                        height: 24,
                                        borderRadius: '50%',
                                        background: escuchando
                                            ? 'radial-gradient(circle, #ef4444 0%, #991b1b 100%)'
                                            : 'radial-gradient(circle, #fde047 0%, #f59e0b 60%, #b45309 100%)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        boxShadow: '0 0 16px rgba(245, 158, 11, 0.9), inset 0 0 6px #fff'
                                    }}>
                                        {escuchando ? (
                                            <IconMicrofono style={{ width: 13, height: 13, color: '#fff' }} />
                                        ) : (
                                            <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#fff' }} />
                                        )}
                                    </div>
                                </div>

                                <div>
                                    <div style={{ fontWeight: 800, fontSize: 15, color: '#fff', display: 'flex', alignItems: 'center', gap: 6 }}>
                                        <span>J.A.R.V.I.S.</span>
                                        <span style={{
                                            fontSize: 9.5,
                                            padding: '2px 6px',
                                            borderRadius: 4,
                                            background: motorIa === 'gemini' || configIa.gemini_configurado ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                                            color: motorIa === 'gemini' || configIa.gemini_configurado ? '#34d399' : '#f59e0b',
                                            border: `1px solid ${motorIa === 'gemini' || configIa.gemini_configurado ? 'rgba(16, 185, 129, 0.45)' : 'rgba(245, 158, 11, 0.4)'}`,
                                            fontWeight: 800
                                        }}>
                                            {motorIa === 'gemini' || configIa.gemini_configurado ? '⚡ GEMINI + ERP' : '🧠 ERP LOCAL'}
                                        </span>
                                    </div>
                                    <div style={{ fontSize: 11, color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                                        <span style={{ width: 7, height: 7, borderRadius: '50%', background: escuchando ? '#ef4444' : '#10b981' }} />
                                        <span>{estadoVozLabel}</span>
                                    </div>
                                </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                <button
                                    type="button"
                                    onClick={toggleCharlaFluida}
                                    title="Modo charla continua por voz (manos libres)"
                                    style={{
                                        background: modoCharlaFluida ? 'rgba(239, 68, 68, 0.22)' : 'rgba(255, 255, 255, 0.06)',
                                        border: `1px solid ${modoCharlaFluida ? '#ef4444' : 'rgba(255, 255, 255, 0.12)'}`,
                                        color: modoCharlaFluida ? '#fca5a5' : '#cbd5e1',
                                        borderRadius: 8,
                                        cursor: 'pointer',
                                        padding: '4px 7px',
                                        fontSize: 11,
                                        fontWeight: 700
                                    }}
                                >
                                    {modoCharlaFluida ? '🎙️ Fluida ON' : '🎙️ Charla'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (hablando) detenerVozYEscucha();
                                        setVozHabilitada(!vozHabilitada);
                                    }}
                                    title={vozHabilitada ? 'Silenciar voz' : 'Activar voz'}
                                    style={{
                                        background: vozHabilitada ? 'rgba(245, 158, 11, 0.15)' : 'rgba(255, 255, 255, 0.05)',
                                        border: `1px solid ${vozHabilitada ? 'rgba(245, 158, 11, 0.3)' : 'rgba(255, 255, 255, 0.1)'}`,
                                        color: vozHabilitada ? '#f59e0b' : '#64748b',
                                        borderRadius: 8,
                                        cursor: 'pointer',
                                        padding: '4px 7px',
                                        fontSize: 12
                                    }}
                                >
                                    {vozHabilitada ? '🔊' : '🔇'}
                                </button>
                                <button
                                    type="button"
                                    onClick={reiniciarConversacion}
                                    title="Nueva charla (limpiar memoria e historial)"
                                    style={{
                                        background: 'rgba(255, 255, 255, 0.05)',
                                        border: '1px solid rgba(255, 255, 255, 0.1)',
                                        color: '#cbd5e1',
                                        borderRadius: 8,
                                        cursor: 'pointer',
                                        padding: '4px 7px',
                                        fontSize: 12
                                    }}
                                >
                                    🧹
                                </button>
                                {usuario?.rol === 'admin' && (
                                    <button
                                        type="button"
                                        onClick={() => setMostrarConfigIa((v) => !v)}
                                        title="Configurar motor Gemini (Opcional)"
                                        style={{
                                            background: mostrarConfigIa ? 'rgba(245, 158, 11, 0.25)' : 'rgba(255, 255, 255, 0.05)',
                                            border: '1px solid rgba(255, 255, 255, 0.12)',
                                            color: '#cbd5e1',
                                            borderRadius: 8,
                                            cursor: 'pointer',
                                            padding: '4px 7px',
                                            fontSize: 12
                                        }}
                                    >
                                        ⚙️
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => {
                                        setModoCharlaFluida(false);
                                        detenerVozYEscucha();
                                        setAbierto(false);
                                    }}
                                    title="Cerrar"
                                    style={{
                                        background: 'transparent',
                                        border: 'none',
                                        color: '#94a3b8',
                                        cursor: 'pointer',
                                        padding: 4
                                    }}
                                >
                                    <IconClose style={{ width: 17, height: 17 }} />
                                </button>
                            </div>
                        </div>

                        {/* ONDAS DE AUDIO */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 8, height: 12 }}>
                            {audioFrecuencia.map((alt, i) => (
                                <div
                                    key={i}
                                    style={{
                                        width: 3,
                                        height: `${alt}px`,
                                        background: hablando ? '#f59e0b' : (escuchando ? '#ef4444' : 'rgba(255, 255, 255, 0.18)'),
                                        borderRadius: 2,
                                        transition: 'height 0.1s ease'
                                    }}
                                />
                            ))}
                        </div>
                    </div>

                    {/* PANEL CONFIGURACIÓN MOTOR IA (ADMIN) */}
                    {mostrarConfigIa && usuario?.rol === 'admin' && (
                        <div style={{
                            padding: '10px 14px',
                            background: '#080c14',
                            borderBottom: '1px solid rgba(245, 158, 11, 0.35)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8
                        }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, color: '#e2e8f0' }}>
                                <span>
                                    Estado: <strong>{configIa.gemini_configurado ? `⚡ Gemini activo (${configIa.origen})` : '🧠 Motor Local ERP gratuito'}</strong>
                                </span>
                                {msgConfigIa && <span style={{ color: '#fbbf24', fontWeight: 700 }}>{msgConfigIa}</span>}
                            </div>
                            <div style={{ display: 'flex', gap: 6 }}>
                                <input
                                    type="password"
                                    value={apiKeyInput}
                                    onChange={(e) => setApiKeyInput(e.target.value)}
                                    placeholder="Pegar GEMINI_API_KEY (opcional)..."
                                    style={{
                                        flex: 1,
                                        background: '#0f172a',
                                        border: '1px solid rgba(255,255,255,0.2)',
                                        borderRadius: 6,
                                        padding: '6px 9px',
                                        color: '#fff',
                                        fontSize: 12
                                    }}
                                />
                                <button
                                    type="button"
                                    disabled={guardandoConfigIa || !apiKeyInput.trim()}
                                    onClick={() => guardarConfigGemini(apiKeyInput.trim())}
                                    style={{
                                        background: '#f59e0b',
                                        border: 'none',
                                        borderRadius: 6,
                                        padding: '6px 10px',
                                        color: '#0f131d',
                                        fontWeight: 800,
                                        fontSize: 11.5,
                                        cursor: 'pointer'
                                    }}
                                >
                                    Guardar
                                </button>
                                {configIa.gemini_configurado && configIa.origen === 'db' && (
                                    <button
                                        type="button"
                                        disabled={guardandoConfigIa}
                                        onClick={() => guardarConfigGemini('')}
                                        style={{
                                            background: 'rgba(239, 68, 68, 0.2)',
                                            border: '1px solid rgba(239, 68, 68, 0.5)',
                                            borderRadius: 6,
                                            padding: '6px 8px',
                                            color: '#fca5a5',
                                            fontSize: 11,
                                            cursor: 'pointer'
                                        }}
                                    >
                                        Quitar
                                    </button>
                                )}
                            </div>
                        </div>
                    )}

                    {/* BARRA DE EQUIPO CONECTADO */}
                    {usuariosOnline.length > 0 && (
                        <div style={{
                            padding: '6px 12px',
                            background: '#070a10',
                            borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            overflowX: 'auto'
                        }}>
                            <span style={{ fontSize: 10, color: '#64748b', textTransform: 'uppercase', fontWeight: 800 }}>En red:</span>
                            {usuariosOnline.map((u) => (
                                <button
                                    key={u.id}
                                    type="button"
                                    onClick={() => enviarMensaje(`Preguntale a ${u.nombre} cómo vienen los pedidos`)}
                                    title={`Enviar consulta en vivo a ${u.nombre}`}
                                    style={{
                                        background: u.id === usuario?.id ? 'rgba(59, 130, 246, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                                        border: `1px solid ${u.id === usuario?.id ? '#3b82f6' : '#10b981'}`,
                                        color: u.id === usuario?.id ? '#93c5fd' : '#6ee7b7',
                                        padding: '2px 8px',
                                        borderRadius: 12,
                                        fontSize: 11,
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 4,
                                        whiteSpace: 'nowrap'
                                    }}
                                >
                                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981' }} />
                                    <span>{u.nombre} {u.id === usuario?.id ? '(Vos)' : ''}</span>
                                </button>
                            ))}
                        </div>
                    )}

                    {/* CONSULTA ENTRANTE DEL EQUIPO */}
                    {consultaPendienteParaMi && (
                        <div style={{
                            background: 'rgba(245, 158, 11, 0.15)',
                            borderBottom: '1px solid rgba(245, 158, 11, 0.4)',
                            padding: '10px 14px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6
                        }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: '#f59e0b' }}>
                                🔔 Jarvis te pregunta por pedido del equipo:
                            </div>
                            <div style={{ fontSize: 13, color: '#fff' }}>
                                &ldquo;{consultaPendienteParaMi.consulta}&rdquo;
                            </div>
                            <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                                <input
                                    type="text"
                                    value={respuestaMiTexto}
                                    onChange={(e) => setRespuestaMiTexto(e.target.value)}
                                    placeholder="Tu respuesta para Jarvis..."
                                    style={{
                                        flex: 1,
                                        background: '#0d111a',
                                        border: '1px solid #f59e0b',
                                        borderRadius: 6,
                                        padding: '6px 10px',
                                        color: '#fff',
                                        fontSize: 12
                                    }}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') responderConsultaEnRed();
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={responderConsultaEnRed}
                                    style={{
                                        background: '#f59e0b',
                                        border: 'none',
                                        color: '#000',
                                        borderRadius: 6,
                                        padding: '6px 12px',
                                        fontSize: 12,
                                        fontWeight: 700,
                                        cursor: 'pointer'
                                    }}
                                >
                                    Responder
                                </button>
                            </div>
                        </div>
                    )}

                    {/* BANNER DE ALERTA */}
                    {alertasBanner && (
                        <div style={{
                            background: 'rgba(239, 68, 68, 0.14)',
                            borderBottom: '1px solid rgba(239, 68, 68, 0.3)',
                            padding: '6px 14px',
                            color: '#fca5a5',
                            fontSize: 11.5,
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between'
                        }}>
                            <span>⚠️ {alertasBanner}</span>
                            <button
                                type="button"
                                onClick={() => enviarMensaje('Monitorear alertas críticas del sistema')}
                                style={{ background: 'none', border: 'none', color: '#fff', textDecoration: 'underline', cursor: 'pointer', fontSize: 11 }}
                            >
                                Analizar
                            </button>
                        </div>
                    )}

                    {/* CUERPO DEL CHAT */}
                    <div ref={scrollRef} style={{
                        flex: 1,
                        padding: '14px',
                        overflowY: 'auto',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12
                    }}>
                        {mensajes.map((msg, index) => {
                            const esUsuario = msg.remitente === 'usuario';
                            const badge = msg.fuente ? FUENTE_BADGES[msg.fuente] : null;
                            const trackingUrl = msg.datos?.tracking_url;

                            return (
                                <div
                                    key={index}
                                    style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: esUsuario ? 'flex-end' : 'flex-start'
                                    }}
                                >
                                    {!esUsuario && (badge || msg.motor_ia === 'gemini') && (
                                        <div style={{ marginBottom: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
                                            {badge && (
                                                <span style={{
                                                    fontSize: 9.5,
                                                    padding: '2px 7px',
                                                    borderRadius: 4,
                                                    fontWeight: 800,
                                                    background: badge.bg,
                                                    color: badge.color,
                                                    border: '1px solid rgba(255, 255, 255, 0.14)'
                                                }}>
                                                    {badge.label}
                                                </span>
                                            )}
                                            {msg.motor_ia === 'gemini' && (
                                                <span style={{
                                                    fontSize: 9,
                                                    padding: '2px 5px',
                                                    borderRadius: 4,
                                                    fontWeight: 800,
                                                    background: 'rgba(16, 185, 129, 0.18)',
                                                    color: '#34d399',
                                                    border: '1px solid rgba(16, 185, 129, 0.35)'
                                                }}>
                                                    ⚡ Gemini
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    <div style={{
                                        maxWidth: '89%',
                                        padding: '10px 13px',
                                        borderRadius: 14,
                                        borderBottomRightRadius: esUsuario ? 2 : 14,
                                        borderBottomLeftRadius: !esUsuario ? 2 : 14,
                                        background: esUsuario ? '#2563eb' : 'rgba(30, 41, 59, 0.85)',
                                        color: '#fff',
                                        fontSize: 13,
                                        lineHeight: 1.48,
                                        border: esUsuario ? 'none' : '1px solid rgba(245, 158, 11, 0.25)',
                                        whiteSpace: 'pre-wrap'
                                    }}>
                                        {msg.texto}

                                        {!esUsuario && trackingUrl && (
                                            <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                <button
                                                    type="button"
                                                    onClick={() => copiarTrackingUrl(trackingUrl, index)}
                                                    style={{
                                                        background: 'rgba(59, 130, 246, 0.2)',
                                                        border: '1px solid rgba(59, 130, 246, 0.5)',
                                                        color: '#93c5fd',
                                                        borderRadius: 6,
                                                        padding: '4px 9px',
                                                        fontSize: 11,
                                                        fontWeight: 700,
                                                        cursor: 'pointer'
                                                    }}
                                                >
                                                    {copiadoIdx === index ? '✅ Copiado' : '🔗 Copiar enlace'}
                                                </button>
                                                <a
                                                    href={trackingUrl}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    style={{
                                                        background: 'rgba(16, 185, 129, 0.18)',
                                                        border: '1px solid rgba(16, 185, 129, 0.45)',
                                                        color: '#6ee7b7',
                                                        borderRadius: 6,
                                                        padding: '4px 9px',
                                                        fontSize: 11,
                                                        fontWeight: 700,
                                                        textDecoration: 'none'
                                                    }}
                                                >
                                                    🌐 Abrir tracking
                                                </a>
                                            </div>
                                        )}

                                        {!esUsuario && msg.razonamiento_pasos && msg.razonamiento_pasos.length > 0 && (
                                            <div style={{ marginTop: 10, borderTop: '1px dashed rgba(245, 158, 11, 0.3)', paddingTop: 8 }}>
                                                <button
                                                    type="button"
                                                    onClick={() => togglePasos(index)}
                                                    style={{
                                                        background: 'rgba(245, 158, 11, 0.1)',
                                                        border: '1px solid rgba(245, 158, 11, 0.4)',
                                                        color: '#f59e0b',
                                                        borderRadius: 6,
                                                        padding: '3px 8px',
                                                        fontSize: 10.5,
                                                        fontWeight: 700,
                                                        cursor: 'pointer',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        gap: 6
                                                    }}
                                                >
                                                    <span>🧠</span>
                                                    <span>{pasosAbiertos[index] ? 'Ocultar análisis paso a paso' : 'Ver análisis paso a paso'}</span>
                                                    <span style={{ fontSize: 9 }}>{pasosAbiertos[index] ? '▲' : '▼'}</span>
                                                </button>

                                                {pasosAbiertos[index] && (
                                                    <div style={{
                                                        marginTop: 8,
                                                        padding: '10px 12px',
                                                        borderRadius: 8,
                                                        background: 'rgba(10, 15, 26, 0.85)',
                                                        border: '1px solid rgba(245, 158, 11, 0.25)',
                                                        display: 'flex',
                                                        flexDirection: 'column',
                                                        gap: 8
                                                    }}>
                                                        {msg.razonamiento_pasos.map((p, pIdx) => (
                                                            <div key={pIdx} style={{ fontSize: 11.5 }}>
                                                                <div style={{ fontWeight: 800, color: '#f59e0b', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                                                                    <span>{p.icono}</span>
                                                                    <span>Paso {p.paso}: {p.fase}</span>
                                                                </div>
                                                                <div style={{ color: '#cbd5e1', lineHeight: 1.4, paddingLeft: 18 }}>
                                                                    {p.detalle}
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    {(msg.accion_sugerida || msg.ruta_navegacion) && (
                                        <button
                                            type="button"
                                            onClick={() => ejecutarAccion(msg)}
                                            style={{
                                                marginTop: 6,
                                                background: 'rgba(255, 255, 255, 0.08)',
                                                border: '1px solid #f59e0b',
                                                color: '#f59e0b',
                                                borderRadius: 8,
                                                padding: '4px 10px',
                                                fontSize: 11,
                                                fontWeight: 700,
                                                cursor: 'pointer'
                                            }}
                                        >
                                            🚀 {msg.accion_sugerida || `Abrir ${msg.ruta_navegacion}`}
                                        </button>
                                    )}
                                </div>
                            );
                        })}

                        {cargando && (
                            <div style={{ color: '#f59e0b', fontSize: 12, fontStyle: 'italic' }}>
                                J.A.R.V.I.S. analizando datos en tiempo real...
                            </div>
                        )}
                    </div>

                    {/* MEMORIA DE CONTEXTO ACTIVA */}
                    {(contextoSesion.ultimo_remito || contextoSesion.ultimo_cliente || contextoSesion.ultimo_producto) && (
                        <div style={{
                            padding: '5px 12px',
                            background: '#0b1220',
                            borderTop: '1px solid rgba(245, 158, 11, 0.15)',
                            display: 'flex',
                            gap: 6,
                            flexWrap: 'wrap',
                            alignItems: 'center'
                        }}>
                            <span style={{ fontSize: 10, color: '#64748b', fontWeight: 700 }}>FOCO:</span>
                            {contextoSesion.ultimo_remito && (
                                <button
                                    type="button"
                                    onClick={() => setContextoSesion((c) => ({ ...c, ultimo_remito: null }))}
                                    title="Soltar remito en foco"
                                    style={{
                                        background: 'rgba(139, 92, 246, 0.2)',
                                        border: '1px solid rgba(139, 92, 246, 0.4)',
                                        color: '#c4b5fd',
                                        borderRadius: 10,
                                        padding: '1px 7px',
                                        fontSize: 10.5,
                                        cursor: 'pointer'
                                    }}
                                >
                                    📌 Remito #{contextoSesion.ultimo_remito.numero} ×
                                </button>
                            )}
                            {contextoSesion.ultimo_cliente && (
                                <button
                                    type="button"
                                    onClick={() => setContextoSesion((c) => ({ ...c, ultimo_cliente: null }))}
                                    title="Soltar cliente en foco"
                                    style={{
                                        background: 'rgba(236, 72, 153, 0.2)',
                                        border: '1px solid rgba(236, 72, 153, 0.4)',
                                        color: '#f9a8d4',
                                        borderRadius: 10,
                                        padding: '1px 7px',
                                        fontSize: 10.5,
                                        cursor: 'pointer'
                                    }}
                                >
                                    📌 {contextoSesion.ultimo_cliente.nombre} ×
                                </button>
                            )}
                            {contextoSesion.ultimo_producto && (
                                <button
                                    type="button"
                                    onClick={() => setContextoSesion((c) => ({ ...c, ultimo_producto: null }))}
                                    title="Soltar producto en foco"
                                    style={{
                                        background: 'rgba(245, 158, 11, 0.2)',
                                        border: '1px solid rgba(245, 158, 11, 0.4)',
                                        color: '#fcd34d',
                                        borderRadius: 10,
                                        padding: '1px 7px',
                                        fontSize: 10.5,
                                        cursor: 'pointer'
                                    }}
                                >
                                    📌 {contextoSesion.ultimo_producto.nombre} ×
                                </button>
                            )}
                        </div>
                    )}

                    {/* SUGERENCIAS CONTEXTUALES */}
                    <div style={{
                        padding: '8px 12px',
                        background: '#090d15',
                        borderTop: '1px solid rgba(255, 255, 255, 0.05)',
                        display: 'flex',
                        gap: 6,
                        overflowX: 'auto'
                    }}>
                        {sugerenciasMostradas.map((sug, i) => (
                            <button
                                key={i}
                                type="button"
                                onClick={() => enviarMensaje(sug)}
                                style={{
                                    background: 'rgba(255, 255, 255, 0.05)',
                                    border: '1px solid rgba(255, 255, 255, 0.1)',
                                    color: '#cbd5e1',
                                    borderRadius: 12,
                                    padding: '4px 8px',
                                    fontSize: 11,
                                    cursor: 'pointer',
                                    whiteSpace: 'nowrap'
                                }}
                            >
                                {sug}
                            </button>
                        ))}
                    </div>

                    {/* INPUT Y ENVÍO */}
                    <div style={{
                        padding: '10px 12px',
                        background: '#0f1420',
                        borderTop: '1px solid rgba(245, 158, 11, 0.25)',
                        display: 'flex',
                        gap: 8,
                        alignItems: 'center'
                    }}>
                        <input
                            type="text"
                            value={inputTexto}
                            onChange={(e) => setInputTexto(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') enviarMensaje();
                            }}
                            placeholder={escuchando ? 'Escuchando tu voz...' : 'Charlá con J.A.R.V.I.S. o pedile una acción...'}
                            style={{
                                flex: 1,
                                background: 'rgba(255, 255, 255, 0.05)',
                                border: `1px solid ${escuchando ? '#ef4444' : 'rgba(255, 255, 255, 0.15)'}`,
                                borderRadius: 10,
                                padding: '8px 12px',
                                color: '#fff',
                                fontSize: 13,
                                outline: 'none'
                            }}
                        />

                        <button
                            type="button"
                            onClick={toggleEscucha}
                            style={{
                                background: escuchando ? '#ef4444' : 'rgba(255, 255, 255, 0.1)',
                                border: 'none',
                                color: '#fff',
                                borderRadius: 8,
                                padding: '8px 10px',
                                cursor: 'pointer'
                            }}
                            title="Hablar ahora"
                        >
                            <IconMicrofono style={{ width: 16, height: 16 }} />
                        </button>

                        <button
                            type="button"
                            disabled={cargando}
                            onClick={() => enviarMensaje()}
                            style={{
                                background: '#f59e0b',
                                border: 'none',
                                color: '#0f131d',
                                borderRadius: 8,
                                padding: '8px 14px',
                                fontWeight: 800,
                                fontSize: 13,
                                cursor: 'pointer',
                                opacity: cargando ? 0.6 : 1
                            }}
                        >
                            Enviar
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}
