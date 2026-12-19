// El servidor público entero: la API de credenciales (`/v1/*`, `manejador.mjs`) y, si está configurado, el MCP remoto
// (`/mcp`) con su servidor de autorización (`/.well-known/*`, `/register`, `/authorize`, `/token`, `/revoke`).
// Las URL públicas salen de la configuración, nunca de la cabecera Host.
import { origenSeguro } from './comun.mjs'
import { crearManejador } from './manejador.mjs'
import { crearMcp } from './mcp.mjs'
import { crearOAuth } from './oauth.mjs'

/**
 * La configuración del MCP desde el entorno, o `null` si no hay `RINGWORLD_PUBLIC_URL` (entonces solo se sirve `/v1`).
 *   RINGWORLD_PUBLIC_URL           origen público, p. ej. https://api.ringworld.es (issuer y `resource` = …/mcp)
 *   RINGWORLD_WEB_URL              origen de la web con `/conectar-ia` (por defecto https://ringworld.vercel.app)
 *   RINGWORLD_MCP_ALLOWED_ORIGINS  orígenes de navegador admitidos en /mcp, separados por comas (por defecto, ninguno)
 */
export function configuracionMcp(env = process.env) {
  if (!env.RINGWORLD_PUBLIC_URL) return null
  return {
    publicUrl: origenSeguro(env.RINGWORLD_PUBLIC_URL, 'RINGWORLD_PUBLIC_URL'),
    webUrl: origenSeguro(env.RINGWORLD_WEB_URL || 'https://ringworld.vercel.app', 'RINGWORLD_WEB_URL'),
    origenes: (env.RINGWORLD_MCP_ALLOWED_ORIGINS ?? '')
      .split(',').map((s) => s.trim()).filter(Boolean)
      .map((o) => origenSeguro(o, 'RINGWORLD_MCP_ALLOWED_ORIGINS')),
  }
}

/**
 * @param {object} deps
 * @param {Function} deps.llamar   `api.call` (base.mjs)
 * @param {Function} [deps.oauth]  `api.oauth_*` (base.mjs); obligatorio si hay `mcp`
 * @param {object} deps.openapi
 * @param {string} [deps.clavePublicaWebhooks]
 * @param {{publicUrl: string, webUrl: string, origenes: string[]} | null} [deps.mcp]
 * @param {(linea: string) => void} [deps.registrar]
 */
export function crearServidorPublico({ llamar, oauth, openapi, clavePublicaWebhooks, mcp = null, registrar = (l) => console.error(l) }) {
  const api = crearManejador({ llamar, openapi, clavePublicaWebhooks, registrar })
  if (!mcp) return api
  const rutas = crearOAuth({ oauth, publicUrl: mcp.publicUrl, webUrl: mcp.webUrl, registrar })
  const manejarMcp = crearMcp({ llamar, publicUrl: mcp.publicUrl, origenes: mcp.origenes, registrar })
  return async function manejar(request) {
    const camino = new URL(request.url).pathname
    if (camino === '/mcp') return manejarMcp(request)
    if (Object.hasOwn(rutas, camino)) return rutas[camino](request)
    return api(request)
  }
}
