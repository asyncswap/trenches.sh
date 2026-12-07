use aes::cipher::{KeyIvInit, StreamCipher};
use serde::Deserialize;
use sha3::{Digest, Keccak256};
use zeroize::{Zeroize, Zeroizing};

#[derive(Deserialize)]
struct File {
    #[serde(alias = "Crypto")]
    crypto: Sealed,
}

#[derive(Deserialize)]
struct Sealed {
    cipher: String,
    ciphertext: String,
    cipherparams: Iv,
    kdf: String,
    kdfparams: Kdf,
    mac: String,
}

#[derive(Deserialize)]
struct Iv {
    iv: String,
}

#[derive(Deserialize)]
struct Kdf {
    dklen: usize,
    salt: String,
    n: Option<u64>,
    r: Option<u32>,
    p: Option<u32>,
    c: Option<u32>,
}

fn unhex(s: &str) -> Result<Vec<u8>, String> {
    hex::decode(s.trim_start_matches("0x")).map_err(|_| "the keystore is not valid hex".into())
}

pub fn decrypt(json: &str, password: &[u8]) -> Result<Zeroizing<Vec<u8>>, String> {
    let file: File = serde_json::from_str(json).map_err(|_| "the keystore file is not valid".to_string())?;
    let c = file.crypto;
    if c.cipher != "aes-128-ctr" {
        return Err("the keystore uses a cipher the signer does not read".into());
    }
    let salt = unhex(&c.kdfparams.salt)?;
    let mut derived = Zeroizing::new(vec![0u8; c.kdfparams.dklen.max(32)]);
    match c.kdf.as_str() {
        "scrypt" => {
            let n = c.kdfparams.n.ok_or("scrypt needs n")?;
            let log_n = n.trailing_zeros() as u8;
            let params = scrypt::Params::new(log_n, c.kdfparams.r.ok_or("scrypt needs r")?, c.kdfparams.p.ok_or("scrypt needs p")?, derived.len()).map_err(|_| "bad scrypt params")?;
            scrypt::scrypt(password, &salt, &params, &mut derived).map_err(|_| "scrypt failed")?;
        }
        "pbkdf2" => pbkdf2::pbkdf2_hmac::<sha2::Sha256>(password, &salt, c.kdfparams.c.ok_or("pbkdf2 needs c")?, &mut derived),
        _ => return Err("the keystore uses a kdf the signer does not read".into()),
    }
    let text = unhex(&c.ciphertext)?;
    let mut mac = Keccak256::new();
    mac.update(&derived[16..32]);
    mac.update(&text);
    if hex::encode(mac.finalize()) != c.mac.trim_start_matches("0x").to_lowercase() {
        return Err("the keystore password is wrong".into());
    }
    let mut key = Zeroizing::new(text);
    let mut cipher = ctr::Ctr128BE::<aes::Aes128>::new(derived[..16].into(), unhex(&c.cipherparams.iv)?.as_slice().into());
    cipher.apply_keystream(&mut key);
    derived.zeroize();
    Ok(key)
}
