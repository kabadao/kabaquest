import { createHmac, timingSafeEqual } from 'node:crypto';
import { getParticipantAuthConfig } from '../config/auth';

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (padded.length % 4)) % 4;
  const normalized = padded + '='.repeat(padLength);
  return Buffer.from(normalized, 'base64');
}

export interface ParticipantAuthClaims {
  sub: string;
  participantId: string;
  userId: string;
  walletAddress?: string | null;
  walletContractId?: string | null;
  credentialId?: string | null;
  displayName?: string | null;
  questProgress?: Record<string, unknown> | null;
  iat: number;
  exp: number;
  tokenVersion?: number;
}

export interface ParticipantAuthData {
  participantId: string;
  userId: string;
  walletAddress?: string | null;
  walletContractId?: string | null;
  credentialId?: string | null;
  displayName?: string | null;
  questProgress?: Record<string, unknown> | null;
  tokenVersion?: number;
}

export class ParticipantTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ParticipantTokenError';
  }
}

export function signParticipantToken(data: ParticipantAuthData, options?: { expiresInSeconds?: number }): string {
  const config = getParticipantAuthConfig();
  const header = { alg: 'HS256', typ: 'JWT' };
  const issuedAt = Math.floor(Date.now() / 1000);
  const ttl = options?.expiresInSeconds ?? config.participantJwtTtlSeconds;
  const payload: ParticipantAuthClaims = {
    sub: data.participantId,
    participantId: data.participantId,
    userId: data.userId,
    walletAddress: data.walletAddress ?? null,
    walletContractId: data.walletContractId ?? null,
    credentialId: data.credentialId ?? null,
    displayName: data.displayName ?? null,
    questProgress: data.questProgress ?? null,
    tokenVersion: data.tokenVersion,
    iat: issuedAt,
    exp: issuedAt + ttl,
  };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const unsigned = `${encodedHeader}.${encodedPayload}`;
  const signature = createHmac('sha256', config.participantJwtSecret).update(unsigned).digest();
  const encodedSignature = base64UrlEncode(signature);
  return `${unsigned}.${encodedSignature}`;
}

export function verifyParticipantToken(token: string): ParticipantAuthClaims {
  if (!token || typeof token !== 'string') {
    throw new ParticipantTokenError('token_missing');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new ParticipantTokenError('token_malformed');
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;

  try {
    const headerJson = base64UrlDecode(encodedHeader).toString('utf8');
    const header = JSON.parse(headerJson);
    if (header.alg !== 'HS256' || header.typ !== 'JWT') {
      throw new ParticipantTokenError('token_unsupported');
    }
  } catch (error) {
    if (error instanceof ParticipantTokenError) throw error;
    throw new ParticipantTokenError('token_malformed');
  }

  let payload: ParticipantAuthClaims;
  try {
    const payloadJson = base64UrlDecode(encodedPayload).toString('utf8');
    payload = JSON.parse(payloadJson) as ParticipantAuthClaims;
  } catch {
    throw new ParticipantTokenError('token_malformed');
  }

  const config = getParticipantAuthConfig();
  const unsigned = `${encodedHeader}.${encodedPayload}`;
  const expectedSig = createHmac('sha256', config.participantJwtSecret).update(unsigned).digest();
  const providedSig = base64UrlDecode(encodedSignature);

  if (expectedSig.length !== providedSig.length || !timingSafeEqual(expectedSig, providedSig)) {
    throw new ParticipantTokenError('token_signature_invalid');
  }

  const now = Math.floor(Date.now() / 1000);
  if (payload.exp <= now) {
    throw new ParticipantTokenError('token_expired');
  }

  if (!payload.participantId || !payload.userId) {
    throw new ParticipantTokenError('token_payload_invalid');
  }

  return payload;
}
