use sha3::{Digest, Keccak256};
use std::collections::HashMap;

pub type Addr = [u8; 20];

pub const BASE: u64 = 8453;
pub const ETHEREUM: u64 = 1;
pub const ROBINHOOD: u64 = 4663;
pub const HEDERA_TESTNET: u64 = 296;

pub struct Chain {
    pub id: u64,
    pub buy: &'static str,
    pub sell: &'static str,
    pub evm: bool,
}

pub const CHAINS: &[Chain] = &[
    Chain { id: BASE, buy: "0x6fF5693b99212Da76ad316178A184AB56D299b43", sell: "0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9", evm: true },
    Chain { id: ETHEREUM, buy: "0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af", sell: "0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9", evm: true },
    Chain { id: ROBINHOOD, buy: "0x204FAca1764B154221e35c0d20aBb3c525710498", sell: "0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9", evm: true },
    Chain { id: HEDERA_TESTNET, buy: "0x0000000000000000000000000000000000159398", sell: "0x0000000000000000000000000000000000159398", evm: false },
];

pub fn addr(s: &str) -> Result<Addr, String> {
    let b = hex::decode(s.trim_start_matches("0x")).map_err(|_| format!("{s} is not an address"))?;
    b.try_into().map_err(|_| format!("{s} is not an address"))
}

fn selector(sig: &str) -> [u8; 4] {
    let h = Keccak256::digest(sig.as_bytes());
    [h[0], h[1], h[2], h[3]]
}

fn arg_addr(data: &[u8], i: usize) -> Option<Addr> {
    let word = data.get(4 + 32 * i..4 + 32 * (i + 1))?;
    if word[..12].iter().any(|b| *b != 0) {
        return None;
    }
    word[12..].try_into().ok()
}

pub struct Rules {
    pub owner: Addr,
    pub caps: HashMap<u64, u128>,
}

pub struct Tx<'a> {
    pub chain_id: u64,
    pub to: Addr,
    pub value: u128,
    pub data: &'a [u8],
}

pub fn check(rules: &Rules, tx: &Tx) -> Result<(), String> {
    let chain = CHAINS.iter().find(|c| c.id == tx.chain_id).ok_or_else(|| format!("the signer does not sign for chain {}", tx.chain_id))?;
    let (buy, spender) = (addr(chain.buy)?, addr(chain.sell)?);
    if tx.data.is_empty() {
        return if tx.to == rules.owner { Ok(()) } else { Err("money can only be sent to the user's own wallet".into()) };
    }
    if tx.to == buy || tx.to == spender {
        if tx.to == spender && chain.evm && tx.value != 0 {
            return Err("a sell does not send ETH".into());
        }
        return match rules.caps.get(&chain.id) {
            Some(c) if tx.value > *c => Err("that trade is over the wallet's limit".into()),
            _ => Ok(()),
        };
    }
    if tx.value != 0 {
        return Err("only a swap may send money with a call".into());
    }
    let sel = &tx.data[..tx.data.len().min(4)];
    if sel == selector("approve(address,uint256)") && tx.data.len() == 68 {
        return if arg_addr(tx.data, 0) == Some(spender) { Ok(()) } else { Err("approvals can only go to the swap router".into()) };
    }
    if sel == selector("transfer(address,uint256)") && tx.data.len() == 68 {
        return if arg_addr(tx.data, 0) == Some(rules.owner) { Ok(()) } else { Err("tokens can only be sent to the user's own wallet".into()) };
    }
    if !chain.evm && tx.data == selector("associate()") {
        return Ok(());
    }
    Err("the signer does not know that call, so it did not sign it".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    const OWNER: &str = "0x1111111111111111111111111111111111111111";
    const OTHER: &str = "0x2222222222222222222222222222222222222222";
    const ROUTER: &str = "0x6fF5693b99212Da76ad316178A184AB56D299b43";
    const PROXY: &str = "0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9";

    fn rules() -> Rules {
        Rules { owner: addr(OWNER).unwrap(), caps: HashMap::from([(BASE, 10), (ETHEREUM, 20), (ROBINHOOD, 30)]) }
    }
    fn call(sig: &str, a: &str) -> Vec<u8> {
        let mut d = selector(sig).to_vec();
        d.extend([0u8; 12]);
        d.extend(addr(a).unwrap());
        d.extend([0u8; 32]);
        d
    }
    fn tx(chain_id: u64, to: &str, value: u128, data: &[u8]) -> Result<(), String> {
        check(&rules(), &Tx { chain_id, to: addr(to).unwrap(), value, data })
    }

    #[test]
    fn swaps_go_only_to_uniswap_under_the_cap() {
        assert!(tx(BASE, ROUTER, 5, &[1, 2, 3, 4]).is_ok());
        assert!(tx(BASE, ROUTER, 11, &[1, 2, 3, 4]).is_err());
        assert!(tx(BASE, PROXY, 0, &[1, 2, 3, 4]).is_ok());
        assert!(tx(BASE, PROXY, 1, &[1, 2, 3, 4]).is_err());
        assert!(tx(BASE, OTHER, 0, &[1, 2, 3, 4]).is_err());
        assert!(tx(ETHEREUM, ROUTER, 0, &[1, 2, 3, 4]).is_err());
        assert!(tx(10, ROUTER, 0, &[1, 2, 3, 4]).is_err());
    }

    #[test]
    fn robinhood_swaps_go_only_to_its_uniswap_router_under_its_cap() {
        const HOOD_ROUTER: &str = "0x204FAca1764B154221e35c0d20aBb3c525710498";
        assert!(tx(ROBINHOOD, HOOD_ROUTER, 30, &[1, 2, 3, 4]).is_ok());
        assert!(tx(ROBINHOOD, HOOD_ROUTER, 31, &[1, 2, 3, 4]).is_err());
        assert!(tx(ROBINHOOD, PROXY, 0, &[1, 2, 3, 4]).is_ok());
        assert!(tx(ROBINHOOD, ROUTER, 0, &[1, 2, 3, 4]).is_err());
    }

    #[test]
    fn ethereum_swaps_go_only_to_its_uniswap_router_under_its_cap() {
        const MAINNET_ROUTER: &str = "0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af";
        assert!(tx(ETHEREUM, MAINNET_ROUTER, 20, &[1, 2, 3, 4]).is_ok());
        assert!(tx(ETHEREUM, MAINNET_ROUTER, 21, &[1, 2, 3, 4]).is_err());
        assert!(tx(ETHEREUM, PROXY, 0, &[1, 2, 3, 4]).is_ok());
        assert!(tx(ETHEREUM, PROXY, 1, &[1, 2, 3, 4]).is_err());
        assert!(tx(BASE, MAINNET_ROUTER, 0, &[1, 2, 3, 4]).is_err());
        assert!(tx(ETHEREUM, OWNER, 5, &[]).is_ok());
        assert!(tx(ETHEREUM, OTHER, 0, &call("approve(address,uint256)", PROXY)).is_ok());
        assert!(tx(ETHEREUM, OTHER, 0, &selector("associate()")).is_err());
    }

    #[test]
    fn money_and_tokens_only_go_back_to_the_owner() {
        assert!(tx(BASE, OWNER, 1_000, &[]).is_ok());
        assert!(tx(BASE, OTHER, 1, &[]).is_err());
        assert!(tx(BASE, OTHER, 0, &call("transfer(address,uint256)", OWNER)).is_ok());
        assert!(tx(BASE, OTHER, 0, &call("transfer(address,uint256)", OTHER)).is_err());
        assert!(tx(BASE, OTHER, 0, &call("approve(address,uint256)", PROXY)).is_ok());
        assert!(tx(BASE, OTHER, 0, &call("approve(address,uint256)", OTHER)).is_err());
        assert!(tx(BASE, OTHER, 0, &call("transferFrom(address,uint256)", OWNER)).is_err());
    }

    #[test]
    fn hedera_trades_use_saucerswap() {
        let router = CHAINS.iter().find(|c| c.id == HEDERA_TESTNET).unwrap().buy;
        assert!(tx(HEDERA_TESTNET, router, 50, &[9, 9, 9, 9]).is_ok());
        assert!(tx(HEDERA_TESTNET, OTHER, 0, &selector("associate()")).is_ok());
        assert!(tx(HEDERA_TESTNET, OTHER, 0, &call("approve(address,uint256)", router)).is_ok());
        assert!(tx(BASE, OTHER, 0, &selector("associate()")).is_err());
    }
}
