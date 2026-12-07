mod keystore;
mod policy;
mod rlp;

use k256::ecdsa::SigningKey;
use policy::{addr, Addr, Rules, Tx};
use serde_json::{json, Value};
use sha3::{Digest, Keccak256};
use std::io::{BufRead, Write};
use zeroize::Zeroizing;

fn harden() {
    unsafe {
        let none = libc::rlimit { rlim_cur: 0, rlim_max: 0 };
        libc::setrlimit(libc::RLIMIT_CORE, &none);
        #[cfg(target_os = "macos")]
        libc::ptrace(31, 0, std::ptr::null_mut(), 0);
        #[cfg(target_os = "linux")]
        libc::prctl(libc::PR_SET_DUMPABLE, 0, 0, 0, 0);
    }
}

fn keccak(parts: &[&[u8]]) -> [u8; 32] {
    let mut h = Keccak256::new();
    for p in parts {
        h.update(p);
    }
    h.finalize().into()
}

fn address_of(key: &SigningKey) -> Addr {
    let point = key.verifying_key().to_encoded_point(false);
    keccak(&[&point.as_bytes()[1..]])[12..].try_into().unwrap()
}

fn sign(key: &SigningKey, digest: &[u8; 32]) -> Result<([u8; 64], u8), String> {
    let (sig, rec) = key.sign_prehash_recoverable(digest).map_err(|_| "signing failed".to_string())?;
    Ok((sig.to_bytes().into(), rec.to_byte()))
}

fn word(v: u128) -> [u8; 32] {
    let mut w = [0u8; 32];
    w[16..].copy_from_slice(&v.to_be_bytes());
    w
}

fn num(v: &Value, field: &str) -> Result<u128, String> {
    match &v[field] {
        Value::String(s) => s.parse().map_err(|_| format!("{field} is not a number")),
        Value::Number(n) => n.as_u64().map(u128::from).ok_or(format!("{field} is not a number")),
        Value::Null => Ok(0),
        _ => Err(format!("{field} is not a number")),
    }
}

fn bytes_of(v: &Value, field: &str) -> Result<Vec<u8>, String> {
    hex::decode(v[field].as_str().unwrap_or("0x").trim_start_matches("0x")).map_err(|_| format!("{field} is not hex"))
}

fn key_from_olive() -> Result<SigningKey, String> {
    let account = std::env::var("OLIVE_ACCOUNT").map_err(|_| "start the wallet with olive exec".to_string())?;
    if !account.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.') {
        return Err("bad keystore name".into());
    }
    let file = std::env::var("OLIVE_PASSWORD_FILE").map_err(|_| "start the wallet with olive exec".to_string())?;
    let mut password = Zeroizing::new(std::fs::read(&file).map_err(|_| "the olive password file is gone".to_string())?);
    let _ = std::fs::remove_file(&file);
    std::env::remove_var("OLIVE_PASSWORD_FILE");
    while password.last().is_some_and(|b| *b == b'\n' || *b == b'\r') {
        password.pop();
    }
    let dir = std::env::var("FOUNDRY_KEYSTORES_DIR").unwrap_or_else(|_| format!("{}/.foundry/keystores", std::env::var("HOME").unwrap_or_default()));
    let json = std::fs::read_to_string(format!("{dir}/{account}")).map_err(|_| "the olive keystore is missing".to_string())?;
    let secret = keystore::decrypt(&json, &password)?;
    unsafe {
        libc::mlock(secret.as_ptr() as *const libc::c_void, secret.len());
    }
    SigningKey::from_slice(&secret).map_err(|_| "the keystore does not hold a valid key".to_string())
}

fn rules(me: Addr) -> Result<Rules, String> {
    let path = std::env::var("TRENCHES_WALLET_FILE").map_err(|_| "TRENCHES_WALLET_FILE is not set".to_string())?;
    let saved: Value = serde_json::from_str(&std::fs::read_to_string(path).map_err(|_| "the wallet file is missing".to_string())?).map_err(|_| "the wallet file is not valid".to_string())?;
    if let Some(expected) = saved["address"].as_str() {
        if addr(expected)? != me {
            return Err("the keystore holds a different wallet than the wallet file".into());
        }
    }
    let cap = |chain: &str| -> Result<Option<u128>, String> {
        match saved["signerLimits"][chain].as_str() {
            Some(s) => s.parse().map(Some).map_err(|_| "bad signer limit".to_string()),
            None => Ok(None),
        }
    };
    Ok(Rules { owner: addr(saved["owner"].as_str().ok_or("the wallet file has no owner")?)?, base_cap: cap("8453")?, hedera_cap: cap("296")? })
}

fn proof_ok(text: &str, me: &Addr) -> bool {
    let lines: Vec<&str> = text.split('\n').collect();
    let wallet = format!("wallet: 0x{}", hex::encode(me));
    lines.first() == Some(&"trenches.sh")
        && lines.contains(&"This does not move money or allow any spending.")
        && lines.iter().filter(|l| l.starts_with("Wallet: ")).count() == 1
        && lines.iter().any(|l| l.to_lowercase() == wallet)
}

fn handle(key: &SigningKey, me: &Addr, rules: &Rules, req: &Value) -> Result<Value, String> {
    match req["op"].as_str().unwrap_or("") {
        "address" => Ok(json!({ "address": format!("0x{}", hex::encode(me)) })),
        "message" => {
            let text = req["text"].as_str().ok_or("no text")?;
            if !proof_ok(text, me) {
                return Err("the signer only signs the trenches wallet proof".into());
            }
            let digest = keccak(&[format!("\x19Ethereum Signed Message:\n{}", text.len()).as_bytes(), text.as_bytes()]);
            let (rs, v) = sign(key, &digest)?;
            Ok(json!({ "signature": format!("0x{}{:02x}", hex::encode(rs), 27 + v) }))
        }
        "consent" => {
            let node: [u8; 32] = bytes_of(req, "node")?.try_into().map_err(|_| "node is not 32 bytes")?;
            let domain = keccak(&[
                &keccak(&[b"EIP712Domain(string name,string version,uint256 chainId)"]),
                &keccak(&[b"ENS Name Owned Accounts"]),
                &keccak(&[b"1"]),
                &word(1),
            ]);
            let mut account = [0u8; 32];
            account[12..].copy_from_slice(me);
            let body = keccak(&[
                &keccak(&[b"Consent(bytes32 node,uint256 accountChainId,address account,uint256 expiresAt)"]),
                &node,
                &word(num(req, "accountChainId")?),
                &account,
                &word(num(req, "expiresAt")?),
            ]);
            let (rs, v) = sign(key, &keccak(&[&[0x19, 0x01], &domain, &body]))?;
            Ok(json!({ "signature": format!("0x{}{:02x}", hex::encode(rs), 27 + v) }))
        }
        "tx" => {
            let chain_id = num(req, "chainId")? as u64;
            let to = addr(req["to"].as_str().ok_or("a transaction needs a to address")?)?;
            let value = num(req, "value")?;
            let data = bytes_of(req, "data")?;
            policy::check(rules, &Tx { chain_id, to, value, data: &data })?;
            let (nonce, gas) = (num(req, "nonce")?, num(req, "gas")?);
            let raw = if req["type"] == "legacy" {
                let price = num(req, "gasPrice")?;
                let fields = |tail: Vec<Vec<u8>>| [vec![rlp::uint(nonce), rlp::uint(price), rlp::uint(gas), rlp::bytes(&to), rlp::uint(value), rlp::bytes(&data)], tail].concat();
                let (rs, v) = sign(key, &keccak(&[&rlp::list(&fields(vec![rlp::uint(chain_id as u128), rlp::uint(0), rlp::uint(0)]))]))?;
                rlp::list(&fields(vec![rlp::uint(v as u128 + chain_id as u128 * 2 + 35), strip(&rs[..32]), strip(&rs[32..])]))
            } else {
                let fields = |tail: Vec<Vec<u8>>| {
                    [vec![rlp::uint(chain_id as u128), rlp::uint(nonce), rlp::uint(num(req, "maxPriorityFeePerGas").unwrap_or(0)), rlp::uint(num(req, "maxFeePerGas").unwrap_or(0)), rlp::uint(gas), rlp::bytes(&to), rlp::uint(value), rlp::bytes(&data), rlp::list(&[])], tail].concat()
                };
                let (rs, v) = sign(key, &keccak(&[&[2], &rlp::list(&fields(vec![]))]))?;
                [vec![2], rlp::list(&fields(vec![rlp::uint(v as u128), strip(&rs[..32]), strip(&rs[32..])]))].concat()
            };
            Ok(json!({ "raw": format!("0x{}", hex::encode(raw)) }))
        }
        other => Err(format!("unknown op {other}")),
    }
}

fn strip(b: &[u8]) -> Vec<u8> {
    let start = b.iter().position(|x| *x != 0).unwrap_or(b.len());
    rlp::bytes(&b[start..])
}

fn main() {
    harden();
    let key = match key_from_olive() {
        Ok(k) => k,
        Err(e) => {
            eprintln!("trenches-signer: {e}");
            std::process::exit(1);
        }
    };
    let me = address_of(&key);
    let rules = match rules(me) {
        Ok(r) => r,
        Err(e) => {
            eprintln!("trenches-signer: {e}");
            std::process::exit(1);
        }
    };
    let stdin = std::io::stdin();
    let mut out = std::io::stdout().lock();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let req: Value = serde_json::from_str(&line).unwrap_or(Value::Null);
        let answer = match handle(&key, &me, &rules, &req) {
            Ok(mut v) => {
                v["id"] = req["id"].clone();
                v
            }
            Err(e) => json!({ "id": req["id"], "error": e }),
        };
        if writeln!(out, "{answer}").and_then(|_| out.flush()).is_err() {
            break;
        }
    }
}
