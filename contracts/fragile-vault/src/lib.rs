#![no_std]
//! A deliberately vulnerable vault. DO NOT USE.
//!
//! It remembers what each user deposited and assumes those tokens are still
//! there. That holds for an ordinary token and fails for one whose issuer can
//! claw a contract's balance back: the books keep promising the full amount,
//! so whoever withdraws first is paid with everyone else's money.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, token::TokenClient, Address, Env,
};

#[contracttype]
enum Key {
    Token,
    Deposit(Address),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Error {
    InvalidAmount = 1,
    InsufficientDeposit = 2,
}

#[contract]
pub struct FragileVault;

#[contractimpl]
impl FragileVault {
    pub fn __constructor(env: Env, token: Address) {
        env.storage().instance().set(&Key::Token, &token);
    }

    pub fn deposit(env: Env, from: Address, amount: i128) -> Result<i128, Error> {
        from.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        token(&env).transfer(&from, env.current_contract_address(), &amount);
        let total = Self::shares_of(env.clone(), from.clone()) + amount;
        env.storage().persistent().set(&Key::Deposit(from), &total);
        Ok(amount)
    }

    pub fn withdraw(env: Env, from: Address, shares: i128) -> Result<i128, Error> {
        from.require_auth();
        if shares <= 0 {
            return Err(Error::InvalidAmount);
        }
        let deposit = Self::shares_of(env.clone(), from.clone());
        if shares > deposit {
            return Err(Error::InsufficientDeposit);
        }
        env.storage()
            .persistent()
            .set(&Key::Deposit(from.clone()), &(deposit - shares));
        token(&env).transfer(&env.current_contract_address(), &from, &shares);
        Ok(shares)
    }

    pub fn shares_of(env: Env, user: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&Key::Deposit(user))
            .unwrap_or(0)
    }

    /// BUG: reports the original deposit without looking at the real balance.
    pub fn claim_of(env: Env, user: Address) -> i128 {
        Self::shares_of(env, user)
    }
}

fn token(env: &Env) -> TokenClient<'_> {
    let address: Address = env.storage().instance().get(&Key::Token).unwrap();
    TokenClient::new(env, &address)
}
