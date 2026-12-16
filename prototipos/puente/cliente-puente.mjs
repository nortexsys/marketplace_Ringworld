// El núcleo del puente: genera sus claves, firma sus peticiones y abre lo que le llega. Solo sale hacia fuera.
import { createPrivateKey, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { decryptContent, keyPairFromPrivateBytes } from '../../app/src/lib/crypto.ts';
import { abrirComoPuente, hexABytes, huella, mensajeAFirmar, toHex } from './comun.ts';

export class Puente {
  constructor(url, fichero) {
    this.url = url;
    this.servidor = new URL(url).host;
    this.fichero = fichero;
    this.rastro = []; // lo último que ha salido, para poder demostrar I-P6
  }

  async cargar() {
    let d;
    try {
      d = JSON.parse(readFileSync(this.fichero, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      const ed = generateKeyPairSync('ed25519');
      d = {
        boxPrivada: randomBytes(32).toString('hex'),
        signPrivada: ed.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('hex'),
        signPublica: ed.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex'),
      };
      this.#guardar(d);
    }
    this.datos = d;
    this.par = await keyPairFromPrivateBytes(hexABytes(d.boxPrivada));
    this.firmante = createPrivateKey({ key: Buffer.from(d.signPrivada, 'hex'), format: 'der', type: 'pkcs8' });
    return this;
  }

  // ⚠ Prototipo: en claro en disco. En la 4B.4 las protege el sistema operativo (B-11, B-12).
  #guardar(d) {
    mkdirSync(dirname(this.fichero), { recursive: true });
    writeFileSync(this.fichero, JSON.stringify(d), { mode: 0o600 });
  }

  async #enviar(metodo, ruta, cuerpo, cabeceras) {
    this.rastro.push({ metodo, ruta, cuerpo, cabeceras });
    if (this.rastro.length > 500) this.rastro.shift();
    const r = await fetch(this.url + ruta, {
      method: metodo, headers: cabeceras, body: metodo === 'GET' ? undefined : cuerpo,
    });
    const j = await r.json();
    if (!r.ok) throw Object.assign(new Error(j.error), { estado: r.status });
    return j;
  }

  async darDeAlta(codigo, nombre) {
    const cuerpo = JSON.stringify({ codigo, nombre, box: toHex(this.par.publicKey), sign: this.datos.signPublica });
    const m = await mensajeAFirmar({ principal: '', servidor: this.servidor, metodo: 'POST', ruta: '/v1/alta', cuerpo, hora: '', numero: '' });
    const r = await this.#enviar('POST', '/v1/alta', cuerpo, {
      'x-rw-firma': sign(null, m, this.firmante).toString('hex'),
    });
    Object.assign(this.datos, { id: r.principal_id, org: r.org_id });
    this.#guardar(this.datos);
    return this.huella();
  }

  huella() {
    return huella({ box: this.par.publicKey, sign: hexABytes(this.datos.signPublica) });
  }

  async cabeceras(metodo, ruta, { cuerpo = '', hora = Date.now() } = {}) {
    const p = {
      principal: this.datos.id, servidor: this.servidor, metodo, ruta, cuerpo, hora: String(hora),
      numero: randomBytes(16).toString('hex'),
    };
    return {
      'x-rw-principal': p.principal,
      'x-rw-hora': p.hora,
      'x-rw-numero': p.numero,
      'x-rw-firma': sign(null, await mensajeAFirmar(p), this.firmante).toString('hex'),
    };
  }

  async pedir(ruta) {
    return this.#enviar('GET', ruta, '', await this.cabeceras('GET', ruta));
  }

  async estado() {
    return (await this.pedir('/v1/estado')).estado;
  }

  async abrir(o) {
    const cek = await abrirComoPuente(
      {
        wrappedCek: hexABytes(o.wrapped_cek),
        wrapIv: hexABytes(o.wrap_iv),
        ephemeralPublicKey: hexABytes(o.ephemeral_pubkey),
      },
      this.par,
      {
        principalId: this.datos.id, publica: this.par.publicKey, emisora: o.sender_org_id, receptora: o.receiver_org_id,
        circulo: o.circle_id, tipo: 'OFERTA', referencia: o.part_number, marca: o.brand, cantidad: o.quantity,
        ciphertext: hexABytes(o.ciphertext), iv: hexABytes(o.iv),
      },
    );
    return decryptContent(hexABytes(o.ciphertext), hexABytes(o.iv), cek);
  }

  async ofertas() {
    const salida = [];
    for (const o of await this.pedir('/v1/ofertas')) {
      const base = { id: o.item_id, de: o.sender_name, referencia: o.part_number, marca: o.brand, cantidad: o.quantity };
      try {
        salida.push({ ...base, contenido: await this.abrir(o) });
      } catch (e) {
        salida.push({ ...base, error: e.message });
      }
    }
    return salida;
  }
}
