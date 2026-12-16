// El puente, en su propio proceso y con su propia pantalla. Uso: node puente.mjs <url de la API> <puerto>
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Puente } from './cliente-puente.mjs';

const [url = 'http://127.0.0.1:5190', puerto = '5191'] = process.argv.slice(2);
const puente = await new Puente(url, fileURLToPath(new URL('./.datos/puente.json', import.meta.url))).cargar();
const vistas = new Map();
let aviso = '';
let estado = puente.datos.id ? 'PENDIENTE' : 'SIN ALTA';

async function mirar() {
  if (puente.datos.id) {
    try {
      estado = await puente.estado();
      if (estado !== 'PENDIENTE') {
        for (const o of await puente.ofertas()) {
          if (!vistas.has(o.id)) {
            console.log(o.error
              ? `[puente] NO abre ${o.referencia}: ${o.error}`
              : `[puente] abre ${o.referencia} de ${o.de}: ${o.contenido.unitPrice} ${o.contenido.currency}`);
          }
          vistas.set(o.id, o);
        }
      }
      aviso = '';
    } catch (e) {
      aviso = `El servidor rechaza al puente: ${e.message}`;
    }
  }
  setTimeout(mirar, 1500);
}
mirar();

createServer(async (req, res) => {
  const json = (s, o) => {
    res.writeHead(s, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(o));
  };
  try {
    if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(readFileSync(new URL('./puente.html', import.meta.url)));
    }
    if (req.url === '/estado') {
      return json(200, {
        estado, aviso, huella: puente.datos.id ? await puente.huella() : null, ofertas: [...vistas.values()],
      });
    }
    if (req.url === '/alta' && req.method === 'POST' && req.headers['content-type'] === 'application/json') {
      let c = '';
      for await (const t of req) c += t;
      await puente.darDeAlta(String(JSON.parse(c).codigo).trim().toUpperCase(), 'Puente de la oficina');
      estado = 'PENDIENTE';
      return json(200, {});
    }
    return json(404, { error: 'No existe.' });
  } catch (e) {
    return json(400, { error: e.message });
  }
}).listen(Number(puerto), '127.0.0.1');
