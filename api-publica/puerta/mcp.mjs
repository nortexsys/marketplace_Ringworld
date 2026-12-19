// Puerta de la 4B.3 (change `add-remote-mcp`, tarea 4.3): un cliente MCP de prueba hace el recorrido entero contra el
// servidor de verdad y un Postgres desechable con las migraciones del repositorio, una vez con cada revisión del
// protocolo (2025-11-25 y 2026-07-28). El consentimiento lo da una persona en la base como lo hará la web: conexión de
// `authenticator`, rol `authenticated`, su `sub`, su sesión y la contraseña escrita hace 30 segundos.
import { createHash, randomBytes } from 'node:crypto'
import pg from 'pg'

const VUELTA = 'https://claude.ai/api/mcp/auth_callback'
const COMERCIAL = /price|precio|currency|divisa|moneda|transport|incoterm|importe|amount|cipher|cifrad|^notes?$|^comments?$|comentario/i
const META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientInfo': { name: 'cliente-de-la-puerta', version: '1.0.0' },
  'io.modelcontextprotocol/clientCapabilities': {},
}

function claves(v, out = []) {
  if (Array.isArray(v)) v.forEach((x) => claves(x, out))
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.push(k); claves(x, out) }
  return out
}

export async function recorridoMcp({ PUERTO, PUBLICA, admin, psql, comprobar, id }) {
  const ALFA = id(1001)
  const BETA = id(1002)
  const GAMMA = id(1003)
  const PERSONA = id(1011)
  const CIRCULO = id(1091)
  const LINEA_BETA = id(1101)
  const OFERTA = id(1201)
  const PEDIDO = id(1301)
  const uno = async (sql, v = []) => Object.values((await admin.query(sql, v)).rows[0])[0]

  psql(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'authenticator') then
        create role authenticator login noinherit;
      end if;
    end $$;
    alter role authenticator login;
    grant anon, authenticated to authenticator;

    -- Alfa (la empresa del agente), Beta con 800 unidades del 6205 solo para socios del círculo común, y Gamma con 300.
    insert into public.organizations (id, name, country, continent, status, market_access) values
      ('${ALFA}', 'Rodamientos Alfa', 'ES', 'EU', 'APPROVED', true),
      ('${BETA}', 'Rodamientos Beta', 'ES', 'EU', 'APPROVED', true),
      ('${GAMMA}', 'Rodamientos Gamma', 'FR', 'EU', 'APPROVED', true);
    insert into auth.users (id, email) values
      ('${PERSONA}', 'persona@alfa.test'), ('${id(1021)}', 'persona@beta.test'), ('${id(1031)}', 'persona@gamma.test');
    insert into public.members (id, org_id, email, role, state) values
      ('${PERSONA}', '${ALFA}', 'persona@alfa.test', 'ADMIN', 'PENDING_REVIEW'),
      ('${id(1021)}', '${BETA}', 'persona@beta.test', 'ADMIN', 'PENDING_REVIEW'),
      ('${id(1031)}', '${GAMMA}', 'persona@gamma.test', 'ADMIN', 'PENDING_REVIEW');
    update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
     where id in ('${PERSONA}', '${id(1021)}', '${id(1031)}');
    insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version)
    values ('${CIRCULO}', 'Puerta Norte', 'ACTIVO', '${ALFA}', now(), 0);
    insert into public.circle_members (circle_id, org_id, status, via, joined_at, inventory_scope) values
      ('${CIRCULO}', '${ALFA}', 'ACTIVA', 'FUNDADORA', now(), 'TODO'),
      ('${CIRCULO}', '${BETA}', 'ACTIVA', 'FUNDADORA', now(), 'TODO');
    insert into public.inventory_lines (id, org_id, part_number, brand, quantity, lead_time_days, location_country, product_family, status, partners_only) values
      ('${LINEA_BETA}', '${BETA}', '6205-2RS', 'SKF', 800, 5, 'ES', 'Bolas', 'PUBLISHED', true),
      ('${id(1102)}', '${GAMMA}', '6205-2RS', 'FAG', 300, 9, 'FR', 'Bolas', 'PUBLISHED', false),
      ('${id(1103)}', '${BETA}', '6205-ZZ', 'NSK', 120, 3, 'ES', 'Bolas', 'PUBLISHED', false);

    -- Una oferta de Beta pendiente de respuesta y un pedido en curso entre las dos, con su contenido cifrado.
    set session_replication_role = replica;
    insert into public.threads (id, org_low_id, org_high_id, created_by_org_id, circle_id)
    values ('${id(1401)}', '${ALFA}', '${BETA}', '${ALFA}', null);
    insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand, quantity, estado_oferta, content_ciphertext, content_iv) values
      ('${OFERTA}', '${id(1401)}', '${BETA}', '${id(1021)}', 'OFERTA', '6306-ZZ', 'NSK', 40, 'Pendiente', '\\xc1c1', decode(repeat('0f', 12), 'hex')),
      ('${id(1202)}', '${id(1401)}', '${BETA}', '${id(1021)}', 'OFERTA', '6205-2RS', 'SKF', 500, 'Aceptada', '\\xc1c1', decode(repeat('0f', 12), 'hex'));
    insert into public.orders (id, origin, customer_org_id, supplier_org_id, offer_item_id, part_number, brand, quantity, customer_order_number, content_ciphertext, content_iv)
    values ('${PEDIDO}', 'OFERTA', '${ALFA}', '${BETA}', '${id(1202)}', '6205-2RS', 'SKF', 500, 'PO-ALFA-77', '\\xc1c1', decode(repeat('0f', 12), 'hex'));
    reset session_replication_role;
  `, 'datos de la puerta del MCP')

  // Una persona en la web: la conexión de PostgREST (`authenticator`) con el rol `authenticated`.
  async function aprobar(peticion, sesion) {
    const c = new pg.Client({ host: '127.0.0.1', port: Number(PUERTO), user: 'authenticator', database: 'postgres' })
    await c.connect()
    try {
      await c.query('begin')
      await c.query('set local role authenticated')
      await c.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [
        PERSONA,
        JSON.stringify({
          sub: PERSONA, role: 'authenticated', session_id: sesion,
          amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - 30 }],
        }),
      ])
      const pantalla = (await c.query('select public.oauth_consent_open($1) as r', [peticion])).rows[0].r
      const aprobada = (await c.query('select public.oauth_consent_approve($1, $2) as r', [peticion, pantalla.state])).rows[0].r
      await c.query('commit')
      return { pantalla, aprobada }
    } finally {
      await c.end()
    }
  }

  const salidas = [] // todas las respuestas del MCP, para el volcado final

  async function http(metodo, camino, { cuerpo, tipo, cabeceras = {} } = {}) {
    const r = await fetch(`${PUBLICA}${camino}`, {
      method: metodo, redirect: 'manual',
      headers: { ...(tipo ? { 'content-type': tipo } : {}), ...cabeceras },
      body: cuerpo,
    })
    const texto = await r.text()
    let datos = null
    try { datos = texto ? JSON.parse(texto) : null } catch { /* HTML */ }
    return { status: r.status, cabeceras: r.headers, texto, datos }
  }

  for (const era of ['2025-11-25', '2026-07-28']) {
    console.log(`\n4 · MCP remoto, revisión ${era}`)
    let siguiente = 1
    const mcp = async (method, params, { testigo, notificacion = false } = {}) => {
      const moderna = era === '2026-07-28'
      const cuerpo = { jsonrpc: '2.0', ...(notificacion ? {} : { id: siguiente++ }), method,
        ...(params || moderna ? { params: { ...(params ?? {}), ...(moderna ? { _meta: META } : {}) } } : {}) }
      const cabeceras = {
        accept: 'application/json, text/event-stream',
        ...(testigo ? { authorization: `Bearer ${testigo}` } : {}),
        ...(method === 'initialize' ? {} : { 'mcp-protocol-version': era }),
        ...(moderna ? { 'mcp-method': method } : {}),
        ...(moderna && method === 'tools/call' ? { 'mcp-name': params.name } : {}),
      }
      const r = await http('POST', '/mcp', { tipo: 'application/json', cuerpo: JSON.stringify(cuerpo), cabeceras })
      if (r.datos) salidas.push(r.datos)
      return r
    }
    const herramienta = (testigo, name, args) => mcp('tools/call', { name, arguments: args }, { testigo })

    // Descubrimiento: el 401 dice dónde están los metadatos.
    const sin = await mcp(era === '2026-07-28' ? 'tools/list' : 'initialize', era === '2026-07-28' ? {} : { protocolVersion: era, capabilities: {}, clientInfo: { name: 'puerta', version: '1' } })
    const desafio = sin.cabeceras.get('www-authenticate') ?? ''
    const dirMetadatos = /resource_metadata="([^"]+)"/.exec(desafio)?.[1]
    comprobar(sin.status === 401 && dirMetadatos === `${PUBLICA}/.well-known/oauth-protected-resource/mcp`,
      'remote-mcp-catalog#4: sin testigo, /mcp contesta 401 con la dirección de los metadatos del recurso')
    const recurso = (await http('GET', new URL(dirMetadatos).pathname)).datos
    const servidorAut = (await http('GET', '/.well-known/oauth-authorization-server')).datos
    comprobar(recurso?.resource === `${PUBLICA}/mcp` && recurso.authorization_servers?.[0] === PUBLICA
      && servidorAut?.issuer === PUBLICA && servidorAut.code_challenge_methods_supported?.join() === 'S256',
    'los metadatos del recurso y del servidor de autorización casan (RFC 9728 y RFC 8414), con S256')

    // Registro dinámico, /authorize y consentimiento.
    const reg = await http('POST', '/register', {
      tipo: 'application/json',
      cuerpo: JSON.stringify({ client_name: `Cliente de la puerta ${era}`, redirect_uris: [VUELTA], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }),
    })
    const cliente = reg.datos?.client_id
    comprobar(reg.status === 201 && /^[0-9a-f-]{36}$/.test(cliente ?? ''), 'el registro dinámico da un client_id')
    const malo = await http('POST', '/register', { tipo: 'application/json', cuerpo: JSON.stringify({ redirect_uris: ['https://evil.example/cb'] }) })
    comprobar(malo.status === 400 && malo.datos?.error === 'invalid_redirect_uri', 'una dirección de vuelta ajena no se registra')

    const verificador = randomBytes(32).toString('base64url')
    const reto = createHash('sha256').update(verificador).digest('base64url')
    const estado = `estado-${era}`
    const params = { client_id: cliente, redirect_uri: VUELTA, response_type: 'code', code_challenge: reto, code_challenge_method: 'S256', scope: 'mcp:read offline_access', state: estado, resource: `${PUBLICA}/mcp` }
    const ajena = await http('GET', '/authorize?' + new URLSearchParams({ ...params, redirect_uri: 'https://evil.example/cb' }))
    comprobar(ajena.status === 400 && ajena.cabeceras.get('location') === null, '/authorize con una dirección que el cliente no registró no redirige')
    const plano = await http('GET', '/authorize?' + new URLSearchParams({ ...params, code_challenge_method: 'plain' }))
    comprobar(plano.status === 302 && new URL(plano.cabeceras.get('location')).searchParams.get('error') === 'invalid_request', '/authorize con PKCE plain vuelve al cliente con invalid_request')
    const otroRecurso = await http('GET', '/authorize?' + new URLSearchParams({ ...params, resource: 'https://otro.example/mcp' }))
    comprobar(otroRecurso.status === 302 && new URL(otroRecurso.cabeceras.get('location')).searchParams.get('error') === 'invalid_target', '/authorize con otro resource vuelve con invalid_target')

    const aut = await http('GET', '/authorize?' + new URLSearchParams(params))
    const destino = aut.cabeceras.get('location') ?? ''
    const peticion = new URL(destino, 'https://x').searchParams.get('request')
    comprobar(aut.status === 302 && destino.startsWith('https://web.puerta.test/conectar-ia?request='), '/authorize lleva a la pantalla de consentimiento de la web')
    const { pantalla, aprobada } = await aprobar(peticion, `sesion-puerta-${era}`)
    comprobar(pantalla.client?.name === `Cliente de la puerta ${era}` && aprobada.redirect_uri === VUELTA && aprobada.state === estado && /^rwc_/.test(aprobada.code),
      'agent-consent#1: la persona aprueba en la base y sale un código de un solo uso para la IA, con su state')
    const principal = await uno('select principal_id from public.oauth_requests where id = $1', [peticion])

    // Canje con PKCE.
    const forma = (o) => new URLSearchParams(o).toString()
    const otroVer = await http('POST', '/token', { tipo: 'application/x-www-form-urlencoded', cuerpo: forma({ grant_type: 'authorization_code', code: aprobada.code, code_verifier: randomBytes(32).toString('base64url'), redirect_uri: VUELTA, client_id: cliente, resource: `${PUBLICA}/mcp` }) })
    comprobar(otroVer.status === 400 && otroVer.datos?.error === 'invalid_grant', 'con otro code_verifier no se emite nada')
    const tok = await http('POST', '/token', { tipo: 'application/x-www-form-urlencoded', cuerpo: forma({ grant_type: 'authorization_code', code: aprobada.code, code_verifier: verificador, redirect_uri: VUELTA, client_id: cliente, resource: `${PUBLICA}/mcp` }) })
    const acceso = tok.datos?.access_token
    const refresco = tok.datos?.refresh_token
    comprobar(tok.status === 200 && /^rwat_[0-9a-f]{64}$/.test(acceso ?? '') && /^rwrt_/.test(refresco ?? '') && tok.datos.token_type === 'Bearer'
      && tok.cabeceras.get('cache-control') === 'no-store' && tok.cabeceras.get('pragma') === 'no-cache',
    '/token con PKCE da acceso y refresco, sin caché')

    // El protocolo.
    if (era === '2025-11-25') {
      const ini = await mcp('initialize', { protocolVersion: era, capabilities: {}, clientInfo: { name: 'puerta', version: '1' } }, { testigo: acceso })
      comprobar(ini.status === 200 && ini.datos?.result?.protocolVersion === era && ini.cabeceras.get('mcp-session-id') === null, 'initialize negocia 2025-11-25 y no abre sesión')
      const hecho = await mcp('notifications/initialized', undefined, { testigo: acceso, notificacion: true })
      comprobar(hecho.status === 202, 'notifications/initialized da 202')
      comprobar((await mcp('ping', undefined, { testigo: acceso })).datos?.result !== undefined, 'ping contesta')
    } else {
      const des = await mcp('server/discover', {}, { testigo: acceso })
      comprobar(des.datos?.result?.supportedVersions?.join() === '2026-07-28,2025-11-25', 'server/discover anuncia las dos revisiones')
    }
    const lista = await mcp('tools/list', era === '2026-07-28' ? {} : undefined, { testigo: acceso })
    comprobar(lista.datos?.result?.tools?.map((t) => t.name).sort().join() === 'create_inquiry,get_order,get_price,list_inquiries,list_offers,list_orders,search_inventory',
      'remote-mcp-catalog#3: tools/list da exactamente las siete herramientas')

    const busca = await herramienta(acceso, 'search_inventory', { ref: '6205', min_quantity: 500 })
    const items = busca.datos?.result?.structuredContent?.items ?? []
    comprobar(items.length === 1 && items[0].organization?.name === 'Rodamientos Beta' && items[0].quantity === 800
      && items[0].lead_time_days === 5 && items[0].organization.country === 'ES' && busca.datos.result.isError === false,
    `remote-mcp-catalog#1: «quién tiene 500 unidades del 6205» da Beta con 800, plazo 5 días y España (${items.length} línea)`)

    const auditoria = () => uno('select count(*)::int from public.integration_audit where principal_id = $1', [principal])
    const antes = await auditoria()
    const precio = await herramienta(acceso, 'get_price', { line_id: LINEA_BETA })
    comprobar(/solo se ven en la web de Bearingworld\.io/.test(precio.datos?.result?.content?.[0]?.text ?? '') && (await auditoria()) === antes,
      'remote-mcp-catalog#2: get_price dice que el precio solo se ve en la web o con el puente, sin tocar la base')

    for (const nombre of ['accept_offer', 'update_stock', 'set_order_number']) {
      const r = await herramienta(acceso, nombre, { offer_id: OFERTA })
      comprobar(r.datos?.error?.code === -32602, `agent-never-commits: la herramienta ${nombre} no existe`)
    }
    comprobar((await uno('select estado_oferta from public.thread_items where id = $1', [OFERTA])) === 'Pendiente', 'la oferta de Beta sigue pendiente')
    const v1 = await http('POST', `/v1/offers/${OFERTA}/accept`, { cabeceras: { authorization: `Bearer ${acceso}`, 'idempotency-key': `aceptar-${era}` } })
    comprobar(v1.status === 401 && v1.datos?.error?.code === 'invalid_token', 'audiencias: el testigo del agente no vale en /v1 (ni para aceptar)')

    // Una por revisión: Alfa no puede tener dos consultas pendientes de la misma referencia con el mismo distribuidor.
    const pide = era === '2025-11-25'
      ? { line_id: LINEA_BETA, quantity: 500, circle_id: CIRCULO }
      : { line_id: id(1103), quantity: 100 }
    const consulta = await herramienta(acceso, 'create_inquiry', pide)
    const otra = await herramienta(acceso, 'create_inquiry', pide)
    const filas = (await admin.query('select content_ciphertext is null as sin_texto from public.thread_items where sender_principal_id = $1', [principal])).rows
    comprobar(consulta.datos?.result?.isError === false && otra.datos?.result?.structuredContent?.repeated === true && filas.length === 1 && filas[0].sin_texto,
      'agent-never-commits#3: la consulta del agente nace sin comentario, firmada por él, y repetirla no envía otra'
      + (consulta.datos?.result?.isError === false ? '' : ` (${consulta.datos?.result?.content?.[0]?.text ?? consulta.status})`))
    if (era === '2026-07-28') {
      const doble = await herramienta(acceso, 'create_inquiry', { line_id: LINEA_BETA, quantity: 600, circle_id: CIRCULO })
      comprobar(doble.status === 200 && doble.datos?.result?.isError === true && /consulta pendiente/.test(doble.datos.result.content[0].text),
        'un 409 de la base vuelve como resultado isError con su mensaje, no como error de protocolo')
    }
    const consultas = await herramienta(acceso, 'list_inquiries', {})
    comprobar((consultas.datos?.result?.structuredContent?.items ?? []).some((x) => x.id === consulta.datos?.result?.structuredContent?.inquiry?.id),
      'list_inquiries la devuelve')
    const pedido = await herramienta(acceso, 'get_order', { order_id: PEDIDO })
    comprobar(pedido.datos?.result?.structuredContent?.order?.customer_order_number === 'PO-ALFA-77', 'get_order da el pedido, con sus números y sin importes')

    const cred = await http('POST', '/mcp', { tipo: 'application/json', cuerpo: '{}', cabeceras: { authorization: `Bearer rw_cred_${randomBytes(32).toString('base64url')}` } })
    comprobar(cred.status === 401, 'audiencias: un secreto de CREDENCIAL no vale en /mcp')

    // Refresco con rotación y gracia, revocación y 401.
    const r1 = await http('POST', '/token', { tipo: 'application/x-www-form-urlencoded', cuerpo: forma({ grant_type: 'refresh_token', refresh_token: refresco, client_id: cliente }) })
    const r2 = await http('POST', '/token', { tipo: 'application/x-www-form-urlencoded', cuerpo: forma({ grant_type: 'refresh_token', refresh_token: refresco, client_id: cliente }) })
    const acceso2 = r1.datos?.access_token
    comprobar(r1.status === 200 && acceso2 !== acceso && r1.datos.refresh_token !== refresco && r2.datos?.refresh_token === r1.datos.refresh_token,
      'oauth-token-safety#3: el refresco rota y, dentro de la gracia, repetirlo devuelve el mismo par')
    comprobar((await mcp('tools/list', era === '2026-07-28' ? {} : undefined, { testigo: acceso2 })).status === 200, 'el acceso nuevo vale')
    const rev = await http('POST', '/revoke', { tipo: 'application/x-www-form-urlencoded', cuerpo: forma({ token: r1.datos.refresh_token, token_type_hint: 'refresh_token', client_id: cliente }) })
    const despues = await mcp('tools/list', era === '2026-07-28' ? {} : undefined, { testigo: acceso2 })
    comprobar(rev.status === 200 && despues.status === 401 && /error="invalid_token"/.test(despues.cabeceras.get('www-authenticate') ?? ''),
      'remote-mcp-catalog#4: revocado desde la IA, el siguiente /mcp da 401 invalid_token')
    comprobar((await uno('select state from public.technical_principals where id = $1', [principal])) === 'REVOCADO', 'el agente queda revocado en la base')
  }

  const todas = claves(salidas)
  const malas = todas.filter((k) => COMERCIAL.test(k))
  comprobar(malas.length === 0, `remote-mcp-catalog#2: ninguna respuesta del MCP lleva precio, divisa, transporte ni texto libre (${salidas.length} respuestas)`)
  comprobar(!/rwat_|rwrt_|rwc_/.test(JSON.stringify(salidas)), 'ninguna respuesta del MCP lleva un testigo ni un código')
}
