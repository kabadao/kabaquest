use soroban_sdk::{panic_with_error, xdr::ToXdr, Address, Bytes, BytesN, Env, String};

use crate::constants::CID_VERSION_V1;
use crate::error::PoapSbtError;
use crate::storage::{read_admin, read_claimed};

pub fn ensure_admin(env: &Env, caller: &Address) {
    let stored =
        read_admin(env).unwrap_or_else(|| panic_with_error!(env, PoapSbtError::NotAuthorized));
    if stored != *caller {
        panic_with_error!(env, PoapSbtError::NotAuthorized);
    }
}

pub fn validate_not_claimed(
    env: &Env,
    event_id: &BytesN<16>,
    owner: &Address,
) -> Result<(), PoapSbtError> {
    if read_claimed(env, event_id, owner) {
        return Err(PoapSbtError::AlreadyClaimed);
    }
    Ok(())
}

pub fn compute_token_id(env: &Env, event_id: &BytesN<16>, owner: &Address) -> BytesN<32> {
    let mut payload = Bytes::new(env);
    let event_bytes: Bytes = event_id.clone().into();
    let owner_bytes = owner.to_xdr(env);

    payload.append(&event_bytes);
    payload.append(&owner_bytes);

    env.crypto().sha256(&payload).into()
}

pub fn validate_cid_v1(env: &Env, cid: &String) -> Result<(), PoapSbtError> {
    if cid.is_empty() {
        return Err(PoapSbtError::MetadataCidInvalid);
    }

    let cid_bytes = cid.to_bytes();
    if cid_bytes.len() < 2 {
        return Err(PoapSbtError::MetadataCidInvalid);
    }

    let prefix = match cid_bytes.get(0) {
        Some(value) => value,
        None => return Err(PoapSbtError::MetadataCidInvalid),
    };
    let normalized_prefix = normalize_ascii_letter(prefix);
    if normalized_prefix != b'b' {
        return Err(PoapSbtError::MetadataCidInvalid);
    }

    let decoded = decode_base32(env, &cid_bytes)?;

    if decoded.len() < 4 {
        return Err(PoapSbtError::MetadataCidInvalid);
    }

    if decoded.get(0) != Some(CID_VERSION_V1) {
        return Err(PoapSbtError::MetadataCidInvalid);
    }

    let mut offset: u32 = 1;
    let _codec = read_varint(&decoded, &mut offset)?;
    let _hash_func = read_varint(&decoded, &mut offset)?;
    let digest_len = read_varint(&decoded, &mut offset)?;

    if digest_len == 0 {
        return Err(PoapSbtError::MetadataCidInvalid);
    }

    let remaining = decoded.len().saturating_sub(offset);
    if remaining != digest_len as u32 {
        return Err(PoapSbtError::MetadataCidInvalid);
    }

    Ok(())
}

pub fn decode_base32(env: &Env, cid_bytes: &Bytes) -> Result<Bytes, PoapSbtError> {
    let mut output = Bytes::new(env);
    let len = cid_bytes.len();
    if len <= 1 {
        return Err(PoapSbtError::MetadataCidInvalid);
    }

    let mut buffer: u64 = 0;
    let mut bits_left: u32 = 0;
    let mut idx: u32 = 1; // skip multibase prefix

    while idx < len {
        let raw = match cid_bytes.get(idx) {
            Some(value) => value,
            None => return Err(PoapSbtError::MetadataCidInvalid),
        };
        let value = match base32_value(raw) {
            Some(v) => v as u64,
            None => return Err(PoapSbtError::MetadataCidInvalid),
        };

        buffer = (buffer << 5) | value;
        bits_left += 5;

        while bits_left >= 8 {
            bits_left -= 8;
            let byte = ((buffer >> bits_left) & 0xFF) as u8;
            output.push_back(byte);
        }

        if bits_left > 0 {
            let mask = (1u64 << bits_left) - 1;
            buffer &= mask;
        } else {
            buffer = 0;
        }

        idx += 1;
    }

    if bits_left > 0 && (buffer != 0) {
        return Err(PoapSbtError::MetadataCidInvalid);
    }

    if output.is_empty() {
        return Err(PoapSbtError::MetadataCidInvalid);
    }

    Ok(output)
}

pub fn read_varint(bytes: &Bytes, offset: &mut u32) -> Result<u64, PoapSbtError> {
    let len = bytes.len();
    let mut shift: u32 = 0;
    let mut value: u64 = 0;

    while *offset < len {
        let byte = match bytes.get(*offset) {
            Some(value) => value,
            None => return Err(PoapSbtError::MetadataCidInvalid),
        };
        *offset += 1;

        value |= ((byte & 0x7F) as u64) << shift;

        if (byte & 0x80) == 0 {
            return Ok(value);
        }

        shift += 7;
        if shift > 63 {
            return Err(PoapSbtError::MetadataCidInvalid);
        }
    }

    Err(PoapSbtError::MetadataCidInvalid)
}

pub fn base32_value(raw: u8) -> Option<u8> {
    let lower = normalize_ascii_letter(raw);
    match lower {
        b'a'..=b'z' => Some(lower - b'a'),
        b'2'..=b'7' => Some(26 + (lower - b'2')),
        _ => None,
    }
}

pub fn normalize_ascii_letter(byte: u8) -> u8 {
    if byte.is_ascii_uppercase() {
        byte + 32
    } else {
        byte
    }
}
