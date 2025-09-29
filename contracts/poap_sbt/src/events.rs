use soroban_sdk::{contractevent, symbol_short, Address, BytesN, Env, String, Symbol};

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MintedEvent {
    #[topic]
    pub kind: Symbol,
    #[topic]
    pub event_id: BytesN<16>,
    #[topic]
    pub owner: Address,
    pub token_id: BytesN<32>,
    pub metadata_cid: String,
    pub issued_at: u64,
}

pub fn emit_minted(
    env: &Env,
    event_id: &BytesN<16>,
    owner: &Address,
    token_id: &BytesN<32>,
    metadata_cid: &String,
    issued_at: u64,
) {
    MintedEvent {
        kind: symbol_short!("minted"),
        event_id: event_id.clone(),
        owner: owner.clone(),
        token_id: token_id.clone(),
        metadata_cid: metadata_cid.clone(),
        issued_at,
    }
    .publish(env);
}
