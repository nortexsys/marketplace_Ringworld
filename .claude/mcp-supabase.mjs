// Lanzador del MCP de Supabase para Claude Code (F-289).
// Lee SUPABASE_ACCESS_TOKEN del entorno; si no está (la app arrancó antes de crear la
// variable), la lee de la variable de usuario de Windows en el registro. El token no se
// escribe en ningún fichero ni va como argumento (CLAUDE.md §1.1, F-038).
// Uso: node .claude/mcp-supabase.mjs <project-ref>
import { spawn, execFileSync } from 'node:child_process';

const PERMITIDOS = ['troxminloxkjwihwfevs', 'ogdhyzgjjbbikjbkhxmu'];
const ref = process.argv[2];
if (!PERMITIDOS.includes(ref)) {
  console.error(`mcp-supabase: ref no permitido: ${ref}`);
  process.exit(1);
}

let token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token && process.platform === 'win32') {
  try {
    const out = execFileSync('reg', ['query', 'HKCU\\Environment', '/v', 'SUPABASE_ACCESS_TOKEN'], { encoding: 'utf8' });
    token = out.match(/SUPABASE_ACCESS_TOKEN\s+REG_(?:EXPAND_)?SZ\s+(\S+)/)?.[1];
  } catch {}
}
if (!token) {
  console.error('mcp-supabase: falta SUPABASE_ACCESS_TOKEN (ni en el entorno ni en la variable de usuario)');
  process.exit(1);
}

const args = ['-y', '@supabase/mcp-server-supabase@0.21.0', `--project-ref=${ref}`];
const [cmd, cmdArgs] = process.platform === 'win32' ? ['cmd', ['/c', 'npx', ...args]] : ['npx', args];
const hijo = spawn(cmd, cmdArgs, { stdio: 'inherit', env: { ...process.env, SUPABASE_ACCESS_TOKEN: token } });
hijo.on('exit', code => process.exit(code ?? 1));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => hijo.kill(s));
