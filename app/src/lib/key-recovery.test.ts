import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fromBytea, keyPairFromPrivateBytes, toBytea } from './crypto';
import {
  type Argon2Runner,
  createKeyPair,
  deriveBackupKeys,
  deriveWrappingKey,
  keyVerifierOf,
  openPrivateKey,
  passphraseBytes,
  protectPrivateKey,
  runArgon2,
} from './key-backup';
import { changeBackupPassphrase, discardKeyBackup, openOwnBackup, recoverKey } from './key-recovery';
import { clearKeyring, currentKeyPair, keyringHasBackup } from './keys';
import { WrongPasswordError, type Rpc } from './integrations';
import { supabase } from './supabase';

/**
 * REC-01 y SET-SEC-01 · la capa de datos (ADR-001 §7.2 y §8). Se comprueba lo que
 * importa: que la frase buena abre y la mala no, que el cliente pide el backup al
 * servidor cada vez (es lo que cuenta el intento), que se avisa al servidor solo al
 * abrir, y que cambiar la frase mantiene la MISMA clave.
 *
 * Argon2id con parámetros reducidos (`fast`); la prueba de ADR-001 entero vive en
 * `key-backup.test.ts`. Escrito por Claude Code; no es contrato del arnés.
 */

const MEMBER = '0a000001-0000-0000-0000-000000000001';
const PASSPHRASE = 'tornillo ámbar cometa jilguero 42';
const NEW_PASSPHRASE = 'faro cebra nube pizarra 77';

const fast: Argon2Runner = (r) => runArgon2({ ...r, m: 1024, t: 1, p: 1 });

const rpcCalls: { fn: string; args: Record<string, unknown> | undefined }[] = [];
let beginResponse: { data: unknown; error: unknown } = { data: null, error: null };
let otherError: unknown = null;
let replaceResponse: { data: unknown; error: unknown } = { data: [{ status: 'ok', seconds_left: 0, attempts_left: 4 }], error: null };
const saved: unknown[] = [];

vi.mock('./supabase', () => ({
  supabase: {
    rpc: (fn: string, args?: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      if (fn === 'begin_key_recovery') return Promise.resolve(beginResponse);
      if (fn === 'replace_key_backup' && !otherError) return Promise.resolve(replaceResponse);
      return Promise.resolve({ data: null, error: otherError });
    },
  },
}));

/** La sesión de paso con la contraseña recién escrita: aquí, el mismo cliente falso (0129). */
const withPassword = vi.fn((_email: string, _password: string, fn: (c: Rpc) => Promise<unknown>) => fn(supabase));
vi.mock('./integrations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./integrations')>()),
  withPassword: (e: string, p: string, fn: (c: Rpc) => Promise<unknown>) => withPassword(e, p, fn),
}));

vi.mock('./device-key', () => ({
  saveDeviceKey: (id: string, pair: unknown) => {
    saved.push({ id, pair });
    return Promise.resolve(true);
  },
}));

/** Un backup real, cerrado con parámetros reducidos, tal como lo devolvería `begin_key_recovery`. */
async function backupRow(attemptsLeft = 4, secondsLeft = 0, hasVerifier = true) {
  const generated = await createKeyPair();
  const publicKey = generated.keyPair.publicKey;
  const { payload } = await protectPrivateKey(PASSPHRASE, MEMBER, generated, fast);
  return {
    status: 'ok',
    seconds_left: secondsLeft,
    attempts_left: attemptsLeft,
    public_key: toBytea(publicKey),
    encrypted_key_blob: toBytea(payload.encryptedKeyBlob),
    key_iv: toBytea(payload.keyIv),
    argon2_salt: toBytea(payload.argon2Salt),
    kdf_params: payload.kdfParams,
    has_verifier: hasVerifier,
  };
}

beforeEach(() => {
  rpcCalls.length = 0;
  saved.length = 0;
  otherError = null;
  replaceResponse = { data: [{ status: 'ok', seconds_left: 0, attempts_left: 4 }], error: null };
  beginResponse = { data: null, error: null };
  clearKeyring();
});

describe('openOwnBackup · pedir y abrir', () => {
  it('la frase buena abre, devuelve la privada y la pública publicada', async () => {
    const row = await backupRow();
    beginResponse = { data: [row], error: null };
    const out = await openOwnBackup(PASSPHRASE, MEMBER, fast);
    expect(out.kind).toBe('opened');
    if (out.kind !== 'opened') return;
    expect(out.privateBytes).toHaveLength(32);
    expect(out.publicKey).toEqual(fromBytea(row.public_key));
    expect((await keyPairFromPrivateBytes(out.privateBytes)).publicKey).toEqual(out.publicKey);
    expect(out.attemptsLeft).toBe(4);
  });

  it('la frase mala no lanza: es «wrong», con los intentos que quedan', async () => {
    beginResponse = { data: [await backupRow(3)], error: null };
    const out = await openOwnBackup('otra frase muy distinta 9', MEMBER, fast);
    expect(out).toEqual({ kind: 'wrong', attemptsLeft: 3, lockedSeconds: 0 });
  });

  it('el quinto fallo trae la cuenta atrás de los 30 minutos', async () => {
    beginResponse = { data: [await backupRow(0, 1800)], error: null };
    const out = await openOwnBackup('otra frase muy distinta 9', MEMBER, fast);
    expect(out).toEqual({ kind: 'wrong', attemptsLeft: 0, lockedSeconds: 1800 });
  });

  it('bloqueado: ni se intenta abrir nada', async () => {
    const argon = vi.fn(fast);
    beginResponse = {
      data: [{ status: 'locked', seconds_left: 1500, attempts_left: 0, public_key: null, encrypted_key_blob: null, key_iv: null, argon2_salt: null }],
      error: null,
    };
    const out = await openOwnBackup(PASSPHRASE, MEMBER, argon);
    expect(out).toEqual({ kind: 'locked', secondsLeft: 1500 });
    expect(argon).not.toHaveBeenCalled();
  });

  it('el backup de OTRO miembro no se abre (la AAD es el id)', async () => {
    beginResponse = { data: [await backupRow()], error: null };
    const out = await openOwnBackup(PASSPHRASE, '0b000001-0000-0000-0000-000000000001', fast);
    expect(out.kind).toBe('wrong');
  });

  it('cada llamada pide el backup al servidor: así se cuenta el intento', async () => {
    beginResponse = { data: [await backupRow()], error: null };
    await openOwnBackup('mala mala mala mala 1', MEMBER, fast);
    await openOwnBackup('mala mala mala mala 2', MEMBER, fast);
    expect(rpcCalls.filter((c) => c.fn === 'begin_key_recovery')).toHaveLength(2);
  });

  it('si el servidor no contesta, lanza sin llevar la frase en el mensaje', async () => {
    beginResponse = { data: null, error: { message: 'red caída' } };
    const err = await openOwnBackup(PASSPHRASE, MEMBER, fast).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toContain(PASSPHRASE);
  });
});

describe('recoverKey · REC-01', () => {
  it('abre, guarda en el dispositivo y monta el llavero, sin tocar el contador', async () => {
    const row = await backupRow();
    beginResponse = { data: [row], error: null };
    const out = await recoverKey(PASSPHRASE, MEMBER, fast);
    expect(out).toEqual({ kind: 'recovered' });
    expect(saved).toHaveLength(1);
    expect(currentKeyPair()?.publicKey).toEqual(fromBytea(row.public_key));
    expect(currentKeyPair()?.privateKey.extractable).toBe(false);
    expect(keyringHasBackup()).toBe(true);
    // 0052: acertar no reinicia nada; el servidor ya no tiene `end_key_recovery`.
    expect(rpcCalls.map((c) => c.fn)).toEqual(['begin_key_recovery']);
  });

  it('con la frase mala no guarda nada ni monta el llavero', async () => {
    beginResponse = { data: [await backupRow(2)], error: null };
    const out = await recoverKey('mala mala mala mala', MEMBER, fast);
    expect(out.kind).toBe('wrong');
    expect(saved).toHaveLength(0);
    expect(currentKeyPair()).toBeNull();
  });
});

describe('changeBackupPassphrase · SET-SEC-01', () => {
  it('sube un backup que abre la frase NUEVA, no la vieja, con la misma pública', async () => {
    const row = await backupRow();
    beginResponse = { data: [row], error: null };
    const out = await changeBackupPassphrase(PASSPHRASE, NEW_PASSPHRASE, MEMBER, fast);
    expect(out).toEqual({ kind: 'changed' });

    const replace = rpcCalls.find((c) => c.fn === 'replace_key_backup')?.args as Record<string, string>;
    expect(replace.p_public_key).toBe(row.public_key);
    expect(replace.p_encrypted_key_blob).not.toBe(row.encrypted_key_blob);

    const open = async (phrase: string) => {
      const key = await deriveWrappingKey(phrase, fromBytea(replace.p_argon2_salt!), undefined, fast);
      return openPrivateKey(fromBytea(replace.p_encrypted_key_blob!), fromBytea(replace.p_key_iv!), key, MEMBER);
    };
    const bytes = await open(NEW_PASSPHRASE);
    expect((await keyPairFromPrivateBytes(bytes)).publicKey).toEqual(fromBytea(row.public_key));
    await expect(open(PASSPHRASE)).rejects.toThrow();
  });

  it('F-242: sube la PRUEBA de la frase actual y el verificador de la nueva', async () => {
    const row = await backupRow();
    beginResponse = { data: [row], error: null };
    await changeBackupPassphrase(PASSPHRASE, NEW_PASSPHRASE, MEMBER, fast);
    const replace = rpcCalls.find((c) => c.fn === 'replace_key_backup')?.args as Record<string, string | null>;

    // La prueba de la frase ACTUAL, derivada con la sal del backup que había.
    const old = await deriveBackupKeys(PASSPHRASE, fromBytea(row.argon2_salt), undefined, fast);
    expect(replace.p_old_proof).toBe(toBytea(old.proof));
    // El verificador de la NUEVA, derivado con la sal nueva.
    const next = await deriveBackupKeys(NEW_PASSPHRASE, fromBytea(replace.p_argon2_salt!), undefined, fast);
    expect(replace.p_key_verifier).toBe(toBytea(await keyVerifierOf(next.proof)));
    // Y nunca viajan la frase ni la clave de envoltura.
    const wire = JSON.stringify(rpcCalls);
    expect(wire).not.toContain(PASSPHRASE);
    expect(wire).not.toContain(NEW_PASSPHRASE);
  });

  it('la prueba no es la clave de envoltura ni el verificador: tres cosas distintas', async () => {
    const salt = new Uint8Array(32).fill(5);
    const { proof } = await deriveBackupKeys(PASSPHRASE, salt, undefined, fast);
    const verifier = await keyVerifierOf(proof);
    expect(proof).toHaveLength(32);
    expect(verifier).toHaveLength(32);
    expect(toBytea(proof)).not.toBe(toBytea(verifier));
    // Determinista: la misma frase y sal dan la misma prueba; otra frase, otra.
    expect((await deriveBackupKeys(PASSPHRASE, salt, undefined, fast)).proof).toEqual(proof);
    expect((await deriveBackupKeys(NEW_PASSPHRASE, salt, undefined, fast)).proof).not.toEqual(proof);
  });

  it('un backup sin verificador viaja sin prueba y, si el servidor lo rechaza (0066), lanza', async () => {
    beginResponse = { data: [await backupRow(4, 0, false)], error: null };
    otherError = { message: 'Este backup no lleva verificador: genera claves nuevas.' };
    await expect(changeBackupPassphrase(PASSPHRASE, NEW_PASSPHRASE, MEMBER, fast)).rejects.toThrow();
    const replace = rpcCalls.find((c) => c.fn === 'replace_key_backup')?.args as Record<string, string | null>;
    expect(replace.p_old_proof).toBeNull();
  });

  it('con la frase actual mala no sube nada', async () => {
    beginResponse = { data: [await backupRow(3)], error: null };
    const out = await changeBackupPassphrase('no es esta frase 123', NEW_PASSPHRASE, MEMBER, fast);
    expect(out).toEqual({ kind: 'wrong', attemptsLeft: 3, lockedSeconds: 0 });
    expect(rpcCalls.some((c) => c.fn === 'replace_key_backup')).toBe(false);
  });

  it('F-269 · wrong_proof: no es «cambiada», con los intentos que quedan', async () => {
    beginResponse = { data: [await backupRow()], error: null };
    replaceResponse = { data: [{ status: 'wrong_proof', seconds_left: 0, attempts_left: 2 }], error: null };
    const out = await changeBackupPassphrase(PASSPHRASE, NEW_PASSPHRASE, MEMBER, fast);
    expect(out).toEqual({ kind: 'wrong', attemptsLeft: 2, lockedSeconds: 0 });
  });

  it('F-269 · wrong_proof con el quinto fallo trae la cuenta atrás del bloqueo', async () => {
    beginResponse = { data: [await backupRow()], error: null };
    replaceResponse = { data: [{ status: 'wrong_proof', seconds_left: 1800, attempts_left: 0 }], error: null };
    const out = await changeBackupPassphrase(PASSPHRASE, NEW_PASSPHRASE, MEMBER, fast);
    expect(out).toEqual({ kind: 'wrong', attemptsLeft: 0, lockedSeconds: 1800 });
  });

  it('F-269 · locked: no es «cambiada», con los segundos del bloqueo', async () => {
    beginResponse = { data: [await backupRow()], error: null };
    replaceResponse = { data: [{ status: 'locked', seconds_left: 1500, attempts_left: 0 }], error: null };
    const out = await changeBackupPassphrase(PASSPHRASE, NEW_PASSPHRASE, MEMBER, fast);
    expect(out).toEqual({ kind: 'locked', secondsLeft: 1500 });
  });

  it('F-269 · una respuesta sin fila o con un estado desconocido lanza (nunca se da por cambiada)', async () => {
    beginResponse = { data: [await backupRow()], error: null };
    replaceResponse = { data: null, error: null };
    await expect(changeBackupPassphrase(PASSPHRASE, NEW_PASSPHRASE, MEMBER, fast)).rejects.toThrow();
    beginResponse = { data: [await backupRow()], error: null };
    replaceResponse = { data: [{ status: 'raro', seconds_left: 0, attempts_left: 0 }], error: null };
    await expect(changeBackupPassphrase(PASSPHRASE, NEW_PASSPHRASE, MEMBER, fast)).rejects.toThrow();
  });

  it('si el servidor rechaza la sustitución, lanza', async () => {
    beginResponse = { data: [await backupRow()], error: null };
    otherError = { message: 'no' };
    await expect(changeBackupPassphrase(PASSPHRASE, NEW_PASSPHRASE, MEMBER, fast)).rejects.toThrow();
  });
});

describe('recoverKey · F-269: ya no sube el verificador de un backup anterior a 0053', () => {
  it('un backup sin verificador se recupera, pero no se llama a replace_key_backup', async () => {
    beginResponse = { data: [await backupRow(4, 0, false)], error: null };
    await expect(recoverKey(PASSPHRASE, MEMBER, fast)).resolves.toEqual({ kind: 'recovered' });
    expect(rpcCalls.map((c) => c.fn)).toEqual(['begin_key_recovery']);
    expect(currentKeyPair()).not.toBeNull();
  });

  it('un backup que ya lleva verificador no se toca', async () => {
    beginResponse = { data: [await backupRow(4, 0, true)], error: null };
    await recoverKey(PASSPHRASE, MEMBER, fast);
    expect(rpcCalls.map((c) => c.fn)).toEqual(['begin_key_recovery']);
  });
});

describe('discardKeyBackup', () => {
  it('llama a discard_key_backup y suelta el llavero', async () => {
    beginResponse = { data: [await backupRow()], error: null };
    await recoverKey(PASSPHRASE, MEMBER, fast);
    expect(currentKeyPair()).not.toBeNull();
    await discardKeyBackup('ana@alpha.test', 'su-contraseña');
    expect(withPassword).toHaveBeenCalledWith('ana@alpha.test', 'su-contraseña', expect.any(Function));
    expect(rpcCalls.at(-1)?.fn).toBe('discard_key_backup');
    expect(currentKeyPair()).toBeNull();
  });

  it('si falla, lanza y no suelta nada', async () => {
    beginResponse = { data: [await backupRow()], error: null };
    await recoverKey(PASSPHRASE, MEMBER, fast);
    otherError = { message: 'no' };
    await expect(discardKeyBackup('ana@alpha.test', 'su-contraseña')).rejects.toThrow('No se pudieron preparar');
    expect(currentKeyPair()).not.toBeNull();
  });

  it('con la contraseña mal no llama a la base, lo dice y no suelta nada', async () => {
    beginResponse = { data: [await backupRow()], error: null };
    await recoverKey(PASSPHRASE, MEMBER, fast);
    withPassword.mockRejectedValueOnce(new WrongPasswordError());
    await expect(discardKeyBackup('ana@alpha.test', 'otra')).rejects.toBeInstanceOf(WrongPasswordError);
    expect(rpcCalls.map((c) => c.fn)).not.toContain('discard_key_backup');
    expect(currentKeyPair()).not.toBeNull();
  });
});

/**
 * Corriente C · nivel 2 (F-265, `server-blind-storage#1` y `passphrase-rotation#1`).
 * La frase no sale del navegador en NINGUNA de las tres operaciones que hablan con el
 * servidor —abrir, recuperar y rotar—, ni en claro ni en bytes (hex y bytea), ni la
 * clave de envoltura derivada de ella. Y una rotación estrena sal e IV.
 */
describe('la frase no sale del navegador · abrir, recuperar y rotar', () => {
  const formas = (frase: string) => {
    const bytes = passphraseBytes(frase);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return [frase, hex, toBytea(bytes), btoa(String.fromCharCode(...bytes))];
  };
  const sinFrase = (frases: string[]) => {
    expect(rpcCalls.length).toBeGreaterThan(0); // sin llamadas, «no aparece» no mediría nada
    const wire = JSON.stringify(rpcCalls);
    for (const f of frases) for (const forma of formas(f)) expect(wire).not.toContain(forma);
  };

  it('openOwnBackup: la petición lleva el id y nada derivado de la frase', async () => {
    beginResponse = { data: [await backupRow()], error: null };
    await openOwnBackup(PASSPHRASE, MEMBER, fast);
    expect(rpcCalls.map((c) => c.fn)).toEqual(['begin_key_recovery']);
    sinFrase([PASSPHRASE]);
  });

  it('recoverKey: ni la frase ni su forma en bytes llegan al servidor', async () => {
    beginResponse = { data: [await backupRow()], error: null };
    await recoverKey(PASSPHRASE, MEMBER, fast);
    sinFrase([PASSPHRASE]);
  });

  it('changeBackupPassphrase: ni la vieja ni la nueva, en ninguna forma', async () => {
    beginResponse = { data: [await backupRow()], error: null };
    await changeBackupPassphrase(PASSPHRASE, NEW_PASSPHRASE, MEMBER, fast);
    sinFrase([PASSPHRASE, NEW_PASSPHRASE]);
  });

  it('una rotación estrena sal e IV (no reutiliza los del backup anterior)', async () => {
    const row = await backupRow();
    beginResponse = { data: [row], error: null };
    await changeBackupPassphrase(PASSPHRASE, NEW_PASSPHRASE, MEMBER, fast);
    const replace = rpcCalls.find((c) => c.fn === 'replace_key_backup')?.args as Record<string, string>;
    expect(replace.p_argon2_salt).not.toBe(row.argon2_salt);
    expect(replace.p_key_iv).not.toBe(row.key_iv);
    expect(replace.p_encrypted_key_blob).not.toBe(row.encrypted_key_blob);
  });
});
