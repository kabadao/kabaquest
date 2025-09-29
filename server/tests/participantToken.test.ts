import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { signParticipantToken, verifyParticipantToken, ParticipantTokenError } from '../auth/participantToken';
import { resetParticipantAuthConfigCache } from '../config/auth';

const SECRET = 'test-secret-for-participant-jwt-2025';

beforeEach(() => {
  process.env.PARTICIPANT_JWT_SECRET = SECRET;
  process.env.PARTICIPANT_JWT_TTL_SECONDS = '3600';
  resetParticipantAuthConfigCache();
});

afterEach(() => {
  delete process.env.PARTICIPANT_JWT_SECRET;
  delete process.env.PARTICIPANT_JWT_TTL_SECONDS;
  resetParticipantAuthConfigCache();
});

describe('participant tokens', () => {
  it('signs and verifies payload', () => {
    const token = signParticipantToken({
      participantId: '11111111-1111-1111-1111-111111111111',
      userId: '22222222-2222-2222-2222-222222222222',
      walletAddress: 'GDIWB7IRBZ4XTWIYPKHQMMS4JGCPYKD3SJMFJFEYVYDGU7M5JZS5VSN4',
      walletContractId: 'CCXCFFCGLORY7WYEUUKFDUN7DTA23CR4VPJVYAFM7NAV23324U43SBGL',
      credentialId: 'cred123',
      displayName: 'Tester',
      questProgress: { quest1_wallet_created: true },
    });

    const claims = verifyParticipantToken(token);
    expect(claims.participantId).toBe('11111111-1111-1111-1111-111111111111');
    expect(claims.userId).toBe('22222222-2222-2222-2222-222222222222');
    expect(claims.walletAddress).toContain('GDIWB7IRB');
    expect(claims.questProgress?.quest1_wallet_created).toBe(true);
    expect(claims.iat).toBeGreaterThan(0);
    expect(claims.exp).toBeGreaterThan(claims.iat);
  });

  it('throws when token expired', () => {
    const token = signParticipantToken({
      participantId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      userId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
    }, { expiresInSeconds: 1 });

    const originalNow = Date.now;
    Date.now = () => originalNow() + 5000;
    try {
      expect(() => verifyParticipantToken(token)).toThrow(ParticipantTokenError);
    } finally {
      Date.now = originalNow;
    }
  });
});
