#![no_std]

use soroban_sdk::{contract, contractimpl, Address, BytesN, Env, Symbol, Vec};

pub mod admin;
pub mod allowance;
pub mod error;
pub mod events;
pub mod faucet;
pub mod storage;

pub use error::KasError;
#[contract]
pub struct KasController;

#[contractimpl]
impl KasController {
    pub fn init(
        env: Env,
        token: Address,
        treasury: Address,
        admins: Vec<Address>,
        decimals: u32,
    ) -> Result<(), KasError> {
        validate_decimals(decimals)?;
        let normalized_admins = normalize_admins(&env, admins)?;

        if storage::is_initialized(&env) {
            ensure_idempotent(&env, &token, &treasury, &normalized_admins, decimals)?;
            return Ok(());
        }

        storage::initialize_core_state(&env, &token, &treasury, &normalized_admins, decimals);
        storage::write_emergency_stop_global(&env, false);
        Ok(())
    }

    pub fn set_faucet_config(
        env: Env,
        caller: Address,
        event_id: BytesN<16>,
        amount: i128,
        cooldown_secs: u64,
        enabled: bool,
    ) -> Result<(), KasError> {
        faucet::Service::set_config(&env, &caller, &event_id, amount, cooldown_secs, enabled)
    }

    pub fn remove_faucet_config(
        env: Env,
        caller: Address,
        event_id: BytesN<16>,
    ) -> Result<(), KasError> {
        faucet::Service::remove_config(&env, &caller, &event_id)
    }

    pub fn toggle_emergency_stop_global(
        env: Env,
        caller: Address,
        enabled: bool,
    ) -> Result<(), KasError> {
        admin::Guard::toggle_global(&env, &caller, enabled)
    }

    pub fn toggle_emergency_stop_event(
        env: Env,
        caller: Address,
        event_id: BytesN<16>,
        enabled: bool,
    ) -> Result<(), KasError> {
        admin::Guard::toggle_event(&env, &caller, &event_id, enabled)
    }

    pub fn claim(
        env: Env,
        event_id: BytesN<16>,
        participant: Address,
        tx_type: Symbol,
    ) -> Result<(), KasError> {
        faucet::Service::claim(&env, &event_id, &participant, tx_type)
    }

    pub fn get_required_allowance(env: Env) -> Result<i128, KasError> {
        allowance::Checker::required(&env)
    }
}

fn validate_decimals(decimals: u32) -> Result<(), KasError> {
    if decimals != storage::DECIMALS_DEFAULT {
        return Err(KasError::InvalidConfig);
    }
    Ok(())
}

fn normalize_admins(env: &Env, admins: Vec<Address>) -> Result<Vec<Address>, KasError> {
    if admins.len() == 0 {
        return Err(KasError::InvalidConfig);
    }

    let mut normalized = Vec::new(env);
    for admin in admins.into_iter() {
        if !normalized.contains(&admin) {
            normalized.push_back(admin);
        }
    }

    if normalized.len() == 0 {
        return Err(KasError::InvalidConfig);
    }

    Ok(normalized)
}

fn ensure_idempotent(
    env: &Env,
    token: &Address,
    treasury: &Address,
    admins: &Vec<Address>,
    decimals: u32,
) -> Result<(), KasError> {
    let stored_token = storage::read_token_address(env).ok_or(KasError::NotInitialized)?;
    if stored_token != *token {
        return Err(KasError::InitImmutableMismatch);
    }

    let stored_treasury = storage::read_treasury(env).ok_or(KasError::NotInitialized)?;
    if stored_treasury != *treasury {
        return Err(KasError::InitImmutableMismatch);
    }

    let stored_decimals = storage::read_decimals(env).ok_or(KasError::NotInitialized)?;
    if stored_decimals != decimals {
        return Err(KasError::InitImmutableMismatch);
    }

    let stored_admins = storage::read_admins(env);
    if !admins_equal(&stored_admins, admins) {
        return Err(KasError::InitImmutableMismatch);
    }

    Ok(())
}

fn admins_equal(left: &Vec<Address>, right: &Vec<Address>) -> bool {
    if left.len() != right.len() {
        return false;
    }

    for idx in 0..left.len() {
        if let Some(admin) = left.get(idx) {
            if !right.contains(&admin) {
                return false;
            }
        }
    }

    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::{
        testutils::{Address as _, BytesN as _},
        token::{StellarAssetClient, TokenClient},
        Address, BytesN, Env, Symbol, Vec,
    };

    #[test]
    fn init_is_idempotent() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(KasController, ());
        let client = KasControllerClient::new(&env, &contract_id);

        let token = Address::generate(&env);
        let treasury = Address::generate(&env);

        let mut admins = Vec::new(&env);
        let admin_a = Address::generate(&env);
        let admin_b = Address::generate(&env);
        admins.push_back(admin_a.clone());
        admins.push_back(admin_b.clone());

        let _ = client
            .try_init(&token, &treasury, &admins, &storage::DECIMALS_DEFAULT)
            .unwrap();

        // 呼び出し順を変えた同値再初期化は成功する
        let mut admins_swapped = Vec::new(&env);
        admins_swapped.push_back(admin_b.clone());
        admins_swapped.push_back(admin_a.clone());
        let _ = client
            .try_init(
                &token,
                &treasury,
                &admins_swapped,
                &storage::DECIMALS_DEFAULT,
            )
            .unwrap();

        env.as_contract(&contract_id, || {
            let stored_admins = storage::read_admins(&env);
            assert!(stored_admins.contains(&admin_a));
            assert!(stored_admins.contains(&admin_b));
        });

        // 不一致の初期化は失敗する
        let other_treasury = Address::generate(&env);
        let err = client.try_init(&token, &other_treasury, &admins, &storage::DECIMALS_DEFAULT);
        assert!(matches!(err, Err(Ok(KasError::InitImmutableMismatch))));
    }

    #[test]
    fn rejects_invalid_decimals() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(KasController, ());
        let client = KasControllerClient::new(&env, &contract_id);

        let token = Address::generate(&env);
        let treasury = Address::generate(&env);
        let mut admins = Vec::new(&env);
        admins.push_back(Address::generate(&env));

        let err = client.try_init(&token, &treasury, &admins, &5);
        assert!(matches!(err, Err(Ok(KasError::InvalidConfig))));
    }

    fn deploy_initialized_controller(env: &Env) -> (KasControllerClient<'_>, Address, Address) {
        let contract_id = env.register(KasController, ());
        let client = KasControllerClient::new(env, &contract_id);

        let token = Address::generate(env);
        let treasury = Address::generate(env);
        let mut admins = Vec::new(env);
        let admin = Address::generate(env);
        admins.push_back(admin.clone());

        client
            .try_init(&token, &treasury, &admins, &storage::DECIMALS_DEFAULT)
            .unwrap()
            .unwrap();

        (client, contract_id, admin)
    }

    #[test]
    fn faucet_entrypoints_update_storage() {
        let env = Env::default();
        env.mock_all_auths();
        let (client, contract_id, admin) = deploy_initialized_controller(&env);
        let event_id = BytesN::<16>::random(&env);

        client
            .try_set_faucet_config(
                &admin,
                &event_id,
                &storage::DEFAULT_PAYOUT_AMOUNT,
                &60u64,
                &true,
            )
            .unwrap()
            .unwrap();

        env.as_contract(&contract_id, || {
            let stored = storage::read_faucet_config(&env, &event_id).unwrap();
            assert_eq!(stored.amount, storage::DEFAULT_PAYOUT_AMOUNT);
            assert_eq!(stored.cooldown_secs, 60);
            assert!(stored.enabled);
        });

        let stranger = Address::generate(&env);
        let err = client.try_remove_faucet_config(&stranger, &event_id);
        assert!(matches!(err, Err(Ok(KasError::Unauthorized))));

        client
            .try_remove_faucet_config(&admin, &event_id)
            .unwrap()
            .unwrap();

        env.as_contract(&contract_id, || {
            assert!(storage::read_faucet_config(&env, &event_id).is_none());
            assert!(!storage::read_emergency_stop_event(&env, &event_id));
        });
    }

    #[test]
    fn emergency_toggle_entrypoints_set_flags() {
        let env = Env::default();
        env.mock_all_auths();
        let (client, contract_id, admin) = deploy_initialized_controller(&env);
        let event_id = BytesN::<16>::random(&env);

        client
            .try_toggle_emergency_stop_global(&admin, &true)
            .unwrap()
            .unwrap();
        env.as_contract(&contract_id, || {
            assert!(storage::read_emergency_stop_global(&env));
        });

        client
            .try_toggle_emergency_stop_event(&admin, &event_id, &true)
            .unwrap()
            .unwrap();
        env.as_contract(&contract_id, || {
            assert!(storage::read_emergency_stop_event(&env, &event_id));
        });

        client
            .try_toggle_emergency_stop_event(&admin, &event_id, &false)
            .unwrap()
            .unwrap();
        env.as_contract(&contract_id, || {
            assert!(!storage::read_emergency_stop_event(&env, &event_id));
        });

        let stranger = Address::generate(&env);
        let err = client.try_toggle_emergency_stop_global(&stranger, &false);
        assert!(matches!(err, Err(Ok(KasError::Unauthorized))));
    }

    fn setup_claim_context(
        env: &Env,
    ) -> (
        KasControllerClient<'_>,
        Address,
        TokenClient<'_>,
        Address,
        Address,
        Address,
    ) {
        let controller_id = env.register(KasController, ());
        let controller_client = KasControllerClient::new(env, &controller_id);

        let admin = Address::generate(env);
        let asset = env.register_stellar_asset_contract_v2(admin.clone());
        let token_id = asset.address();
        let token_client = TokenClient::new(env, &token_id);
        let asset_client = StellarAssetClient::new(env, &token_id);
        let treasury = Address::generate(env);
        asset_client.mint(&treasury, &(storage::DEFAULT_PAYOUT_AMOUNT * 100));
        asset_client.set_authorized(&treasury, &true);

        let mut admins = Vec::new(env);
        admins.push_back(admin.clone());

        controller_client
            .try_init(&token_id, &treasury, &admins, &storage::DECIMALS_DEFAULT)
            .unwrap()
            .unwrap();

        (
            controller_client,
            controller_id,
            token_client,
            token_id,
            treasury,
            admin,
        )
    }

    #[test]
    fn claim_transfers_tokens_and_records_state() {
        let env = Env::default();
        env.mock_all_auths();
        let (controller_client, controller_id, token_client, _token_id, treasury, admin) =
            setup_claim_context(&env);

        let event_id = BytesN::<16>::random(&env);
        controller_client
            .try_set_faucet_config(
                &admin,
                &event_id,
                &storage::DEFAULT_PAYOUT_AMOUNT,
                &0u64,
                &true,
            )
            .unwrap()
            .unwrap();

        let allowance_total = storage::DEFAULT_PAYOUT_AMOUNT * 2;
        let expiry = env.ledger().sequence() + 1000;
        token_client.approve(&treasury, &controller_id, &allowance_total, &expiry);

        let participant = Address::generate(&env);
        let tx_type = Symbol::new(&env, "quest");
        controller_client
            .try_claim(&event_id, &participant, &tx_type)
            .unwrap()
            .unwrap();

        let balance = token_client.balance(&participant);
        assert_eq!(balance, storage::DEFAULT_PAYOUT_AMOUNT);

        env.as_contract(&controller_id, || {
            let last =
                storage::read_last_claim(&env, &event_id, &participant).expect("last claim set");
            assert_eq!(last, env.ledger().timestamp());
        });

        let remaining = token_client.allowance(&treasury, &controller_id);
        assert_eq!(remaining, allowance_total - storage::DEFAULT_PAYOUT_AMOUNT);
    }

    #[test]
    fn claim_respects_cooldown_and_emits_failure() {
        let env = Env::default();
        env.mock_all_auths();
        let (controller_client, controller_id, token_client, _token_id, treasury, admin) =
            setup_claim_context(&env);

        let event_id = BytesN::<16>::random(&env);
        let cooldown = 60u64;
        controller_client
            .try_set_faucet_config(
                &admin,
                &event_id,
                &storage::DEFAULT_PAYOUT_AMOUNT,
                &cooldown,
                &true,
            )
            .unwrap()
            .unwrap();

        let expiry = env.ledger().sequence() + 1000;
        token_client.approve(
            &treasury,
            &controller_id,
            &storage::DEFAULT_PAYOUT_AMOUNT,
            &expiry,
        );

        let participant = Address::generate(&env);
        let tx_type = Symbol::new(&env, "quest");
        controller_client
            .try_claim(&event_id, &participant, &tx_type)
            .unwrap()
            .unwrap();

        let initial_last = env.as_contract(&controller_id, || {
            storage::read_last_claim(&env, &event_id, &participant).unwrap()
        });

        let res = controller_client.try_claim(&event_id, &participant, &tx_type);
        assert!(matches!(res, Err(Ok(KasError::CooldownActive))));

        env.as_contract(&controller_id, || {
            let last_after = storage::read_last_claim(&env, &event_id, &participant).unwrap();
            assert_eq!(last_after, initial_last);
        });
    }

    #[test]
    fn claim_fails_on_insufficient_allowance() {
        let env = Env::default();
        env.mock_all_auths();
        let (controller_client, controller_id, token_client, _token_id, treasury, admin) =
            setup_claim_context(&env);

        let event_id = BytesN::<16>::random(&env);
        controller_client
            .try_set_faucet_config(
                &admin,
                &event_id,
                &storage::DEFAULT_PAYOUT_AMOUNT,
                &0u64,
                &true,
            )
            .unwrap()
            .unwrap();

        let insufficient = storage::DEFAULT_PAYOUT_AMOUNT - 1;
        let expiry = env.ledger().sequence() + 1000;
        token_client.approve(&treasury, &controller_id, &insufficient, &expiry);

        let participant = Address::generate(&env);
        let tx_type = Symbol::new(&env, "quest");
        let res = controller_client.try_claim(&event_id, &participant, &tx_type);
        assert!(matches!(res, Err(Ok(KasError::InsufficientAllowance))));

        env.as_contract(&controller_id, || {
            assert!(
                storage::read_last_claim(&env, &event_id, &participant).is_none(),
                "last claim should not update on failure",
            );
        });

        assert_eq!(
            token_client.allowance(&treasury, &controller_id),
            insufficient
        );
    }
}
