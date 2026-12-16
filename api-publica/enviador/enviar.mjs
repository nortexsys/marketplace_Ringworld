// Entrega los avisos (webhooks). Firma con Ed25519 en formato Standard Webhooks (`v1a`) y solo conecta con
// direcciones públicas: la comprobación se hace sobre la IP a la que se va a conectar, no sobre el nombre,
// porque un nombre puede resolver hoy a Internet y dentro de un segundo a la red interna (B-25).
import { createPrivateKey, createPublicKey, sign } from 'node:crypto'
import { lookup as dnsLookup } from 'node:dns'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { BlockList, isIP } from 'node:net'

const PKCS8_ED25519 = Buffer.from('302e020100300506032b657004220420', 'hex')

export function clavePrivada(whsk) {
  const semilla = Buffer.from(String(whsk ?? '').replace(/^whsk_/, ''), 'base64')
  if (semilla.length !== 32) throw new Error('RINGWORLD_WEBHOOK_SIGNING_KEY no es una clave whsk_ de 32 bytes.')
  return createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, semilla]), format: 'der', type: 'pkcs8' })
}

export function clavePublica(privada) {
  const der = createPublicKey(privada).export({ format: 'der', type: 'spki' })
  return 'whpk_' + der.subarray(der.length - 32).toString('base64')
}

export function cabecerasFirmadas(privada, id, cuerpo, ahora = Date.now()) {
  const marca = String(Math.floor(ahora / 1000))
  const firma = sign(null, Buffer.from(`${id}.${marca}.${cuerpo}`), privada).toString('base64')
  return { 'webhook-id': id, 'webhook-timestamp': marca, 'webhook-signature': `v1a,${firma}` }
}

const vetadas = new BlockList()
for (const [red, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) vetadas.addSubnet(red, bits, 'ipv4')

const globales6 = new BlockList()
globales6.addSubnet('2000::', 3, 'ipv6')
const vetadas6 = new BlockList()
for (const [red, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) {
  vetadas6.addSubnet(red, bits, 'ipv6')
}

/** ¿Es una dirección de Internet? En IPv6 se admite solo el espacio global, lo demás queda fuera por defecto. */
export function esPublica(ip) {
  const familia = isIP(ip)
  if (familia === 4) return !vetadas.check(ip, 'ipv4')
  if (familia === 6) return globales6.check(ip, 'ipv6') && !vetadas6.check(ip, 'ipv6')
  return false
}

class DestinoVetado extends Error {
  constructor() {
    super('El destino no es una dirección pública.')
  }
}

export function lookupPublico(resolver = dnsLookup) {
  return (host, opciones, hecho) => {
    resolver(host, { ...opciones, all: true }, (error, direcciones) => {
      if (error) return hecho(error)
      if (!direcciones.length || !direcciones.every((d) => esPublica(d.address))) return hecho(new DestinoVetado())
      return opciones.all ? hecho(null, direcciones) : hecho(null, direcciones[0].address, direcciones[0].family)
    })
  }
}

/**
 * Manda un aviso. Devuelve `{ status, error }`; nunca lanza por culpa del destino. No sigue redirecciones y no lee
 * la respuesta: solo interesa el código.
 *
 * `permitirLocal` existe para las pruebas y la puerta en la propia máquina: admite `http://127.0.0.1`, y nada más.
 */
export function mandar(url, payload, privada, { plazoMs = 10_000, permitirLocal = false, resolver } = {}) {
  let destino
  try {
    destino = new URL(url)
  } catch {
    return Promise.resolve({ status: null, error: 'URL no válida' })
  }
  const local = permitirLocal && destino.protocol === 'http:' && destino.hostname === '127.0.0.1'
  if (!local) {
    if (destino.protocol !== 'https:' || destino.username || destino.password) {
      return Promise.resolve({ status: null, error: 'Solo se envía por https y sin credenciales en la URL' })
    }
    // Con una IP escrita en la URL no hay resolución de nombres, así que no pasaría por `lookup`.
    const literal = destino.hostname.replace(/^\[|\]$/g, '')
    if (isIP(literal) && !esPublica(literal)) return Promise.resolve({ status: null, error: new DestinoVetado().message })
  }

  const cuerpo = JSON.stringify(payload)
  return new Promise((ok) => {
    let acabado = false
    const fin = (r) => {
      if (acabado) return
      acabado = true
      clearTimeout(reloj)
      ok(r)
    }
    const req = (local ? httpRequest : httpsRequest)(destino, {
      method: 'POST',
      agent: false,
      ...(local ? {} : { lookup: lookupPublico(resolver) }),
      headers: {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(cuerpo),
        'user-agent': 'Bearingworld-Webhooks/1',
        ...cabecerasFirmadas(privada, `evt_${payload.id}`, cuerpo),
      },
    }, (res) => {
      fin({ status: res.statusCode, error: null })
      req.destroy()
    })
    // Un plazo para todo el intento: el `timeout` del socket se reinicia con cada byte.
    const reloj = setTimeout(() => {
      fin({ status: null, error: 'Sin respuesta a tiempo' })
      req.destroy()
    }, plazoMs)
    req.on('error', (e) => fin({ status: null, error: e instanceof DestinoVetado ? e.message : `Fallo de conexión (${e.code ?? 'desconocido'})` }))
    req.end(cuerpo)
  })
}

/** Una vuelta: se lleva lo vencido, lo manda y apunta el resultado. Devuelve cuántas entregas intentó. */
export async function vuelta(consultar, privada, opciones = {}) {
  const { rows } = await consultar('select * from api_hooks.claim($1)', [20])
  await Promise.all(rows.map(async (e) => {
    const r = await mandar(e.url, e.payload, privada, opciones)
    await consultar('select api_hooks.report($1, $2, $3)', [e.delivery_id, r.status, r.error])
  }))
  return rows.length
}
