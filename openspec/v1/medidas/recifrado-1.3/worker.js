// Worker de la medida 1.3 (ADR-005 §10). Reproduce D-4 y D-6 paso 3:
//   subclave K = HKDF-SHA-256(CK, salt = circle_id, info = "ringworld/circle-price-key/v1" ‖ owner_org_id)
//   AES-256-GCM, IV de 12 bytes al azar, texto en claro de 64 bytes,
//   AAD = "ringworld/circle-price/v1" ‖ line_id(16) ‖ circle_id(16) ‖ owner_org_id(16) ‖ version(u32be) ‖ updated_at(i64be)
// El recifrado descifra con la versión v y cifra con la v+1, conservando updated_at, y arma los lotes que se
// subirían a `reencrypt_circle_prices` (bytea como `\x…`, que es como PostgREST los recibe).

const enc = new TextEncoder();
const subtle = crypto.subtle;
const ETIQUETA_SUBCLAVE = enc.encode('ringworld/circle-price-key/v1');
const ETIQUETA_AAD = enc.encode('ringworld/circle-price/v1');
const TAM_CLARO = 64;

const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
const cat = (...partes) => {
  const total = partes.reduce((s, p) => s + p.length, 0);
  const r = new Uint8Array(total); let o = 0;
  for (const p of partes) { r.set(p, o); o += p.length; }
  return r;
};
const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
const hex = (b) => { let s = ''; for (let i = 0; i < b.length; i++) s += HEX[b[i]]; return s; };
const uuid = (b) => { const h = hex(b); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };

async function subclave(ckBytes, circleId, orgId) {
  const material = await subtle.importKey('raw', ckBytes, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: circleId, info: cat(ETIQUETA_SUBCLAVE, orgId) },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

function aad(lineId, circleId, orgId, version, updatedAtMicros) {
  const v = new Uint8Array(4); new DataView(v.buffer).setUint32(0, version);
  const t = new Uint8Array(8); new DataView(t.buffer).setBigInt64(0, updatedAtMicros);
  return cat(ETIQUETA_AAD, lineId, circleId, orgId, v, t);
}

function claro(i) {
  const importe = (1 + (i % 99999) / 7).toFixed(4).padStart(14, '0');
  const s = JSON.stringify({ i: importe, m: 'EUR', u: 'UD' });
  const b = new Uint8Array(TAM_CLARO); b.fill(0x20); b.set(enc.encode(s)); return b;
}

async function enParalelo(n, conc, fn) {
  let siguiente = 0;
  const trabajador = async () => { while (siguiente < n) { const i = siguiente++; await fn(i); } };
  await Promise.all(Array.from({ length: Math.min(conc, n) }, trabajador));
}

self.onmessage = async (ev) => {
  try {
    const { n, lote, concurrencia } = ev.data;
    const circleId = rnd(16), orgId = rnd(16);
    const vVieja = 7, vNueva = 8;
    const kVieja = await subclave(rnd(32), circleId, orgId);
    const kNueva = await subclave(rnd(32), circleId, orgId);

    // Preparación: n precios cifrados con la versión vieja, como los dejaría la base.
    const t0 = performance.now();
    const filas = new Array(n);
    const base = BigInt(Date.now()) * 1000n;
    await enParalelo(n, concurrencia, async (i) => {
      const lineId = rnd(16), iv = rnd(12), updatedAt = base - BigInt(i);
      const ct = new Uint8Array(await subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: aad(lineId, circleId, orgId, vVieja, updatedAt) }, kVieja, claro(i)));
      filas[i] = { lineId, iv, ct, updatedAt };
    });
    self.postMessage({ tipo: 'preparado', ms: performance.now() - t0 });

    // Medida: recifrado por lotes, y la carga JSON de cada lote.
    const tInicio = performance.now();
    let bytesTotal = 0, lotes = 0, maxLoteMs = 0, cpuMs = 0, serialMs = 0;
    for (let desde = 0; desde < n; desde += lote) {
      const hasta = Math.min(n, desde + lote);
      const tl = performance.now();
      const salida = new Array(hasta - desde);
      await enParalelo(hasta - desde, concurrencia, async (k) => {
        const f = filas[desde + k];
        const pt = await subtle.decrypt(
          { name: 'AES-GCM', iv: f.iv, additionalData: aad(f.lineId, circleId, orgId, vVieja, f.updatedAt) }, kVieja, f.ct);
        const iv = rnd(12);
        const ct = new Uint8Array(await subtle.encrypt(
          { name: 'AES-GCM', iv, additionalData: aad(f.lineId, circleId, orgId, vNueva, f.updatedAt) }, kNueva, pt));
        salida[k] = { lineId: f.lineId, iv, ct };
      });
      const tc = performance.now();
      const json = JSON.stringify({
        p_circle_id: uuid(circleId),
        p_rows: salida.map((r) => ({ line_id: uuid(r.lineId), key_version: vNueva, price_iv: '\\x' + hex(r.iv), price_ciphertext: '\\x' + hex(r.ct) })),
      });
      const fin = performance.now();
      const bytes = enc.encode(json).length;
      bytesTotal += bytes; lotes++;
      cpuMs += tc - tl; serialMs += fin - tc;
      maxLoteMs = Math.max(maxLoteMs, fin - tl);
      // Lo recifrado sustituye a lo viejo, como en la base: la siguiente comprobación lo usa.
      for (let k = 0; k < salida.length; k++) { const f = filas[desde + k]; f.iv = salida[k].iv; f.ct = salida[k].ct; }
      self.postMessage({ tipo: 'lote', i: lotes, filas: hasta - desde, ms: fin - tl, bytes });
    }
    const totalMs = performance.now() - tInicio;

    // Comprobación: la nueva versión descifra; la AAD vieja o la clave vieja, no.
    const f = filas[0];
    await subtle.decrypt({ name: 'AES-GCM', iv: f.iv, additionalData: aad(f.lineId, circleId, orgId, vNueva, f.updatedAt) }, kNueva, f.ct);
    let aadViejaFalla = false, claveViejaFalla = false;
    try { await subtle.decrypt({ name: 'AES-GCM', iv: f.iv, additionalData: aad(f.lineId, circleId, orgId, vVieja, f.updatedAt) }, kNueva, f.ct); } catch { aadViejaFalla = true; }
    try { await subtle.decrypt({ name: 'AES-GCM', iv: f.iv, additionalData: aad(f.lineId, circleId, orgId, vNueva, f.updatedAt) }, kVieja, f.ct); } catch { claveViejaFalla = true; }

    self.postMessage({
      tipo: 'fin', n, lote, concurrencia, lotes,
      totalMs: Math.round(totalMs), cifradoMs: Math.round(cpuMs), serializacionMs: Math.round(serialMs),
      maxLoteMs: Math.round(maxLoteMs), filasPorSegundo: Math.round(n / (totalMs / 1000)),
      cargaTotalMB: +(bytesTotal / 1e6).toFixed(1), bytesPorFila: Math.round(bytesTotal / n),
      comprobacion: { nuevaDescifra: true, aadViejaFalla, claveViejaFalla },
    });
  } catch (e) {
    self.postMessage({ tipo: 'error', mensaje: String(e && e.stack || e) });
  }
};
