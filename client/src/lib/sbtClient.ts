const API_BASE = import.meta.env.VITE_API_BASE?.replace(/\/$/, "") ?? "";

export class SbtApiError extends Error {
  status?: number;
  details?: unknown;

  constructor(message: string, status?: number, details?: unknown) {
    super(message);
    this.name = "SbtApiError";
    this.status = status;
    this.details = details;
  }
}

function makeUrl(path: string, params?: Record<string, string | undefined>) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  let url = API_BASE ? `${API_BASE}${normalizedPath}` : normalizedPath;

  if (params && Object.keys(params).length > 0) {
    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== "") {
        searchParams.append(key, value);
      }
    }
    const query = searchParams.toString();
    if (query) {
      url += `?${query}`;
    }
  }

  return url;
}

async function parseJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text) {
    return {} as T;
  }

  try {
    return JSON.parse(text) as T;
  } catch (error) {
    throw new SbtApiError("Failed to parse response from server", response.status, text);
  }
}

async function getJSON<T>(path: string, params?: Record<string, string | undefined>): Promise<T> {
  const response = await fetch(makeUrl(path, params), {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    credentials: "include",
  });

  const data = await parseJson<T>(response);

  if (!response.ok) {
    const message = (data as any)?.error || response.statusText || "Request failed";
    throw new SbtApiError(message, response.status, data);
  }

  return data;
}

async function postJSON<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const response = await fetch(makeUrl(path), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    credentials: "include",
    body: JSON.stringify(body),
  });

  const data = await parseJson<T>(response);

  if (!response.ok) {
    const message = (data as any)?.error || response.statusText || "Request failed";
    throw new SbtApiError(message, response.status, data);
  }

  return data;
}

export interface HasClaimedResponse {
  claimed: boolean;
  participantId?: string;
  tokenId?: string;
  mintedAt?: string;
  revokedAt?: string | null;
  reason?: string;
}

export interface MintRequest {
  participantId: string;
  walletAddress?: string;
  eventId?: string;
  metadataCid: string;
  metadataSha256: string;
  pinProvider?: string;
  pinRequestId?: string;
}

export interface MintResponse {
  success?: boolean;
  tokenId: string;
  contractId: string;
  participantId: string;
  eventId: string;
  metadataCid: string;
  metadataSha256?: string;
  mintedAt?: string;
  txHash?: string | null;
}

export interface ProofResponse {
  tokenId: string;
  metadataCid: string;
  issuedAt: number;
  revoked: boolean;
}

export async function fetchHasClaimed(params: {
  eventId: string;
  walletAddress?: string;
  participantId?: string;
}): Promise<HasClaimedResponse> {
  return getJSON<HasClaimedResponse>("/api/sbt/has-claimed", params);
}

export async function mintSbt(body: MintRequest): Promise<MintResponse> {
  return postJSON<MintResponse>("/api/sbt/mint", { ...body });
}

export async function fetchProof(params: {
  eventId: string;
  owner: string;
}): Promise<ProofResponse> {
  return getJSON<ProofResponse>("/api/sbt/proof", params);
}
