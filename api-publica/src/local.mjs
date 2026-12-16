// Sirve la API en la propia máquina, con el mismo manejador que la función de Vercel.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { crearLlamador } from './base.mjs'
import { crearManejador } from './manejador.mjs'

export function servir(manejar, puerto = 0) {
  const servidor = createServer(async (req, res) => {
    try {
      const conCuerpo = !['GET', 'HEAD'].includes(req.method)
      const request = new Request(`http://${req.headers.host ?? 'localhost'}${req.url}`, {
        method: req.method,
        headers: req.headers,
        ...(conCuerpo ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
      })
      const r = await manejar(request)
      res.writeHead(r.status, Object.fromEntries(r.headers))
      res.end(Buffer.from(await r.arrayBuffer()))
    } catch {
      res.writeHead(400).end()
    }
  })
  return new Promise((ok) => servidor.listen(puerto, '127.0.0.1', () => ok(servidor)))
}

export const leerOpenapi = () => JSON.parse(readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'))

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { llamar } = crearLlamador(process.env.RINGWORLD_API_DATABASE_URL, { ca: process.env.RINGWORLD_API_DATABASE_CA })
  const servidor = await servir(
    crearManejador({ llamar, openapi: leerOpenapi(), clavePublicaWebhooks: process.env.RINGWORLD_WEBHOOK_PUBLIC_KEY }),
    Number(process.env.PORT) || 8787,
  )
  console.log(`API en http://127.0.0.1:${servidor.address().port}/v1`)
}
