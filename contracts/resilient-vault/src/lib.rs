#![no_std]
//! A vault that stays honest when the token issuer claws its balance back.
//!
//! Users own shares, and a share is priced from the token balance the vault
//! really holds at that moment. A clawback therefore lowers every claim by the
//! same proportion at once, and a later depositor buys in at the new price.
//!
//! This is a teaching sample and has not been audited.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, token::TokenClient, Address, Env,
};

/// Phantom shares and assets included in the price. They keep the price
/// defined when the balance is wiped out, and make it unprofitable to inflate
/// the price by donating tokens to an almost empty vault.
const VIRTUAL_SHARES: i128 = 1_000;
const VIRTUAL_ASSETS: i128 = 1;

#[contracttype]
enum Key {
    Token,
    TotalShares,
    Shares(Address),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Error {
    InvalidAmount = 1,
    InsufficientShares = 2,
    /// The deposit is too small to buy a single share.
    ZeroShares = 3,
    /// Arithmetic overflow. Repeated total clawbacks inflate the share supply;
    /// deposits then stop here instead of being mispriced.
    Overflow = 4,
}

#[contract]
pub struct ResilientVault;

#[contractimpl]
impl ResilientVault {
    pub fn __constructor(env: Env, token: Address) {
        env.storage().instance().set(&Key::Token, &token);
        env.storage().instance().set(&Key::TotalShares, &0i128);
    }

    /// Deposit `amount` tokens and return the shares minted, rounded down.
    pub fn deposit(env: Env, from: Address, amount: i128) -> Result<i128, Error> {
        from.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let supply = total_shares(&env);
        // Priced before the transfer, so the deposit does not count itself.
        let minted = mul_div(
            amount,
            add(supply, VIRTUAL_SHARES)?,
            add(held(&env), VIRTUAL_ASSETS)?,
        )?;
        if minted == 0 {
            return Err(Error::ZeroShares);
        }
        let owned = Self::shares_of(env.clone(), from.clone());
        set_shares(&env, &from, add(owned, minted)?, add(supply, minted)?);
        token(&env).transfer(&from, env.current_contract_address(), &amount);
        Ok(minted)
    }

    /// Burn `shares` and return the tokens paid out, rounded down.
    ///
    /// If the issuer has frozen the vault or the user, the transfer traps and
    /// the burn is rolled back with it, so the claim survives.
    pub fn withdraw(env: Env, from: Address, shares: i128) -> Result<i128, Error> {
        from.require_auth();
        if shares <= 0 {
            return Err(Error::InvalidAmount);
        }
        let owned = Self::shares_of(env.clone(), from.clone());
        if shares > owned {
            return Err(Error::InsufficientShares);
        }
        let amount = value_of(&env, shares)?;
        set_shares(&env, &from, owned - shares, total_shares(&env) - shares);
        token(&env).transfer(&env.current_contract_address(), &from, &amount);
        Ok(amount)
    }

    pub fn shares_of(env: Env, user: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&Key::Shares(user))
            .unwrap_or(0)
    }

    /// Tokens `user` would receive by withdrawing everything right now.
    pub fn claim_of(env: Env, user: Address) -> Result<i128, Error> {
        let shares = Self::shares_of(env.clone(), user);
        value_of(&env, shares)
    }
}

fn token(env: &Env) -> TokenClient<'_> {
    let address: Address = env.storage().instance().get(&Key::Token).unwrap();
    TokenClient::new(env, &address)
}

fn held(env: &Env) -> i128 {
    token(env).balance(&env.current_contract_address())
}

fn total_shares(env: &Env) -> i128 {
    env.storage()
        .instance()
        .get(&Key::TotalShares)
        .unwrap_or(0)
}

fn set_shares(env: &Env, user: &Address, owned: i128, supply: i128) {
    env.storage()
        .persistent()
        .set(&Key::Shares(user.clone()), &owned);
    env.storage().instance().set(&Key::TotalShares, &supply);
}

fn value_of(env: &Env, shares: i128) -> Result<i128, Error> {
    mul_div(
        shares,
        add(held(env), VIRTUAL_ASSETS)?,
        add(total_shares(env), VIRTUAL_SHARES)?,
    )
}

fn add(a: i128, b: i128) -> Result<i128, Error> {
    a.checked_add(b).ok_or(Error::Overflow)
}

/// `a * b / c`, rounded down. `c` is always positive here.
fn mul_div(a: i128, b: i128, c: i128) -> Result<i128, Error> {
    Ok(a.checked_mul(b).ok_or(Error::Overflow)? / c)
}

#[cfg(test)]
mod test;
