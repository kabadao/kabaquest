#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, token::TokenInterface,
    Address, Env, String,
};
use stellar_tokens::fungible::Base;

const DECIMALS: u32 = 7;
const TOTAL_SUPPLY: i128 = 20_000i128 * 10_000_000i128; // 20,000 KAS in minimal units
const NAME: &str = "Kaba Adventure Sample";
const SYMBOL: &str = "KAS";

#[contract]
pub struct KasToken;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
enum DataKey {
    Initialized,
    Treasury,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum KasTokenError {
    AlreadyInitialized = 1,
    MissingTreasury = 2,
}

#[contractimpl]
impl KasToken {
    pub fn __constructor(env: Env, treasury: Address) {
        if KasToken::initialized(&env) {
            panic_with_error!(&env, KasTokenError::AlreadyInitialized);
        }

        treasury.require_auth();

        Base::set_metadata(
            &env,
            DECIMALS,
            String::from_str(&env, NAME),
            String::from_str(&env, SYMBOL),
        );
        Base::mint(&env, &treasury, TOTAL_SUPPLY);

        let instance = env.storage().instance();
        instance.set(&DataKey::Initialized, &true);
        instance.set(&DataKey::Treasury, &treasury);
    }

    pub fn treasury(env: Env) -> Address {
        env.storage()
            .instance()
            .get(&DataKey::Treasury)
            .unwrap_or_else(|| panic_with_error!(&env, KasTokenError::MissingTreasury))
    }

    pub fn total_supply(env: Env) -> i128 {
        Base::total_supply(&env)
    }

    fn initialized(env: &Env) -> bool {
        env.storage()
            .instance()
            .get(&DataKey::Initialized)
            .unwrap_or(false)
    }
}

#[contractimpl]
impl TokenInterface for KasToken {
    fn balance(env: Env, account: Address) -> i128 {
        Base::balance(&env, &account)
    }

    fn transfer(env: Env, from: Address, to: Address, amount: i128) {
        Base::transfer(&env, &from, &to, amount);
    }

    fn transfer_from(env: Env, spender: Address, from: Address, to: Address, amount: i128) {
        Base::transfer_from(&env, &spender, &from, &to, amount);
    }

    fn approve(env: Env, owner: Address, spender: Address, amount: i128, live_until_ledger: u32) {
        Base::approve(&env, &owner, &spender, amount, live_until_ledger);
    }

    fn allowance(env: Env, owner: Address, spender: Address) -> i128 {
        Base::allowance(&env, &owner, &spender)
    }

    fn burn(env: Env, from: Address, amount: i128) {
        Base::burn(&env, &from, amount);
    }

    fn burn_from(env: Env, spender: Address, from: Address, amount: i128) {
        Base::burn_from(&env, &spender, &from, amount);
    }

    fn decimals(env: Env) -> u32 {
        Base::decimals(&env)
    }

    fn name(env: Env) -> String {
        Base::name(&env)
    }

    fn symbol(env: Env) -> String {
        Base::symbol(&env)
    }
}

#[cfg(test)]
mod tests {
    extern crate std;
    use super::*;

    #[test]
    fn total_supply_constant_is_correct() {
        assert_eq!(TOTAL_SUPPLY, 20_000i128 * 10_000_000i128);
    }
}
