use super::*;
use soroban_sdk::{
    testutils::{Address as _, IssuerFlags},
    token::StellarAssetClient,
    Env,
};

const HUNDRED: i128 = 1_000_000_000;

struct Fixture {
    env: Env,
    token: Address,
    vault: Address,
}

impl Fixture {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
        sac.issuer().set_flag(IssuerFlags::RevocableFlag);
        sac.issuer().set_flag(IssuerFlags::ClawbackEnabledFlag);
        let token = sac.address();
        let vault = env.register(ResilientVault, (token.clone(),));
        Self { env, token, vault }
    }
    fn vault(&self) -> ResilientVaultClient<'_> {
        ResilientVaultClient::new(&self.env, &self.vault)
    }
    fn issuer(&self) -> StellarAssetClient<'_> {
        StellarAssetClient::new(&self.env, &self.token)
    }
    fn depositor(&self, amount: i128) -> Address {
        let user = Address::generate(&self.env);
        self.issuer().mint(&user, &amount);
        self.vault().deposit(&user, &amount);
        user
    }
}

#[test]
fn round_trip_returns_the_deposit() {
    let f = Fixture::new();
    let user = f.depositor(HUNDRED);
    let paid = f.vault().withdraw(&user, &f.vault().shares_of(&user));
    assert_eq!(paid, HUNDRED);
    assert_eq!(f.vault().shares_of(&user), 0);
}

#[test]
fn clawback_is_shared_in_proportion() {
    let f = Fixture::new();
    let (small, large) = (f.depositor(HUNDRED), f.depositor(3 * HUNDRED));
    f.issuer().clawback(&f.vault, &(2 * HUNDRED));
    assert!((f.vault().claim_of(&small) - HUNDRED / 2).abs() <= 1);
    assert!((f.vault().claim_of(&large) - 3 * HUNDRED / 2).abs() <= 1);
}

#[test]
fn deposit_after_total_clawback_is_not_diluted() {
    let f = Fixture::new();
    f.depositor(HUNDRED);
    f.issuer().clawback(&f.vault, &HUNDRED);
    let late = f.depositor(HUNDRED);
    assert!(HUNDRED - f.vault().claim_of(&late) <= 2);
}

#[test]
fn frozen_vault_keeps_the_claim() {
    let f = Fixture::new();
    let user = f.depositor(HUNDRED);
    let shares = f.vault().shares_of(&user);
    f.issuer().set_authorized(&f.vault, &false);
    assert!(f.vault().try_withdraw(&user, &shares).is_err());
    assert_eq!(f.vault().shares_of(&user), shares);
    f.issuer().set_authorized(&f.vault, &true);
    assert_eq!(f.vault().withdraw(&user, &shares), HUNDRED);
}

#[test]
fn donation_does_not_profit_the_first_depositor() {
    let f = Fixture::new();
    let attacker = f.depositor(1);
    f.issuer().mint(&attacker, &HUNDRED);
    TokenClient::new(&f.env, &f.token).transfer(&attacker, &f.vault, &HUNDRED);
    f.depositor(HUNDRED);
    assert!(f.vault().claim_of(&attacker) < HUNDRED);
}

#[test]
fn rejects_bad_amounts() {
    let f = Fixture::new();
    let user = f.depositor(HUNDRED);
    let too_many = f.vault().shares_of(&user) + 1;
    assert_eq!(f.vault().try_deposit(&user, &0), Err(Ok(Error::InvalidAmount)));
    assert_eq!(f.vault().try_withdraw(&user, &-1), Err(Ok(Error::InvalidAmount)));
    assert_eq!(
        f.vault().try_withdraw(&user, &too_many),
        Err(Ok(Error::InsufficientShares))
    );
}
