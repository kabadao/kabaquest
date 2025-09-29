use soroban_sdk::{contracttype, Address, BytesN, String};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MetadataView {
    pub event_id: BytesN<16>,
    pub metadata_cid: String,
    pub issued_at: u64,
    pub revoked: bool,
    pub revoked_at: Option<u64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Admin,
    Owner(BytesN<32>),
    TokenMetadata(BytesN<32>),
    ClaimsPerEvent(BytesN<16>, Address),
    EventMeta(BytesN<16>),
    ContractMetaCid,
    ContractEventId,
    ContractMetaSha256,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TokenMetadata {
    pub event_id: BytesN<16>,
    pub metadata_cid: String,
    pub issued_at: u64,
}

impl TokenMetadata {
    pub fn new(event_id: BytesN<16>, metadata_cid: String, issued_at: u64) -> Self {
        Self {
            event_id,
            metadata_cid,
            issued_at,
        }
    }
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProofView {
    pub token_id: BytesN<32>,
    pub metadata_cid: String,
    pub issued_at: u64,
    pub revoked: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EventMeta {
    pub cid: String,
    pub sha256: String,
}
