#![allow(dead_code)]

use soroban_sdk::{contracttype, Address, BytesN, Env, Vec};

pub const DECIMALS_DEFAULT: u32 = 7;
pub const STROOP_SCALE_FACTOR: i128 = 10_000_000; // 10^7 for 7 decimals
pub const MIN_PAYOUT_AMOUNT: i128 = 1; // amounts must be positive in minimal units
pub const DEFAULT_PAYOUT_AMOUNT: i128 = 30 * STROOP_SCALE_FACTOR;
pub const MAX_PAYOUT_AMOUNT: i128 = DEFAULT_PAYOUT_AMOUNT;
pub const MAX_COOLDOWN_SECS: u64 = 30 * 24 * 60 * 60; // 30 days

pub type EventId = BytesN<16>;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    TokenAddress,
    Treasury,
    Admins,
    Decimals,
    FaucetConfig(BytesN<16>),
    LastClaim(BytesN<16>, Address),
    EmergencyStopGlobal,
    EmergencyStopEvent(BytesN<16>),
    AllowanceTotal,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FaucetConfig {
    pub amount: i128,
    pub cooldown_secs: u64,
    pub enabled: bool,
}

impl FaucetConfig {
    pub const fn new(amount: i128, cooldown_secs: u64, enabled: bool) -> Self {
        Self {
            amount,
            cooldown_secs,
            enabled,
        }
    }
}

pub fn read_token_address(env: &Env) -> Option<Address> {
    env.storage().persistent().get(&DataKey::TokenAddress)
}

pub fn write_token_address(env: &Env, token: &Address) {
    env.storage()
        .persistent()
        .set(&DataKey::TokenAddress, token);
}

pub fn read_treasury(env: &Env) -> Option<Address> {
    env.storage().persistent().get(&DataKey::Treasury)
}

pub fn write_treasury(env: &Env, treasury: &Address) {
    env.storage().persistent().set(&DataKey::Treasury, treasury);
}

pub fn read_admins(env: &Env) -> Vec<Address> {
    env.storage()
        .persistent()
        .get(&DataKey::Admins)
        .unwrap_or_else(|| Vec::new(env))
}

pub fn write_admins(env: &Env, admins: &Vec<Address>) {
    env.storage().persistent().set(&DataKey::Admins, admins);
}

pub fn read_decimals(env: &Env) -> Option<u32> {
    env.storage().persistent().get(&DataKey::Decimals)
}

pub fn write_decimals(env: &Env, decimals: u32) {
    env.storage()
        .persistent()
        .set(&DataKey::Decimals, &decimals);
}

pub fn read_faucet_config(env: &Env, event_id: &EventId) -> Option<FaucetConfig> {
    env.storage()
        .persistent()
        .get(&DataKey::FaucetConfig(event_id.clone()))
}

pub fn write_faucet_config(env: &Env, event_id: &EventId, config: &FaucetConfig) {
    env.storage()
        .persistent()
        .set(&DataKey::FaucetConfig(event_id.clone()), config);
}

pub fn remove_faucet_config(env: &Env, event_id: &EventId) {
    env.storage()
        .persistent()
        .remove(&DataKey::FaucetConfig(event_id.clone()));
}

pub fn read_last_claim(env: &Env, event_id: &EventId, participant: &Address) -> Option<u64> {
    env.storage()
        .persistent()
        .get(&DataKey::LastClaim(event_id.clone(), participant.clone()))
}

pub fn write_last_claim(env: &Env, event_id: &EventId, participant: &Address, timestamp: u64) {
    env.storage().persistent().set(
        &DataKey::LastClaim(event_id.clone(), participant.clone()),
        &timestamp,
    );
}

pub fn clear_last_claim(env: &Env, event_id: &EventId, participant: &Address) {
    env.storage()
        .persistent()
        .remove(&DataKey::LastClaim(event_id.clone(), participant.clone()));
}

pub fn read_emergency_stop_global(env: &Env) -> bool {
    env.storage()
        .persistent()
        .get(&DataKey::EmergencyStopGlobal)
        .unwrap_or(false)
}

pub fn write_emergency_stop_global(env: &Env, enabled: bool) {
    env.storage()
        .persistent()
        .set(&DataKey::EmergencyStopGlobal, &enabled);
}

pub fn read_emergency_stop_event(env: &Env, event_id: &EventId) -> bool {
    env.storage()
        .persistent()
        .get(&DataKey::EmergencyStopEvent(event_id.clone()))
        .unwrap_or(false)
}

pub fn write_emergency_stop_event(env: &Env, event_id: &EventId, enabled: bool) {
    env.storage()
        .persistent()
        .set(&DataKey::EmergencyStopEvent(event_id.clone()), &enabled);
}

pub fn clear_emergency_stop_event(env: &Env, event_id: &EventId) {
    env.storage()
        .persistent()
        .remove(&DataKey::EmergencyStopEvent(event_id.clone()));
}

pub fn is_initialized(env: &Env) -> bool {
    read_token_address(env).is_some()
        && read_treasury(env).is_some()
        && read_decimals(env).is_some()
}

pub fn initialize_core_state(
    env: &Env,
    token: &Address,
    treasury: &Address,
    admins: &Vec<Address>,
    decimals: u32,
) {
    write_token_address(env, token);
    write_treasury(env, treasury);
    write_admins(env, admins);
    write_decimals(env, decimals);
    write_allowance_total(env, 0);
}

pub fn ensure_admins_vec(env: &Env, raw_admins: &[Address]) -> Vec<Address> {
    let mut admins = Vec::new(env);
    for admin in raw_admins {
        admins.push_back(admin.clone());
    }
    admins
}

pub fn read_allowance_total(env: &Env) -> i128 {
    env.storage()
        .persistent()
        .get(&DataKey::AllowanceTotal)
        .unwrap_or(0)
}

pub fn write_allowance_total(env: &Env, total: i128) {
    env.storage()
        .persistent()
        .set(&DataKey::AllowanceTotal, &total);
}

pub fn adjust_allowance_total(env: &Env, delta: i128) {
    let current = read_allowance_total(env);
    let updated = current.saturating_add(delta);
    write_allowance_total(env, updated.max(0));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::KasController;
    use soroban_sdk::{
        testutils::{Address as _, BytesN as _},
        Address, BytesN, Env,
    };

    #[test]
    fn faucet_roundtrip() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(KasController, ());
        env.as_contract(&contract_id, || {
            let event_id = BytesN::<16>::random(&env);
            let config = FaucetConfig::new(100, 60, true);
            write_faucet_config(&env, &event_id, &config);
            assert_eq!(read_faucet_config(&env, &event_id), Some(config.clone()));
            remove_faucet_config(&env, &event_id);
            assert!(read_faucet_config(&env, &event_id).is_none());
        });
    }

    #[test]
    fn admin_storage_roundtrip() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(KasController, ());
        env.as_contract(&contract_id, || {
            let a = Address::generate(&env);
            let b = Address::generate(&env);
            let admins = ensure_admins_vec(&env, &[a.clone(), b.clone()]);
            write_admins(&env, &admins);
            let stored = read_admins(&env);
            assert_eq!(stored.len(), 2);
            assert!(stored.contains(&a));
            assert!(stored.contains(&b));
        });
    }
}
