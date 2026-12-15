const LOCAL_HASH_KEY = 'epino_admin_hash_v1';
const SESSION_TOKEN_KEY = 'epino_admin_session_v1';

export async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function getConfiguredEnvHash(): string | null {
  const raw = import.meta.env.VITE_ADMIN_PASSCODE_HASH;
  if (typeof raw === 'string' && raw.trim().length >= 32) {
    return raw.trim().toLowerCase();
  }
  return null;
}

export function hasInitializedPasscode(): boolean {
  return Boolean(getConfiguredEnvHash() || localStorage.getItem(LOCAL_HASH_KEY));
}

export async function setupLocalAdminPasscode(passcode: string): Promise<void> {
  const digest = await sha256Hex(passcode);
  localStorage.setItem(LOCAL_HASH_KEY, digest);
  sessionStorage.setItem(SESSION_TOKEN_KEY, digest);
}

export async function verifyAdminPasscode(passcode: string): Promise<boolean> {
  const expected = getConfiguredEnvHash() || localStorage.getItem(LOCAL_HASH_KEY);
  if (!expected) return false;
  const candidate = await sha256Hex(passcode);
  if (candidate === expected) {
    sessionStorage.setItem(SESSION_TOKEN_KEY, expected);
    return true;
  }
  return false;
}

export function isAdminAuthenticated(): boolean {
  const expected = getConfiguredEnvHash() || localStorage.getItem(LOCAL_HASH_KEY);
  const session = sessionStorage.getItem(SESSION_TOKEN_KEY);
  return Boolean(expected && session && session === expected);
}

export function getAdminSessionToken(): string | null {
  return sessionStorage.getItem(SESSION_TOKEN_KEY);
}

export function logoutAdmin(): void {
  sessionStorage.removeItem(SESSION_TOKEN_KEY);
}
