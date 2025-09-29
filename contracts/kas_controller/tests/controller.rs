#![cfg(test)]

use kas_controller::{events, storage, KasController, KasControllerClient, KasError};
use soroban_sdk::{
    testutils::{Address as _, BytesN as _, Events},
    token::{StellarAssetClient, TokenClient},
    Address, BytesN, Env, Map, Symbol, TryFromVal, Val, Vec,
};

fn setup_controller(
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
    let stellar_asset = env.register_stellar_asset_contract_v2(admin.clone());
    let token_id = stellar_asset.address();
    let token_client = TokenClient::new(env, &token_id);
    let asset_admin = StellarAssetClient::new(env, &token_id);

    let treasury = Address::generate(env);
    asset_admin.mint(&treasury, &(storage::DEFAULT_PAYOUT_AMOUNT * 100));
    asset_admin.set_authorized(&treasury, &true);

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
fn claim_success_emits_claimed_event_and_updates_state() {
    let env = Env::default();
    env.mock_all_auths();
    let (client, controller_id, token_client, token_id, treasury, admin) = setup_controller(&env);

    let event_id = BytesN::<16>::random(&env);
    client
        .try_set_faucet_config(
            &admin,
            &event_id,
            &storage::DEFAULT_PAYOUT_AMOUNT,
            &0u64,
            &true,
        )
        .unwrap()
        .unwrap();

    let allowance = storage::DEFAULT_PAYOUT_AMOUNT * 2;
    let expiry = env.ledger().sequence() + 1000;
    token_client.approve(&treasury, &controller_id, &allowance, &expiry);

    let participant = Address::generate(&env);
    let tx_type = Symbol::new(&env, "quest");
    client
        .try_claim(&event_id, &participant, &tx_type)
        .unwrap()
        .unwrap();

    let events_vec: std::vec::Vec<_> = env.events().all().into_iter().collect();
    let controller_events: std::vec::Vec<_> = events_vec
        .iter()
        .filter_map(|(addr, topics, data)| {
            if addr == &controller_id {
                Some((addr.clone(), topics.clone(), data.clone()))
            } else {
                None
            }
        })
        .collect();
    assert!(
        !controller_events.is_empty(),
        "controller events missing: {:?}",
        events_vec
    );

    let balance = token_client.balance(&participant);
    assert_eq!(balance, storage::DEFAULT_PAYOUT_AMOUNT);

    env.as_contract(&controller_id, || {
        let stored = storage::read_last_claim(&env, &event_id, &participant).unwrap();
        assert_eq!(stored, env.ledger().timestamp());
    });

    let remaining = token_client.allowance(&treasury, &controller_id);
    assert_eq!(remaining, allowance - storage::DEFAULT_PAYOUT_AMOUNT);

    let (_, topics, data) = controller_events.last().cloned().expect("claim event");
    let topic_ty = Symbol::try_from_val(&env, &topics.get(0).unwrap()).unwrap();
    assert_eq!(topic_ty, Symbol::new(&env, "claimed"));
    let topic_event = BytesN::<16>::try_from_val(&env, &topics.get(1).unwrap()).unwrap();
    assert_eq!(topic_event, event_id);
    let topic_participant = Address::try_from_val(&env, &topics.get(2).unwrap()).unwrap();
    assert_eq!(topic_participant, participant);

    let data_map = soroban_sdk::Map::<Symbol, soroban_sdk::Val>::try_from_val(&env, &data).unwrap();
    let amount_val = data_map.get(Symbol::new(&env, "amount")).unwrap();
    let amount = i128::try_from_val(&env, &amount_val).unwrap();
    assert_eq!(amount, storage::DEFAULT_PAYOUT_AMOUNT);
    let treasury_val = data_map.get(Symbol::new(&env, "treasury")).unwrap();
    let treasury_addr = Address::try_from_val(&env, &treasury_val).unwrap();
    assert_eq!(treasury_addr, treasury);
    let token_val = data_map.get(Symbol::new(&env, "token")).unwrap();
    let token_addr = Address::try_from_val(&env, &token_val).unwrap();
    assert_eq!(token_addr, token_id);
    let tx_type_val = data_map.get(Symbol::new(&env, "tx_type")).unwrap();
    let tx_type_sym = Symbol::try_from_val(&env, &tx_type_val).unwrap();
    assert_eq!(tx_type_sym, tx_type);
}

#[test]
fn claim_fails_when_cooldown_active() {
    let env = Env::default();
    env.mock_all_auths();
    let (client, controller_id, token_client, _token_id, treasury, admin) = setup_controller(&env);

    let event_id = BytesN::<16>::random(&env);
    let cooldown = 90u64;
    client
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
    client
        .try_claim(&event_id, &participant, &tx_type)
        .unwrap()
        .unwrap();

    let initial_last = env.as_contract(&controller_id, || {
        storage::read_last_claim(&env, &event_id, &participant).unwrap()
    });

    let res = client.try_claim(&event_id, &participant, &tx_type);
    assert!(matches!(res, Err(Ok(KasError::CooldownActive))));

    let events_vec: std::vec::Vec<_> = env.events().all().into_iter().collect();
    let controller_events: std::vec::Vec<_> = events_vec
        .iter()
        .filter_map(|(addr, topics, data)| {
            if addr == &controller_id {
                Some((addr.clone(), topics.clone(), data.clone()))
            } else {
                None
            }
        })
        .collect();
    assert!(
        !controller_events.is_empty(),
        "controller events missing after cooldown: {:?}",
        events_vec
    );

    env.as_contract(&controller_id, || {
        let stored = storage::read_last_claim(&env, &event_id, &participant).unwrap();
        assert_eq!(stored, initial_last);
    });

    let (_, topics, data) = controller_events
        .last()
        .cloned()
        .expect("cooldown failure event");
    let event_sym = Symbol::try_from_val(&env, &topics.get(0).unwrap()).unwrap();
    assert_eq!(event_sym, Symbol::new(&env, "claim_failed"));
    let topic_event = BytesN::<16>::try_from_val(&env, &topics.get(1).unwrap()).unwrap();
    assert_eq!(topic_event, event_id);

    let data_map = Map::<Symbol, Val>::try_from_val(&env, &data).unwrap();
    let participant_val = data_map.get(Symbol::new(&env, "participant")).unwrap();
    let participant_addr = Address::try_from_val(&env, &participant_val).unwrap();
    assert_eq!(participant_addr, participant);
    let reason_val = data_map.get(Symbol::new(&env, "reason")).unwrap();
    let reason_sym = Symbol::try_from_val(&env, &reason_val).unwrap();
    assert_eq!(reason_sym, events::reason_cooldown_active(&env));
    let retry_val = data_map
        .get(Symbol::new(&env, "retry_after_secs"))
        .unwrap();
    let retry_secs = Option::<u64>::try_from_val(&env, &retry_val).unwrap();
    assert_eq!(retry_secs, Some(cooldown));
}

#[test]
fn claim_emits_failures_for_emergency_and_allowance() {
    let env = Env::default();
    env.mock_all_auths();
    let (client, controller_id, token_client, _token_id, treasury, admin) = setup_controller(&env);

    let event_id = BytesN::<16>::random(&env);
    client
        .try_set_faucet_config(
            &admin,
            &event_id,
            &storage::DEFAULT_PAYOUT_AMOUNT,
            &0u64,
            &true,
        )
        .unwrap()
        .unwrap();

    // Global stop
    client
        .try_toggle_emergency_stop_global(&admin, &true)
        .unwrap()
        .unwrap();
    let participant = Address::generate(&env);
    let tx_type = Symbol::new(&env, "quest");
    let err = client.try_claim(&event_id, &participant, &tx_type);
    assert!(matches!(err, Err(Ok(KasError::EmergencyStopGlobal))));

    client
        .try_toggle_emergency_stop_global(&admin, &false)
        .unwrap()
        .unwrap();
    client
        .try_toggle_emergency_stop_event(&admin, &event_id, &true)
        .unwrap()
        .unwrap();

    let err = client.try_claim(&event_id, &participant, &tx_type);
    assert!(matches!(err, Err(Ok(KasError::EmergencyStopEvent))));

    client
        .try_toggle_emergency_stop_event(&admin, &event_id, &false)
        .unwrap()
        .unwrap();

    let insufficient = storage::DEFAULT_PAYOUT_AMOUNT - 1;
    let expiry = env.ledger().sequence() + 1000;
    token_client.approve(&treasury, &controller_id, &insufficient, &expiry);

    let err = client.try_claim(&event_id, &participant, &tx_type);
    assert!(matches!(err, Err(Ok(KasError::InsufficientAllowance))));

    env.as_contract(&controller_id, || {
        assert!(
            storage::read_last_claim(&env, &event_id, &participant).is_none(),
            "insufficient allowance must not persist last claim",
        );
    });

    assert_eq!(
        token_client.allowance(&treasury, &controller_id),
        insufficient
    );
}

#[test]
fn get_required_allowance_tracks_configuration() {
    let env = Env::default();
    env.mock_all_auths();
    let (client, controller_id, _token_client, _token_id, _treasury, admin) =
        setup_controller(&env);

    let initial = client.try_get_required_allowance();
    assert_eq!(initial.unwrap().unwrap(), 0);

    let event_a = BytesN::<16>::random(&env);
    client
        .try_set_faucet_config(
            &admin,
            &event_a,
            &storage::DEFAULT_PAYOUT_AMOUNT,
            &10u64,
            &true,
        )
        .unwrap()
        .unwrap();
    let after_first = client.try_get_required_allowance().unwrap().unwrap();
    assert_eq!(after_first, storage::DEFAULT_PAYOUT_AMOUNT);

    let event_b = BytesN::<16>::random(&env);
    client
        .try_set_faucet_config(
            &admin,
            &event_b,
            &storage::DEFAULT_PAYOUT_AMOUNT,
            &0u64,
            &true,
        )
        .unwrap()
        .unwrap();
    let after_second = client.try_get_required_allowance().unwrap().unwrap();
    assert_eq!(after_second, 2 * storage::DEFAULT_PAYOUT_AMOUNT);

    // Disable first config; total should drop accordingly
    client
        .try_set_faucet_config(
            &admin,
            &event_a,
            &storage::DEFAULT_PAYOUT_AMOUNT,
            &10u64,
            &false,
        )
        .unwrap()
        .unwrap();
    let after_disable = client.try_get_required_allowance().unwrap().unwrap();
    assert_eq!(after_disable, storage::DEFAULT_PAYOUT_AMOUNT);

    // Remove second config; total should reach zero
    client
        .try_remove_faucet_config(&admin, &event_b)
        .unwrap()
        .unwrap();
    let final_total = client.try_get_required_allowance().unwrap().unwrap();
    assert_eq!(final_total, 0);

    // Ensure storage cleared even with no configs
    env.as_contract(&controller_id, || {
        assert_eq!(storage::read_allowance_total(&env), 0);
    });
}
