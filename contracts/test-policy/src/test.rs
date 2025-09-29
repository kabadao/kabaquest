use super::*;
use soroban_sdk::{
    auth::{Context, ContractContext},
    symbol_short, Address, Env, IntoVal, Map, Symbol, TryFromVal, Val, Vec,
};
use soroban_sdk::testutils::{Address as _, Events};

extern crate std;

#[test]
fn constructor_registers_with_allowlists() {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);

    let allowed_contracts: Vec<Address> = Vec::new(&env);
    let allowed_pairs: Vec<(Address, Symbol)> = Vec::new(&env);

    let contract_id = env.register(TestPolicy, (admin, allowed_contracts, allowed_pairs));
    assert_eq!(contract_id, contract_id);
}

#[test]
fn allowed_pair_passes_policy() {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);
    let target = Address::generate(&env);
    let func = symbol_short!("transfer");

    let mut allowed_contracts: Vec<Address> = Vec::new(&env);
    allowed_contracts.push_back(target.clone());
    let mut allowed_pairs: Vec<(Address, Symbol)> = Vec::new(&env);
    allowed_pairs.push_back((target.clone(), func.clone()));

    let contract_id = env.register(TestPolicy, (admin, allowed_contracts, allowed_pairs));
    let client = TestPolicyClient::new(&env, &contract_id);

    // Build contexts with amount <= CAP and from == wallet
    let mut args = Vec::new(&env);
    let wallet = Address::generate(&env);
    args.push_back(wallet.clone().into_val(&env)); // from == self
    args.push_back(Address::generate(&env).into_val(&env)); // to (unused in current checks)
    args.push_back(1i128.into_val(&env)); // amount

    let ctx = Context::Contract(ContractContext { contract: target, fn_name: func, args });
    let mut contexts = Vec::new(&env);
    contexts.push_back(ctx.into_val(&env));

    let dummy_signer = ().into_val(&env);
    // Should not error
    client.policy__(&wallet, &dummy_signer, &contexts);
}

#[test]
fn unlisted_pair_rejected() {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);
    let target = Address::generate(&env);
    let func = symbol_short!("transfer");

    // Allow the contract but not the (contract, func) pair
    let mut allowed_contracts: Vec<Address> = Vec::new(&env);
    allowed_contracts.push_back(target.clone());
    let allowed_pairs: Vec<(Address, Symbol)> = Vec::new(&env);

    let contract_id = env.register(TestPolicy, (admin, allowed_contracts, allowed_pairs));
    let client = TestPolicyClient::new(&env, &contract_id);

    let mut args = Vec::new(&env);
    let wallet = Address::generate(&env);
    args.push_back(wallet.clone().into_val(&env)); // from == self to get past self-check
    args.push_back(Address::generate(&env).into_val(&env));
    args.push_back(1i128.into_val(&env));

    let ctx = Context::Contract(ContractContext { contract: target, fn_name: func, args });
    let mut contexts = Vec::new(&env);
    contexts.push_back(ctx.into_val(&env));

    let dummy_signer = ().into_val(&env);
    let res = client.try_policy__(&wallet, &dummy_signer, &contexts);
    match res {
        Err(Ok(sdk_err)) => {
            let err = crate::error::TestPolicyError::try_from(sdk_err).unwrap();
            assert_eq!(err, crate::error::TestPolicyError::FuncDenied);
        }
        other => panic!("unexpected result: {:?}", other),
    }
}

#[test]
fn toggle_enabled_emits_disabled_toggled_event() {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);
    let allowed_contracts: Vec<Address> = Vec::new(&env);
    let allowed_pairs: Vec<(Address, Symbol)> = Vec::new(&env);

    let contract_id = env.register(TestPolicy, (admin.clone(), allowed_contracts, allowed_pairs));
    let client = TestPolicyClient::new(&env, &contract_id);

    client.try_toggle_enabled(&admin, &false).unwrap().unwrap();

    let events_vec: std::vec::Vec<_> = env.events().all().into_iter().collect();
    let policy_events: std::vec::Vec<_> = events_vec
        .iter()
        .filter(|(addr, _, _)| addr == &contract_id)
        .cloned()
        .collect();
    assert!(!policy_events.is_empty(), "no policy events: {:?}", events_vec);

    let (_, _topics, data) = policy_events.last().cloned().unwrap();
    let m: Map<Symbol, Val> = Map::try_from_val(&env, &data).unwrap();
    assert_eq!(bool::try_from_val(&env, &m.get(symbol_short!("allowed")).unwrap()).unwrap(), false);
    assert_eq!(Symbol::try_from_val(&env, &m.get(symbol_short!("reason")).unwrap()).unwrap(), constants::reason_disabled_toggled(&env));
    assert_eq!(u32::try_from_val(&env, &m.get(symbol_short!("code")).unwrap()).unwrap(), 0);
    assert_eq!(Address::try_from_val(&env, &m.get(symbol_short!("wallet")).unwrap()).unwrap(), contract_id);
    assert_eq!(Address::try_from_val(&env, &m.get(symbol_short!("caller")).unwrap()).unwrap(), admin);
    assert_eq!(Address::try_from_val(&env, &m.get(symbol_short!("target")).unwrap()).unwrap(), contract_id);
    assert_eq!(Symbol::try_from_val(&env, &m.get(symbol_short!("func")).unwrap()).unwrap(), symbol_short!("toggle"));
    assert_eq!(u32::try_from_val(&env, &m.get(Symbol::new(&env, "policy_version")).unwrap()).unwrap(), constants::POLICY_VERSION);
}

#[test]
fn dangerous_api_denied_emits_func_denied_with_code() {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);
    let target = Address::generate(&env);
    let func = Symbol::new(&env, "transfer_from");

    let mut allowed_contracts: Vec<Address> = Vec::new(&env);
    allowed_contracts.push_back(target.clone());
    let mut allowed_pairs: Vec<(Address, Symbol)> = Vec::new(&env);
    allowed_pairs.push_back((target.clone(), func.clone()));

    let contract_id = env.register(TestPolicy, (admin, allowed_contracts, allowed_pairs));
    let client = TestPolicyClient::new(&env, &contract_id);

    // Build contexts for transfer_from (from, to, amount)
    let wallet = Address::generate(&env);
    let mut args = Vec::new(&env);
    args.push_back(wallet.clone().into_val(&env));
    args.push_back(Address::generate(&env).into_val(&env));
    args.push_back(1i128.into_val(&env));

    let ctx = Context::Contract(ContractContext { contract: target.clone(), fn_name: func.clone(), args });
    let mut contexts = Vec::new(&env);
    contexts.push_back(ctx.into_val(&env));

    let dummy_signer = ().into_val(&env);
    let res = client.try_policy__(&wallet, &dummy_signer, &contexts);
    match res {
        Err(Ok(sdk_err)) => {
            let err = crate::error::TestPolicyError::try_from(sdk_err).unwrap();
            assert_eq!(err, crate::error::TestPolicyError::FuncDenied);
        }
        other => panic!("unexpected result: {:?}", other),
    }

    let events_vec: std::vec::Vec<_> = env.events().all().into_iter().collect();
    let policy_events: std::vec::Vec<_> = events_vec
        .iter()
        .filter(|(addr, _, _)| addr == &contract_id)
        .cloned()
        .collect();
    assert!(!policy_events.is_empty(), "no policy events on deny: {:?}", events_vec);

    let (_, _topics, data) = policy_events.last().cloned().unwrap();
    let m: Map<Symbol, Val> = Map::try_from_val(&env, &data).unwrap();
    assert_eq!(bool::try_from_val(&env, &m.get(symbol_short!("allowed")).unwrap()).unwrap(), false);
    assert_eq!(Symbol::try_from_val(&env, &m.get(symbol_short!("reason")).unwrap()).unwrap(), constants::reason_func_denied(&env));
    assert_eq!(u32::try_from_val(&env, &m.get(symbol_short!("code")).unwrap()).unwrap(), TestPolicyError::FuncDenied as u32);
    assert_eq!(Address::try_from_val(&env, &m.get(symbol_short!("target")).unwrap()).unwrap(), target);
    assert_eq!(Symbol::try_from_val(&env, &m.get(symbol_short!("func")).unwrap()).unwrap(), func);
}

#[test]
fn transfer_over_cap_emits_over_cap_and_error() {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);
    let target = Address::generate(&env);
    let func = symbol_short!("transfer");

    let mut allowed_contracts: Vec<Address> = Vec::new(&env);
    allowed_contracts.push_back(target.clone());
    let mut allowed_pairs: Vec<(Address, Symbol)> = Vec::new(&env);
    allowed_pairs.push_back((target.clone(), func.clone()));

    let contract_id = env.register(TestPolicy, (admin, allowed_contracts, allowed_pairs));
    let client = TestPolicyClient::new(&env, &contract_id);

    let wallet = Address::generate(&env);
    let mut args = Vec::new(&env);
    args.push_back(wallet.clone().into_val(&env));
    args.push_back(Address::generate(&env).into_val(&env));
    args.push_back((constants::CAP_STROOPS + 1).into_val(&env));

    let ctx = Context::Contract(ContractContext { contract: target.clone(), fn_name: func.clone(), args });
    let mut contexts = Vec::new(&env);
    contexts.push_back(ctx.into_val(&env));

    let dummy_signer = ().into_val(&env);
    let res = client.try_policy__(&wallet, &dummy_signer, &contexts);
    match res {
        Err(Ok(sdk_err)) => {
            let err = crate::error::TestPolicyError::try_from(sdk_err).unwrap();
            assert_eq!(err, crate::error::TestPolicyError::OverCap);
        }
        other => panic!("unexpected result: {:?}", other),
    }

    let events_vec: std::vec::Vec<_> = env.events().all().into_iter().collect();
    let policy_events: std::vec::Vec<_> = events_vec
        .iter()
        .filter(|(addr, _, _)| addr == &contract_id)
        .cloned()
        .collect();
    assert!(!policy_events.is_empty(), "no policy events on over_cap: {:?}", events_vec);
    let (_, _, data) = policy_events.last().cloned().unwrap();
    let m: Map<Symbol, Val> = Map::try_from_val(&env, &data).unwrap();
    assert_eq!(bool::try_from_val(&env, &m.get(symbol_short!("allowed")).unwrap()).unwrap(), false);
    assert_eq!(Symbol::try_from_val(&env, &m.get(symbol_short!("reason")).unwrap()).unwrap(), constants::reason_over_cap());
    assert_eq!(u32::try_from_val(&env, &m.get(symbol_short!("code")).unwrap()).unwrap(), crate::error::TestPolicyError::OverCap as u32);
}

#[test]
fn transfer_success_emits_ok_event() {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);
    let target = Address::generate(&env);
    let func = symbol_short!("transfer");

    let mut allowed_contracts: Vec<Address> = Vec::new(&env);
    allowed_contracts.push_back(target.clone());
    let mut allowed_pairs: Vec<(Address, Symbol)> = Vec::new(&env);
    allowed_pairs.push_back((target.clone(), func.clone()));

    let contract_id = env.register(TestPolicy, (admin, allowed_contracts, allowed_pairs));
    let client = TestPolicyClient::new(&env, &contract_id);

    let wallet = Address::generate(&env);
    let mut args = Vec::new(&env);
    args.push_back(wallet.clone().into_val(&env));
    args.push_back(Address::generate(&env).into_val(&env));
    args.push_back(constants::CAP_STROOPS.into_val(&env)); // == CAP should pass

    let ctx = Context::Contract(ContractContext { contract: target.clone(), fn_name: func.clone(), args });
    let mut contexts = Vec::new(&env);
    contexts.push_back(ctx.into_val(&env));

    // should allow
    let dummy_signer = ().into_val(&env);
    client.policy__(&wallet, &dummy_signer, &contexts);

    let events_vec: std::vec::Vec<_> = env.events().all().into_iter().collect();
    let policy_events: std::vec::Vec<_> = events_vec
        .iter()
        .filter(|(addr, _, _)| addr == &contract_id)
        .cloned()
        .collect();
    assert!(!policy_events.is_empty(), "no policy events on success: {:?}", events_vec);
    let (_, _, data) = policy_events.last().cloned().unwrap();
    let m: Map<Symbol, Val> = Map::try_from_val(&env, &data).unwrap();
    assert_eq!(bool::try_from_val(&env, &m.get(symbol_short!("allowed")).unwrap()).unwrap(), true);
    assert_eq!(Symbol::try_from_val(&env, &m.get(symbol_short!("reason")).unwrap()).unwrap(), constants::reason_ok());
    assert_eq!(u32::try_from_val(&env, &m.get(symbol_short!("code")).unwrap()).unwrap(), 0);
    assert_eq!(Address::try_from_val(&env, &m.get(symbol_short!("target")).unwrap()).unwrap(), target);
    assert_eq!(Symbol::try_from_val(&env, &m.get(symbol_short!("func")).unwrap()).unwrap(), func);
}

#[test]
fn empty_contexts_rejected_with_event() {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);
    let allowed_contracts: Vec<Address> = Vec::new(&env);
    let allowed_pairs: Vec<(Address, Symbol)> = Vec::new(&env);

    let contract_id = env.register(TestPolicy, (admin, allowed_contracts, allowed_pairs));
    let client = TestPolicyClient::new(&env, &contract_id);

    let wallet = Address::generate(&env);
    let contexts: Vec<Val> = Vec::new(&env);
    let dummy_signer = ().into_val(&env);
    let res = client.try_policy__(&wallet, &dummy_signer, &contexts);
    match res {
        Err(Ok(sdk_err)) => {
            let err = crate::error::TestPolicyError::try_from(sdk_err).unwrap();
            assert_eq!(err, crate::error::TestPolicyError::FuncDenied);
        }
        other => panic!("unexpected result: {:?}", other),
    }

    let events_vec: std::vec::Vec<_> = env.events().all().into_iter().collect();
    let (_, _, data) = events_vec.last().cloned().unwrap();
    let m: Map<Symbol, Val> = Map::try_from_val(&env, &data).unwrap();
    assert_eq!(bool::try_from_val(&env, &m.get(symbol_short!("allowed")).unwrap()).unwrap(), false);
    assert_eq!(Symbol::try_from_val(&env, &m.get(symbol_short!("reason")).unwrap()).unwrap(), constants::reason_func_denied(&env));
    assert_eq!(u32::try_from_val(&env, &m.get(symbol_short!("code")).unwrap()).unwrap(), crate::error::TestPolicyError::FuncDenied as u32);
}
