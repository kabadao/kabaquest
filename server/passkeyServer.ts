import {
  generateRegistrationOptions as _generateRegistrationOptions,
  generateAuthenticationOptions as _generateAuthenticationOptions,
  verifyRegistrationResponse as _verifyRegistrationResponse,
  verifyAuthenticationResponse as _verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import type {
  GenerateRegistrationOptionsOpts,
  GenerateAuthenticationOptionsOpts,
  RegistrationResponseJSON,
  AuthenticationResponseJSON,
  VerifyRegistrationResponseOpts,
  VerifyAuthenticationResponseOpts,
} from '@simplewebauthn/server';

type Authenticator = {
  credentialID: Buffer;
  credentialPublicKey: Buffer;
  counter: number;
  transports?: AuthenticatorTransport[];
};

type AuthenticatorTransport = 'usb' | 'ble' | 'nfc' | 'internal' | 'hybrid' | 'cable' | 'smart-card' | string;

type ChallengeRecord = { challenge: string; expiresAt: number; used: boolean };
class InMemoryPasskeyStore {
  public challengesByUser = new Map<string, ChallengeRecord>();
  public authenticatorsByUser = new Map<string, Authenticator>();
}

export class PasskeyServerService {
  private rpID: string;
  private rpName: string;
  private origin: string;
  private store: InMemoryPasskeyStore;
  private allowedRpIds: Set<string>;
  private allowedOrigins: Set<string>;

  constructor() {
    this.rpID = process.env.PASSKEY_RP_ID || 'localhost';
    this.origin = process.env.PASSKEY_ORIGIN || 'http://localhost:3000';
    this.rpName = 'KabaQuest';
    this.store = new InMemoryPasskeyStore();

    // Allowlist enforcement
    this.allowedRpIds = new Set(
      (process.env.PASSKEY_ALLOWED_RP_IDS || this.rpID)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    );
    this.allowedOrigins = new Set(
      (process.env.PASSKEY_ALLOWED_ORIGINS || this.origin)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    );

    if (!this.allowedRpIds.has(this.rpID)) {
      throw new Error(`Configured RP_ID not allowed: ${this.rpID}`);
    }
    if (!this.allowedOrigins.has(this.origin)) {
      throw new Error(`Configured ORIGIN not allowed: ${this.origin}`);
    }
  }

  public generateRegistrationOptions(userId: string) {
    const opts: GenerateRegistrationOptionsOpts = {
      rpName: this.rpName,
      rpID: this.rpID,
      userName: userId,
      userDisplayName: userId,
      timeout: 120000,
      attestationType: 'none',
      excludeCredentials: [],
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'required',
        authenticatorAttachment: 'platform',
      },
    };

    return _generateRegistrationOptions(opts).then((options) => {
      this.store.challengesByUser.set(userId, {
        challenge: options.challenge,
        expiresAt: Date.now() + 120_000,
        used: false,
      });
      return options;
    });
  }

  public async verifyRegistration(userId: string, credential: RegistrationResponseJSON) {
    const rec = this.store.challengesByUser.get(userId);
    if (!rec || rec.used || Date.now() > rec.expiresAt) {
      throw new Error('Invalid or expired challenge');
    }

    const opts: VerifyRegistrationResponseOpts = {
      response: credential,
      expectedChallenge: rec.challenge,
      expectedOrigin: this.origin,
      expectedRPID: this.rpID,
    };

    const verification = await _verifyRegistrationResponse(opts);
    if (verification.verified && verification.registrationInfo) {
      const { credential } = verification.registrationInfo;
      this.store.authenticatorsByUser.set(userId, {
        credentialID: Buffer.from(credential.id, 'base64url'),
        credentialPublicKey: Buffer.from(credential.publicKey),
        counter: credential.counter,
      });
      // One-time consumption
      this.store.challengesByUser.set(userId, { ...rec, used: true });
      this.store.challengesByUser.delete(userId);
    }

    // Attach minimal metadata for downstream persistence (rp_id, origin, aaguid, passkey_id_hash)
    try {
      const aaguid = (verification as any)?.registrationInfo?.aaguid;
      const idB64 = (verification as any)?.registrationInfo?.credential?.id as string | undefined;
      const idBuf = idB64 ? Buffer.from(idB64, 'base64url') : undefined;
      const passkeyIdHash = idBuf ? require('node:crypto').createHash('sha256').update(idBuf).digest('hex') : undefined;
      (verification as any).extra = {
        rpId: this.rpID,
        origin: this.origin,
        aaguid,
        passkeyIdHash,
      };
    } catch {
      // ignore extra enrichment failures
    }
    return verification;
  }

  public generateAuthenticationOptions(params: { challengeUserId?: string; allowCredentialIds?: string[] } = {}) {
    const { challengeUserId, allowCredentialIds } = params;
    const allowCredentials = (allowCredentialIds ?? []).map((id) => ({ id, type: 'public-key' as const }));

    const opts: GenerateAuthenticationOptionsOpts = {
      rpID: this.rpID,
      timeout: 120000,
      userVerification: 'required',
      allowCredentials,
    };

    return _generateAuthenticationOptions(opts).then((options) => {
      const userForChallenge =
        challengeUserId || `auth_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      this.store.challengesByUser.set(userForChallenge, {
        challenge: options.challenge,
        expiresAt: Date.now() + 120_000,
        used: false,
      });
      return { userId: userForChallenge, options };
    });
  }

  public async verifyAuthentication(params: {
    challengeUserId: string;
    credential: AuthenticationResponseJSON;
    expectedCredential: { credentialId: string; publicKey: string; counter: number };
  }) {
    const { challengeUserId, credential, expectedCredential } = params;

    const rec = this.store.challengesByUser.get(challengeUserId);
    if (!rec || rec.used || Date.now() > rec.expiresAt) throw new Error('Invalid or expired challenge');

    const opts: VerifyAuthenticationResponseOpts = {
      response: credential,
      expectedChallenge: rec.challenge,
      expectedOrigin: this.origin,
      expectedRPID: this.rpID,
      credential: {
        id: expectedCredential.credentialId,
        publicKey: new Uint8Array(Buffer.from(expectedCredential.publicKey, 'base64')),
        counter: expectedCredential.counter,
      },
    };

    const verification = await _verifyAuthenticationResponse(opts);
    if (verification.verified) {
      // One-time consumption
      this.store.challengesByUser.set(challengeUserId, { ...rec, used: true });
      this.store.challengesByUser.delete(challengeUserId);
    }
    return verification;
  }
}

export const passkeyServer = new PasskeyServerService();

