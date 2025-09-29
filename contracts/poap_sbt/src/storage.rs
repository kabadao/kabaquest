use soroban_sdk::{Address, BytesN, Env, String};

use crate::types::{DataKey, EventMeta, TokenMetadata};

pub fn read_admin(env: &Env) -> Option<Address> {
    env.storage().persistent().get(&DataKey::Admin)
}

pub fn write_admin(env: &Env, admin: &Address) {
    env.storage().persistent().set(&DataKey::Admin, admin);
}

pub fn read_owner(env: &Env, token_id: &BytesN<32>) -> Option<Address> {
    env.storage()
        .persistent()
        .get(&DataKey::Owner(token_id.clone()))
}

pub fn write_owner(env: &Env, token_id: &BytesN<32>, owner: &Address) {
    env.storage()
        .persistent()
        .set(&DataKey::Owner(token_id.clone()), owner);
}

pub fn read_metadata(env: &Env, token_id: &BytesN<32>) -> Option<TokenMetadata> {
    env.storage()
        .persistent()
        .get(&DataKey::TokenMetadata(token_id.clone()))
}

pub fn write_metadata(env: &Env, token_id: &BytesN<32>, metadata: &TokenMetadata) {
    env.storage()
        .persistent()
        .set(&DataKey::TokenMetadata(token_id.clone()), metadata);
}

pub fn read_claimed(env: &Env, event_id: &BytesN<16>, owner: &Address) -> bool {
    env.storage()
        .persistent()
        .get(&DataKey::ClaimsPerEvent(event_id.clone(), owner.clone()))
        .unwrap_or(false)
}

pub fn write_claimed(env: &Env, event_id: &BytesN<16>, owner: &Address) {
    env.storage().persistent().set(
        &DataKey::ClaimsPerEvent(event_id.clone(), owner.clone()),
        &true,
    );
}

pub fn read_contract_meta_cid(env: &Env) -> Option<String> {
    env.storage().persistent().get(&DataKey::ContractMetaCid)
}

pub fn write_contract_meta_cid(env: &Env, cid: &String) {
    env.storage()
        .persistent()
        .set(&DataKey::ContractMetaCid, cid);
}

pub fn read_contract_event_id(env: &Env) -> Option<BytesN<16>> {
    env.storage().persistent().get(&DataKey::ContractEventId)
}

pub fn write_contract_event_id(env: &Env, event_id: &BytesN<16>) {
    env.storage()
        .persistent()
        .set(&DataKey::ContractEventId, event_id);
}

pub fn read_contract_meta_sha256(env: &Env) -> Option<String> {
    env.storage().persistent().get(&DataKey::ContractMetaSha256)
}

pub fn write_contract_meta_sha256(env: &Env, sha256: &String) {
    env.storage()
        .persistent()
        .set(&DataKey::ContractMetaSha256, sha256);
}

pub fn read_event_meta(env: &Env, event_id: &BytesN<16>) -> Option<EventMeta> {
    env.storage()
        .persistent()
        .get(&DataKey::EventMeta(event_id.clone()))
}

pub fn write_event_meta(env: &Env, event_id: &BytesN<16>, meta: &EventMeta) {
    env.storage()
        .persistent()
        .set(&DataKey::EventMeta(event_id.clone()), meta);
}
