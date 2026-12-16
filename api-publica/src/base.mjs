// La conexión a Postgres. Se entra como `ringworld_api`, un rol que solo puede ejecutar `api.call`.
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

  async function llamar(secreto, op, clave, args) {
    for (let intento = 1; ; intento++) {
      try {
        const r = await pool.query('select api.call($1, $2, $3, $4::jsonb) as r', [secreto, op, clave, JSON.stringify(args)])
        return r.rows[0].r
      } catch (e) {
        // Un interbloqueo deshizo la transacción entera: repetirla es seguro.
        if (!REINTENTABLES.has(e?.code) || intento >= 3) throw e
      }
    }
  }

  return { llamar, cerrar: () => pool.end() }
}
