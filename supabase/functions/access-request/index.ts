/**
 * access-request · REG-00 (FSR) y REG-00-WAIT
 * =============================================================================
 *
 * La Ruta 00.2: alguien que no tiene cuenta ni invitación pide acceso. **Es la
 * única función de este proyecto que atiende a quien no tiene sesión**, y por eso
 * se despliega sin verificación de JWT (`supabase/config.toml` y el paso de CI) y
 * no se fía de nada de lo que le llega.
 *
 * Por qué una función y no un `GRANT` a `anon`: `registration_requests` (`0028`)
 * solo admite `INSERT` de `service_role`, a propósito. Abrir la tabla a `anon`
 * dejaría la validación y el límite de abuso en manos de una política de RLS, y
 * la lectura del estado de una solicitud no se puede expresar en RLS sin sesión
 * (no hay `auth.uid()` que comparar). Aquí la service key vive en el servidor y
 * **a `anon` no se le concede nada** en la base (`F-192` sigue igual).
 *
 * Dos acciones, por el cuerpo:
 *
 *   `{ action: 'submit', email, full_name, org_name, country, phone, website }`
 *     Repite en servidor la validación de la pantalla (`lib/access-request.ts`).
 *     Los límites los lleva la base en `submit_access_request` (0123):
 *       · una solicitud `PENDING_REVIEW` por email (409);
 *       · un máximo por hora y origen, y otro más alto en total (429): un formulario público sin captcha
 *         tiene que tener un techo, y la cola la revisa una persona.
 *     Devuelve `{ id, submitted_at }`. **El `id` es el token de seguimiento**:
 *     un uuid aleatorio que solo tiene quien envió la solicitud.
 *
 *   `{ action: 'status', id }`
 *     Devuelve `{ state, rejection_reason }` y nada más: ni el email ni el
 *     nombre. Quien tiene el token ya tiene sus datos (los escribió él); lo que
 *     no tiene es la decisión del Operador.
 *
 * Nada de lo que llega se registra en ningún log.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { sourceHash, sourceOf } from './origen.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/** Mismo patrón que el `CHECK` de `0028` (`registration_requests_email_chk`). */
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const COUNTRY = /^[A-Z]{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INVITATION_INVALID = 'El enlace de invitación no es válido o ha caducado. Pide otro a la empresa que te invitó.';

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Mismas reglas que `isFieldValid` de `app/src/lib/access-request.ts`. */
function problem(f: {
  email: string;
  fullName: string;
  orgName: string;
  country: string;
  phone: string;
  website: string;
}): string | null {
  if (!EMAIL.test(f.email) || f.email.length > 254) return 'El email no es válido.';
  if (f.fullName.length < 2 || f.fullName.length > 120) {
    return 'El nombre debe tener entre 2 y 120 caracteres.';
  }
  if (f.orgName.length < 2 || f.orgName.length > 120) {
    return 'El nombre de la organización debe tener entre 2 y 120 caracteres.';
  }
  if (!COUNTRY.test(f.country)) return 'El país no es válido.';
  // Al menos 6 dígitos (29-sep): la pantalla rellena el prefijo del país, y un
  // prefijo solo no es un teléfono. Mismo umbral que `PHONE_MIN_DIGITS`.
  if (f.phone.length > 30 || (f.phone.match(/\d/g) ?? []).length < 6) {
    return 'Falta el teléfono de contacto.';
  }
  if (!f.website.startsWith('https://') || f.website.length > 200) {
    return 'La URL debe comenzar por https://';
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Método no permitido.' });

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return json(500, { error: 'La función no tiene su configuración.' });

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== 'object') throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return json(400, { error: 'Cuerpo no válido.' });
  }

  const db = createClient(url, serviceKey, { auth: { persistSession: false } });

  if (body.action === 'status') {
    const id = text(body.id);
    if (!UUID.test(id)) return json(400, { error: 'Solicitud no válida.' });
    const { data, error } = await db
      .from('registration_requests')
      .select('state, rejection_reason')
      .eq('id', id)
      .maybeSingle();
    if (error) return json(500, { error: 'No se pudo consultar la solicitud.' });
    if (!data) return json(404, { error: 'La solicitud no existe.' });
    return json(200, { state: data.state, rejection_reason: data.rejection_reason });
  }

  if (body.action !== 'submit') return json(400, { error: 'Acción no válida.' });

  const form = {
    email: text(body.email).toLowerCase(),
    fullName: text(body.full_name),
    orgName: text(body.org_name),
    country: text(body.country).toUpperCase(),
    phone: text(body.phone),
    website: text(body.website),
  };
  const invalid = problem(form);
  if (invalid) return json(400, { error: invalid });

  // add-trade-circles 4.4 (0087): el tipo declarado y, si viene, el token de la invitación de un círculo.
  const orgKind = body.org_kind === undefined ? 'DISTRIBUIDOR' : text(body.org_kind);
  if (orgKind !== 'DISTRIBUIDOR' && orgKind !== 'OTRA') return json(400, { error: 'Tipo de empresa no válido.' });
  const circleInvitation = body.circle_invitation === undefined ? '' : text(body.circle_invitation);
  if (circleInvitation !== '' && !/^[A-Za-z0-9_-]{16,200}$/.test(circleInvitation)) {
    return json(400, { error: INVITATION_INVALID });
  }

  // Los límites y el alta van en una sola llamada, para que la base cuente e inserte sin que se cuele nadie en medio
  // (0123). El token de la invitación se canjea ahí mismo (0087, decisión 1): si no vale, no queda solicitud.
  const source = sourceOf(req.headers);
  const { data, error } = await db.rpc('submit_access_request', {
    p_source_hash: source === null ? null : await sourceHash(source, serviceKey),
    p_email: form.email,
    p_full_name: form.fullName,
    p_org_name: form.orgName,
    p_country: form.country,
    p_phone: form.phone,
    p_website: form.website,
    p_org_kind: orgKind,
    p_invitation: circleInvitation === '' ? null : circleInvitation,
  });
  const outcome = data as { result?: string; id?: string; submitted_at?: string } | null;
  if (error || !outcome) return json(500, { error: 'No se pudo enviar la solicitud.' });
  if (outcome.result === 'pending') {
    return json(409, { error: 'Ya hay una solicitud en revisión con este email.' });
  }
  if (outcome.result === 'limited') {
    return json(429, { error: 'Hay demasiadas solicitudes ahora mismo. Inténtalo más tarde.' });
  }
  if (outcome.result === 'invalid_invitation') return json(400, { error: INVITATION_INVALID });
  if (outcome.result !== 'ok') return json(500, { error: 'No se pudo enviar la solicitud.' });

  return json(200, { id: outcome.id, submitted_at: outcome.submitted_at });
});
