use soroban_sdk::{
    auth::{Context, ContractContext},
    panic_with_error, symbol_short, Address, Env, TryFromVal, Val, Vec,
};
use crate::{
    constants::{
        CAP_STROOPS, POLICY_VERSION, reason_disabled, reason_func_denied,
        reason_invalid_amount, reason_ok, reason_over_cap,
        reason_target_denied,
    },
    error::TestPolicyError,
    events::PolicyDecision,
    storage,
};

pub fn evaluate_policy(env: &Env, wallet: &Address, contexts: &Vec<Val>) {
    // contexts must not be empty
    if contexts.len() == 0 {
        PolicyDecision::emit(
            env,
            PolicyDecision {
                allowed: false,
                reason: reason_func_denied(env),
                code: TestPolicyError::FuncDenied as u32,
                wallet: wallet.clone(),
                caller: wallet.clone(),
                target: env.current_contract_address(),
                func: symbol_short!("none"),
                amount: None,
                ts: env.ledger().timestamp(),
                policy_version: POLICY_VERSION,
            },
        );
        panic_with_error!(env, TestPolicyError::FuncDenied)
    }

    for context_val in contexts.iter() {
        let context = Context::try_from_val(env, &context_val).unwrap_or_else(|_| {
            PolicyDecision::emit(
                env,
                PolicyDecision {
                    allowed: false,
                    reason: reason_func_denied(env),
                    code: TestPolicyError::FuncDenied as u32,
                    wallet: wallet.clone(),
                    caller: wallet.clone(),
                    target: env.current_contract_address(),
                    func: symbol_short!("none"),
                    amount: None,
                    ts: env.ledger().timestamp(),
                    policy_version: POLICY_VERSION,
                },
            );
            panic_with_error!(env, TestPolicyError::FuncDenied)
        });

        match context {
            Context::Contract(ContractContext { contract, fn_name, args }) => {
                // グローバル enabled フラグで一律ゲート
                if !storage::get_enabled(env).unwrap_or(true) {
                    PolicyDecision::emit(
                        env,
                        PolicyDecision {
                            allowed: false,
                            reason: reason_disabled(),
                            code: TestPolicyError::Disabled as u32,
                            wallet: wallet.clone(),
                            caller: wallet.clone(),
                            target: contract.clone(),
                            func: fn_name.clone(),
                            amount: None,
                            ts: env.ledger().timestamp(),
                            policy_version: POLICY_VERSION,
                        },
                    );
                    panic_with_error!(env, TestPolicyError::Disabled)
                }
                // 許可コントラクトと許可関数の厳密一致チェック
                let target: Address = contract.clone();
                let func = fn_name.clone();

                if !storage::is_allowed_contract(env, &target) {
                    PolicyDecision::emit(
                        env,
                        PolicyDecision {
                            allowed: false,
                            reason: reason_target_denied(env),
                            code: TestPolicyError::TargetDenied as u32,
                            wallet: wallet.clone(),
                            caller: wallet.clone(),
                            target: target.clone(),
                            func: func.clone(),
                            amount: None,
                            ts: env.ledger().timestamp(),
                            policy_version: POLICY_VERSION,
                        },
                    );
                    panic_with_error!(env, TestPolicyError::TargetDenied)
                }
                if !storage::is_allowed_pair(env, &target, &func) {
                    PolicyDecision::emit(
                        env,
                        PolicyDecision {
                            allowed: false,
                            reason: reason_func_denied(env),
                            code: TestPolicyError::FuncDenied as u32,
                            wallet: wallet.clone(),
                            caller: wallet.clone(),
                            target: target.clone(),
                            func: func.clone(),
                            amount: None,
                            ts: env.ledger().timestamp(),
                            policy_version: POLICY_VERSION,
                        },
                    );
                    panic_with_error!(env, TestPolicyError::FuncDenied)
                }
                if func == symbol_short!("approve")
                    || func == soroban_sdk::Symbol::new(env, "transfer_from")
                    || func == symbol_short!("mint")
                    || func == symbol_short!("burn")
                {
                    PolicyDecision::emit(
                        env,
                        PolicyDecision {
                            allowed: false,
                            reason: reason_func_denied(env),
                            code: TestPolicyError::FuncDenied as u32,
                            wallet: wallet.clone(),
                            caller: wallet.clone(),
                            target: target.clone(),
                            func: func.clone(),
                            amount: None,
                            ts: env.ledger().timestamp(),
                            policy_version: POLICY_VERSION,
                        },
                    );
                    panic_with_error!(env, TestPolicyError::FuncDenied)
                }

                if func == symbol_short!("transfer") {
                    // args: from, to, amount
                    if args.len() != 3 {
                        PolicyDecision::emit(
                            env,
                            PolicyDecision {
                                allowed: false,
                                reason: reason_func_denied(env),
                                code: TestPolicyError::FuncDenied as u32,
                                wallet: wallet.clone(),
                                caller: wallet.clone(),
                                target: target.clone(),
                                func: func.clone(),
                                amount: None,
                                ts: env.ledger().timestamp(),
                                policy_version: POLICY_VERSION,
                            },
                        );
                        panic_with_error!(env, TestPolicyError::FuncDenied)
                    }
                    if let Some(from_val) = args.get(0) {
                        if let Ok(from) = Address::try_from_val(env, &from_val) {
                            if from != *wallet {
                                PolicyDecision::emit(
                                    env,
                                    PolicyDecision {
                                        allowed: false,
                                        reason: reason_func_denied(env),
                                        code: TestPolicyError::FuncDenied as u32,
                                        wallet: wallet.clone(),
                                        caller: wallet.clone(),
                                        target: target.clone(),
                                        func: func.clone(),
                                        amount: None,
                                        ts: env.ledger().timestamp(),
                                        policy_version: POLICY_VERSION,
                                    },
                                );
                                panic_with_error!(env, TestPolicyError::FuncDenied)
                            }
                        } else {
                            // from type mismatch
                            PolicyDecision::emit(
                                env,
                                PolicyDecision {
                                    allowed: false,
                                    reason: reason_func_denied(env),
                                    code: TestPolicyError::FuncDenied as u32,
                                    wallet: wallet.clone(),
                                    caller: wallet.clone(),
                                    target: target.clone(),
                                    func: func.clone(),
                                    amount: None,
                                    ts: env.ledger().timestamp(),
                                    policy_version: POLICY_VERSION,
                                },
                            );
                            panic_with_error!(env, TestPolicyError::FuncDenied)
                        }
                    }

                    // 任意: 宛先がコントラクトのみ許可（Address からは直接判定不可のため将来の拡張点）
                    // ここでは一時的にスキップ（要件上は任意）

                    if let Some(amount_val) = args.get(2) {
                        if let Ok(amount) = i128::try_from_val(env, &amount_val) {
                            if amount <= 0 {
                                PolicyDecision::emit(
                                    env,
                                    PolicyDecision {
                                        allowed: false,
                                        reason: reason_invalid_amount(env),
                                        code: TestPolicyError::InvalidAmount as u32,
                                        wallet: wallet.clone(),
                                        caller: wallet.clone(),
                                        target: target.clone(),
                                        func: func.clone(),
                                        amount: Some(amount),
                                        ts: env.ledger().timestamp(),
                                        policy_version: POLICY_VERSION,
                                    },
                                );
                                panic_with_error!(env, TestPolicyError::InvalidAmount)
                            }
                            if amount > CAP_STROOPS {
                                PolicyDecision::emit(
                                    env,
                                    PolicyDecision {
                                        allowed: false,
                                        reason: reason_over_cap(),
                                        code: TestPolicyError::OverCap as u32,
                                        wallet: wallet.clone(),
                                        caller: wallet.clone(),
                                        target: target.clone(),
                                        func: func.clone(),
                                        amount: Some(amount),
                                        ts: env.ledger().timestamp(),
                                        policy_version: POLICY_VERSION,
                                    },
                                );
                                panic_with_error!(env, TestPolicyError::OverCap)
                            }
                        } else {
                            // amount type mismatch
                            PolicyDecision::emit(
                                env,
                                PolicyDecision {
                                    allowed: false,
                                    reason: reason_invalid_amount(env),
                                    code: TestPolicyError::InvalidAmount as u32,
                                    wallet: wallet.clone(),
                                    caller: wallet.clone(),
                                    target: target.clone(),
                                    func: func.clone(),
                                    amount: None,
                                    ts: env.ledger().timestamp(),
                                    policy_version: POLICY_VERSION,
                                },
                            );
                            panic_with_error!(env, TestPolicyError::InvalidAmount)
                        }
                    }
                }

                // claim: args = event_id, participant, tx_type
                if func == symbol_short!("claim") {
                    if args.len() < 2 {
                        PolicyDecision::emit(
                            env,
                            PolicyDecision {
                                allowed: false,
                                reason: reason_func_denied(env),
                                code: TestPolicyError::FuncDenied as u32,
                                wallet: wallet.clone(),
                                caller: wallet.clone(),
                                target: target.clone(),
                                func: func.clone(),
                                amount: None,
                                ts: env.ledger().timestamp(),
                                policy_version: POLICY_VERSION,
                            },
                        );
                        panic_with_error!(env, TestPolicyError::FuncDenied)
                    }
                    if let Some(participant_val) = args.get(1) {
                        if let Ok(participant) = Address::try_from_val(env, &participant_val) {
                            if participant != *wallet {
                                PolicyDecision::emit(
                                    env,
                                    PolicyDecision {
                                        allowed: false,
                                        reason: reason_func_denied(env),
                                        code: TestPolicyError::FuncDenied as u32,
                                        wallet: wallet.clone(),
                                        caller: wallet.clone(), // TODO: switch to env.invoker()
                                        target: target.clone(),
                                        func: func.clone(),
                                        amount: None,
                                        ts: env.ledger().timestamp(),
                                        policy_version: POLICY_VERSION,
                                    },
                                );
                                panic_with_error!(env, TestPolicyError::FuncDenied)
                            }
                        } else {
                            PolicyDecision::emit(
                                env,
                                PolicyDecision {
                                    allowed: false,
                                    reason: reason_func_denied(env),
                                    code: TestPolicyError::FuncDenied as u32,
                                    wallet: wallet.clone(),
                                    caller: wallet.clone(), // TODO: switch to env.invoker()
                                    target: target.clone(),
                                    func: func.clone(),
                                    amount: None,
                                    ts: env.ledger().timestamp(),
                                    policy_version: POLICY_VERSION,
                                },
                            );
                            panic_with_error!(env, TestPolicyError::FuncDenied)
                        }
                    }
                }

                // mint_to_contract_wallet: args = caller, event_id, owner, metadata_cid
                if func == soroban_sdk::Symbol::new(env, "mint_to_contract_wallet") {
                    if args.len() < 3 {
                        PolicyDecision::emit(
                            env,
                            PolicyDecision {
                                allowed: false,
                                reason: reason_func_denied(env),
                                code: TestPolicyError::FuncDenied as u32,
                                wallet: wallet.clone(),
                                caller: wallet.clone(),
                                target: target.clone(),
                                func: func.clone(),
                                amount: None,
                                ts: env.ledger().timestamp(),
                                policy_version: POLICY_VERSION,
                            },
                        );
                        panic_with_error!(env, TestPolicyError::FuncDenied)
                    }
                    if let Some(owner_val) = args.get(2) {
                        if let Ok(owner) = Address::try_from_val(env, &owner_val) {
                            if owner != *wallet {
                                PolicyDecision::emit(
                                    env,
                                    PolicyDecision {
                                        allowed: false,
                                        reason: reason_func_denied(env),
                                        code: TestPolicyError::FuncDenied as u32,
                                        wallet: wallet.clone(),
                                        caller: wallet.clone(), // TODO: switch to env.invoker()
                                        target: target.clone(),
                                        func: func.clone(),
                                        amount: None,
                                        ts: env.ledger().timestamp(),
                                        policy_version: POLICY_VERSION,
                                    },
                                );
                                panic_with_error!(env, TestPolicyError::FuncDenied)
                            }
                        } else {
                            PolicyDecision::emit(
                                env,
                                PolicyDecision {
                                    allowed: false,
                                    reason: reason_func_denied(env),
                                    code: TestPolicyError::FuncDenied as u32,
                                    wallet: wallet.clone(),
                                    caller: wallet.clone(), // TODO: switch to env.invoker()
                                    target: target.clone(),
                                    func: func.clone(),
                                    amount: None,
                                    ts: env.ledger().timestamp(),
                                    policy_version: POLICY_VERSION,
                                },
                            );
                            panic_with_error!(env, TestPolicyError::FuncDenied)
                        }
                    }
                }

                // 許可パス（成功）の監査イベント
                PolicyDecision::emit(
                    env,
                    PolicyDecision {
                        allowed: true,
                        reason: reason_ok(),
                        code: 0,
                        wallet: wallet.clone(),
                        caller: wallet.clone(),
                        target: target.clone(),
                        func: func.clone(),
                        amount: None,
                        ts: env.ledger().timestamp(),
                        policy_version: POLICY_VERSION,
                    },
                );

                // add_signer/remove_signer: self-target only
                if func == symbol_short!("add") || func == soroban_sdk::Symbol::new(env, "add_signer") {
                    if target != *wallet {
                        PolicyDecision::emit(
                            env,
                            PolicyDecision {
                                allowed: false,
                                reason: reason_func_denied(env),
                                code: TestPolicyError::FuncDenied as u32,
                                wallet: wallet.clone(),
                                caller: wallet.clone(), // TODO: switch to env.invoker()
                                target: target.clone(),
                                func: func.clone(),
                                amount: None,
                                ts: env.ledger().timestamp(),
                                policy_version: POLICY_VERSION,
                            },
                        );
                        panic_with_error!(env, TestPolicyError::FuncDenied)
                    }
                }

                // remove_signer: args = signer_key
                if func == symbol_short!("remove") || func == soroban_sdk::Symbol::new(env, "remove_signer") {
                    // 自ウォレットに対する remove のみ対象（他コントラクトの remove は想定外）
                    if target != *wallet {
                        // remove_signer against non-self wallet
                        PolicyDecision::emit(
                            env,
                            PolicyDecision {
                                allowed: false,
                                reason: reason_func_denied(env),
                                code: TestPolicyError::FuncDenied as u32,
                                wallet: wallet.clone(),
                                caller: wallet.clone(),
                                target: target.clone(),
                                func: func.clone(),
                                amount: None,
                                ts: env.ledger().timestamp(),
                                policy_version: POLICY_VERSION,
                            },
                        );
                        panic_with_error!(env, TestPolicyError::FuncDenied)
                    }
                }
            }
            _ => {
                PolicyDecision::emit(
                    env,
                    PolicyDecision {
                        allowed: false,
                        reason: reason_func_denied(env),
                        code: TestPolicyError::FuncDenied as u32,
                        wallet: wallet.clone(),
                        caller: wallet.clone(),
                        target: env.current_contract_address(),
                        func: symbol_short!("unknown"),
                        amount: None,
                        ts: env.ledger().timestamp(),
                        policy_version: POLICY_VERSION,
                    },
                );
                panic_with_error!(env, TestPolicyError::FuncDenied)
            }
        }
    }
}
