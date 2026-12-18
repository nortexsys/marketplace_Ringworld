// Receptor de PRUEBA de un aviso (webhook). Escucha en 127.0.0.1:9099, comprueba la firma Ed25519 con la clave pública que
// publica la propia API y se cierra al recibir el primer aviso, o a los 10 minutos. No guarda nada y no contesta con datos.
//
//   node recibir-aviso.mjs
//
// Detrás de nginx, en una ruta temporal (`/hook-prueba`). Para una prueba con otra clave: RW_CLAVE_PUBLICA=whpk_…
import { createPublicKey, verify } from 'node:crypto'
import { createServer } from 'node:http'

const API = process.env.RW_API ?? 'https://api.ringworld.es'
const PUERTO = Number(process.env.PORT) || 9099
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex')

async function claveDeLaApi() {
  const whpk = process.env.RW_CLAVE_PUBLICA ?? (await (await fetch(`${API}/v1/webhook-key`)).json()).public_key
  const cruda = Buffer.from(String(whpk).replace(/^whpk_/, ''), 'base64')
  if (cruda.length !== 32) throw new Error('La clave pública no es una whpk_ de 32 bytes.')
  console.log(`Clave pública (${process.env.RW_CLAVE_PUBLICA ? 'de la prueba' : `de ${API}`}): ${whpk}`)
  return createPublicKey({ key: Buffer.concat([SPKI_ED25519, cruda]), format: 'der', type: 'spki' })
}

/** @returns {{ok: boolean, motivo: string}} */
export function comprobar(clave, cabeceras, cuerpo, ahora = Date.now()) {
  const id = cabeceras['webhook-id']
  const marca = cabeceras['webhook-timestamp']
  const firmas = String(cabeceras['webhook-signature'] ?? '').split(' ').filter((f) => f.startsWith('v1a,'))
  if (!id || !/^\d+$/.test(marca ?? '') || firmas.length === 0) return { ok: false, motivo: 'faltan cabeceras de firma' }
  const edad = Math.abs(ahora / 1000 - Number(marca))
  if (edad > 300) return { ok: false, motivo: `marca de tiempo fuera de ±5 min (${Math.round(edad)} s)` }
  const firmado = Buffer.from(`${id}.${marca}.${cuerpo}`)
  const buena = firmas.some((f) => verify(null, firmado, clave, Buffer.from(f.slice(4), 'base64')))
  return buena ? { ok: true, motivo: 'firma válida' } : { ok: false, motivo: 'firma NO válida' }
}

export async function recibir(clave, { puerto = PUERTO, plazoMs = 600_000 } = {}) {
  return new Promise((fin) => {
    const servidor = createServer((req, res) => {
      const trozos = []
      let total = 0
      req.on('data', (t) => {
        total += t.length
        if (total <= 1_000_000) trozos.push(t)
      })
      req.on('end', () => {
        const cuerpo = Buffer.concat(trozos).toString('utf8')
        const r = req.method === 'POST' && total <= 1_000_000 ? comprobar(clave, req.headers, cuerpo) : { ok: false, motivo: 'no es un POST razonable' }
        console.log(`${new Date().toISOString()} ${req.method} ${req.url} -> ${r.ok ? 'OK' : 'RECHAZADO'}: ${r.motivo}`)
        if (r.ok) {
          console.log(`  webhook-id: ${req.headers['webhook-id']}`)
          console.log(`  cuerpo: ${cuerpo}`)
        }
        res.writeHead(r.ok ? 200 : 400, { 'content-type': 'text/plain' }).end(r.ok ? 'ok' : 'no')
        if (r.ok) servidor.close(() => fin(true))
      })
    })
    servidor.listen(puerto, '127.0.0.1', () => console.log(`Esperando un aviso en 127.0.0.1:${puerto} (10 minutos)…`))
    setTimeout(() => { console.log('Se acabó el plazo sin recibir ningún aviso válido.'); servidor.close(); fin(false) }, plazoMs).unref()
  })
}

if (import.meta.url === new URL(process.argv[1], 'file://' + process.cwd() + '/').href || process.argv[1]?.endsWith('recibir-aviso.mjs')) {
  const bien = await recibir(await claveDeLaApi())
  process.exit(bien ? 0 : 1)
}
