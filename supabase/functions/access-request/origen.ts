/**
 * De dónde llega una solicitud, en una huella que no permite volver a la dirección.
 *
 * `cf-connecting-ip` lo pone la red que hay delante de Supabase; `x-forwarded-for` es el respaldo. De una IPv6
 * cuenta su red (/64), que es lo que un proveedor da a cada abonado. Sin cabecera o sin forma de dirección, `null`:
 * esa solicitud solo cuenta para el techo general.
 */

const V4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** La dirección normalizada (IPv4 entera, IPv6 a /64), o `null`. */
export function sourceOf(headers: { get(name: string): string | null }): string | null {
  const raw = (headers.get('cf-connecting-ip') ?? headers.get('x-forwarded-for')?.split(',')[0] ?? '').trim().toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(raw);
  const ip = mapped?.[1] ?? raw;
  if (V4.test(ip)) return ip;
  if (!/^[0-9a-f:]{2,39}$/.test(ip) || !ip.includes(':')) return null;
  const halves = ip.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves[1] ? halves[1].split(':') : [];
  if (halves.length === 1 && head.length !== 8) return null;
  if (head.length + tail.length > 8) return null;
  const groups = [...head, ...Array<string>(8 - head.length - tail.length).fill('0'), ...tail];
  if (groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':') + '::/64';
}

/** HMAC-SHA-256 en hexadecimal: la base guarda esto y nunca la dirección. */
export async function sourceHash(source: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`access-request/${source}`)));
  return [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
}
