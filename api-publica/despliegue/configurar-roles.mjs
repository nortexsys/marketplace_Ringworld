// Se ejecuta UNA vez en el servidor, como root. Genera las contraseñas de `ringworld_api` y `ringworld_webhooks` y la clave
// con que se firman los avisos, escribe los dos ficheros de entorno y saca por pantalla el SQL que hay que aplicar en la
// base. Ninguna contraseña sale por pantalla ni sale del servidor: al SQL solo van sus verificadores SCRAM.
//
//   node despliegue/configurar-roles.mjs --host <host-del-pooler> --ref <ref-del-proyecto> [--puerto 5432] [--rotar]
//
// `--host` y `--ref` están en el panel de Supabase, en «Connect», sección «Session pooler». El certificado de Supabase se
// descarga de «Database settings» y se deja en /etc/ringworld/supabase-ca.crt.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, realpathSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { clavePrivada, clavePublica } from '../enviador/enviar.mjs'
import { contrasenaNueva, verificador } from './scram.mjs'

const DIR = '/etc/ringworld'
const CA = `${DIR}/supabase-ca.crt`

/** Lo que se va a escribir, sin tocar nada. */
export function preparar({ host, ref, puerto = 5432 }) {
  if (!/^[a-z0-9.-]+\.pooler\.supabase\.com$/.test(host ?? '')) throw new Error('--host es el del «Session pooler», termina en .pooler.supabase.com')
  if (!/^[a-z]{20}$/.test(ref ?? '')) throw new Error('--ref es el identificador del proyecto: 20 letras minúsculas')
  if (![5432, 6543].includes(Number(puerto))) throw new Error('--puerto es 5432 (sesión) o 6543 (transacción)')

  const claveApi = contrasenaNueva()
  const claveAvisos = contrasenaNueva()
  const firma = 'whsk_' + randomBytes(32).toString('base64')
  const url = (rol, clave) => `postgres://${rol}.${ref}:${clave}@${host}:${puerto}/postgres`

  return {
    apiEnv:
      `RINGWORLD_API_DATABASE_URL=${url('ringworld_api', claveApi)}\n` +
      `RINGWORLD_API_DATABASE_CA_FILE=${CA}\n` +
      `RINGWORLD_WEBHOOK_PUBLIC_KEY=${clavePublica(clavePrivada(firma))}\n`,
    avisosEnv:
      `RINGWORLD_WEBHOOKS_DATABASE_URL=${url('ringworld_webhooks', claveAvisos)}\n` +
      `RINGWORLD_API_DATABASE_CA_FILE=${CA}\n` +
      `RINGWORLD_WEBHOOK_SIGNING_KEY=${firma}\n`,
    // El límite de conexiones acota lo que una inundación de peticiones puede quitarle a la base.
    sql:
      `alter role ringworld_api with login connection limit 10 password '${verificador(claveApi)}';\n` +
      `alter role ringworld_webhooks with login connection limit 5 password '${verificador(claveAvisos)}';\n`,
    publica: clavePublica(clavePrivada(firma)),
  }
}

function argumentos(argv) {
  const o = { rotar: false }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--rotar') o.rotar = true
    else if (['--host', '--ref', '--puerto'].includes(argv[i])) o[argv[i].slice(2)] = argv[++i]
    else throw new Error(`Argumento desconocido: ${argv[i]}`)
  }
  return o
}

// `realpath`: se arranca por el enlace `…/actual` y Node resuelve el enlace en `import.meta.url`; sin esto no hacía nada.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    if (process.getuid?.() !== 0) throw new Error('Se ejecuta como root: escribe en /etc/ringworld.')
    const { host, ref, puerto, rotar } = argumentos(process.argv.slice(2))
    for (const f of [`${DIR}/api.env`, `${DIR}/avisos.env`]) {
      if (existsSync(f) && !rotar) throw new Error(`${f} ya existe. Con --rotar se sustituye, y hay que aplicar el SQL nuevo y reiniciar.`)
    }
    if (!existsSync(CA)) throw new Error(`Falta el certificado de Supabase en ${CA}.`)
    const p = preparar({ host, ref, puerto: Number(puerto ?? 5432) })
    writeFileSync(`${DIR}/api.env`, p.apiEnv, { mode: 0o640 })
    writeFileSync(`${DIR}/avisos.env`, p.avisosEnv, { mode: 0o640 })
    execFileSync('chown', ['root:rwapi', `${DIR}/api.env`])
    execFileSync('chown', ['root:rwavisos', `${DIR}/avisos.env`])
    console.log(`Escritos ${DIR}/api.env y ${DIR}/avisos.env (solo los lee su servicio). Las contraseñas no se muestran.\n`)
    console.log('Aplica este SQL en la base (el verificador no sirve para entrar):\n')
    console.log(p.sql)
    console.log(`Clave pública de los avisos, la que la API publica en /v1/webhook-key:\n${p.publica}\n`)
    console.log('Después: sudo systemctl restart ringworld-api ringworld-avisos')
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
