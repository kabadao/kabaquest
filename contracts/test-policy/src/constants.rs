use soroban_sdk::{Env, Symbol, symbol_short};

// Policy version
#[allow(dead_code)]
pub const POLICY_VERSION: u32 = 1;

// 許可関数シンボル（実 ABI 名に合わせて短名）
#[allow(dead_code)]
pub const FUNC_CLAIM: Symbol = symbol_short!("claim");
#[allow(dead_code)]
pub const FUNC_TRANSFER: Symbol = symbol_short!("transfer");
#[allow(dead_code)]
pub const FUNC_MINT: Symbol = symbol_short!("mint");
#[allow(dead_code)]
pub const FUNC_ADD: Symbol = symbol_short!("add");
#[allow(dead_code)]
pub const FUNC_REMOVE: Symbol = symbol_short!("remove");

// Amount cap in stroops (50.0 units, assuming decimals=7)
// 50.0 = 50 * 10^7 = 500_000_000 stroops
pub const CAP_STROOPS: i128 = 500_000_000;

// Only allow contract recipients by default
#[allow(dead_code)]
pub const ONLY_CONTRACT_RECIPIENTS: bool = true;

// Reason symbols for events (unified vocabulary)
// Soroban short symbols are limited to 9 chars; use dynamic symbols for longer labels.
pub fn reason_ok() -> Symbol { symbol_short!("ok") }
pub fn reason_over_cap() -> Symbol { symbol_short!("over_cap") }
pub fn reason_disabled() -> Symbol { symbol_short!("disabled") }

pub fn reason_target_denied(env: &Env) -> Symbol { Symbol::new(env, "target_denied") }
pub fn reason_func_denied(env: &Env) -> Symbol { Symbol::new(env, "func_denied") }
pub fn reason_disabled_toggled(env: &Env) -> Symbol { Symbol::new(env, "disabled_toggled") }
pub fn reason_invalid_amount(env: &Env) -> Symbol { Symbol::new(env, "invalid_amount") }
