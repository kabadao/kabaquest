#![allow(dead_code)]

use soroban_sdk::{token::TokenClient, Address, Env, Symbol};

use crate::{
    admin::Guard,
    allowance::Checker,
    error::KasError,
    events::{self, ClaimFailed, Claimed, ConfigRemoved, ConfigUpdated},
    storage::{self, EventId, FaucetConfig},
};

pub struct Service;

impl Service {
    pub fn claim(
        env: &Env,
        event_id: &EventId,
        participant: &Address,
        tx_type: Symbol,
    ) -> Result<(), KasError> {
        if !storage::is_initialized(env) {
            return Err(KasError::NotInitialized);
        }

        let timestamp = env.ledger().timestamp();

        let config = match storage::read_faucet_config(env, event_id) {
            Some(cfg) if cfg.enabled => cfg,
            _ => {
                emit_claim_failed(
                    env,
                    event_id,
                    participant,
                    events::reason_not_configured(env),
                    None,
                    timestamp,
                );
                return Err(KasError::FaucetNotConfigured);
            }
        };

        if storage::read_emergency_stop_event(env, event_id) {
            emit_claim_failed(
                env,
                event_id,
                participant,
                events::reason_emergency_event(env),
                None,
                timestamp,
            );
            return Err(KasError::EmergencyStopEvent);
        }

        if storage::read_emergency_stop_global(env) {
            emit_claim_failed(
                env,
                event_id,
                participant,
                events::reason_emergency_global(env),
                None,
                timestamp,
            );
            return Err(KasError::EmergencyStopGlobal);
        }

        if let Some(last_claim) = storage::read_last_claim(env, event_id, participant) {
            let window_end = last_claim.saturating_add(config.cooldown_secs);
            if timestamp < window_end {
                let retry_after = window_end - timestamp;
                emit_claim_failed(
                    env,
                    event_id,
                    participant,
                    events::reason_cooldown_active(env),
                    Some(retry_after),
                    timestamp,
                );
                return Err(KasError::CooldownActive);
            }
        }

        if let Err(err) = Checker::ensure(env, config.amount) {
            if matches!(err, KasError::InsufficientAllowance) {
                emit_claim_failed(
                    env,
                    event_id,
                    participant,
                    events::reason_insufficient_allowance(env),
                    None,
                    timestamp,
                );
            }
            return Err(err);
        }

        let token = storage::read_token_address(env).ok_or(KasError::NotInitialized)?;
        let treasury = storage::read_treasury(env).ok_or(KasError::NotInitialized)?;
        let controller = env.current_contract_address();

        storage::write_last_claim(env, event_id, participant, timestamp);

        let token_client = TokenClient::new(env, &token);
        token_client.transfer_from(&controller, &treasury, participant, &config.amount);

        let payload = Claimed {
            event_id: event_id.clone(),
            participant: participant.clone(),
            amount: config.amount,
            treasury,
            token,
            tx_type,
            timestamp,
        };
        events::emit_claimed(env, &payload);

        Ok(())
    }

    pub fn set_config(
        env: &Env,
        caller: &Address,
        event_id: &EventId,
        amount: i128,
        cooldown_secs: u64,
        enabled: bool,
    ) -> Result<(), KasError> {
        Guard::require_admin(env, caller)?;
        validate_amount(amount)?;
        validate_cooldown(cooldown_secs)?;

        let previous = storage::read_faucet_config(env, event_id);
        let previous_effective = previous
            .as_ref()
            .filter(|cfg| cfg.enabled)
            .map(|cfg| cfg.amount)
            .unwrap_or(0);

        let config = FaucetConfig::new(amount, cooldown_secs, enabled);
        storage::write_faucet_config(env, event_id, &config);

        let new_effective = if enabled { amount } else { 0 };
        let delta = new_effective - previous_effective;
        if delta != 0 {
            storage::adjust_allowance_total(env, delta);
        }

        let payload = ConfigUpdated {
            event_id: event_id.clone(),
            amount,
            cooldown_secs,
            enabled,
            actor: caller.clone(),
            timestamp: env.ledger().timestamp(),
        };
        events::emit_config_updated(env, &payload);
        Ok(())
    }

    pub fn remove_config(env: &Env, caller: &Address, event_id: &EventId) -> Result<(), KasError> {
        Guard::require_admin(env, caller)?;

        let existing = storage::read_faucet_config(env, event_id);
        if existing.is_none() {
            return Err(KasError::FaucetNotConfigured);
        }
        let existing = existing.unwrap();

        storage::remove_faucet_config(env, event_id);
        storage::clear_emergency_stop_event(env, event_id);

        if existing.enabled {
            storage::adjust_allowance_total(env, -existing.amount);
        }

        let payload = ConfigRemoved {
            event_id: event_id.clone(),
            actor: caller.clone(),
            timestamp: env.ledger().timestamp(),
        };
        events::emit_config_removed(env, &payload);
        Ok(())
    }
}

fn validate_amount(amount: i128) -> Result<(), KasError> {
    if amount < storage::MIN_PAYOUT_AMOUNT || amount > storage::MAX_PAYOUT_AMOUNT {
        return Err(KasError::InvalidConfig);
    }
    Ok(())
}

fn emit_claim_failed(
    env: &Env,
    event_id: &EventId,
    participant: &Address,
    reason: Symbol,
    retry_after_secs: Option<u64>,
    timestamp: u64,
) {
    let payload = ClaimFailed {
        event_id: event_id.clone(),
        participant: participant.clone(),
        reason,
        retry_after_secs,
        timestamp,
    };
    events::emit_claim_failed(env, &payload);
}

fn validate_cooldown(cooldown_secs: u64) -> Result<(), KasError> {
    if cooldown_secs > storage::MAX_COOLDOWN_SECS {
        return Err(KasError::InvalidConfig);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::{
        testutils::{Address as _, BytesN as _, Events as _},
        Address, BytesN, Env,
    };

    fn setup_env(env: &Env) -> Address {
        let token = Address::generate(env);
        let treasury = Address::generate(env);
        let admin = Address::generate(env);
        let admins = storage::ensure_admins_vec(env, &[admin.clone()]);

        storage::initialize_core_state(env, &token, &treasury, &admins, storage::DECIMALS_DEFAULT);
        storage::write_emergency_stop_global(env, false);
        admin
    }

    #[test]
    fn set_and_remove_faucet_config() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(crate::KasController, ());
        let event_id = BytesN::<16>::random(&env);

        let admin = env.as_contract(&contract_id, || setup_env(&env));

        env.as_contract(&contract_id, || {
            let res = Service::set_config(
                &env,
                &admin,
                &event_id,
                storage::DEFAULT_PAYOUT_AMOUNT,
                60,
                true,
            );
            assert!(res.is_ok());
            assert!(storage::read_faucet_config(&env, &event_id).is_some());
            assert_eq!(env.events().all().len(), 1);
        });

        env.as_contract(&contract_id, || {
            let res = Service::remove_config(&env, &admin, &event_id);
            assert!(res.is_ok());
            assert!(storage::read_faucet_config(&env, &event_id).is_none());
            assert_eq!(env.events().all().len(), 1);
        });
    }

    #[test]
    fn validations_trigger_errors() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(crate::KasController, ());
        let event_id = BytesN::<16>::random(&env);
        let admin = env.as_contract(&contract_id, || setup_env(&env));

        env.as_contract(&contract_id, || {
            let err = Service::set_config(&env, &admin, &event_id, 0, 60, true);
            assert!(matches!(err, Err(KasError::InvalidConfig)));
        });

        env.as_contract(&contract_id, || {
            let err = Service::set_config(
                &env,
                &admin,
                &event_id,
                storage::DEFAULT_PAYOUT_AMOUNT + 1,
                60,
                true,
            );
            assert!(matches!(err, Err(KasError::InvalidConfig)));
        });

        env.as_contract(&contract_id, || {
            let err = Service::set_config(
                &env,
                &admin,
                &event_id,
                storage::DEFAULT_PAYOUT_AMOUNT,
                storage::MAX_COOLDOWN_SECS + 1,
                true,
            );
            assert!(matches!(err, Err(KasError::InvalidConfig)));
        });

        env.as_contract(&contract_id, || {
            let err = Service::remove_config(&env, &admin, &event_id);
            assert!(matches!(err, Err(KasError::FaucetNotConfigured)));
        });
    }
}
