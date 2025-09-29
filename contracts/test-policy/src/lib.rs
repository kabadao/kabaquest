#![no_std]

use soroban_sdk::{
    contract, contractimpl, symbol_short, Address, Env, Val, Vec,
};

mod constants;
mod error;
mod events;
mod storage;
mod policy;

use constants::{POLICY_VERSION, reason_disabled_toggled};
use error::TestPolicyError;
use events::PolicyDecision;
use policy::evaluate_policy;
use storage::{
    get_admin, get_enabled, set_admin, set_enabled, set_allowed_contract, set_allowed_pair,
};

#[contract]
pub struct TestPolicy;

#[contractimpl]
impl TestPolicy {
    pub fn policy__(env: Env, source: Address, _signer: Val, contexts: Vec<Val>) {
        evaluate_policy(&env, &source, &contexts);
    }

    pub fn __constructor(
        env: Env,
        admin: Address,
        allowed_contracts: Vec<Address>,
        allowed_pairs: Vec<(Address, soroban_sdk::Symbol)>,
    ) {
        // 初期化は一度だけ
        if get_admin(&env).is_some() {
            return;
        }
        set_admin(&env, &admin);
        set_enabled(&env, true);

        // 許可コントラクトと (contract, func) の登録
        for addr in allowed_contracts.into_iter() {
            set_allowed_contract(&env, &addr, true);
        }
        for pair in allowed_pairs.into_iter() {
            let (addr, func) = pair;
            set_allowed_pair(&env, &addr, &func, true);
        }
    }

    pub fn toggle_enabled(env: Env, admin: Address, enabled: bool) -> Result<(), TestPolicyError> {
        // 管理者の認証
        admin.require_auth();

        let current = get_enabled(&env).unwrap_or(true);
        if current != enabled {
            set_enabled(&env, enabled);
            // 切替の監査イベント
            PolicyDecision::emit(
                &env,
                PolicyDecision {
                    allowed: false,
                    reason: reason_disabled_toggled(&env),
                    code: 0,
                    wallet: env.current_contract_address(),
                    caller: admin.clone(),
                    target: env.current_contract_address(),
                    func: symbol_short!("toggle"),
                    amount: None,
                    ts: env.ledger().timestamp(),
                    policy_version: POLICY_VERSION,
                },
            );
        }
        Ok(())
    }
}

#[cfg(test)]
mod test;
