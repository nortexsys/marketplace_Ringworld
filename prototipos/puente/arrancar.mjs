// npm start: base desechable, web + API, y el puente en otro proceso. Ctrl+C lo para y borra la base.
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { levantarBase } from './base.mjs';
import { crearServidor } from './servidor.mjs';

rmSync(new URL('./.datos', import.meta.url), { recursive: true, force: true });
console.log('Preparando la base desechable (unos segundos)…');
const base = await levantarBase();
await new Promise((ok, mal) => crearServidor(base).once('error', mal).listen(5190, '127.0.0.1', ok));
const hijo = spawn(process.execPath, [fileURLToPath(new URL('./puente.mjs', import.meta.url))], { stdio: 'inherit' });
console.log('\n  1. La web:     http://127.0.0.1:5190\n  2. El puente:  http://127.0.0.1:5191\n\nCtrl+C para parar.');

let cerrando = false;
const fin = async () => {
  if (cerrando) return;
  cerrando = true;
  hijo.kill();
  await base.cerrar();
  process.exit(0);
};
process.on('SIGINT', fin);
process.on('SIGTERM', fin);
