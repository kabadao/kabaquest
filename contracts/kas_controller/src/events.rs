use soroban_sdk::{contractevent, Address, BytesN, Env, Symbol};

pub const REASON_NOT_CONFIGURED: &str = "not_configured";
pub const REASON_COOLDOWN_ACTIVE: &str = "cooldown_active";
pub const REASON_EMERGENCY_GLOBAL: &str = "emergency_stop_global";
pub const REASON_EMERGENCY_EVENT: &str = "emergency_stop_event";
pub const REASON_INSUFFICIENT_ALLOWANCE: &str = "insufficient_allowance";

const TARGET_GLOBAL: &str = "global";
const TARGET_EVENT: &str = "event";

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Claimed {
    #[topic]
    pub event_id: BytesN<16>,
    #[topic]
    pub participant: Address,
    pub amount: i128,
    pub treasury: Address,
    pub token: Address,
    pub tx_type: Symbol,
    pub timestamp: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClaimFailed {
    #[topic]
    pub event_id: BytesN<16>,
    pub participant: Address,
    pub reason: Symbol,
    pub retry_after_secs: Option<u64>,
    pub timestamp: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ConfigUpdated {
    #[topic]
    pub event_id: BytesN<16>,
    pub amount: i128,
    pub cooldown_secs: u64,
    pub enabled: bool,
    pub actor: Address,
    pub timestamp: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ConfigRemoved {
    #[topic]
    pub event_id: BytesN<16>,
    pub actor: Address,
    pub timestamp: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EmergencyToggled {
    #[topic]
    pub target: Symbol,
    pub event_id: Option<BytesN<16>>,
    pub enabled: bool,
    pub actor: Address,
    pub timestamp: u64,
}

pub fn emit_claimed(env: &Env, payload: &Claimed) {
    payload.publish(env);
}

pub fn emit_claim_failed(env: &Env, payload: &ClaimFailed) {
    payload.publish(env);
}

pub fn emit_config_updated(env: &Env, payload: &ConfigUpdated) {
    payload.publish(env);
}

pub fn emit_config_removed(env: &Env, payload: &ConfigRemoved) {
    payload.publish(env);
}

pub fn emit_emergency_toggled(env: &Env, payload: &EmergencyToggled) {
    let _ = match &payload.event_id {
        Some(_) => Symbol::new(env, TARGET_EVENT),
        None => Symbol::new(env, TARGET_GLOBAL),
    };
    payload.publish(env);
}

pub fn reason_not_configured(env: &Env) -> Symbol {
    Symbol::new(env, REASON_NOT_CONFIGURED)
}

pub fn reason_cooldown_active(env: &Env) -> Symbol {
    Symbol::new(env, REASON_COOLDOWN_ACTIVE)
}

pub fn reason_emergency_global(env: &Env) -> Symbol {
    Symbol::new(env, REASON_EMERGENCY_GLOBAL)
}

pub fn reason_emergency_event(env: &Env) -> Symbol {
    Symbol::new(env, REASON_EMERGENCY_EVENT)
}

pub fn reason_insufficient_allowance(env: &Env) -> Symbol {
    Symbol::new(env, REASON_INSUFFICIENT_ALLOWANCE)
}

pub fn target_global(env: &Env) -> Symbol {
    Symbol::new(env, TARGET_GLOBAL)
}

pub fn target_event(env: &Env) -> Symbol {
    Symbol::new(env, TARGET_EVENT)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::KasController;
    use soroban_sdk::{
        testutils::{Address as _, BytesN as _, Events as _},
        Address, BytesN, Env,
    };

    #[test]
    fn emit_claimed_event() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(KasController, ());
        let payload = Claimed {
            event_id: BytesN::<16>::random(&env),
            participant: Address::generate(&env),
            amount: 100,
            treasury: Address::generate(&env),
            token: Address::generate(&env),
            tx_type: Symbol::new(&env, "quest"),
            timestamp: 123,
        };
        env.as_contract(&contract_id, || {
            emit_claimed(&env, &payload);
        });
        assert_eq!(env.events().all().len(), 1);
    }
}
