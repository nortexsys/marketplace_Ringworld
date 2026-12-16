// Crea la clave con la que se firman los avisos. La privada va a un fichero nuevo y no se imprime; por pantalla
// sale solo la pública.
//
//   node enviador/nueva-clave.mjs <fichero-nuevo-fuera-del-repositorio>
import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { clavePrivada, clavePublica } from './enviar.mjs'

const fichero = process.argv[2]
if (!fichero) {
  console.error('Uso: node enviador/nueva-clave.mjs <fichero-nuevo-fuera-del-repositorio>')
  process.exit(2)
}
const whsk = 'whsk_' + randomBytes(32).toString('base64')
writeFileSync(fichero, whsk + '\n', { flag: 'wx', mode: 0o600 })
console.log(`Clave privada guardada en ${fichero}`)
console.log(`RINGWORLD_WEBHOOK_PUBLIC_KEY=${clavePublica(clavePrivada(whsk))}`)
