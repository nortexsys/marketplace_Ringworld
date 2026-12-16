// El programa que manda los avisos. Entra como `ringworld_webhooks`, que solo puede llevarse entregas y apuntar
// cómo fueron. Es un programa aparte de la API: la clave con la que se firma no vive donde llegan las peticiones.
//
//   node enviador/enviador.mjs              se queda en marcha
//   node enviador/enviador.mjs --una-vez    vacía la cola una vez y termina (para un cron)
import pg from 'pg'
import { opcionesDeConexion } from '../src/base.mjs'
import { clavePrivada, clavePublica, vuelta } from './enviar.mjs'

const privada = clavePrivada(process.env.RINGWORLD_WEBHOOK_SIGNING_KEY)
const cadena = process.env.RINGWORLD_WEBHOOKS_DATABASE_URL
if (!cadena) throw new Error('Falta RINGWORLD_WEBHOOKS_DATABASE_URL.')

const pool = new pg.Pool({ ...opcionesDeConexion(cadena, process.env.RINGWORLD_API_DATABASE_CA), max: 3 })
pool.on('error', () => {})
const consultar = (sql, valores) => pool.query(sql, valores)
const unaVez = process.argv.includes('--una-vez')

console.log(`Enviador de avisos en marcha. Clave pública: ${clavePublica(privada)}`)
for (;;) {
  let n = 0
  try {
    n = await vuelta(consultar, privada)
    if (n) console.log(`${new Date().toISOString()} ${n} entregas intentadas`)
  } catch (e) {
    console.error(`enviador: fallo ${e?.code ?? e?.name ?? 'desconocido'}`)
    if (unaVez) {
      process.exitCode = 1
      break
    }
  }
  if (unaVez && n === 0) break
  if (n === 0) await new Promise((ok) => setTimeout(ok, 5_000))
}
await pool.end()
