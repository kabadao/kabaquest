import { createHash, randomBytes } from 'crypto';
import { StrKey } from '@stellar/stellar-base';

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;
const CID_V1_REGEX = /^[a-z0-9]+$/i;
const DEFAULT_FAKE_HASH_LENGTH = 64;

export function assertUuidV4(value: string, fieldName: string): string {
  const trimmed = value?.trim();
  if (!trimmed || !UUID_REGEX.test(trimmed)) {
    throw new Error(`${fieldName} must be a RFC4122 UUID (received "${value}")`);
  }
  return trimmed.toLowerCase();
}

export function eventIdToBytes(eventId: string): Buffer {
  const normalised = assertUuidV4(eventId, 'eventId').replace(/-/g, '');
  return Buffer.from(normalised, 'hex');
}

export function decodeStellarAddress(address: string): Buffer {
  if (!address) {
    throw new Error('owner address is required');
  }
  if (address.startsWith('C')) {
    return Buffer.from(StrKey.decodeContract(address));
  }
  if (address.startsWith('G')) {
    return Buffer.from(StrKey.decodeEd25519PublicKey(address));
  }
  throw new Error(`Unsupported Stellar address prefix for "${address}"`);
}

export function computeTokenId(eventId: string, ownerAddress: string): string {
  const eventBytes = eventIdToBytes(eventId);
  const ownerBytes = decodeStellarAddress(ownerAddress);
  const payload = Buffer.concat([eventBytes, ownerBytes]);
  return createHash('sha256').update(payload).digest('hex');
}

export function isCidV1(cid: string): boolean {
  if (!cid) return false;
  const trimmed = cid.trim();
  if (trimmed.length < 5) return false;
  if (!CID_V1_REGEX.test(trimmed)) return false;
  // CID v1 default base32 lower-case typically starts with 'b', but allow variations for compatibility.
  return true;
}

export function assertCidV1(cid: string, fieldName = 'metadataCid'): string {
  if (!isCidV1(cid)) {
    throw new Error(`${fieldName} must be a CID v1 string`);
  }
  return cid;
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

export function randomTxHash(length: number = DEFAULT_FAKE_HASH_LENGTH): string {
  return randomBytes(length / 2).toString('hex');
}

/**
 * UUID v4 (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx) を 16バイトHEX（32桁）へ変換
 */
export function uuidToHex16(uuid: string): string {
  return assertUuidV4(uuid, 'eventId').replace(/-/g, '').toLowerCase();
}
