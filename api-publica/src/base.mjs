// La conexión a Postgres. Se entra como `ringworld_api`, un rol que solo puede ejecutar `api.call` y las cuatro
// `api.oauth_*` del servidor de autorización (0116).
import { readFileSync } from 'node:fs'
import pg from 'pg'

const REINTENTABLES = new Set(['40001', '40P01'])

/** Opciones de conexión a partir de la URL. Fuera de la propia máquina, TLS con el certificado comprobado. */
export function opcionesDeConexion(cadena, ca) {
  const host = new URL(cadena).hostname
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(host)
  return {
    connectionString: cadena,
    ssl: local ? false : { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
  }
}

/**
 * El certificado con el que se comprueba la base: el propio PEM en `RINGWORLD_API_DATABASE_CA`, o la ruta de un fichero en
 * `RINGWORLD_API_DATABASE_CA_FILE`. Un PEM tiene varias líneas y un `EnvironmentFile` de systemd no las admite bien: en un
 * servidor se usa el fichero.
 */
export function leerCa(env = process.env) {
  if (env.RINGWORLD_API_DATABASE_CA) return env.RINGWORLD_API_DATABASE_CA
  if (env.RINGWORLD_API_DATABASE_CA_FILE) return readFileSync(env.RINGWORLD_API_DATABASE_CA_FILE, 'utf8')
  return undefined
}

export function crearLlamador(cadena, { ca, max = 3 } = {}) {
  if (!cadena) throw new Error('Falta RINGWORLD_API_DATABASE_URL.')
  const pool = new pg.Pool({
    ...opcionesDeConexion(cadena, ca),
    max,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    query_timeout: 20_000,
  })
  pool.on('error', () => {})

  async function consultar(sql, valores) {
    for (let intento = 1; ; intento++) {
      try {
        return (await pool.query(sql, valores)).rows[0].r
      } catch (e) {
        // Un interbloqueo deshizo la transacción entera: repetirla es seguro.
        if (!REINTENTABLES.has(e?.code) || intento >= 3) throw e
      }
    }
  }

  const llamar = (secreto, op, clave, args) =>
    consultar('select api.call($1, $2, $3, $4::jsonb) as r', [secreto, op, clave, JSON.stringify(args)])

  /** El servidor de autorización (0116): `api.oauth_<fn>(jsonb)`, que devuelve `{status, body[, redirect]}`. */
  function oauth(fn, params) {
    if (!FUNCIONES_OAUTH.has(fn)) return Promise.reject(new Error('Función OAuth desconocida.'))
    return consultar(`select api.oauth_${fn}($1::jsonb) as r`, [JSON.stringify(params)])
  }

  return { llamar, oauth, cerrar: () => pool.end() }
}

const FUNCIONES_OAUTH = new Set(['register', 'authorize', 'token', 'revoke'])
