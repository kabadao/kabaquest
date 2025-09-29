import { startRegistration, startAuthentication } from '@simplewebauthn/browser';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/types';
import type {
  PublicKeyCredentialRequestOptionsJSON,
  AuthenticationResponseJSON,
} from '@simplewebauthn/types';

class HttpError extends Error {
  status?: number;
  data?: unknown;

  constructor(message: string, status?: number, data?: unknown) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.data = data;
  }
}

const API_BASE = import.meta.env.VITE_API_BASE?.replace(/\/$/, '') ?? '';

function apiUrl(path: string) {
  return `${API_BASE}${path}`;
}

async function postJSON<T>(path: string, body: Record<string, unknown>) {
  const response = await fetch(apiUrl(path), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    credentials: 'include',
    body: JSON.stringify(body),
  });

  const text = await response.text();
  const hasBody = text.length > 0;
  let data: any = {};
  if (hasBody) {
    try {
      data = JSON.parse(text);
    } catch (error) {
      if (!response.ok) {
        throw new Error('Failed to parse error response');
      }
    }
  }

  if (!response.ok) {
    const message = data?.error || response.statusText || 'Request failed';
    throw new HttpError(message, response.status, data);
  }

  return data as T;
}

async function beginRegistration() {
  const payload = await postJSON<
    {
      userId: string;
      challenge: string;
    } & PublicKeyCredentialCreationOptionsJSON
  >('/api/passkey/register/begin', {});
  const { userId, ...options } = payload;

  return { userId, options: options as PublicKeyCredentialCreationOptionsJSON };
}

interface WalletResponse {
  state: 'pending' | 'ready' | 'failed';
  contractId?: string;
  version?: string;
  codeHash?: string;
  lastVerifiedAt?: string;
}

async function completeRegistration(params: {
  userId: string;
  credential: RegistrationResponseJSON;
}) {
  return postJSON<{
    verified: boolean;
    participant: ParticipantRecord;
    wallet?: WalletResponse;
    authToken?: string;
  }>('/api/passkey/register/complete', params);
}

async function beginAuthentication(body: { credentialId?: string; userId?: string }) {
  return postJSON<{
    userId: string;
  } & PublicKeyCredentialRequestOptionsJSON>('/api/passkey/authenticate/begin', body);
}

async function completeAuthentication(params: {
  userId: string;
  credential: AuthenticationResponseJSON;
}) {
  return postJSON<{
    verified: boolean;
    credentialId: string;
    participant: ParticipantRecord;
    wallet?: WalletResponse;
    authToken?: string;
  }>('/api/passkey/authenticate/complete', params);
}

export interface ParticipantRecord {
  id: string;
  userId: string;
  walletAddress?: string | null;
  displayName?: string | null;
  email?: string | null;
  questProgress?: Record<string, unknown>;
  walletContractId?: string | null;
}

export interface RegisterAndAuthenticateResult {
  participant: ParticipantRecord;
  credentialId: string;
  walletContractId?: string;
  mode: 'registered' | 'authenticated';
  authToken?: string;
}

export async function registerAndAuthenticate(): Promise<RegisterAndAuthenticateResult> {
  const { userId, options } = await beginRegistration();
  const credential = await startRegistration({ optionsJSON: options });

  try {
    const registrationResult = await completeRegistration({ userId, credential });
    if (!registrationResult.verified) {
      throw new Error('Registration could not be verified');
    }

    const participant = registrationResult.participant;
    const walletContractId = registrationResult.wallet?.contractId;
    const credentialId = credential.id;

    return {
      participant,
      credentialId,
      walletContractId,
      mode: 'registered',
      authToken: registrationResult.authToken,
    };
  } catch (error) {
    if (error instanceof HttpError && error.status === 409) {
      return authenticateExisting({ credentialId: credential.id, fallbackUserId: userId });
    }
    throw error;
  }
}

export async function authenticateExisting(params: {
  credentialId?: string;
  fallbackUserId?: string;
  storedUserId?: string | null;
} = {}): Promise<RegisterAndAuthenticateResult> {
  const { credentialId, fallbackUserId, storedUserId } = params;
  const authBegin = await beginAuthentication({
    credentialId,
    userId: storedUserId ?? fallbackUserId,
  });

  const { userId: challengeUserId, ...requestOptions } = authBegin;
  const authCredential = await startAuthentication({
    optionsJSON: requestOptions,
  });

  const authResult = await completeAuthentication({
    userId: challengeUserId,
    credential: authCredential,
  });

  if (!authResult.verified) {
    throw new Error('Authentication failed');
  }

  return {
    participant: authResult.participant,
    credentialId: authResult.credentialId,
    walletContractId: authResult.wallet?.contractId,
    mode: 'authenticated',
    authToken: authResult.authToken,
  };
}
