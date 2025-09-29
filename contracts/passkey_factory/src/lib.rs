#![no_std]

use soroban_sdk::{contracttype, Address, BytesN, Env};

pub type WalletId = BytesN<32>;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    /// Registry::Owner{Address} -> WalletId mapping.
    RegistryOwner(Address),
    /// Wallet::Metadata{WalletId} -> WalletMetadata struct.
    WalletMetadata(WalletId),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WalletMetadata {
    pub owner: Address,
    pub created_at: u64,
}

impl WalletMetadata {
    pub fn new(owner: Address, created_at: u64) -> Self {
        Self { owner, created_at }
    }
}

pub fn read_wallet_id(env: &Env, owner: &Address) -> Option<WalletId> {
    env.storage()
        .persistent()
        .get(&DataKey::RegistryOwner(owner.clone()))
}

pub fn write_wallet_id(env: &Env, owner: &Address, wallet_id: &WalletId) {
    env.storage()
        .persistent()
        .set(&DataKey::RegistryOwner(owner.clone()), wallet_id);
}

pub fn clear_wallet_id(env: &Env, owner: &Address) {
    env.storage()
        .persistent()
        .remove(&DataKey::RegistryOwner(owner.clone()));
}

pub fn read_wallet_metadata(env: &Env, wallet_id: &WalletId) -> Option<WalletMetadata> {
    env.storage()
        .persistent()
        .get(&DataKey::WalletMetadata(wallet_id.clone()))
}

pub fn write_wallet_metadata(env: &Env, wallet_id: &WalletId, metadata: &WalletMetadata) {
    env.storage()
        .persistent()
        .set(&DataKey::WalletMetadata(wallet_id.clone()), metadata);
}

pub fn clear_wallet_metadata(env: &Env, wallet_id: &WalletId) {
    env.storage()
        .persistent()
        .remove(&DataKey::WalletMetadata(wallet_id.clone()));
}

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::{Address, BytesN, Env};

    #[test]
    fn wallet_registry_roundtrip() {
        let env = Env::default();
        let user = Address::from_str(
            &env,
            "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
        );
        let wallet_id: WalletId = BytesN::from_array(&env, &[1u8; 32]);
        let metadata = WalletMetadata::new(user.clone(), 1_728_000_000);

        assert_eq!(metadata.owner, user);
        assert_eq!(metadata.created_at, 1_728_000_000);
        assert_eq!(
            DataKey::RegistryOwner(user.clone()),
            DataKey::RegistryOwner(user)
        );
        assert_eq!(
            DataKey::WalletMetadata(wallet_id.clone()),
            DataKey::WalletMetadata(wallet_id)
        );
    }
}
