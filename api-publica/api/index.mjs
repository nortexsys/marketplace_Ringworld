// Entrada de la función de Vercel (ADR-006 D-13). Proyecto aparte del de la web: sus únicas variables son
// la conexión de `ringworld_api`, su certificado y la clave PÚBLICA con la que se comprueban los avisos.
import { crearLlamador } from '../src/base.mjs'
import { crearManejador } from '../src/manejador.mjs'
import openapi from '../openapi.json' with { type: 'json' }

let manejar

export default {
  async fetch(request) {
    manejar ??= crearManejador({
      llamar: crearLlamador(process.env.RINGWORLD_API_DATABASE_URL, { ca: process.env.RINGWORLD_API_DATABASE_CA }).llamar,
      openapi,
      clavePublicaWebhooks: process.env.RINGWORLD_WEBHOOK_PUBLIC_KEY,
    })
    // El rewrite de vercel.json entrega la ruta original en `ruta`.
    const url = new URL(request.url)
    const ruta = url.searchParams.get('ruta')
    if (ruta !== null) {
      url.searchParams.delete('ruta')
      url.pathname = '/v1/' + ruta
      request = new Request(url, request)
    }
    return manejar(request)
  },
}
