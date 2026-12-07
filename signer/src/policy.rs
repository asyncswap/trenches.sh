use sha3::{Digest, Keccak256};

pub type Addr = [u8; 20];

pub const BASE: u64 = 8453;
pub const HEDERA_TESTNET: u64 = 296;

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
    pub base_cap: Option<u128>,
    pub hedera_cap: Option<u128>,
}

pub struct Tx<'a> {
    pub chain_id: u64,
    pub to: Addr,
    pub value: u128,
    pub data: &'a [u8],
}

fn hedera_router() -> Addr {
    let mut a = [0u8; 20];
    a[12..].copy_from_slice(&1414040u64.to_be_bytes());
    a
}

pub fn check(rules: &Rules, tx: &Tx) -> Result<(), String> {
    let (routers, cap): (Vec<Addr>, Option<u128>) = match tx.chain_id {
        BASE => (vec![addr("0x6fF5693b99212Da76ad316178A184AB56D299b43")?, addr("0x02E5be68D46DAc0B524905bfF209cf47EE6dB2a9")?], rules.base_cap),
        HEDERA_TESTNET => (vec![hedera_router()], rules.hedera_cap),
        other => return Err(format!("the signer does not sign for chain {other}")),
    };
    let spender = *routers.last().unwrap();
    if tx.data.is_empty() {
        return if tx.to == rules.owner { Ok(()) } else { Err("money can only be sent to the user's own wallet".into()) };
    }
    if routers.contains(&tx.to) {
        if tx.to == spender && tx.chain_id == BASE && tx.value != 0 {
            return Err("a sell does not send ETH".into());
        }
        return match cap {
            Some(c) if tx.value > c => Err("that trade is over the wallet's limit".into()),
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
    if tx.chain_id == HEDERA_TESTNET && tx.data == selector("associate()") {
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
        Rules { owner: addr(OWNER).unwrap(), base_cap: Some(10), hedera_cap: None }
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
        assert!(tx(1, ROUTER, 0, &[1, 2, 3, 4]).is_err());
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
        let router = format!("0x{}", hex::encode(hedera_router()));
        assert!(tx(HEDERA_TESTNET, &router, 50, &[9, 9, 9, 9]).is_ok());
        assert!(tx(HEDERA_TESTNET, OTHER, 0, &selector("associate()")).is_ok());
        assert!(tx(HEDERA_TESTNET, OTHER, 0, &call("approve(address,uint256)", &router)).is_ok());
        assert!(tx(BASE, OTHER, 0, &selector("associate()")).is_err());
    }
}
