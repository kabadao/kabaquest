import { Buffer } from 'buffer';

let inMemoryToken: string | null = null;

const STORAGE_KEY = 'participantAuthToken';

if (typeof window !== 'undefined' && !(window as any).Buffer) {
  (window as any).Buffer = Buffer;
}

type ParticipantTokenPayload = {
  sub: string;
  participantId: string;
  userId: string;
  walletAddress?: string | null;
  walletContractId?: string | null;
  credentialId?: string | null;
  displayName?: string | null;
  questProgress?: Record<string, unknown> | null;
  exp: number;
  iat: number;
};

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (padded.length % 4)) % 4;
  const normalized = padded + '='.repeat(padLength);
  try {
    if (typeof globalThis.atob === 'function') {
      return decodeURIComponent(
        globalThis.atob(normalized)
          .split('')
          .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`)
          .join(''),
      );
    }
  } catch {
    // fall through to Buffer decode
  }
  try {
    return Buffer.from(normalized, 'base64').toString('utf8');
  } catch {
    return '';
  }
}

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(STORAGE_KEY);
  }
}

export function getAuthToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  if (typeof window === 'undefined') return null;
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored) {
    inMemoryToken = stored;
    return stored;
  }
  return null;
}

export function clearAuthToken() {
  setAuthToken(null);
}

export function decodeAuthToken(token: string): ParticipantTokenPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const payloadJson = base64UrlDecode(parts[1] ?? '');
  if (!payloadJson) return null;
  try {
    return JSON.parse(payloadJson) as ParticipantTokenPayload;
  } catch {
    return null;
  }
}

export function loadStoredAuthToken(): { token: string; payload: ParticipantTokenPayload } | null {
  const token = getAuthToken();
  if (!token) return null;
  const payload = decodeAuthToken(token);
  if (!payload) {
    clearAuthToken();
    return null;
  }
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (payload.exp <= nowSeconds) {
    clearAuthToken();
    return null;
  }
  return { token, payload };
}
