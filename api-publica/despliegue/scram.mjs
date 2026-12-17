// El verificador SCRAM-SHA-256 de una contraseña, tal como lo guarda Postgres (`pg_authid.rolpassword`).
//
// Sirve para poner la contraseña a un rol sin que la contraseña salga de la máquina donde se generó: a la base le llega
// `ALTER ROLE … PASSWORD '<verificador>'`, y Postgres acepta un verificador ya calculado. Con él no se puede entrar; solo
// comprobar una contraseña que ya se tiene. Formato: SCRAM-SHA-256$<iteraciones>:<sal>$<StoredKey>:<ServerKey>.
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto'

const hmac = (clave, texto) => createHmac('sha256', clave).update(texto).digest()

/**
 * @param {string} contrasena  Solo ASCII imprimible: así no hace falta normalizarla (SASLprep) y todos los clientes
 *   la reducen al mismo valor.
 */
export function verificador(contrasena, sal = randomBytes(16), iteraciones = 4096) {
  if (!/^[\x21-\x7e]{16,}$/.test(contrasena)) throw new Error('La contraseña es ASCII imprimible, de 16 caracteres o más.')
  const salada = pbkdf2Sync(contrasena, sal, iteraciones, 32, 'sha256')
  const claveCliente = hmac(salada, 'Client Key')
  const guardada = createHash('sha256').update(claveCliente).digest()
  const claveServidor = hmac(salada, 'Server Key')
  return `SCRAM-SHA-256$${iteraciones}:${sal.toString('base64')}$${guardada.toString('base64')}:${claveServidor.toString('base64')}`
}

/** Una contraseña al azar, de 43 caracteres, válida en una URL sin escapar. */
export const contrasenaNueva = () => randomBytes(32).toString('base64url')
