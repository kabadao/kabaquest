#![allow(dead_code)]

use soroban_sdk::{token::TokenClient, Address, Env};

use crate::{error::KasError, storage};

pub struct Checker;

impl Checker {
    fn token_client(env: &Env) -> Result<TokenClient<'_>, KasError> {
        let token = storage::read_token_address(env).ok_or(KasError::NotInitialized)?;
        Ok(TokenClient::new(env, &token))
    }

    fn treasury(env: &Env) -> Result<Address, KasError> {
        storage::read_treasury(env).ok_or(KasError::NotInitialized)
    }

    pub fn ensure(env: &Env, amount: i128) -> Result<(), KasError> {
        let client = Self::token_client(env)?;
        let treasury = Self::treasury(env)?;
        let controller = env.current_contract_address();

        let allowance = client.allowance(&treasury, &controller);
        if allowance < amount {
            Err(KasError::InsufficientAllowance)
        } else {
            Ok(())
        }
    }

    pub fn allowance(env: &Env) -> Result<i128, KasError> {
        let client = Self::token_client(env)?;
        let treasury = Self::treasury(env)?;
        let controller = env.current_contract_address();
        Ok(client.allowance(&treasury, &controller))
    }

    pub fn required(env: &Env) -> Result<i128, KasError> {
        if !storage::is_initialized(env) {
            return Err(KasError::NotInitialized);
        }
        Ok(storage::read_allowance_total(env))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::KasController;
    use soroban_sdk::Env;

    #[test]
    fn not_initialized_errors() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(KasController, ());
        env.as_contract(&contract_id, || {
            let err = Checker::ensure(&env, 1);
            assert!(matches!(err, Err(KasError::NotInitialized)));
        });
    }
}
