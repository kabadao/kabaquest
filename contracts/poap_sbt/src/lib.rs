#![no_std]
use soroban_sdk::{
    contract, contractimpl, contractmeta, panic_with_error, Address, BytesN, Env, String,
};

pub mod constants;
pub mod error;
pub mod events;
pub mod policy;
pub mod storage;
pub mod types;

pub use error::PoapSbtError;
pub use events::MintedEvent;
pub use types::{MetadataView, ProofView, TokenMetadata};

use events::emit_minted;
use policy::{compute_token_id, ensure_admin, validate_cid_v1, validate_not_claimed};
use storage::{
    read_claimed, read_metadata, read_owner, write_admin, write_claimed, write_contract_event_id,
    write_contract_meta_cid, write_contract_meta_sha256, write_event_meta, write_metadata,
    write_owner,
};

#[contract]
pub struct PoapSbt;

// Contract metadata: required by network checks during deploy
contractmeta!(
    key = "MetadataCid",
    val = "bafybeigdyrzt5bprxhknsqn27gnwyerkd47lefel55pmtltkrq3w5uqw4e"
);
contractmeta!(key = "EventId", val = "00000000000000000000000000000000");
contractmeta!(key = "MetadataSha256", val = "demo-metadata-sha256");

#[contractimpl]
impl PoapSbt {
    pub fn __constructor(env: Env, admin: Address) {
        admin.require_auth();
        write_admin(&env, &admin);
    }

    pub fn init_metadata(
        env: Env,
        admin: Address,
        cid: String,
        event_id: BytesN<16>,
        sha256: String,
    ) {
        admin.require_auth();
        ensure_admin(&env, &admin);
        write_contract_meta_cid(&env, &cid);
        write_contract_event_id(&env, &event_id);
        write_contract_meta_sha256(&env, &sha256);
    }

    pub fn set_event_meta(
        env: Env,
        admin: Address,
        event_id: BytesN<16>,
        cid: String,
        sha256: String,
    ) {
        admin.require_auth();
        ensure_admin(&env, &admin);
        write_event_meta(&env, &event_id, &types::EventMeta { cid, sha256 });
    }

    pub fn mint(
        env: Env,
        caller: Address,
        event_id: BytesN<16>,
        owner: Address,
        metadata_cid: String,
    ) -> BytesN<32> {
        caller.require_auth();
        ensure_admin(&env, &caller);

        if let Err(code) = validate_cid_v1(&env, &metadata_cid) {
            panic_with_error!(&env, code);
        }
        if let Err(code) = validate_not_claimed(&env, &event_id, &owner) {
            panic_with_error!(&env, code);
        }

        let token_id = compute_token_id(&env, &event_id, &owner);
        if read_owner(&env, &token_id).is_some() {
            panic_with_error!(&env, PoapSbtError::AlreadyClaimed);
        }

        let issued_at = env.ledger().timestamp();
        let metadata = TokenMetadata::new(event_id.clone(), metadata_cid.clone(), issued_at);

        write_owner(&env, &token_id, &owner);
        write_metadata(&env, &token_id, &metadata);
        write_claimed(&env, &event_id, &owner);

        emit_minted(&env, &event_id, &owner, &token_id, &metadata_cid, issued_at);

        token_id
    }

    pub fn has_claimed(env: Env, event_id: BytesN<16>, owner: Address) -> bool {
        read_claimed(&env, &event_id, &owner)
    }

    pub fn get_metadata(env: Env, token_id: BytesN<32>) -> MetadataView {
        let metadata = read_metadata(&env, &token_id)
            .ok_or(PoapSbtError::TokenNotFound)
            .unwrap_or_else(|err| panic_with_error!(&env, err));

        MetadataView {
            event_id: metadata.event_id,
            metadata_cid: metadata.metadata_cid,
            issued_at: metadata.issued_at,
            revoked: false,
            revoked_at: None,
        }
    }

    pub fn get_owner(env: Env, token_id: BytesN<32>) -> Address {
        read_owner(&env, &token_id)
            .ok_or(PoapSbtError::TokenNotFound)
            .unwrap_or_else(|err| panic_with_error!(&env, err))
    }

    pub fn get_proof(env: Env, event_id: BytesN<16>, owner: Address) -> ProofView {
        let token_id = compute_token_id(&env, &event_id, &owner);
        let metadata = read_metadata(&env, &token_id)
            .ok_or(PoapSbtError::TokenNotFound)
            .unwrap_or_else(|err| panic_with_error!(&env, err));

        ProofView {
            token_id,
            metadata_cid: metadata.metadata_cid,
            issued_at: metadata.issued_at,
            revoked: false,
        }
    }

    // 互換関数は提供しない（SBTの最小APIに統一）
}

#[contractimpl]
impl PoapSbt {
    pub fn transfer(
        env: Env,
        _caller: Address,
        _from: Address,
        _to: Address,
        _token_id: BytesN<32>,
    ) {
        panic_with_error!(&env, PoapSbtError::TransfersDisabled);
    }

    pub fn transfer_from(
        env: Env,
        _caller: Address,
        _spender: Address,
        _from: Address,
        _to: Address,
        _token_id: BytesN<32>,
    ) {
        panic_with_error!(&env, PoapSbtError::TransfersDisabled);
    }

    pub fn approve(
        env: Env,
        _caller: Address,
        _approved: Address,
        _token_id: BytesN<32>,
        _live_until_ledger: u32,
    ) {
        panic_with_error!(&env, PoapSbtError::ApprovalsDisabled);
    }

    pub fn approve_for_all(
        env: Env,
        _caller: Address,
        _operator: Address,
        _live_until_ledger: u32,
    ) {
        panic_with_error!(&env, PoapSbtError::ApprovalsDisabled);
    }
}

#[cfg(test)]
mod test;
