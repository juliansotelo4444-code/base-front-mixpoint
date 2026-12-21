/**
 * Utilidades de geocodificación gratuita (Nominatim / OpenStreetMap),
 * colores de repartidores y enlaces de rutas multi-parada en Google Maps.
 */

export const DEPOSITO_MIXPOINT = {
    lat: -34.642716,
    lng: -58.701142,
    nombre: 'Depósito Mix Point (San Isidro 2135, Ituzaingó)',
    direccion: 'San Isidro 2135, Ituzaingó, Buenos Aires, Argentina'
};

export const DRIVER_COLOR_PALETTE = [
    { name: 'Azul', hex: '#2563EB', bg: '#DBEAFE', border: '#93C5FD', text: '#1E3A8A' },
    { name: 'Verde', hex: '#16A34A', bg: '#DCFCE7', border: '#86EFAC', text: '#14532D' },
    { name: 'Violeta', hex: '#7C3AED', bg: '#EDE9FE', border: '#C4B5FD', text: '#4C1D95' },
    { name: 'Naranja', hex: '#EA580C', bg: '#FFEDD5', border: '#FDBA74', text: '#7C2D12' },
    { name: 'Rojo', hex: '#DC2626', bg: '#FEE2E2', border: '#FCA5A5', text: '#7F1D1D' },
    { name: 'Cian', hex: '#0891B2', bg: '#CFFAFE', border: '#67E8F9', text: '#164E63' },
    { name: 'Rosa', hex: '#DB2777', bg: '#FCE7F3', border: '#F9A8D4', text: '#831843' },
    { name: 'Índigo', hex: '#4F46E5', bg: '#E0E7FF', border: '#A5B4FC', text: '#312E81' }
];

export const UNASSIGNED_COLOR = {
    name: 'Sin asignar',
    hex: '#64748B',
    accentHex: '#F59E0B',
    bg: '#FEF3C7',
    border: '#FCD34D',
    text: '#78350F'
};

/**
 * Asigna un color fijo y determinístico a cada usuario activo.
 */
export function getDriverColor(userId, usuarios = []) {
    if (userId === null || userId === undefined || userId === '') {
        return UNASSIGNED_COLOR;
    }
    const idNum = Number(userId);
    const idx = usuarios.findIndex((u) => Number(u.id) === idNum);
    if (idx >= 0) {
        return DRIVER_COLOR_PALETTE[idx % DRIVER_COLOR_PALETTE.length];
    }
    return DRIVER_COLOR_PALETTE[Math.abs(idNum) % DRIVER_COLOR_PALETTE.length];
}

/**
 * Detecta si un remito tiene mercadería frágil según datos de despacho u observaciones.
 */
export function esPedidoFragil(remito) {
    if (!remito) return false;
    if (remito.datos_despacho?.fragil === true) return true;
    const texto = [
        remito.observaciones,
        remito.datos_despacho?.notas,
        remito.datos_despacho?.tipo_carga
    ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
    return /fr[aá]gil|vidrio|delicado|frasco/.test(texto);
}

/**
 * Normaliza el estado operativo del remito para mostrar en el mapa (PENDIENTE / EN PREP. / LISTO).
 */
export function getEstadoLogisticoLabel(estado) {
    if (estado === 'en_camino' || estado === 'entregado') {
        return { label: 'LISTO', bg: '#D1FAE5', color: '#065F46', border: '#A7F3D0' };
    }
    if (estado === 'en_preparacion') {
        return { label: 'EN PREP.', bg: '#DBEAFE', color: '#1E40AF', border: '#BFDBFE' };
    }
    return { label: 'PENDIENTE', bg: '#FEF3C7', color: '#92400E', border: '#FDE68A' };
}

/**
 * Geocodifica una dirección desde el cliente usando Nominatim API (OpenStreetMap).
 * - 1er intento: `${address}, ${city}, Buenos Aires, Argentina`
 * - 2do intento (fallback): `${city}, Buenos Aires, Argentina`
 */
export async function geocodeAddress(address, city = '') {
    const dir = String(address || '').trim();
    const loc = String(city || '').trim();
    if (!dir && !loc) return null;

    const queryNom = async (q) => {
        const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ar&q=${encodeURIComponent(q)}`;
        const res = await fetch(url, {
            headers: {
                Accept: 'application/json',
                'Accept-Language': 'es-AR,es;q=0.9'
            }
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (!Array.isArray(data) || data.length === 0) return null;
        const lat = parseFloat(data[0].lat);
        const lng = parseFloat(data[0].lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        return { lat, lng, displayName: data[0].display_name || q };
    };

    if (dir) {
        const q1 = [dir, loc, 'Buenos Aires', 'Argentina'].filter(Boolean).join(', ');
        const r1 = await queryNom(q1);
        if (r1) return { ...r1, precision: 'exacta' };
    }

    if (loc) {
        await new Promise((r) => setTimeout(r, 1050));
        const q2 = `${loc}, Buenos Aires, Argentina`;
        const r2 = await queryNom(q2);
        if (r2) return { ...r2, precision: 'localidad' };
    }

    return null;
}

/**
 * Distancia aproximada en kilómetros entre dos coordenadas (Haversine).
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizarNombreLocalidad(raw) {
    const clean = String(raw || '').replace(/\s+/g, ' ').replace(/^[.\-\s]+|[.\-\s]+$/g, '').trim();
    if (!clean) return '';
    if (/^(caba|c\.a\.b\.a\.?|capital federal|ciudad aut[oó]noma de buenos aires|autonomous city of buenos aires)$/i.test(clean)) {
        return 'CABA';
    }
    const connectors = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y']);
    const isAllUpperOrLower = clean === clean.toUpperCase() || clean === clean.toLowerCase();
    if (!isAllUpperOrLower) return clean;
    return clean
        .toLowerCase()
        .split(' ')
        .map((word, idx) => {
            if (!word) return '';
            if (idx > 0 && connectors.has(word)) return word;
            return word.charAt(0).toUpperCase() + word.slice(1);
        })
        .join(' ');
}

/**
 * Obtiene la localidad/zona de un pedido priorizando la localidad explícita
 * y, si falta, extrayéndola de los segmentos separados por coma de la dirección.
 */
export function extraerLocalidadDeDireccion(direccion = '', localidadExplicita = '') {
    const explicita = normalizarNombreLocalidad(localidadExplicita);
    if (explicita) return explicita;

    const dir = String(direccion || '').trim();
    if (!dir) return '';

    const segmentos = dir.split(',').map((s) => s.trim()).filter(Boolean);
    const noiseSet = new Set([
        'argentina',
        'república argentina',
        'republica argentina',
        'buenos aires',
        'provincia de buenos aires',
        'pcia de buenos aires',
        'pcia. de buenos aires',
        'bs as',
        'bs. as.',
        'gba',
        'gran buenos aires',
        'amba',
        'zona oeste',
        'zona sur',
        'zona norte'
    ]);
    const localidadConNumeros = /^(9 de julio|11 de septiembre|3 de febrero|25 de mayo|20 de junio|12 de octubre|1 de mayo)$/i;

    for (let i = segmentos.length - 1; i >= 0; i--) {
        const seg = segmentos[i].replace(/\s+/g, ' ').trim();
        if (!seg) continue;
        const lower = seg.toLowerCase();
        if (noiseSet.has(lower)) continue;
        if (/^[a-z]?\d{4}[a-z]{0,3}$/i.test(seg)) continue; // Código postal
        if (/^\d/.test(seg) && !localidadConNumeros.test(lower)) continue;
        if (/\d/.test(seg) && !localidadConNumeros.test(lower)) continue;
        if (/\b(piso|dpto|dto|depto|torre|casa|lote|mz|manzana|entre|entr|erntre|esq|esquina|timbre|pb|p\.b\.|local|oficina|of\.|calle|av|av\.|avenida)\b/i.test(lower)) {
            continue;
        }
        if (seg.length < 3 || seg.length > 45) continue;

        const norm = normalizarNombreLocalidad(seg);
        if (norm) return norm;
    }

    return '';
}

/**
 * Separa levemente marcadores que comparten exactamente las mismas coordenadas
 * (por ejemplo, centroides de localidad) en un círculo pequeño para que todos sean clicables,
 * manteniendo intactos `lat` y `lng` originales.
 */
export function aplicarJitterCoordenadasDuplicadas(pedidos = []) {
    if (!Array.isArray(pedidos) || pedidos.length === 0) return [];

    const grupos = new Map();
    const metas = pedidos.map((p) => {
        const lat = p?.lat != null ? Number(p.lat) : NaN;
        const lng = p?.lng != null ? Number(p.lng) : NaN;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
            return { key: null, lat: null, lng: null };
        }
        const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
        if (!grupos.has(key)) grupos.set(key, []);
        const idx = grupos.get(key).length;
        grupos.get(key).push(p);
        return { key, lat, lng, idx };
    });

    const radius = 0.00028;
    return pedidos.map((p, i) => {
        const meta = metas[i];
        if (!meta.key) return p;
        const group = grupos.get(meta.key);
        if (!group || group.length <= 1) {
            return { ...p, _displayLat: meta.lat, _displayLng: meta.lng };
        }
        const angle = (2 * Math.PI * meta.idx) / group.length;
        return {
            ...p,
            _displayLat: meta.lat + radius * Math.cos(angle),
            _displayLng: meta.lng + radius * Math.sin(angle)
        };
    });
}

/**
 * Ordena pedidos con coordenadas por vecino más cercano partiendo del Depósito Mix Point
 * y calcula la distancia total estimada en kilómetros.
 */
export function ordenarParadasDesdeDeposito(remitos = []) {
    const geocodificados = (Array.isArray(remitos) ? remitos : [])
        .filter((r) => r.lat !== null && r.lat !== undefined && r.lng !== null && r.lng !== undefined
            && Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lng)))
        .map((r) => ({ ...r, lat: Number(r.lat), lng: Number(r.lng) }));

    const ordenados = [];
    let curLat = DEPOSITO_MIXPOINT.lat;
    let curLng = DEPOSITO_MIXPOINT.lng;
    let distanciaKm = 0;
    const restantes = [...geocodificados];

    while (restantes.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < restantes.length; i++) {
            const d = haversineKm(curLat, curLng, restantes[i].lat, restantes[i].lng);
            if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
            }
        }
        const [next] = restantes.splice(bestIdx, 1);
        distanciaKm += bestDist;
        ordenados.push(next);
        curLat = next.lat;
        curLng = next.lng;
    }

    return {
        ordenados,
        distanciaKm: Math.round(distanciaKm * 10) / 10
    };
}

/**
 * Ordena paradas por vecino más cercano a partir del Depósito Mix Point cuando tienen lat/lng,
 * y arma un enlace de ruta multi-parada en Google Maps.
 */
export function buildGoogleMapsRouteUrl(remitos = []) {
    if (!Array.isArray(remitos) || remitos.length === 0) return null;

    const { ordenados: conCoordsOrdenados } = ordenarParadasDesdeDeposito(remitos);
    const conCoordsIds = new Set(conCoordsOrdenados.map((r) => r.id));

    const sinCoords = remitos
        .filter((r) => !conCoordsIds.has(r.id))
        .map((r) => {
            const dir = (r.direccion_entrega || r.cliente_direccion || r.cliente_direccion_base || '').trim();
            const loc = (r.cliente_localidad || '').trim();
            if (!dir && !loc) return null;
            return [dir, loc, 'Buenos Aires', 'Argentina'].filter(Boolean).join(', ');
        })
        .filter(Boolean);

    const paradas = [
        ...conCoordsOrdenados.map((r) => `${r.lat.toFixed(6)},${r.lng.toFixed(6)}`),
        ...sinCoords
    ].slice(0, 10); // Google Maps soporta hasta 1 destino + 9 waypoints

    if (paradas.length === 0) return null;

    const origin = `${DEPOSITO_MIXPOINT.lat},${DEPOSITO_MIXPOINT.lng}`;
    const destination = paradas[paradas.length - 1];
    const waypoints = paradas.slice(0, -1);

    const params = new URLSearchParams({
        api: '1',
        origin,
        destination,
        travelmode: 'driving'
    });
    if (waypoints.length > 0) {
        params.set('waypoints', waypoints.join('|'));
    }

    return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export const ZONAS_MACRO = [
    'Zona Oeste',
    'CABA',
    'Zona Sur',
    'Zona Norte',
    'Interior / Otros'
];

export const FRANJAS_HORARIAS = [
    { value: 'manana', label: '🌅 Mañana (08 a 12)', corto: 'Mañana', bg: '#FEF3C7', color: '#92400E', border: '#FDE68A' },
    { value: 'mediodia', label: '☀️ Mediodía (12 a 15)', corto: 'Mediodía', bg: '#FFEDD5', color: '#C2410C', border: '#FED7AA' },
    { value: 'tarde', label: '🌆 Tarde (15 a 19)', corto: 'Tarde', bg: '#DBEAFE', color: '#1E40AF', border: '#BFDBFE' },
    { value: 'todo_el_dia', label: '🕐 Todo el día', corto: 'Todo el día', bg: '#F1F5F9', color: '#334155', border: '#CBD5E1' }
];

export const DIAS_SEMANA = [
    { value: 'todos', label: 'Todos los días' },
    { value: 'lunes_a_viernes', label: 'Lunes a Viernes' },
    { value: 'lunes', label: 'Lunes' },
    { value: 'martes', label: 'Martes' },
    { value: 'miercoles', label: 'Miércoles' },
    { value: 'jueves', label: 'Jueves' },
    { value: 'viernes', label: 'Viernes' },
    { value: 'sabado', label: 'Sábado' }
];

export function getFranjaInfo(franja) {
    const val = String(franja || '').trim();
    const found = FRANJAS_HORARIAS.find((f) => f.value === val);
    if (found) return found;
    return {
        value: val || 'sin_franja',
        label: 'Sin franja horaria',
        corto: 'Sin horario',
        bg: '#F8FAFC',
        color: '#64748B',
        border: '#E2E8F0'
    };
}

function sinAcentosFront(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

const MACRO_ZONA_TOKENS = {
    'Zona Oeste': [
        'ituzaingo', 'ituzsimgo', 'udaondo', 'leloir', 'moron', 'castelar', 'haedo', 'palomar',
        'villa sarmiento', 'hurlingham', 'tesei', 'william morris', 'moreno', 'trujui',
        'paso del rey', 'la reja', 'francisco alvarez', 'merlo', 'padua', 'libertad',
        'pontevedra', 'mariano acosta', 'parque san martin', 'san justo', 'ramos mejia',
        'lomas del mirador', 'villa luzuriaga', 'la tablada', 'tapiales', 'isidro casanova',
        'laferrere', 'gonzalez catan', 'ciudad evita', 'ciudadela', 'caseros', 'santos lugares',
        'martin coronado', 'loma hermosa', 'general rodriguez', 'lujan', 'marcos paz', 'zona oeste'
    ],
    CABA: [
        'caba', 'capital federal', 'ciudad autonoma', 'palermo', 'caballito', 'boedo', 'flores',
        'floresta', 'almagro', 'belgrano', 'recoleta', 'villa urquiza', 'urquiza', 'villa devoto',
        'devoto', 'villa del parque', 'parque avellaneda', 'mataderos', 'liniers', 'versalles',
        'villa luro', 'villa crespo', 'colegiales', 'chacarita', 'paternal', 'saavedra',
        'san telmo', 'barracas', 'la boca', 'monserrat', 'montserrat', 'parque patricios',
        'pompeya', 'parque chacabuco', 'retiro', 'balvanera', 'puerto madero', 'constitucion'
    ],
    'Zona Sur': [
        'avellaneda', 'dominico', 'villa corina', 'wilde', 'sarandi', 'gerli', 'lanus',
        'lomas de zamora', 'banfield', 'temperley', 'adrogue', 'burzaco', 'longchamps',
        'claypole', 'rafael calzada', 'quilmes', 'ezpeleta', 'bernal', 'don bosco', 'solano',
        'berazategui', 'florencio varela', 'varela', 'monte grande', 'esteban echeverria',
        'luis guillon', 'el jaguel', 'ezeiza', 'canning', 'tristan suarez', 'la plata',
        'city bell', 'gonnet', 'zona sur'
    ],
    'Zona Norte': [
        'san isidro', 'beccar', 'martinez', 'vicente lopez', 'olivos', 'florida', 'munro',
        'villa martelli', 'san fernando', 'victoria', 'virreyes', 'tigre', 'san martin',
        'villa ballester', 'jose leon suarez', 'villa lynch', 'pilar', 'escobar', 'garin',
        'maschwitz', 'san miguel', 'bella vista', 'muniz', 'jose c paz', 'malvinas argentinas',
        'grand bourg', 'los polvorines', 'tortuguitas', 'zona norte'
    ]
};

/**
 * Clasifica un remito o parada en su macro-zona logística (prioriza `zona_entrega`).
 */
export function clasificarMacroZona(remito = {}) {
    const explicita = String(remito?.zona_entrega || remito?.zona || '').trim();
    if (explicita) return explicita;

    const dir = String(remito?.direccion_entrega || remito?.cliente_direccion || remito?.cliente_direccion_base || remito?.direccion || '').trim();
    const loc = extraerLocalidadDeDireccion(dir, remito?.cliente_localidad || remito?.localidad || '');
    const corpus = sinAcentosFront([loc, remito?.cliente_localidad, remito?.localidad, dir].filter(Boolean).join(' '));
    const nombreCorpus = sinAcentosFront(remito?.cliente_nombre || remito?.nombre || '');

    const matchTexto = (txt) => {
        if (!txt) return null;
        if (/\b(caba|c\.a\.b\.a\.?|capital federal|ciudad autonoma)\b/.test(txt)) {
            return 'CABA';
        }
        for (const [macroZona, tokens] of Object.entries(MACRO_ZONA_TOKENS)) {
            if (tokens.some((tk) => txt.includes(tk))) {
                return macroZona;
            }
        }
        return null;
    };

    const porDireccion = matchTexto(corpus);
    if (porDireccion) return porDireccion;

    // Respaldo: clientes cuyo nombre incluye el barrio/localidad (ej: "GABRIELA DE VILLA BALLESTER")
    const porNombre = matchTexto(nombreCorpus);
    if (porNombre) return porNombre;

    return 'Interior / Otros';
}

/**
 * Divide paradas (remitos o paradas fijas de ruta) en tramos de hasta 10 destinos
 * compatibles con Google Maps Directions, respetando orden manual o vecino más cercano.
 */
export function buildGoogleMapsTramos(paradas = [], origen = DEPOSITO_MIXPOINT) {
    if (!Array.isArray(paradas) || paradas.length === 0) return [];

    const origLat = Number.isFinite(Number(origen?.lat)) ? Number(origen.lat) : DEPOSITO_MIXPOINT.lat;
    const origLng = Number.isFinite(Number(origen?.lng)) ? Number(origen.lng) : DEPOSITO_MIXPOINT.lng;

    const geocodificadas = [];
    const sinCoords = [];

    for (const p of paradas) {
        const lat = p?.lat != null && p?.lat !== '' ? Number(p.lat) : NaN;
        const lng = p?.lng != null && p?.lng !== '' ? Number(p.lng) : NaN;
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
            const ordRaw = p?.orden_entrega ?? p?.orden;
            const ordenNum = (ordRaw !== undefined && ordRaw !== null && ordRaw !== '' && Number.isFinite(Number(ordRaw)) && Number(ordRaw) > 0)
                ? Number(ordRaw)
                : null;
            geocodificadas.push({ ...p, lat, lng, _ordenManual: ordenNum });
        } else {
            const dir = String(p?.direccion_entrega || p?.cliente_direccion || p?.cliente_direccion_base || p?.direccion || '').trim();
            const loc = String(p?.cliente_localidad || p?.localidad || '').trim();
            if (!dir && !loc) continue;
            const textoCompleto = `${dir} ${loc}`;
            const yaTieneProvincia = /(neuqu[eé]n|c[oó]rdoba|santa fe|mendoza|salta|tucum[aá]n|caba|capital federal|buenos aires|argentina)/i.test(textoCompleto);
            sinCoords.push([dir, loc, yaTieneProvincia ? 'Argentina' : 'Buenos Aires, Argentina'].filter(Boolean).join(', '));
        }
    }

    const manuales = geocodificadas
        .filter((p) => p._ordenManual !== null)
        .sort((a, b) => a._ordenManual - b._ordenManual);
    const automaticas = geocodificadas.filter((p) => p._ordenManual === null);

    let curLat = manuales.length > 0 ? manuales[manuales.length - 1].lat : origLat;
    let curLng = manuales.length > 0 ? manuales[manuales.length - 1].lng : origLng;
    const autoOrdenadas = [];
    const restantes = [...automaticas];

    while (restantes.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < restantes.length; i++) {
            const d = haversineKm(curLat, curLng, restantes[i].lat, restantes[i].lng);
            if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
            }
        }
        const [next] = restantes.splice(bestIdx, 1);
        autoOrdenadas.push(next);
        curLat = next.lat;
        curLng = next.lng;
    }

    const destinos = [
        ...manuales.map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`),
        ...autoOrdenadas.map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`),
        ...sinCoords
    ];

    if (destinos.length === 0) return [];

    const tramos = [];
    const CHUNK = 10;
    for (let i = 0; i < destinos.length; i += CHUNK) {
        const chunk = destinos.slice(i, i + CHUNK);
        const tramoOrigen = i === 0 ? `${origLat},${origLng}` : destinos[i - 1];
        const destination = chunk[chunk.length - 1];
        const waypoints = chunk.slice(0, -1);

        const params = new URLSearchParams({
            api: '1',
            origin: tramoOrigen,
            destination,
            travelmode: 'driving'
        });
        if (waypoints.length > 0) {
            params.set('waypoints', waypoints.join('|'));
        }

        tramos.push({
            tramo: tramos.length + 1,
            desde: i + 1,
            hasta: i + chunk.length,
            cantidad: chunk.length,
            url: `https://www.google.com/maps/dir/?${params.toString()}`
        });
    }

    return tramos;
}

/**
 * Construye un enlace directo de Google Maps a una única parada.
 */
export function buildGoogleMapsSingleStopUrl(remito = {}) {
    const lat = remito?.lat !== null && remito?.lat !== undefined && remito?.lat !== '' ? Number(remito.lat) : NaN;
    const lng = remito?.lng !== null && remito?.lng !== undefined && remito?.lng !== '' ? Number(remito.lng) : NaN;
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
    }
    const dir = String(remito?.direccion_entrega || remito?.cliente_direccion || remito?.cliente_direccion_base || remito?.direccion || '').trim();
    const loc = String(remito?.cliente_localidad || remito?.localidad || '').trim();
    if (!dir && !loc) return null;
    const yaTienePais = /(argentina|buenos aires|caba|capital federal)/i.test(`${dir} ${loc}`);
    const query = [dir, loc, yaTienePais ? 'Argentina' : 'Buenos Aires, Argentina'].filter(Boolean).join(', ');
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * Ordena por vecino más cercano partiendo de `origen` las paradas con coordenadas
 * y deja al final aquellas sin coordenadas GPS para que no se pierdan.
 */
export function ordenarParadasMixtasDesdeDeposito(remitos = [], origen = DEPOSITO_MIXPOINT) {
    const lista = Array.isArray(remitos) ? remitos : [];
    const origLat = Number.isFinite(Number(origen?.lat)) ? Number(origen.lat) : DEPOSITO_MIXPOINT.lat;
    const origLng = Number.isFinite(Number(origen?.lng)) ? Number(origen.lng) : DEPOSITO_MIXPOINT.lng;

    const conCoords = [];
    const sinCoords = [];

    for (const r of lista) {
        const lat = r?.lat !== null && r?.lat !== undefined && r?.lat !== '' ? Number(r.lat) : NaN;
        const lng = r?.lng !== null && r?.lng !== undefined && r?.lng !== '' ? Number(r.lng) : NaN;
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
            conCoords.push({ ...r, lat, lng, _sinCoords: false });
        } else {
            sinCoords.push({ ...r, _distKmDesdeAnterior: null, _sinCoords: true });
        }
    }

    const ordenados = [];
    let curLat = origLat;
    let curLng = origLng;
    const restantes = [...conCoords];

    // 1. Construcción inicial por vecino más cercano desde el depósito
    while (restantes.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < restantes.length; i++) {
            const d = haversineKm(curLat, curLng, restantes[i].lat, restantes[i].lng);
            if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
            }
        }
        const [next] = restantes.splice(bestIdx, 1);
        ordenados.push(next);
        curLat = next.lat;
        curLng = next.lng;
    }

    // 2. Mejora 2-opt (camino abierto con salida fija en el depósito) para evitar cruces
    const n = ordenados.length;
    if (n >= 3) {
        let improved = true;
        let passes = 0;
        while (improved && passes < 30) {
            improved = false;
            passes += 1;
            for (let i = 0; i < n - 1; i++) {
                const prevLat = i === 0 ? origLat : ordenados[i - 1].lat;
                const prevLng = i === 0 ? origLng : ordenados[i - 1].lng;
                for (let j = i + 1; j < n; j++) {
                    const hasNext = j < n - 1;
                    const currDist = haversineKm(prevLat, prevLng, ordenados[i].lat, ordenados[i].lng)
                        + (hasNext ? haversineKm(ordenados[j].lat, ordenados[j].lng, ordenados[j + 1].lat, ordenados[j + 1].lng) : 0);
                    const swapDist = haversineKm(prevLat, prevLng, ordenados[j].lat, ordenados[j].lng)
                        + (hasNext ? haversineKm(ordenados[i].lat, ordenados[i].lng, ordenados[j + 1].lat, ordenados[j + 1].lng) : 0);

                    if (swapDist + 1e-6 < currDist) {
                        let l = i;
                        let r = j;
                        while (l < r) {
                            const tmp = ordenados[l];
                            ordenados[l] = ordenados[r];
                            ordenados[r] = tmp;
                            l += 1;
                            r -= 1;
                        }
                        improved = true;
                    }
                }
            }
        }
    }

    // 3. Recalcular distancias exactas por parada y total
    let distanciaKm = 0;
    let pLat = origLat;
    let pLng = origLng;
    const conDist = ordenados.map((p) => {
        const d = haversineKm(pLat, pLng, p.lat, p.lng);
        distanciaKm += d;
        pLat = p.lat;
        pLng = p.lng;
        return {
            ...p,
            _distKmDesdeAnterior: Math.round(d * 10) / 10
        };
    });

    return {
        ordenados: [...conDist, ...sinCoords],
        distanciaKm: Math.round(distanciaKm * 10) / 10,
        sinCoordsCount: sinCoords.length
    };
}

function getDestinoMapsToken(p) {
    const lat = p?.lat !== null && p?.lat !== undefined && p?.lat !== '' ? Number(p.lat) : NaN;
    const lng = p?.lng !== null && p?.lng !== undefined && p?.lng !== '' ? Number(p.lng) : NaN;
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return `${lat.toFixed(6)},${lng.toFixed(6)}`;
    }
    const dir = String(p?.direccion_entrega || p?.cliente_direccion || p?.cliente_direccion_base || p?.direccion || '').trim();
    const loc = String(p?.cliente_localidad || p?.localidad || '').trim();
    if (!dir && !loc) return null;
    const yaTieneProvincia = /(neuqu[eé]n|c[oó]rdoba|santa fe|mendoza|salta|tucum[aá]n|caba|capital federal|buenos aires|argentina)/i.test(`${dir} ${loc}`);
    return [dir, loc, yaTieneProvincia ? 'Argentina' : 'Buenos Aires, Argentina'].filter(Boolean).join(', ');
}

/**
 * Divide paradas respetando exactamente el orden dado en tramos compatibles con Google Maps (máx. 10 paradas por tramo).
 */
export function buildGoogleMapsTramosEnOrden(paradasEnOrden = [], origen = DEPOSITO_MIXPOINT, maxPorTramo = 10) {
    if (!Array.isArray(paradasEnOrden) || paradasEnOrden.length === 0) return [];
    const chunkSize = Math.max(2, Math.min(10, Number(maxPorTramo) || 10));
    const origLat = Number.isFinite(Number(origen?.lat)) ? Number(origen.lat) : DEPOSITO_MIXPOINT.lat;
    const origLng = Number.isFinite(Number(origen?.lng)) ? Number(origen.lng) : DEPOSITO_MIXPOINT.lng;
    const origToken = `${origLat},${origLng}`;

    const tramos = [];
    let cursorLat = origLat;
    let cursorLng = origLng;
    for (let i = 0; i < paradasEnOrden.length; i += chunkSize) {
        const slice = paradasEnOrden.slice(i, i + chunkSize);
        let tramoDistKm = 0;
        const paradasConDist = slice.map((p) => {
            const lat = p?.lat !== null && p?.lat !== undefined && p?.lat !== '' ? Number(p.lat) : NaN;
            const lng = p?.lng !== null && p?.lng !== undefined && p?.lng !== '' ? Number(p.lng) : NaN;
            if (Number.isFinite(lat) && Number.isFinite(lng)) {
                const d = haversineKm(cursorLat, cursorLng, lat, lng);
                tramoDistKm += d;
                cursorLat = lat;
                cursorLng = lng;
                return { ...p, _distKmDesdeAnterior: Math.round(d * 10) / 10, _sinCoords: false };
            }
            return { ...p, _distKmDesdeAnterior: null, _sinCoords: true };
        });

        const tokens = slice.map(getDestinoMapsToken).filter(Boolean);
        const prevParada = i > 0 ? paradasEnOrden[i - 1] : null;
        const prevToken = prevParada ? getDestinoMapsToken(prevParada) : null;
        const tramoOrigen = i === 0 ? origToken : (prevToken || origToken);

        let url = null;
        if (tokens.length > 0) {
            const destination = tokens[tokens.length - 1];
            const waypoints = tokens.slice(0, -1);
            const params = new URLSearchParams({
                api: '1',
                origin: tramoOrigen,
                destination,
                travelmode: 'driving'
            });
            if (waypoints.length > 0) {
                params.set('waypoints', waypoints.join('|'));
            }
            url = `https://www.google.com/maps/dir/?${params.toString()}`;
        }

        const totalBultos = slice.reduce((acc, p) => acc + Math.max(1, Number(p.bultos) || 1), 0);
        const totalKg = Math.round(slice.reduce((acc, p) => acc + (Number(p.peso_kg) || 0), 0) * 100) / 100;
        const origenLabel = i === 0
            ? 'Depósito Mix Point (San Isidro 2135, Ituzaingó)'
            : `Continúa desde parada #${i} (${prevParada?.cliente_nombre || prevParada?.numero || 'anterior'})`;

        tramos.push({
            tramo: tramos.length + 1,
            desde: i + 1,
            hasta: i + slice.length,
            cantidad: slice.length,
            paradas: paradasConDist,
            distanciaKm: Math.round(tramoDistKm * 10) / 10,
            totalBultos,
            totalKg,
            origenLabel,
            url
        });
    }

    return tramos;
}
