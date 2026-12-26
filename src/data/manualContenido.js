/**
 * Documentación operativa completa de Distribuidora Mix Point.
 * Incluye novedades recientes, rutas reales del sistema, guías visuales PNG
 * y guiones multi-escena para el reproductor de video explicativo.
 */

export const SECCIONES_MANUAL = [
    {
        id: 'panel',
        titulo: 'Panel Principal (Dashboard)',
        ruta: '/',
        iconoKey: 'IconDashboard',
        color: '#6366f1',
        esNuevo: true,
        resumen: 'Métricas comerciales, objetivo mensual animado ($15M), rentabilidad real y balance en vivo en horario argentino (ART).',
        imagen: '/manual/seguridad-backup.png',
        videoTutorial: {
            titulo: 'Cómo leer el Panel Principal',
            imagen: '/manual/remitos-deposito.png',
            escenas: [
                {
                    titulo: 'KPIs del día y horario argentino',
                    subtitulo: 'Todos los totales de ventas, compras y gastos usan fecha exacta de Argentina (ART) excluyendo cancelados.',
                    narracion: 'En el Panel Principal ves las ventas del día y del mes en horario argentino, descontando automáticamente remitos cancelados o anulados.',
                    duracionSeg: 7,
                    focus: { x: 14, y: 58, scale: 1.35 },
                    badge: 'Paso 1 de 3'
                },
                {
                    titulo: 'Objetivo mensual de $15 millones y rentabilidad',
                    subtitulo: 'La tarjeta animada mide el avance hacia la meta del mes y la vista ejecutiva muestra margen neto real.',
                    narracion: 'La tarjeta de objetivo mensual muestra tu avance hacia la meta de quince millones, junto al balance del mes y la rentabilidad real para administradores.',
                    duracionSeg: 7,
                    focus: { x: 38, y: 58, scale: 1.35 },
                    badge: 'Paso 2 de 3'
                },
                {
                    titulo: 'Alertas operativas y vistas por rol',
                    subtitulo: 'Cambiá entre vista Ejecutiva y Operativa o personalizá tarjetas desde Preferencias.',
                    narracion: 'Desde Preferencias podés ocultar métricas, activar el modo Lectura Fácil de alta visibilidad o revisar alertas de stock crítico.',
                    duracionSeg: 7,
                    focus: { x: 85, y: 58, scale: 1.35 },
                    badge: 'Paso 3 de 3'
                }
            ]
        },
        contenido: [
            {
                subtitulo: 'Indicadores Clave (KPIs) y Balance del Mes',
                detalle: '• Ventas del día y acumulado mensual en horario America/Argentina/Buenos_Aires (excluye remitos anulados o cancelados).\n• Objetivo Mensual Animado: barra de progreso hacia la meta comercial mensual ($15.000.000).\n• Rentabilidad Real y Balance del Mes: cálculo neto comparando facturación, costo de mercadería y gastos operativos (visible para administradores en vista Ejecutiva).'
            },
            {
                subtitulo: 'Vistas Ejecutiva vs Operativa y Predicción de Stock',
                detalle: '• Alterná entre Vista Ejecutiva (márgenes y finanzas) y Vista Operativa (estados de remitos pendientes, en preparación y en camino).\n• Panel de predicción de agotamiento de stock conectado con J.A.R.V.I.S. para anticipar compras de frutos secos y semillas.'
            },
            {
                subtitulo: 'Personalización de Métricas, Menú Organizado y Buscador Rápido (Ctrl+K)',
                detalle: '• Desde el ícono de Preferencias (⚙️) elegí qué tarjetas mostrar en el Dashboard, activá el Modo Alta Visibilidad (Lectura Fácil) o fijá accesos directos en la barra lateral.\n• Barra lateral por grupos desplegables: los módulos ahora están ordenados en áreas operativas (Principal, Ventas y Logística, Depósito e Inventario, Finanzas y Clientes, Marketing y Catálogo, Sistema y Ayuda) que se pueden contraer y se recuerdan en tu navegador.\n• Barra inferior móvil por rol: en celulares, los accesos directos cambian según si sos Repartidor (Mi Ruta, Pagos MP, Remitos), Depósito (Depósito, Logística, Stock) o Ventas/Admin (Remitos, Logística, Stock).\n• Buscador rápido global (Ctrl+K / botón 🔍): saltá en 1 segundo a cualquier módulo, acción rápida, remito, cliente o producto leyendo directo desde la caché local (funciona incluso sin internet).'
            }
        ],
        tips: [
            'Hacé clic en cualquier tarjeta del Pipeline de 7 estados o en una alerta de margen/stock para abrir ese filtro directo.',
            'Presioná Ctrl+K en PC (o 🔍 en el celular) para abrir el buscador rápido desde cualquier pantalla; con Esc cerrás cualquier ventana o modal.',
            'Los totales mensuales del Dashboard coinciden exactamente con los de la pantalla Remitos.'
        ]
    },
    {
        id: 'mi-ruta',
        titulo: 'Mi Ruta de Reparto, Mapa y Tracking',
        ruta: '/mi-ruta',
        rutasRelacionadas: [
            { label: '🗂️ Organización Logística', ruta: '/logistica' },
            { label: '📦 Salida de Materiales', ruta: '/logistica?vista=materiales' },
            { label: '🧭 Rutas Predeterminadas', ruta: '/logistica?vista=rutas' }
        ],
        iconoKey: 'IconCamion',
        color: '#059669',
        esNuevo: true,
        resumen: 'Espacio exclusivo del repartidor en calle: Mapa interactivo (Georef + Photon + OSM), Google Maps multi-tramo, WhatsApp, entrega con foto y modo offline (separado de Organización Logística).',
        imagen: '/manual/mi-ruta-mapa.png',
        videoTutorial: {
            titulo: 'Operación diaria en Mi Ruta de Reparto',
            imagen: '/manual/mi-ruta-mapa.png',
            escenas: [
                {
                    titulo: 'Mapa de pedidos activos desde Mix Point',
                    subtitulo: 'Visualizá el depósito base en Ituzaingó y cada entrega georreferenciada con color y bultos por repartidor.',
                    narracion: 'En el mapa interactivo ves el depósito Mix Point y todos los pedidos activos con su color de chofer, bultos y distancia.',
                    duracionSeg: 7,
                    focus: { x: 18, y: 58, scale: 1.45 },
                    badge: 'Paso 1 de 5'
                },
                {
                    titulo: 'Geocodificación inteligente y ajuste de pines',
                    subtitulo: 'Tocá un pin para asignar chofer, editar dirección (✏️) o arrastrar el pin manualmente. Si coinciden coordenadas, se separan automáticamente.',
                    narracion: 'El motor Argentina v2 ubica direcciones con entre-calles y pisos. También podés tocar lápiz para corregir una dirección o ajustar el pin en el mapa.',
                    duracionSeg: 7,
                    focus: { x: 40, y: 48, scale: 1.38 },
                    badge: 'Paso 2 de 5'
                },
                {
                    titulo: 'Orden sugerido por cercanía y Salir con ruta',
                    subtitulo: 'Activá "Orden por cercanía" para numerar #1, #2, #3 con kilómetros y usá "🚚 Salir con ruta" para pasar todo a En Camino.',
                    narracion: 'La lista se ordena automáticamente por vecino más cercano desde el depósito, numerando cada parada y permitiendo salir en ruta con un solo toque.',
                    duracionSeg: 7,
                    focus: { x: 83, y: 34, scale: 1.4 },
                    badge: 'Paso 3 de 5'
                },
                {
                    titulo: 'Botones táctiles: Maps multi-tramo, WhatsApp y Entrega',
                    subtitulo: 'Abrí Google Maps (o la ruta en tramos automáticos de hasta 10 destinos), llamá directo, avisá por WhatsApp o confirmá entrega con foto.',
                    narracion: 'Desde el celular tenés acceso directo a Google Maps en tramos automáticos, llamada telefónica, WhatsApp Saliendo o Llegando y confirmación con foto.',
                    duracionSeg: 7,
                    focus: { x: 83, y: 72, scale: 1.4 },
                    badge: 'Paso 4 de 5'
                },
                {
                    titulo: 'Modo Offline sin señal y Link de Tracking',
                    subtitulo: 'Si se corta internet en reparto, la entrega queda guardada en cola offline y se sincroniza al volver la señal.',
                    narracion: 'Si te quedás sin señal al entregar, Mix Point guarda la entrega con foto en cola offline y la sube automáticamente cuando vuelve internet.',
                    duracionSeg: 6,
                    focus: { x: 90, y: 7, scale: 1.5 },
                    badge: 'Paso 5 de 5'
                }
            ]
        },
        contenido: [
            {
                subtitulo: 'Mapa Interactivo y Asignación por Zona',
                detalle: '• Pines por Chofer: cada usuario tiene un color fijo con cantidad de pedidos y bultos en la leyenda superior (filtrable con 1 clic).\n• Separación automática (Jitter): si dos clientes comparten exactamente las mismas coordenadas, los pines se abren levemente en círculo para que todos se puedan tocar.\n• Asignación por Zona: la barra "📍 Asignar zona" detecta la localidad incluso desde la dirección del pedido y asigna toda una zona en lote.\n• Arrastrar Pin: al tocar "📌 Ajustar ubicación", el popup se cierra automáticamente para que puedas arrastrar el marcador libremente desde el celular.'
            },
            {
                subtitulo: 'Motor de Direcciones Argentina v2 y Corrección Rápida',
                detalle: '• Combina Georef Argentina oficial, Photon y OpenStreetMap limpiando entre-calles, pisos/dptos y typos (sin confundir provincias ni barrios).\n• En cualquier tarjeta (con badge "⚠️ Sin ubicar · Corregir" o botón "✏️"), en el popup del pin o en la lista "Sin ubicar", podés editar la dirección y re-buscar al instante.'
            },
            {
                subtitulo: 'Herramientas de Campo, Ruta Multi-Parada y Tracking Público',
                detalle: '• Respeta el Orden de Logística: si oficina guardó un viaje en `/logistica`, Mi Ruta muestra exactamente #1, #2, #3… y podés alternar cuando quieras al **camino más corto** saliendo desde San Isidro 2135.\n• Filtro de pedidos viejos: los remitos sin cerrar de hace más de 14 días se ocultan automáticamente (con botón para verlos cuando haga falta) para mantener la calle limpia.\n• Google Maps sincronizado: los links Tramo 1 / Tramo 2 respetan exactamente el orden visible en la lista.\n• Guía rápida integrada: cada pantalla incluye el cuadro **"💡 ¿Cómo se usa?"** que explica los pasos y se puede ocultar/mostrar.\n• Salir con Ruta: botón superior para pasar en bloque tus pedidos de Pendiente / En Prep. a En Camino.\n• Tarjeta Táctil: botones grandes de Google Maps, 📞 Llamar directo, WhatsApp ("Saliendo" / "Llegando" con enlace en vivo), 💳 Ver Pago MP, Remito, Etiquetas y Cta. Cte.\n• 🔗 Tracking Público: genera y copia un link (`/seguimiento/:token`) para que el cliente vea el estado de su entrega.\n• 📡 Cola Offline: si confirmás entrega sin señal, se guarda localmente y se envía al recuperar conexión.'
            },
            {
                subtitulo: 'Separación con Organización Logística (/logistica)',
                detalle: '• Mi Ruta de Reparto (`/mi-ruta`) está enfocada 100% en la operación diaria del repartidor en calle (hoja de paradas, navegación GPS, cobros, fotos y sincronización offline).\n• La planificación de oficina y depósito —Organizador por Zona/Día/Horario, Salida de Materiales consolidada y Rutas Predeterminadas— ahora tiene su propio módulo separado en el menú lateral: **Organización Logística (`/logistica`)**.'
            }
        ],
        tips: [
            'Al confirmar una entrega con cobro, si la entrega ya quedó asentada y falla el cobro, el sistema te avisa sin duplicar la entrega.',
            'Si tenés más de 10 paradas activas, el sistema divide automáticamente el recorrido en Tramo 1 (paradas 1–10), Tramo 2 (11–20), etc., para abrirlos en Google Maps sin perder ningún destino.'
        ]
    },
    {
        id: 'organizador-materiales',
        titulo: 'Organizador (Zona/Día/Horario) y Salida de Materiales',
        ruta: '/logistica',
        rutasRelacionadas: [
            { label: '📦 Salida de Materiales', ruta: '/logistica?vista=materiales' },
            { label: '📋 Depósito Kanban', ruta: '/deposito-kanban' },
            { label: '🚚 Mi Ruta (Repartidor)', ruta: '/mi-ruta' }
        ],
        iconoKey: 'IconRecepcion',
        color: '#0d9488',
        esNuevo: true,
        resumen: 'Módulo dedicado en Organización Logística (`/logistica`): ordená entregas por zona, día y horario en lote y controlá la salida consolidada de kilos.',
        imagen: '/manual/organizador-salida-materiales.png',
        videoTutorial: {
            titulo: 'Organización logística y Salida de Materiales',
            imagen: '/manual/organizador-salida-materiales.png',
            escenas: [
                {
                    titulo: 'Agrupación inteligente por Zona, Día, Franja o Chofer',
                    subtitulo: 'Alterná las vistas superiores y filtrá entre Hoy, Mañana, Sin fecha o una macro-zona específica.',
                    narracion: 'En Organizador agrupás todos los pedidos activos por zona, día, franja horaria o chofer asignado, con botones rápidos para ver Hoy, Mañana o pedidos sin fecha.',
                    duracionSeg: 7,
                    focus: { x: 26, y: 36, scale: 1.42 },
                    badge: 'Paso 1 de 4'
                },
                {
                    titulo: 'Programación rápida individual y en lote',
                    subtitulo: 'Editá fila por fila o tildá varios pedidos para fijar día, franja, horario puntual, zona y chofer juntos.',
                    narracion: 'Podés ajustar un pedido en su misma fila o seleccionar varios pedidos juntos para asignarles día, franja horaria, horario puntual, zona, ruta y repartidor en lote.',
                    duracionSeg: 7,
                    focus: { x: 26, y: 70, scale: 1.42 },
                    badge: 'Paso 2 de 4'
                },
                {
                    titulo: 'Salida de Materiales consolidada y alertas de stock',
                    subtitulo: 'Visualizá kilos totales por producto, barra Armar vs En Camino y filtrá al instante con "⚠️ Solo alertas stock".',
                    narracion: 'La pestaña Salida de Materiales suma automáticamente los kilos totales por producto, compara lo pendiente por armar contra lo que ya está en camino y alerta si falta stock.',
                    duracionSeg: 8,
                    focus: { x: 74, y: 46, scale: 1.42 },
                    badge: 'Paso 3 de 4'
                },
                {
                    titulo: 'Checklist de carga, WhatsApp Depósito e Impresión A4',
                    subtitulo: 'Tildá cada producto como "Cargado", desplegá qué remitos lo llevan, copiá para WhatsApp o imprimí en A4.',
                    narracion: 'Marcá cada producto como cargado durante el armado del día, consultá el desglose cliente por cliente y copiá la lista lista para enviar por WhatsApp al depósito.',
                    duracionSeg: 7,
                    focus: { x: 74, y: 78, scale: 1.45 },
                    badge: 'Paso 4 de 4'
                }
            ]
        },
        contenido: [
            {
                subtitulo: 'Pantalla Simple en 2 Columnas: Armar Viajes (/logistica)',
                detalle: '• Guía rápida integrada: cada pantalla incluye el cuadro **"💡 ¿Cómo se usa?"** con pasos claros y una línea explicativa debajo de cada pestaña.\n• Pedidos viejos (> 14 días): se ocultan solos en un aviso amarillo arriba con botones para **verlos** o **marcarlos como entregados en 1 clic** (sin duplicar stock ni saldos ya descontados).\n• Izquierda ("1. Elegí los pedidos"): botones por zona, buscador por calle/barrio/cliente, botón **📍 Ubicar X faltantes** para buscar direcciones sin ubicación en lote, y tarjetas con dirección completa, estado y fecha del remito.\n• En celular vertical aparece el botón flotante **"🚚 Ver tu viaje (X paradas) ↓"** para bajar directo al viaje armado.\n• Acciones en cada tarjeta: **+ Sumar →** al viaje, **✅** marcar entregado rápido, **📲** mandar solo ese por WhatsApp, y **⚙️** para corregir dirección y ubicar en mapa o cambiar chofer, día, horario, zona y ruta fija.'
            },
            {
                subtitulo: 'Tu Viaje, Resumen de Carga/Cobro y Envío al Chofer',
                detalle: '• Derecha ("2. Tu Viaje"): saliendo desde **San Isidro 2135 (Ituzaingó)**, ordena solo por el camino más corto; al tocar ↑/↓ pasás a orden manual. Si supera 10 paradas se divide en **Mapa 1 (1–10)** y **Mapa 2 (11–N)**.\n• Resumen automático: muestra **bultos, kilos totales, km estimados, cuánto cobrar en ruta y cuántos ya están pagos**.\n• Tilde **"🚚 Pasar estas paradas a En Camino al guardar"**: actualiza todas las paradas juntas cuando sale la camioneta.\n• **📲 Mandar al Chofer**: guarda el WhatsApp del chofer en el equipo, permite **Mandar todo junto** (marcando **✅ Mapa X enviado** si hay varios tramos) o **Mandar uno por uno** con tildes de enviado.'
            },
            {
                subtitulo: 'Salida de Materiales Consolidada (Picking en Vivo)',
                detalle: '• Indicadores de cabecera: Kilos a Despachar, Pedidos & Bultos totales, Pendiente vs En Camino (con cantidad de frágiles) y Checklist Carga Hoy.\n• Consolidación por producto: muestra total de kilos/unidades sumando todos los remitos activos filtrados, discriminando "⏳ Armar" (Pendiente / En Prep.) frente a "🚚 En camino" con barra visual ámbar/verde.\n• Alertas de Stock: marca en rojo "🚨 Stock insuficiente" si la demanda supera el stock actual; el botón "⚠️ Solo alertas stock" filtra únicamente esos productos.\n• Desglose por remito: tocá "Ver X pedidos ▾" en cualquier producto para revisar exactamente qué clientes, zonas y horarios llevan esa mercadería.'
            },
            {
                subtitulo: 'Checklist Diario, WhatsApp Depósito e Impresión A4',
                detalle: '• Check de Carga: al marcar "Cargado", la fila se resalta en verde y queda guardada localmente durante la jornada (podés restablecer con "Reiniciar checks").\n• 📋 Copiar para Depósito: genera un mensaje ordenado con kilos, alertas y notas listo para pegar en WhatsApp (compatible incluso en celulares por HTTP).\n• 🖨️ Imprimir A4: abre la hoja de ruta consolidada lista para imprimir en depósito o cabina.'
            }
        ],
        tips: [
            'Usá el botón "📦 Materiales" dentro de una tarjeta del Organizador cuando quieras calcular la carga de una sola zona o de un solo chofer sin mezclar el resto.',
            'Si un producto marca "🚨 Stock insuficiente", revisá el botón "Ver X pedidos" para decidir qué entregas priorizar o qué lotes reponer primero.'
        ]
    },
    {
        id: 'rutas-predeterminadas',
        titulo: 'Rutas Predeterminadas y Google Maps',
        ruta: '/logistica?vista=rutas',
        rutasRelacionadas: [
            { label: '🗂️ Organización Logística', ruta: '/logistica' },
            { label: '🚚 Mi Ruta (Repartidor)', ruta: '/mi-ruta' }
        ],
        iconoKey: 'IconCamion',
        color: '#2563eb',
        esNuevo: true,
        resumen: 'Creá recorridos habituales por zona y horario con paradas fijas o links guardados de Google Maps, y cargalos con 1 clic en tramos automáticos.',
        imagen: '/manual/rutas-predeterminadas-maps.png',
        videoTutorial: {
            titulo: 'Cómo crear y abrir Rutas Predeterminadas en Google Maps',
            imagen: '/manual/rutas-predeterminadas-maps.png',
            escenas: [
                {
                    titulo: 'Plantillas de rutas por zona, localidades y chofer',
                    subtitulo: 'Configurá recorridos recurrentes (ej. Ruta Oeste Mañana) con macro-zona, localidades, día y chofer habitual.',
                    narracion: 'Cada ruta predeterminada guarda la zona, las localidades incluidas, el día habitual, la franja horaria y el repartidor por defecto.',
                    duracionSeg: 7,
                    focus: { x: 26, y: 31, scale: 1.45 },
                    badge: 'Paso 1 de 4'
                },
                {
                    titulo: 'Paradas fijas ordenables y enlace propio de Maps',
                    subtitulo: 'Sumá clientes fijos o direcciones manuales (se geocodifican solas) y ordenalas con flechas antes de guardar.',
                    narracion: 'Podés agregar clientes habituales o direcciones manuales como paradas fijas que se geocodifican solas, e incluso pegar un link propio de Google Maps.',
                    duracionSeg: 7,
                    focus: { x: 26, y: 58, scale: 1.42 },
                    badge: 'Paso 2 de 4'
                },
                {
                    titulo: 'Carga directa a Google Maps en tramos automáticos',
                    subtitulo: 'Desde Depósito Mix Point (Ituzaingó), si hay más de 10 destinos se generan Tramo 1 (1–10), Tramo 2 (11–20), etc.',
                    narracion: 'Con un clic abrís el recorrido completo en Google Maps saliendo desde el depósito; si supera diez destinos, se divide solo en Tramo 1 y Tramo 2.',
                    duracionSeg: 8,
                    focus: { x: 74, y: 64, scale: 1.42 },
                    badge: 'Paso 3 de 4'
                },
                {
                    titulo: 'Modo Fijas + Pedidos y Aplicar a la zona',
                    subtitulo: 'Alterná "Fijas + Pedidos" o "Solo Fijas", o tocá "⚡ Aplicar a pedidos de la zona" para asignar todo hoy.',
                    narracion: 'Alterná entre paradas fijas solas o combinadas con los pedidos del día, y usá Aplicar a pedidos de la zona para programar y asignar chofer al instante.',
                    duracionSeg: 7,
                    focus: { x: 26, y: 81, scale: 1.45 },
                    badge: 'Paso 4 de 4'
                }
            ]
        },
        contenido: [
            {
                subtitulo: 'Creación y Edición de Plantillas de Ruta',
                detalle: '• Botón "+ Nueva Ruta Predeterminada": definí nombre (ej. "Ruta Oeste - Mañana"), macro-zona, localidades separadas por coma (ej. Ituzaingó, Castelar, Morón, Ramos Mejía), día de la semana, franja horaria, repartidor habitual y notas.\n• Rutas base incluidas: el sistema trae 3 rutas precargadas editables para que puedas adaptarlas o sumar nuevas según los días de reparto.'
            },
            {
                subtitulo: 'Paradas Fijas y Enlace Guardado de Google Maps',
                detalle: '• Agregá paradas desde Clientes: buscá un cliente por nombre o localidad para sumarlo como parada fija con su horario habitual.\n• Direcciones manuales: también podés escribir cualquier dirección manualmente; al guardar, el motor Argentina v2 la geocodifica automáticamente (📍).\n• Enlace de Google Maps / My Maps: si ya tenés un mapa armado en Google My Maps, pegá el link para tener el botón verde "🗺️ Abrir link Google Maps guardado" siempre a mano.'
            },
            {
                subtitulo: 'Carga a Google Maps y División Automática en Tramos',
                detalle: '• Selector "Fijas + Pedidos" vs "Solo Fijas": elegí si querés mandar solo las paradas fijas de la plantilla o combinarlas con todos los pedidos activos que coincidan con esa zona/localidades.\n• Límite de Google Maps resuelto: Google Maps admite hasta 10 paradas por URL. Cuando tu ruta tiene más de 10 paradas, el sistema ordena desde Depósito Mix Point (Ituzaingó) y crea botones azules automáticos "🧭 Tramo 1 (1–10)", "🧭 Tramo 2 (11–20)", etc., enlazando la última parada de un tramo con el inicio del siguiente.'
            },
            {
                subtitulo: 'Aplicar a Pedidos del Día y Control de Materiales',
                detalle: '• ⚡ Aplicar a pedidos de la zona: asigna en un solo clic a todos los pedidos activos coincidentes la ruta predeterminada, su zona, franja horaria, repartidor habitual y fecha de hoy (si no tenían día cargado).\n• 📦 Ver materiales: salta directamente a Salida de Materiales filtrando únicamente los pedidos de esa ruta.'
            }
        ],
        tips: [
            'Cargá todas las localidades clave separadas por coma (ej. Haedo, El Palomar, Caseros) para que el cruce automático detecte los pedidos aunque el cliente no tenga la macro-zona elegida.',
            'Usá los botones de flecha (↑ / ↓) en el editor de ruta para fijar el orden exacto de tus paradas fijas antes de guardar.'
        ]
    },
    {
        id: 'jarvis-ia',
        titulo: 'Asistente IA J.A.R.V.I.S. 2.0 (Chat y Voz)',
        ruta: '/',
        iconoKey: 'IconBot',
        color: '#f59e0b',
        esNuevo: true,
        resumen: 'Asistente inteligente inmerso en todo el ERP con memoria de conversación, acciones operativas y Modo Voz manos libres.',
        imagen: '/manual/jarvis-ia.png',
        videoTutorial: {
            titulo: 'Cómo conversar y operar con J.A.R.V.I.S. 2.0',
            imagen: '/manual/jarvis-ia.png',
            escenas: [
                {
                    titulo: 'Acceso flotante desde cualquier pantalla',
                    subtitulo: 'Abrí el ícono de J.A.R.V.I.S. en la esquina inferior para consultar o charlar de forma fluida.',
                    narracion: 'Podés abrir a Jarvis desde cualquier módulo del sistema para preguntar datos en tiempo real o conversar de forma natural.',
                    duracionSeg: 6,
                    focus: { x: 52, y: 28, scale: 1.35 },
                    badge: 'Paso 1 de 4'
                },
                {
                    titulo: 'Consultas en vivo de Ventas y Stock',
                    subtitulo: 'Preguntá facturación del día/mes, productos más vendidos o mercadería crítica por vencer (FEFO).',
                    narracion: 'Consultá al instante cómo van las ventas de hoy o qué productos están debajo del stock mínimo o próximos a vencer.',
                    duracionSeg: 6,
                    focus: { x: 48, y: 50, scale: 1.4 },
                    badge: 'Paso 2 de 4'
                },
                {
                    titulo: 'Finanzas, Deudas y Simulación de Mixes',
                    subtitulo: 'Revisá saldos en Cuenta Corriente, transferencias o simulá cuántos kilos necesitás para armar una receta.',
                    narracion: 'Jarvis revisa saldos de clientes, movimientos financieros e incluso simula ingredientes para fabricar un mix antes de producir.',
                    duracionSeg: 6,
                    focus: { x: 52, y: 67, scale: 1.4 },
                    badge: 'Paso 3 de 4'
                },
                {
                    titulo: 'Modo Voz Manos Libres y Memoria',
                    subtitulo: 'Tocá el micrófono para hablar sin escribir: Jarvis responde con voz y mantiene el contexto de la charla.',
                    narracion: 'Activá el Modo Voz manos libres para hablar mientras manejás o armás pedidos en depósito; Jarvis recuerda el hilo de tu conversación.',
                    duracionSeg: 7,
                    focus: { x: 78, y: 74, scale: 1.45 },
                    badge: 'Paso 4 de 4'
                }
            ]
        },
        contenido: [
            {
                subtitulo: 'Qué podés preguntarle y pedirle a J.A.R.V.I.S. 2.0',
                detalle: '• Ventas y Operaciones: resumen de remitos, facturación diaria/mensual, estado de depósito y pedidos en ruta.\n• Stock y FEFO: existencias actuales, alertas de reposición mínima y lotes cercanos a vencer.\n• Finanzas y Cuentas Corrientes: movimientos de caja/cuenta, deudores principales y cobros recientes.\n• Simulación de Producción: consultá "simulá 100 kg de Mix Europeo" y verifica al instante si alcanza cada ingrediente.\n• Acciones Operativas Seguras: creá alertas, consultá fichas de clientes o dispará tareas habilitadas por tu rol.'
            },
            {
                subtitulo: 'Conversación Fluida y Modo Voz Manos Libres',
                detalle: '• Memoria de Sesión: podés hacer preguntas encadenadas (ej: "¿Cuánto debe Juan?" → "Pasame su teléfono") sin repetir contexto.\n• Modo Voz: tocá el botón de micrófono en el widget para dictar tu consulta y escuchar la respuesta hablada de Jarvis.'
            },
            {
                subtitulo: 'Configuración Opcional de IA Generativa (Gemini)',
                detalle: 'Desde el ícono de configuración dentro de Jarvis (solo administradores), podés cargar una API Key de Gemini para potenciar respuestas abiertas sobre los datos reales del ERP.'
            }
        ],
        tips: [
            'Probá preguntas concretas como "¿Qué tenemos para entregar hoy?" o "¿Cuál es la deuda de clientes este mes?".',
            'En celulares, el Modo Voz es ideal para repartidores antes de arrancar la jornada.'
        ]
    },
    {
        id: 'mercadopago',
        titulo: 'Pagos Mercado Pago y Conciliación Bancaria',
        ruta: '/pagos-mp',
        rutasRelacionadas: [
            { label: 'Conciliación Bancaria', ruta: '/conciliacion' }
        ],
        iconoKey: 'IconBanco',
        color: '#009EE3',
        esNuevo: true,
        resumen: 'Entradas vs Salidas de Mercado Pago en vivo, sincronización cada 3 minutos, QR/Link en remitos y conciliación en 1 clic.',
        imagen: '/manual/mercadopago-conciliacion.png',
        videoTutorial: {
            titulo: 'Control de Entradas, Salidas y Conciliación',
            imagen: '/manual/mercadopago-conciliacion.png',
            escenas: [
                {
                    titulo: 'Sincronización automática cada 3 minutos y Webhook',
                    subtitulo: 'El sistema consulta Mercado Pago periódicamente y recibe webhooks instantáneos ante cada pago.',
                    narracion: 'Mix Point sincroniza tus movimientos de Mercado Pago cada tres minutos y mediante webhooks instantáneos.',
                    duracionSeg: 6,
                    focus: { x: 85, y: 16, scale: 1.5 },
                    badge: 'Paso 1 de 4'
                },
                {
                    titulo: 'Clasificación clara: Entradas vs Salidas',
                    subtitulo: 'Separación precisa entre cobros recibidos (Entradas en verde) y transferencias/pagos enviados (Salidas en rojo).',
                    narracion: 'Visualizá claramente qué dinero entró como cobro de clientes y qué dinero salió en egresos o pagos a proveedores.',
                    duracionSeg: 7,
                    focus: { x: 50, y: 36, scale: 1.35 },
                    badge: 'Paso 2 de 4'
                },
                {
                    titulo: 'Verificador en vivo, Link y QR en Remitos',
                    subtitulo: 'Generá Link o QR desde Remitos y el repartidor puede verificar el pago en tiempo real (solo lectura).',
                    narracion: 'Cada remito puede generar su Link o código QR de cobro, y el repartidor consulta en vivo si la transferencia ya impactó sin ver saldos sensibles.',
                    duracionSeg: 7,
                    focus: { x: 26, y: 73, scale: 1.38 },
                    badge: 'Paso 3 de 4'
                },
                {
                    titulo: 'Conciliación bancaria en 1 clic',
                    subtitulo: 'En Conciliación Bancaria filtrá por Entradas o Salidas y conciliá movimientos contra remitos o clientes.',
                    narracion: 'En Conciliación Bancaria el sistema sugiere coincidencias por monto y remitente para imputar el pago en Cuenta Corriente con un solo clic.',
                    duracionSeg: 7,
                    focus: { x: 74, y: 73, scale: 1.38 },
                    badge: 'Paso 4 de 4'
                }
            ]
        },
        contenido: [
            {
                subtitulo: 'Pagos Mercado Pago en Vivo (/pagos-mp)',
                detalle: '• Entradas vs Salidas: indicador visual y filtro explícito entre cobros acreditados (Entradas) y transferencias emitidas o débitos (Salidas).\n• Vista Solo Lectura para Repartidores: desde el celular o el botón "💳 Ver Pago MP" de Mi Ruta, el chofer confirma si el cliente transfirió antes de descargar.'
            },
            {
                subtitulo: 'Link de Pago, QR y Webhook Automático',
                detalle: 'Desde Remitos podés emitir un Link/QR de Mercado Pago vinculado al comprobante. Cuando el cliente paga, el webhook marca automáticamente el pago como validado y concilia el saldo.'
            },
            {
                subtitulo: 'Conciliación Bancaria (/conciliacion)',
                detalle: '• Cruce inteligente de extractos y movimientos de alias/CBU o Mercado Pago contra deudas pendientes.\n• Al aprobar una coincidencia, genera el cobro en la Cuenta Corriente del cliente y marca el remito como pagado.'
            }
        ],
        tips: [
            'Antes de entregar mercadería con transferencia en puerta, tocá "💳 Ver Pago MP" en la tarjeta del pedido para confirmar la entrada en el momento.',
            'Usá el filtro de "Solo Entradas" al conciliar cobranzas de clientes.'
        ]
    },
    {
        id: 'pwa-notificaciones',
        titulo: 'App Móvil (PWA), Push y Actualizaciones',
        ruta: '/manual',
        iconoKey: 'IconCampana',
        color: '#2563eb',
        esNuevo: true,
        resumen: 'Instalación en celular, notificaciones nativas en segundo plano (Web Push) y aviso de nueva versión en 1 toque.',
        imagen: '/manual/pwa-notificaciones.png',
        videoTutorial: {
            titulo: 'Instalación móvil y notificaciones Push',
            imagen: '/manual/pwa-notificaciones.png',
            escenas: [
                {
                    titulo: 'Instalación en el celular (PWA)',
                    subtitulo: 'Agregá Mix Point a la pantalla de inicio desde Chrome en Android o Compartir → Agregar a inicio en iPhone.',
                    narracion: 'Podés instalar Mix Point en el teléfono como aplicación nativa desde Chrome en Android o Safari en iPhone.',
                    duracionSeg: 6,
                    focus: { x: 75, y: 56, scale: 1.45 },
                    badge: 'Paso 1 de 4'
                },
                {
                    titulo: 'Activar Notificaciones Push desde la campanita',
                    subtitulo: 'Abrí 🔔 arriba a la derecha y tocá "Activar notificaciones" (incluye botón de alerta de prueba).',
                    narracion: 'Tocá la campanita en la barra superior y activá las notificaciones push para recibir avisos aunque tengas el teléfono bloqueado.',
                    duracionSeg: 6,
                    focus: { x: 50, y: 52, scale: 1.45 },
                    badge: 'Paso 2 de 4'
                },
                {
                    titulo: 'Alertas en tiempo real según tu rol',
                    subtitulo: 'Recibís avisos de nuevos pedidos, pagos acreditados de Mercado Pago, rutas asignadas y alertas de stock.',
                    narracion: 'Los avisos llegan al celular ante nuevos pedidos, pagos acreditados, asignación de ruta de reparto y alertas de stock.',
                    duracionSeg: 6,
                    focus: { x: 50, y: 70, scale: 1.45 },
                    badge: 'Paso 3 de 4'
                },
                {
                    titulo: 'Actualización automática de versión',
                    subtitulo: 'Cuando se publica una mejora, aparece el banner superior "Hay una versión nueva disponible · Actualizar".',
                    narracion: 'Cuando subimos una actualización, un banner amarillo te avisa en pantalla; con tocar Actualizar limpiás la caché vieja al instante.',
                    duracionSeg: 7,
                    focus: { x: 50, y: 30, scale: 1.45 },
                    badge: 'Paso 4 de 4'
                }
            ]
        },
        contenido: [
            {
                subtitulo: 'Cómo activar las Notificaciones Push en el celular',
                detalle: '1. En iPhone (iOS), primero abrí la web en Safari → botón Compartir → "Agregar a pantalla de inicio" e iniciá desde ese ícono.\n2. En Android o escritorio, abrí la app e ingresá con tu usuario.\n3. Tocá el ícono de la campanita (🔔) arriba a la derecha y presioná "Activar notificaciones en este dispositivo".\n4. Podés enviar una notificación de prueba al instante desde el mismo menú.'
            },
            {
                subtitulo: 'Banner de Actualización PWA ("Actualizar")',
                detalle: 'Para evitar que repartidores o depósito queden trabajando con una versión vieja en caché, la app verifica periódicamente el archivo de versión y muestra el banner amarillo "Hay una versión nueva disponible · Actualizar" para recargar al instante.'
            }
        ],
        tips: [
            'Si cambiaste de teléfono o reinstalaste la app, volvé a tocar "Activar notificaciones" en la campanita para registrar el dispositivo nuevo.'
        ]
    },
    {
        id: 'remitos',
        titulo: 'Remitos Comerciales',
        ruta: '/remitos',
        rutasRelacionadas: [
            { label: '🗂️ Organización Logística', ruta: '/logistica' }
        ],
        iconoKey: 'IconRemito',
        color: '#10b981',
        esNuevo: true,
        resumen: 'Emisión mayorista con escalas automáticas (1/5/10/25/30 kg), programación de zona/día/horario, Link/QR de Mercado Pago, A4, etiquetas y WhatsApp.',
        imagen: '/manual/remitos-deposito.png',
        videoTutorial: {
            titulo: 'Emisión y circuito completo de un Remito',
            imagen: '/manual/remitos-deposito.png',
            escenas: [
                {
                    titulo: '1. Cargar cliente y escalas de precios',
                    subtitulo: 'Elegí el cliente y sumá kilos: se aplica automáticamente la escala mayorista (1, 5, 10, 25 o 30 kg).',
                    narracion: 'Al crear un nuevo remito, el sistema completa la dirección, saldo y aplica las tarifas por volumen según los kilos pedidos.',
                    duracionSeg: 7,
                    focus: { x: 14, y: 60, scale: 1.42 },
                    badge: 'Paso 1 de 4'
                },
                {
                    titulo: '2. Programación y envío en vivo al Depósito Kanban',
                    subtitulo: 'Indicá opcionalmente día, franja, horario o zona; al guardar aparece al instante en Depósito y Organizador.',
                    narracion: 'Podés definir día, franja horaria y zona al emitir o editar; apenas confirmás el remito, viaja en tiempo real al tablero del depósito.',
                    duracionSeg: 6,
                    focus: { x: 38, y: 60, scale: 1.42 },
                    badge: 'Paso 2 de 4'
                },
                {
                    titulo: '3. Impresión A4, Etiquetas y QR Mercado Pago',
                    subtitulo: 'Generá el PDF membretado, rótulos de bultos y enlace o QR de cobro auto-conciliable.',
                    narracion: 'Podés imprimir el remito A4, emitir etiquetas autoadhesivas por cada bulto o enviar el Link de pago de Mercado Pago.',
                    duracionSeg: 7,
                    focus: { x: 62, y: 60, scale: 1.42 },
                    badge: 'Paso 3 de 4'
                },
                {
                    titulo: '4. Despacho, Entrega con Foto y Tracking',
                    subtitulo: 'Asigná chofer, compartí seguimiento público y registrá comprobante fotográfico al entregar.',
                    narracion: 'Al despachar, el chofer registra firma o foto de entrega y se actualiza el estado comercial automáticamente.',
                    duracionSeg: 6,
                    focus: { x: 86, y: 60, scale: 1.42 },
                    badge: 'Paso 4 de 4'
                }
            ]
        },
        contenido: [
            {
                subtitulo: 'Paso a Paso: Emisión de Remito',
                detalle: '1. Clic en "+ Nuevo Remito".\n2. Seleccioná el Cliente: autocompleta CUIT, dirección, teléfono y saldo actual de cuenta corriente.\n3. Añadí Productos: buscá por nombre o código; las escalas de 1, 5, 10, 25 y 30 kg ajustan el precio unitario por volumen.\n4. Indicá bultos, observaciones o marca de carga frágil.\n5. Al guardar, entra al tablero de Depósito en tiempo real y dispara geocodificación automática de entrega.'
            },
            {
                subtitulo: 'Programación Logística al Emitir o Editar',
                detalle: '• Tanto en "+ Nuevo Remito" como en "Editar Remito" disponés de 4 campos opcionales: 📅 Día de entrega, ⏰ Franja horaria (Mañana / Mediodía / Tarde / Todo el día), 🕐 Horario puntual (ej. 10:00 a 12:00) y 📍 Zona logística (o Automática según dirección).\n• Completarlos ordena el pedido al instante en el Organizador de **Organización Logística (`/logistica`)** y muestra las etiquetas de prioridad en el Depósito Kanban.'
            },
            {
                subtitulo: 'Repetir Pedido, Selectores Inteligentes, Filtro por Macro-Zona y Preferencia de Vista',
                detalle: '• Selectores rápidos de Cliente y Producto: buscá sin importar acentos (ej. "mani", "arandanos", "caju"), por CUIT/código, localidad o teléfono, y navegá con ↑/↓, Enter y Esc (sin cerrar el modal).\n• 🔁 Repetir pedido: en cualquier remito (tarjetas, tabla, móvil o detalle) podés clonar cliente, dirección, zona, franja horaria y productos en un nuevo remito con fecha de hoy y precios actualizados automáticamente a la lista vigente.\n• Filtro por Macro-Zona y Limpiar Filtros: filtrá el listado al instante por Zona Oeste, CABA, Zona Sur, Zona Norte o Interior, y limpiá búsqueda/filtros con un clic.\n• Vista persistente: el sistema recuerda si preferís trabajar con Tarjetas Grandes o Tabla Clásica.'
            },
            {
                subtitulo: 'Cobro con Mercado Pago, A4 2×2 B&N, Offline y WhatsApp',
                detalle: '• Link / QR Mercado Pago: genera enlace de pago vinculado al remito para conciliación automática.\n• Impresión A4 y Etiquetas 2×2 B&N: comprobante con QR de seguimiento y plancha de 4 etiquetas por hoja A4 en blanco y negro listas para imprimir 100% en local (sin internet).\n• Modo Offline-First: los cambios de estado y pedidos se guardan localmente en el dispositivo y se sincronizan automáticamente al recuperar conexión.\n• Comprobante con Foto: adjuntá foto y nombre de quien recibió desde Remitos o Mi Ruta.'
            },
            {
                subtitulo: 'Anulación Auditada',
                detalle: 'Disponible según permisos/administración: al anular, el stock se reincorpora al inventario y el movimiento queda grabado en la Auditoría Inmutable.'
            }
        ],
        tips: [
            'Usá "🔁 Repetir" en clientes habituales para cargar pedidos semanales o quincenales en segundos con precios al día.',
            'Revisá el saldo en cuenta corriente mostrado al elegir cliente antes de confirmar remitos a crédito.',
            'Si ya acordaste horario o día con el cliente al tomar el pedido, cargalo directo en el remito para evitar replanificaciones en depósito.'
        ]
    },
    {
        id: 'deposito',
        titulo: 'Preparación & Despacho (Depósito Kanban)',
        ruta: '/deposito-kanban',
        rutasRelacionadas: [
            { label: '📦 Salida de Materiales', ruta: '/logistica?vista=materiales' },
            { label: '🚚 Mi Ruta (Repartidor)', ruta: '/mi-ruta' }
        ],
        iconoKey: 'IconRecepcion',
        color: '#f59e0b',
        esNuevo: true,
        resumen: 'Tablero Kanban sincronizado en vivo con etiquetas de zona/horario, acceso directo a Salida de Materiales, vista Mapa y picking FEFO.',
        imagen: '/manual/remitos-deposito.png',
        videoTutorial: {
            titulo: 'Organización del armado y despacho en Depósito',
            imagen: '/manual/remitos-deposito.png',
            escenas: [
                {
                    titulo: 'Columnas sincronizadas por Socket.IO',
                    subtitulo: 'Cada nuevo remito entra en Pendiente y pasa por En Preparación, Esperando Pago y En Camino.',
                    narracion: 'El tablero Kanban se actualiza al instante por WebSockets cada vez que ventas crea un pedido o un operario lo mueve de columna.',
                    duracionSeg: 7,
                    focus: { x: 38, y: 60, scale: 1.42 },
                    badge: 'Paso 1 de 3'
                },
                {
                    titulo: 'Etiquetas de Zona/Horario, Bultos y Salida de Materiales',
                    subtitulo: 'Cada tarjeta muestra zona, día y franja; usá "📦 Salida de Materiales" arriba para ver todos los kilos consolidados.',
                    narracion: 'En cada tarjeta ves la zona, el día y el horario de entrega, y desde el botón superior Salida de Materiales consultás la planilla consolidada de kilos.',
                    duracionSeg: 6,
                    focus: { x: 62, y: 60, scale: 1.42 },
                    badge: 'Paso 2 de 3'
                },
                {
                    titulo: 'Vista Mapa integrada y acceso a Mi Ruta',
                    subtitulo: 'Alterná entre columnas Kanban y Mapa Interactivo de Pedidos o saltá directo a Mi Ruta.',
                    narracion: 'Cambiá a Vista Mapa sin salir de Depósito para asignar choferes por zona antes de cargar las camionetas.',
                    duracionSeg: 6,
                    focus: { x: 86, y: 60, scale: 1.42 },
                    badge: 'Paso 3 de 3'
                }
            ]
        },
        contenido: [
            {
                subtitulo: 'Flujo en Vivo y Terminales Táctiles',
                detalle: '1. Pendiente: pedidos recién ingresados listos para tomar.\n2. En Preparación: fraccionamiento, pesaje y embalaje.\n3. Esperando Pago: pedidos armados pendientes de transferencia o validación MP.\n4. En Camino / Despacho: entregados al repartidor.\nEn celulares se muestran pestañas rápidas por columna para operar cómodo en el galpón.'
            },
            {
                subtitulo: 'Acceso a Salida de Materiales, Filtros y Totales de Bultos',
                detalle: '• Filtros rápidos en el tablero: filtrá por Macro-Zona, Franja Horaria, búsqueda sin acentos o "👤 Solo los míos" para enfocarte en tus pedidos.\n• Contador de bultos por columna: cada columna muestra la cantidad total de bultos junto al número de pedidos.\n• Botón "📦 Salida de Materiales": ubicado en la cabecera de Depósito Kanban, abre directamente la planilla consolidada de kilos a fraccionar y cargar en `/logistica?vista=materiales`.\n• Píldoras en tarjeta: cada tarjeta Kanban muestra ahora 📍 Zona, 📅 Día programado y ⏰ Franja o Horario puntual para que el equipo de galpón arme primero las entregas más urgentes.'
            },
            {
                subtitulo: 'Vista Mapa Logístico Integrada',
                detalle: 'El botón de cambio a Mapa abre ActiveOrdersMap directo dentro de Depósito para visualizar bultos, asignar choferes por localidad y revisar rutas.'
            }
        ],
        tips: [
            'Revisá "📦 Salida de Materiales" al comenzar el turno para pesar de una sola vez todo el total por producto de la mañana.',
            'Etiquetá cada bulto antes de pasarlo a zona de carga para evitar confusiones cuando un mismo chofer lleva 10 o más entregas.'
        ]
    },
    {
        id: 'pedidos-web',
        titulo: 'Pedidos Web (E-Commerce & B2B)',
        ruta: '/pedidos-web',
        iconoKey: 'IconCarrito',
        color: '#3b82f6',
        resumen: 'Recepción de pedidos online con vista adaptable a celular y conversión exacta a remito oficial.',
        imagen: '/manual/productos-retencion.png',
        contenido: [
            {
                subtitulo: 'Bandeja de Solicitudes Online y Tarjetas Móviles',
                detalle: 'Recibe las órdenes generadas por los clientes desde la tienda web mayorista. Incluye tarjetas diseñadas específicamente para celulares para revisar cliente, artículos, observaciones y monto total sin perder legibilidad.'
            },
            {
                subtitulo: 'Conversión a Remito con Emparejamiento Exacto',
                detalle: 'Al presionar "Convertir a Remito", el sistema vincula exactamente al cliente y producto sin cruces por nombres homónimos ni colisiones por teléfono, validando stock disponible y creando el remito oficial al instante.'
            }
        ],
        tips: [
            'Revisá el campo de observaciones para respetar ventanas horarias de entrega o indicaciones de flete solicitadas en la web.'
        ]
    },
    {
        id: 'retencion',
        titulo: 'Retención, Cupones y Carrusel de Ofertas',
        ruta: '/retencion',
        rutasRelacionadas: [
            { label: 'Carrusel de Ofertas Web', ruta: '/carrusel-ofertas' }
        ],
        iconoKey: 'IconMix',
        color: '#ec4899',
        esNuevo: true,
        resumen: 'Recuperación de carritos abandonados, reposición automática cada 25–30 días con o sin cupón y ofertas destacadas web.',
        imagen: '/manual/productos-retencion.png',
        videoTutorial: {
            titulo: 'Recuperación de ventas y cupones automáticos',
            imagen: '/manual/productos-retencion.png',
            escenas: [
                {
                    titulo: 'Carritos abandonados y reposición 25–30 días',
                    subtitulo: 'Detectá carritos sin finalizar y clientes que llevan 25 a 30 días sin recomprar.',
                    narracion: 'El módulo de Retención escanea automáticamente carritos web abandonados y clientes que cumplen entre veinticinco y treinta días sin comprar.',
                    duracionSeg: 7,
                    focus: { x: 50, y: 56, scale: 1.42 },
                    badge: 'Paso 1 de 3'
                },
                {
                    titulo: 'Envío de aviso CON o SIN cupón de descuento',
                    subtitulo: 'Elegí porcentaje y días de vigencia del cupón o enviá recordatorio amigable por WhatsApp en 1 clic.',
                    narracion: 'Podés contactar al cliente con un mensaje amigable o adjuntarle un cupón de descuento configurable con fecha de vencimiento.',
                    duracionSeg: 7,
                    focus: { x: 50, y: 66, scale: 1.42 },
                    badge: 'Paso 2 de 3'
                },
                {
                    titulo: 'Carrusel de Ofertas Web (/carrusel-ofertas)',
                    subtitulo: 'Seleccioná qué productos aparecen destacados con descuento en la portada comercial.',
                    narracion: 'Desde Carrusel de Ofertas administrás los productos destacados que se muestran primero en la tienda online.',
                    duracionSeg: 6,
                    focus: { x: 81, y: 56, scale: 1.42 },
                    badge: 'Paso 3 de 3'
                }
            ]
        },
        contenido: [
            {
                subtitulo: 'Carritos Abandonados y Ciclo de Reposición (25–30 días)',
                detalle: '• Escaneo Manual y Crons Automáticos: identifica pedidos web inconclusos y clientes habituales que pasaron 25 días sin nuevo remito.\n• Cupones Configurables: elegí si enviar recordatorio sin descuento o generar un cupón personalizado (ej. 10% por 7 días) con trazabilidad de uso.'
            },
            {
                subtitulo: 'Carrusel de Ofertas (/carrusel-ofertas)',
                detalle: 'Activá o editá los artículos destacados en la portada web directamente desde Productos ("Destacado en carrusel") o desde el módulo dedicado, sin límite de 50 artículos ni demoras por caché.'
            }
        ],
        tips: [
            'Usá el envío "Sin Cupón" como primer recordatorio amigable y reservá los cupones de descuento para clientes inactivos.'
        ]
    },
    {
        id: 'catalogo-flyers',
        titulo: 'Catálogo Interactivo y Creador de Flyers',
        ruta: '/catalogo-flyers',
        iconoKey: 'IconFlyer',
        color: '#db2777',
        resumen: 'Catálogo digital imprimible con fotos por producto, precios por escala y diseñador de flyers para WhatsApp e Instagram.',
        contenido: [
            {
                subtitulo: 'Revista / Catálogo Digital Imprimible',
                detalle: '• Visualización en alta definición con estética Mix Point.\n• Barra de herramientas integrada en la vista previa para imprimir o guardar como PDF listo para enviar por WhatsApp.\n• Grilla limpia con fotos ilustrativas y precios por escala actualizados desde el maestro de productos.'
            },
            {
                subtitulo: 'Creador de Flyers Promocionales',
                detalle: 'Seleccioná productos destacados, personalizá título, subtítulo y oferta y descargá la pieza publicitaria en PNG o PDF para estados de WhatsApp y redes sociales.'
            }
        ],
        tips: [
            'Filtrá por categoría antes de imprimir si querés armar un catálogo exclusivo de Frutos Secos o Especias.'
        ]
    },
    {
        id: 'recepciones',
        titulo: 'Recepción de Mercadería y Lotes FEFO',
        ruta: '/recepciones',
        iconoKey: 'IconRecepcion',
        color: '#06b6d4',
        resumen: 'Ingreso de materia prima a granel, costos por kilo, control de calidad y trazabilidad por lote FEFO.',
        contenido: [
            {
                subtitulo: 'Circuito de Ingreso de Materia Prima',
                detalle: '1. Seleccioná el proveedor y el número de factura/remito recibido.\n2. Cargá los kilogramos ingresados y el costo unitario ($/kg).\n3. Registrá fecha de elaboración y vencimiento: el sistema genera un código de lote único (`LOTE-YYYYMM-XXXX`).\n4. Completá el control de calidad (estado de bolsa, humedad e inocuidad).'
            },
            {
                subtitulo: 'Impacto en Inventario y Costos',
                detalle: 'Al confirmar la recepción, los kilos ingresan al stock disponible, se actualizan los lotes FEFO y el último costo queda disponible para calcular márgenes de rentabilidad y sugerencias de compra.'
            }
        ],
        tips: [
            'Cargá siempre la fecha real de vencimiento en cada partida para que el sistema priorice la salida del lote más antiguo.'
        ]
    },
    {
        id: 'produccion',
        titulo: 'Armado de Mixes (Producción)',
        ruta: '/produccion',
        iconoKey: 'IconMix',
        color: '#8b5cf6',
        resumen: 'Elaboración de mixes propios según recetas BOM, simulación previa y descuento automático de lotes FEFO.',
        contenido: [
            {
                subtitulo: 'Recetas (BOM) y Simulación Previa',
                detalle: '• Seleccioná la receta a producir (Mix Europeo, Mix Energético, Mix Tropical, etc.) e indicá los kilos objetivo.\n• Antes de fabricar, el sistema verifica proporciones exactas de cada ingrediente (`receta_ingredientes`) y valida stock suficiente en depósito (también consultable desde J.A.R.V.I.S.).'
            },
            {
                subtitulo: 'Descuento Automático FEFO e Ingreso Terminado',
                detalle: 'Al confirmar la orden de producción, descuenta automáticamente las materias primas de los lotes más próximos a vencer e ingresa el nuevo lote del mix terminado.'
            }
        ],
        tips: [
            'Simulá lotes grandes desde J.A.R.V.I.S. ("simulá 150 kg de Mix Energético") antes de programar compras de materia prima.'
        ]
    },
    {
        id: 'productos',
        titulo: 'Productos, Stock y Sugeridor de Compras',
        ruta: '/productos',
        iconoKey: 'IconProducto',
        color: '#14b8a6',
        esNuevo: true,
        resumen: 'Maestro de artículos con 5 escalas mayoristas, ajuste masivo de precios por % y Sugeridor Inteligente de Compras.',
        imagen: '/manual/productos-retencion.png',
        videoTutorial: {
            titulo: 'Gestión de precios y reposición inteligente',
            imagen: '/manual/productos-retencion.png',
            escenas: [
                {
                    titulo: 'Escalas automáticas de 1 a 30 kg',
                    subtitulo: 'Calculá con 1 clic las escalas -5% (5kg), -10% (10kg), -15% (25kg) y -18% (30kg) redondeadas.',
                    narracion: 'Cada artículo maneja cinco escalas de precios mayoristas que se recalculan con un solo clic sobre el precio base por kilo.',
                    duracionSeg: 7,
                    focus: { x: 19, y: 42, scale: 1.4 },
                    badge: 'Paso 1 de 3'
                },
                {
                    titulo: 'Ajuste Masivo de Precios (%)',
                    subtitulo: 'Subí o ajustá listas completas o por categoría con vista previa antes de aplicar.',
                    narracion: 'Con el botón Ajuste Masivo aplicás porcentajes a toda una categoría o al catálogo completo sin editar producto por producto.',
                    duracionSeg: 6,
                    focus: { x: 19, y: 74, scale: 1.45 },
                    badge: 'Paso 2 de 3'
                },
                {
                    titulo: 'Sugeridor Inteligente de Compras',
                    subtitulo: 'Analiza rotación reciente y stock mínimo para indicar qué mercadería reponer hoy.',
                    narracion: 'El Sugeridor Inteligente cruza stock actual, mínimo configurado y ritmo de ventas para proponerte exactamente cuántos kilos comprar.',
                    duracionSeg: 7,
                    focus: { x: 19, y: 58, scale: 1.4 },
                    badge: 'Paso 3 de 3'
                }
            ]
        },
        contenido: [
            {
                subtitulo: 'Escalas Mayoristas y Carrusel Web',
                detalle: '• 5 niveles configurables: 1 kg, 5 kg, 10 kg, 25 kg (bolsa cerrada) y 30 kg.\n• Botón de cálculo rápido en la ficha del artículo que sugiere escalas redondeadas a múltiplos de $10.\n• Casilla "Destacado en carrusel" para publicar ofertas directo en la tienda web.'
            },
            {
                subtitulo: 'Sugeridor de Compras y Ajuste Masivo %',
                detalle: '• 🛒 Sugeridor de Compras: detecta quiebres próximos según demanda reciente y stock mínimo.\n• 📈 Ajuste Masivo %: actualiza precios y escalas por categoría en segundos con registro de auditoría.'
            }
        ],
        tips: [
            'Mantené actualizado el stock mínimo de tus artículos de alta rotación para recibir alertas Push y en J.A.R.V.I.S. a tiempo.'
        ]
    },
    {
        id: 'clientes',
        titulo: 'Clientes y Cuentas Corrientes',
        ruta: '/clientes',
        iconoKey: 'IconClientes',
        color: '#3b82f6',
        resumen: 'Padrón comercial, geolocalización de entrega, límite de crédito y envío de resumen de cuenta corriente por WhatsApp.',
        contenido: [
            {
                subtitulo: 'Ficha Integral y Coordenadas de Entrega',
                detalle: 'Almacena razón social, CUIT, teléfono WhatsApp, dirección, localidad y coordenadas (`lat`/`lng`) para que cada nuevo remito se ubique al instante en Mi Ruta.'
            },
            {
                subtitulo: 'Cuenta Corriente y Cobranzas en Tiempo Real',
                detalle: '• Visualización de cargos (remitos) y pagos imputados (efectivo, transferencia, Mercado Pago, cheque).\n• Botón directo para generar y compartir el resumen de deuda actualizado por WhatsApp.'
            }
        ],
        tips: [
            'Si un cliente cambia de domicilio, actualizalo en su ficha o usando el botón ✏️ en Mi Ruta para actualizar ambos registros a la vez.'
        ]
    },
    {
        id: 'reportes-diarios',
        titulo: 'Reportes 8:00 AM, Backup Excel y WhatsApp',
        ruta: '/reportes-diarios',
        iconoKey: 'IconReporte',
        color: '#f97316',
        esNuevo: true,
        resumen: 'Reporte ejecutivo diario a las 8:00 AM, envíos automáticos por WhatsApp (CallMeBot) y descarga completa de Backup Excel.',
        imagen: '/manual/seguridad-backup.png',
        videoTutorial: {
            titulo: 'Backup Excel de 5 hojas y Reportes WhatsApp',
            imagen: '/manual/seguridad-backup.png',
            escenas: [
                {
                    titulo: 'Backup Completo en Excel (5 Hojas)',
                    subtitulo: 'Descargá un único .xlsx con Saldos de Clientes, Stock Valorizado, Remitos del mes, Gastos y Resumen.',
                    narracion: 'Los administradores pueden bajar en un clic un archivo Excel completo con cinco hojas formateadas listo para respaldo o análisis contable.',
                    duracionSeg: 7,
                    focus: { x: 28, y: 40, scale: 1.4 },
                    badge: 'Paso 1 de 3'
                },
                {
                    titulo: 'Reporte Matutino Automático 08:00 AM',
                    subtitulo: 'Resumen diario de ventas, kilos despachados, remitos pendientes y cobros sin abrir el sistema.',
                    narracion: 'Cada mañana a las ocho en punto el sistema consolida ventas, compras y pendientes de entrega para arrancar el día con datos claros.',
                    duracionSeg: 7,
                    focus: { x: 72, y: 40, scale: 1.4 },
                    badge: 'Paso 2 de 3'
                },
                {
                    titulo: 'Destinatarios WhatsApp Directo (CallMeBot)',
                    subtitulo: 'Administrá múltiples celulares y API keys para recibir tanto el parte de las 8:00 AM como alertas de nuevos pedidos.',
                    narracion: 'Podés registrar múltiples celulares con su clave CallMeBot para recibir por WhatsApp el resumen matutino y alertas instantáneas.',
                    duracionSeg: 7,
                    focus: { x: 72, y: 52, scale: 1.38 },
                    badge: 'Paso 3 de 3'
                }
            ]
        },
        contenido: [
            {
                subtitulo: 'Backup Completo a Excel (Solo Admin)',
                detalle: 'El botón "📥 Descargar Backup Excel" genera un archivo `.xlsx` con 5 hojas con formato profesional:\n1. Resumen General del mes.\n2. Saldos de Clientes (Cuentas Corrientes).\n3. Stock Valorizado (kilos, costo y valuación).\n4. Remitos del Mes seleccionado.\n5. Gastos Operativos.'
            },
            {
                subtitulo: 'WhatsApp Matutino 08:00 AM y Alertas (CallMeBot)',
                detalle: 'Desde la pestaña de configuración agregá teléfonos y apikeys de CallMeBot (`+34 623 78 64 49`) para recibir automáticamente el parte diario a las 8:00 AM y notificaciones instantáneas de nuevos pedidos.'
            }
        ],
        tips: [
            'Descargá el Backup Excel al cierre de cada mes para conservar una foto contable histórica del negocio.'
        ]
    },
    {
        id: 'auditoria-seguridad',
        titulo: 'Proveedores, Gastos, Auditoría y Seguridad',
        ruta: '/auditoria',
        rutasRelacionadas: [
            { label: 'Proveedores', ruta: '/proveedores' },
            { label: 'Gastos', ruta: '/gastos' },
            { label: 'Usuarios y Permisos', ruta: '/usuarios' }
        ],
        iconoKey: 'IconUsuarios',
        color: '#ef4444',
        esNuevo: true,
        resumen: 'Proveedores y gastos, historial inmutable, roles granulares (con repartidor), protección anti fuerza bruta, cambio de clave y Alta Visibilidad.',
        imagen: '/manual/seguridad-backup.png',
        videoTutorial: {
            titulo: 'Seguridad de cuentas, permisos y accesibilidad',
            imagen: '/manual/seguridad-backup.png',
            escenas: [
                {
                    titulo: 'Protección de acceso y Cambio de Contraseña',
                    subtitulo: 'El login bloquea intentos repetidos fallidos y cada usuario cambia su clave desde Preferencias (⚙️).',
                    narracion: 'El acceso limita intentos fallidos contra ataques de fuerza bruta y permite que cada integrante cambie su contraseña desde Preferencias.',
                    duracionSeg: 7,
                    focus: { x: 28, y: 74, scale: 1.4 },
                    badge: 'Paso 1 de 3'
                },
                {
                    titulo: 'Modo Alta Visibilidad (Lectura Fácil)',
                    subtitulo: 'Activá con 1 toque desde la barra superior o Preferencias tipografía grande y contraste reforzado.',
                    narracion: 'El modo Alta Visibilidad aumenta el tamaño de letra y espaciado en toda la aplicación para trabajar cómodo desde el teléfono o depósito.',
                    duracionSeg: 7,
                    focus: { x: 72, y: 74, scale: 1.4 },
                    badge: 'Paso 2 de 3'
                },
                {
                    titulo: 'Auditoría Inmutable, Proveedores y Gastos',
                    subtitulo: 'Cada ajuste de precios, stock, remito o cobro queda grabado con usuario, fecha e IP.',
                    narracion: 'Todo movimiento crítico queda asentado en la línea de tiempo de auditoría junto al seguimiento de proveedores y gastos.',
                    duracionSeg: 6,
                    focus: { x: 28, y: 40, scale: 1.35 },
                    badge: 'Paso 3 de 3'
                }
            ]
        },
        contenido: [
            {
                subtitulo: 'Seguridad de Acceso, Contraseñas y Roles',
                detalle: '• Anti Fuerza Bruta: `/api/auth/login` limita intentos fallidos reiterados protegiendo las cuentas.\n• Cambio de Contraseña Propio: cualquier usuario conectado puede cambiar su clave actual desde el botón Preferencias (⚙️).\n• Roles y Permisos Granulares (/usuarios): Administrador, Ventas, Depósito y Repartidor, con control de acceso por módulo.'
            },
            {
                subtitulo: 'Auditoría Inmutable, Proveedores, Gastos y Exportación CSV',
                detalle: '• Historial / Auditoría (`/auditoria`): línea de tiempo con usuario, acción, entidad afectada e IP.\n• Clientes (`/clientes`) y Proveedores (`/proveedores`): botón "🧾 Remito" directo desde cada cliente, pestaña de "Superan límite", "Cuentas a Pagar" en Proveedores y botón "✓ Saldar total" en 1 clic dentro de Cuenta Corriente.\n• Exportación CSV para Excel: descargá al instante los listados filtrados de Productos, Clientes, Proveedores, Gastos y movimientos de Cuenta Corriente (UTF-8 con separador punto y coma).\n• Gastos (`/gastos`): filtro por período (Este mes / Mes anterior / Todo) y chips clicables por categoría con totales.'
            },
            {
                subtitulo: 'Modo Alta Visibilidad (Lectura Fácil)',
                detalle: 'Activable desde la barra superior móvil o Preferencias: amplía tipografía, mejora el contraste en tablas y facilita la lectura en movimiento.'
            }
        ],
        tips: [
            'Recomendale a cada repartidor personalizar su contraseña la primera vez que ingresa desde Preferencias (⚙️).',
            'Registrá todos los gastos operativos (fletes, combustible, envases) en /gastos para que la rentabilidad del Dashboard sea exacta.'
        ]
    }
];
