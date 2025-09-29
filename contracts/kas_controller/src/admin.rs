#![allow(dead_code)]

use soroban_sdk::{Address, Env};

use crate::{
    error::KasError,
    events::{self, EmergencyToggled},
    storage::{self, EventId},
};

pub struct Guard;

impl Guard {
    pub fn require_admin(env: &Env, caller: &Address) -> Result<(), KasError> {
        caller.require_auth();

        if !storage::is_initialized(env) {
            return Err(KasError::NotInitialized);
        }

        let admins = storage::read_admins(env);
        if admins.contains(caller) {
            Ok(())
        } else {
            Err(KasError::Unauthorized)
        }
    }

    pub fn toggle_global(env: &Env, caller: &Address, enabled: bool) -> Result<(), KasError> {
        Self::require_admin(env, caller)?;

        storage::write_emergency_stop_global(env, enabled);

        let payload = EmergencyToggled {
            target: events::target_global(env),
            event_id: None,
            enabled,
            actor: caller.clone(),
            timestamp: env.ledger().timestamp(),
        };
        events::emit_emergency_toggled(env, &payload);
        Ok(())
    }

    pub fn toggle_event(
        env: &Env,
        caller: &Address,
        event_id: &EventId,
        enabled: bool,
    ) -> Result<(), KasError> {
        Self::require_admin(env, caller)?;

        if enabled {
            storage::write_emergency_stop_event(env, event_id, true);
        } else {
            storage::clear_emergency_stop_event(env, event_id);
        }

        let payload = EmergencyToggled {
            target: events::target_event(env),
            event_id: Some(event_id.clone()),
            enabled,
            actor: caller.clone(),
            timestamp: env.ledger().timestamp(),
        };
        events::emit_emergency_toggled(env, &payload);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{storage, KasController};
    use soroban_sdk::{testutils::Address as _, Address, Env};

    fn bootstrap(env: &Env) -> Address {
        let token = Address::generate(env);
        let treasury = Address::generate(env);
        let admins = storage::ensure_admins_vec(env, &[Address::generate(env)]);

        storage::initialize_core_state(env, &token, &treasury, &admins, storage::DECIMALS_DEFAULT);
        storage::write_emergency_stop_global(env, false);
        admins.get(0).unwrap()
    }

    #[test]
    fn non_admin_rejected() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(KasController, ());
        let admin = env.as_contract(&contract_id, || bootstrap(&env));

        let stranger = Address::generate(&env);

        env.as_contract(&contract_id, || {
            assert!(matches!(
                Guard::require_admin(&env, &stranger),
                Err(KasError::Unauthorized)
            ));
        });

        env.as_contract(&contract_id, || {
            use soroban_sdk::testutils::BytesN as _;
            let event_id = soroban_sdk::BytesN::<16>::random(&env);
            let err = Guard::toggle_event(&env, &stranger, &event_id, true);
            assert!(matches!(err, Err(KasError::Unauthorized)));
        });

        env.as_contract(&contract_id, || {
            let err = Guard::toggle_global(&env, &stranger, true);
            assert!(matches!(err, Err(KasError::Unauthorized)));
        });

        env.as_contract(&contract_id, || {
            let res = Guard::toggle_global(&env, &admin, true);
            assert!(res.is_ok());
        });
    }
}
