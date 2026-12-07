// Vite carga .env por su cuenta para las VITE_*, pero Playwright no carga nada:
// sin esto E2E_* llega vacío, la suite de la puerta se salta entera y el resumen
// dice "3 passed" como si todo estuviera bien. Un skip silencioso es peor que un
// fallo. Va primero y en su propio módulo porque los imports se evalúan antes
// que este cuerpo.
import './e2e/env';
import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';
import { ALPHA_STORAGE } from './e2e/fixtures';

/*
 * ⚠ NUNCA CONTRA PRODUCCIÓN (7-dic). `app/.env` apunta `VITE_SUPABASE_URL` a `troxminloxkjwihwfevs`, que desde el
 * 28-nov es la producción de Ringworld (`CLAUDE.md`, cabecera). Un `npx playwright test` a secas la usaba: la
 * siembra (`fixture.setup.ts`) y el reposo (`restore.teardown.ts`) escribían allí con la service key. La suite va
 * contra `bearingworld-e2e` con `npm run e2e:e2e-project` (F-149), que sobrescribe las tres variables.
 */
if ((process.env.VITE_SUPABASE_URL ?? '').includes('troxminloxkjwihwfevs')) {
  throw new Error(
    'Playwright apunta a la base de PRODUCCIÓN (troxminloxkjwihwfevs). Usa `npm run e2e:e2e-project`.',
  );
}

const isCI = !!process.env.CI;

const reporter: PlaywrightTestConfig['reporter'] = isCI
  ? [['github'], ['html', { open: 'never' }]]
  : [['list']];

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  // Un worker, en CI y en local (F-225). Los dos contextos del test de la
  // puerta ya prueban el paralelismo que importa, y serializar hace los fallos
  // legibles. En local la suite corre contra la base compartida de produccion:
  // con varios workers, tests ajenos se pisaban filas y fallaban a ratos.
  workers: 1,
  reporter,
  // 15 s por aserción, no los 5 s por defecto (F-259). `bearingworld-e2e` es una
  // instancia compartida que se para 4-13 s varias veces por hora de uso, auth
  // incluida: medido en sus edge_logs el 14-oct, 22 peticiones de más de 4 s en
  // la hora de la corrida que falló en `keys-intro` y `messages` — hasta una
  // lectura de `members` por clave primaria. Una aserción que se cumple vuelve en
  // cuanto se cumple, así que esto solo alarga lo que ya iba a fallar. El test
  // sube a 60 s para que tres esperas largas seguidas quepan.
  expect: { timeout: 15_000 },
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    /**
     * ⚠ LA SIEMBRA SE REPONE ANTES DE NADA, Y ES LO QUE HACE LA SUITE
     * IDEMPOTENTE.
     *
     * Sin esto no se podía escribir un e2e que **enviara un mensaje de verdad**:
     * enviar mueve el hilo al principio de la lista y cambia la vista previa de
     * MSG-01, así que rompía otros dos tests y solo pasaba la primera vez. Lo que
     * faltaba no era el test, era esto — y con ello entra la única cosa de
     * D-08-02 que no se observaba de punta a punta: que escribir en un hilo
     * cerrado lo reabre (D-07-01, `0009`).
     *
     * Va ANTES de `setup` porque publica `members.public_key` de las dos cuentas,
     * y sin esa clave el envío se niega (0012 §3).
     */
    /**
     * ⚠ Y `teardown` LA REPONE OTRA VEZ AL TERMINAR — día 13, y no es simetría.
     *
     * Reponer solo al arrancar significa **irse dejándola rota**. Medido el
     * 16-ago: el hilo de Anadolu estaba `ABIERTO` con dos elementos en vez de
     * `CERRADO SIN ACUERDO` con uno, residuo del test que comprueba que un
     * elemento nuevo reabre un hilo cerrado. MSG-01 —la primera pantalla de la
     * demo— enseñaba cuatro estados en vez de cinco. Ver `restore.teardown.ts`.
     */
    { name: 'fixture', testMatch: /fixture\.setup\.ts/, teardown: 'restore' },
    { name: 'restore', testMatch: /restore\.teardown\.ts/ },
    // Autentica una vez y guarda el estado; el proyecto principal lo reutiliza.
    { name: 'setup', testMatch: /auth\.setup\.ts/, dependencies: ['fixture'] },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: ALPHA_STORAGE },
      dependencies: ['setup'],
      testIgnore: /(auth|fixture)\.setup\.ts|restore\.teardown\.ts/,
    },
  ],
  // `preview` sobre el build, no `dev`: la puerta se prueba contra lo que se
  // despliega, no contra el servidor de desarrollo.
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !isCI,
    timeout: 180_000,
  },
});
