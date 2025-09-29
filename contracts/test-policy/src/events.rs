use soroban_sdk::{contractevent, Address, Symbol};

#[contractevent(topics = ["policy", "decision"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PolicyDecision {
    pub allowed: bool,
    pub reason: Symbol,
    pub code: u32,
    pub wallet: Address,
    pub caller: Address,
    pub target: Address,
    pub func: Symbol,
    pub amount: Option<i128>,
    pub ts: u64,
    pub policy_version: u32,
}

impl PolicyDecision {
    pub fn emit(env: &soroban_sdk::Env, event: PolicyDecision) {
        event.publish(env);
    }
}
