// Mide lo que tarda una llamada a `api.call` desde ESTA máquina hasta la base (ADR-006 D-13, «sin medir»). Usa un
// secreto que no existe: la base contesta 401 sin escribir nada, así que el coste es el de ir y volver y el de buscar el
// secreto, y no deja rastro. Se ejecuta con las variables del servicio:
//
//   sudo systemd-run --pty -p User=rwapi -p EnvironmentFile=/etc/ringworld/api.env \
//     /opt/ringworld/node/bin/node /opt/ringworld/api/actual/despliegue/medir-latencia.mjs
import { crearLlamador, leerCa } from '../src/base.mjs'

const { llamar, cerrar } = crearLlamador(process.env.RINGWORLD_API_DATABASE_URL, { ca: leerCa() })
const percentil = (v, p) => v[Math.min(v.length - 1, Math.ceil((p / 100) * v.length) - 1)]
const ms = (t0) => Number(process.hrtime.bigint() - t0) / 1e6

async function serie(n, concurrencia, etiqueta) {
  const tiempos = []
  const t0 = process.hrtime.bigint()
  let siguiente = 0
  await Promise.all(
    Array.from({ length: concurrencia }, async () => {
      while (siguiente < n) {
        const i = siguiente++
        const t = process.hrtime.bigint()
        const r = await llamar(`rw_cred_medicion_${i}`, 'me', null, {})
        if (r.status !== 401) throw new Error(`Esperaba 401 y llegó ${r.status}`)
        tiempos.push(ms(t))
      }
    }),
  )
  tiempos.sort((a, b) => a - b)
  console.log(
    `${etiqueta.padEnd(22)} p50 ${percentil(tiempos, 50).toFixed(1)} ms · p95 ${percentil(tiempos, 95).toFixed(1)} ms · ` +
      `máx ${tiempos.at(-1).toFixed(1)} ms · ${(n / (ms(t0) / 1000)).toFixed(0)} llamadas/s`,
  )
}

try {
  await llamar('rw_cred_calentamiento', 'me', null, {})
  await serie(100, 1, 'una tras otra')
  await serie(200, 3, 'tres a la vez')
} finally {
  await cerrar()
}
