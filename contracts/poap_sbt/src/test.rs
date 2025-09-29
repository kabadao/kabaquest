use super::*;
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, Events as _},
    Address, BytesN, Env, String, Symbol, TryFromVal,
};

const ADMIN_CID: &str = "bafybeigdyrzt5bprxhknsqn27gnwyerkd47lefel55pmtltkrq3w5uqw4e";

type EventId = BytesN<16>;

fn bootstrap(env: &Env) -> (Address, PoapSbtClient<'_>, Address) {
    env.mock_all_auths();
    let admin = Address::generate(env);
    let contract_id = env.register(PoapSbt, (admin.clone(),));
    let client = PoapSbtClient::new(env, &contract_id);
    (contract_id, client, admin)
}

#[test]
fn mint_and_query_metadata() {
    let env = Env::default();
    let (_contract_id, client, admin) = bootstrap(&env);

    let event_id: EventId = BytesN::from_array(&env, &[1u8; 16]);
    let owner = Address::generate(&env);
    let metadata_cid = String::from_str(&env, ADMIN_CID);

    // 新APIでもミントできる
    let token_id = client
        .try_mint(&admin, &event_id, &owner, &metadata_cid)
        .unwrap()
        .unwrap();

    let metadata = client.get_metadata(&token_id);
    assert_eq!(metadata.event_id, event_id);
    assert_eq!(metadata.metadata_cid, metadata_cid);
    assert!(!metadata.revoked);
    assert!(metadata.revoked_at.is_none());

    assert!(client.has_claimed(&event_id, &owner));
    let stored_owner = client.get_owner(&token_id);
    assert_eq!(stored_owner, owner);
    // get_proof 経由でも取得できる
    let proof = client.get_proof(&event_id, &owner);
    assert_eq!(proof.token_id, token_id);
    assert_eq!(proof.metadata_cid, metadata_cid);
    assert_eq!(proof.issued_at, metadata.issued_at);
}

#[test]
fn deterministic_token_id_and_duplicate_guard() {
    let env = Env::default();
    let (contract_id, client, admin) = bootstrap(&env);

    let event_id: EventId = BytesN::from_array(&env, &[2u8; 16]);
    let owner = Address::generate(&env);
    let metadata_cid = String::from_str(&env, ADMIN_CID);

    let token_id = client
        .try_mint(&admin, &event_id, &owner, &metadata_cid)
        .unwrap()
        .unwrap();

    env.as_contract(&contract_id, || {
        let derived = compute_token_id(&env, &event_id, &owner);
        assert_eq!(token_id, derived);
    });

    let err = client.try_mint(&admin, &event_id, &owner, &metadata_cid);
    assert!(err.is_err());
}

#[test]
fn non_admin_cannot_mint() {
    let env = Env::default();
    let (_contract_id, client, admin) = bootstrap(&env);

    let outsider = Address::generate(&env);
    let event_id: EventId = BytesN::from_array(&env, &[3u8; 16]);
    let owner = Address::generate(&env);
    let metadata_cid = String::from_str(&env, ADMIN_CID);

    let err = client.try_mint(&outsider, &event_id, &owner, &metadata_cid);
    match err {
        Err(Ok(result)) => {
            let code = PoapSbtError::try_from(result).unwrap();
            assert_eq!(code, PoapSbtError::NotAuthorized);
        }
        other => panic!("unexpected result: {:?}", other),
    }

    let _ = client
        .try_mint(&admin, &event_id, &owner, &metadata_cid)
        .unwrap()
        .unwrap();
}

#[test]
fn transfers_and_approvals_are_disabled() {
    let env = Env::default();
    let (_contract_id, client, admin) = bootstrap(&env);

    let event_id: EventId = BytesN::from_array(&env, &[4u8; 16]);
    let owner = Address::generate(&env);
    let metadata_cid = String::from_str(&env, ADMIN_CID);

    let token_id = client
        .try_mint(&admin, &event_id, &owner, &metadata_cid)
        .unwrap()
        .unwrap();

    let transf_err = client.try_transfer(&owner, &owner, &admin, &token_id);
    match transf_err {
        Err(Ok(result)) => {
            let code = PoapSbtError::try_from(result).unwrap();
            assert_eq!(code, PoapSbtError::TransfersDisabled);
        }
        _ => panic!("transfer should fail"),
    }

    let approve_err = client.try_approve(&owner, &admin, &token_id, &1);
    match approve_err {
        Err(Ok(result)) => {
            let code = PoapSbtError::try_from(result).unwrap();
            assert_eq!(code, PoapSbtError::ApprovalsDisabled);
        }
        _ => panic!("approve should fail"),
    }

    let approve_all_err = client.try_approve_for_all(&owner, &admin, &1);
    match approve_all_err {
        Err(Ok(result)) => {
            let code = PoapSbtError::try_from(result).unwrap();
            assert_eq!(code, PoapSbtError::ApprovalsDisabled);
        }
        _ => panic!("approve_for_all should fail"),
    }
}

#[test]
fn metadata_cid_validation_works() {
    let env = Env::default();
    let (_contract_id, client, admin) = bootstrap(&env);

    let event_id: EventId = BytesN::from_array(&env, &[5u8; 16]);
    let owner = Address::generate(&env);
    let invalid_cid = String::from_str(&env, "invalidcid");

    let err = client.try_mint(&admin, &event_id, &owner, &invalid_cid);
    match err {
        Err(Ok(result)) => {
            let code = PoapSbtError::try_from(result).unwrap();
            assert_eq!(code, PoapSbtError::MetadataCidInvalid);
        }
        _ => panic!("CID validation should fail"),
    }
}

#[test]
fn events_emitted_on_mint() {
    let env = Env::default();
    let (_contract_id, client, admin) = bootstrap(&env);

    let event_id: EventId = BytesN::from_array(&env, &[6u8; 16]);
    let owner = Address::generate(&env);
    let metadata_cid = String::from_str(&env, ADMIN_CID);

    let _token_id = client
        .try_mint(&admin, &event_id, &owner, &metadata_cid)
        .unwrap()
        .unwrap();

    let events = env.events().all();
    let (_contract, topics, _data) = events.last().expect("Minted event missing");
    let has_minted_topic = topics
        .iter()
        .any(|t| Symbol::try_from_val(&env, &t).is_ok_and(|s| s == symbol_short!("minted")));
    assert!(has_minted_topic, "minted topic not found");
}
