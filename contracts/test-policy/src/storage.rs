use soroban_sdk::{symbol_short, Address, Env, Symbol};

pub const KEY_ENABLED: Symbol = symbol_short!("enabled");
pub const KEY_ADMIN: Symbol = symbol_short!("admin");
const NS_ALLOWC: Symbol = symbol_short!("allowc");
const NS_ALLOWP: Symbol = symbol_short!("allowp");

pub fn set_enabled(env: &Env, enabled: bool) {
    env.storage().persistent().set(&KEY_ENABLED, &enabled);
}

pub fn get_enabled(env: &Env) -> Option<bool> {
    env.storage().persistent().get(&KEY_ENABLED)
}

pub fn set_admin(env: &Env, admin: &Address) {
    env.storage().persistent().set(&KEY_ADMIN, admin);
}

pub fn get_admin(env: &Env) -> Option<Address> {
    env.storage().persistent().get(&KEY_ADMIN)
}

fn key_allowed_contract(contract: &Address) -> (Symbol, Address) {
    (NS_ALLOWC, contract.clone())
}

fn key_allowed_pair(contract: &Address, func: &Symbol) -> (Symbol, Address, Symbol) {
    (NS_ALLOWP, contract.clone(), func.clone())
}

pub fn set_allowed_contract(env: &Env, contract: &Address, allowed: bool) {
    env.storage()
        .persistent()
        .set(&key_allowed_contract(contract), &allowed);
}

pub fn is_allowed_contract(env: &Env, contract: &Address) -> bool {
    env.storage()
        .persistent()
        .get::<(Symbol, Address), bool>(&key_allowed_contract(contract))
        .unwrap_or(false)
}

pub fn set_allowed_pair(env: &Env, contract: &Address, func: &Symbol, allowed: bool) {
    env.storage()
        .persistent()
        .set(&key_allowed_pair(contract, func), &allowed);
}

pub fn is_allowed_pair(env: &Env, contract: &Address, func: &Symbol) -> bool {
    env.storage()
        .persistent()
        .get::<(Symbol, Address, Symbol), bool>(&key_allowed_pair(contract, func))
        .unwrap_or(false)
}

