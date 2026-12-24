import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const COOKIE_NAME = 'deskflow_session';
const DEFAULT_USER = { id: 'owner', name: 'Workspace', canManage: true };

export async function createAuth(directory) {
  const password = (process.env.DESKFLOW_PASSWORD || '').trim();
  let secret = (process.env.DESKFLOW_SESSION_SECRET || '').trim();
  if (!secret) {
    const secretFile = join(directory, '.secret');
    try {
      secret = (await readFile(secretFile, 'utf8')).trim();
    } catch {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      secret = randomBytes(32).toString('hex');
      await writeFile(secretFile, secret + '\n', { mode: 0o600 });
    }
  }

  function sign(payload) {
    return createHmac('sha256', secret).update(payload).digest('base64url');
  }

  function issueSessionCookie(secure) {
    const exp = Date.now() + 30 * 24 * 3600 * 1000;
    const raw = `owner.${exp}`;
    const value = `${raw}.${sign(raw)}`;
    return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}${secure ? '; Secure' : ''}`;
  }

  function clearSessionCookie() {
    return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  }

  function verifyCookie(cookieHeader = '') {
    if (!password) return DEFAULT_USER;
    const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
    if (!match) return null;
    const parts = match[1].split('.');
    if (parts.length !== 3) return null;
    const [uid, expStr, sig] = parts;
    const exp = Number(expStr);
    if (uid !== 'owner' || !Number.isFinite(exp) || exp < Date.now()) return null;
    const expected = sign(`${uid}.${expStr}`);
    const a = Buffer.from(sig), b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return DEFAULT_USER;
  }

  function verifyPassword(input) {
    if (!password) return true;
    if (typeof input !== 'string') return false;
    const a = Buffer.from(input), b = Buffer.from(password);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  function issueWriteToken(principal) {
    const slot = Math.floor(Date.now() / (10 * 60 * 1000));
    return `${slot}.${sign(`write:${principal}:${slot}`)}`;
  }

  function verifyWriteToken(principal, token) {
    if (typeof token !== 'string') return false;
    const [slotStr, sig] = token.split('.');
    const slot = Number(slotStr);
    const current = Math.floor(Date.now() / (10 * 60 * 1000));
    if (!Number.isInteger(slot) || Math.abs(current - slot) > 2 || !sig) return false;
    const expected = sign(`write:${principal}:${slot}`);
    const a = Buffer.from(sig), b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  return {
    passwordEnabled: Boolean(password),
    verifyCookie,
    verifyPassword,
    issueSessionCookie,
    clearSessionCookie,
    issueWriteToken,
    verifyWriteToken,
  };
}
