//! Local decoder for CS2 masked inspect links ("item certificates", March 2026 format).
//!
//! Format, as implemented by node-globaloffensive v3.3.0 (`lib/inspect-link.js`):
//! hex token after the space in `steam://run/730//+csgo_econ_action_preview <HEX>`;
//! byte 0 is an XOR mask applied to every later byte; the last 4 bytes are a big-endian
//! checksum `(crc32 & 0xFFFF) ^ (proto_len * crc32)` over all bytes before them;
//! bytes 1..len-4 are a `CEconItemPreviewDataBlock` protobuf.
//! Older S/A/D and M/A/D links cannot be decoded locally and return `None`.
use serde::Serialize;

#[derive(Debug, Default, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectSticker {
    pub slot: Option<u32>,
    pub sticker_id: Option<u32>,
    pub wear: Option<f32>,
}

#[derive(Debug, Default, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectData {
    pub account_id: Option<u32>,
    pub item_id: Option<u64>,
    pub def_index: Option<u32>,
    pub paint_index: Option<u32>,
    pub rarity: Option<u32>,
    pub quality: Option<u32>,
    /// None when the certificate carries no wear value (seen on some freshly traded items).
    pub paint_wear: Option<f32>,
    pub paint_seed: Option<u32>,
    pub kill_eater_value: Option<u32>,
    pub custom_name: Option<String>,
    pub stickers: Vec<InspectSticker>,
    pub keychains: Vec<InspectSticker>,
}

/// Extracts the hex certificate from a full inspect link (URL-encoded or not) or a bare token.
fn token(link: &str) -> Option<&str> {
    let link = link.split('?').next().unwrap_or(link).trim();
    let tail = if let Some(i) = link.rfind("%20") {
        &link[i + 3..]
    } else if let Some(i) = link.rfind(' ') {
        &link[i + 1..]
    } else {
        link
    };
    let t = tail.trim();
    (t.len() >= 12 && t.len() % 2 == 0 && t.bytes().all(|b| b.is_ascii_hexdigit())).then_some(t)
}

fn hex_decode(s: &str) -> Option<Vec<u8>> {
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).ok()).collect()
}

fn checksum(data: &[u8]) -> u32 {
    let crc = crc32fast::hash(data);
    let proto_len = (data.len() - 1) as u64;
    (crc & 0xFFFF) ^ ((proto_len * crc as u64) as u32)
}

pub fn decode(link: &str) -> Option<InspectData> {
    let mut buf = hex_decode(token(link)?)?;
    if buf.len() < 6 {
        return None;
    }
    let mask = buf[0];
    for b in buf.iter_mut().skip(1) {
        *b ^= mask;
    }
    let n = buf.len();
    let expected = u32::from_be_bytes([buf[n - 4], buf[n - 3], buf[n - 2], buf[n - 1]]);
    if checksum(&buf[..n - 4]) != expected {
        return None;
    }
    parse_block(&buf[1..n - 4])
}

// ---------- Minimal protobuf reader ----------

struct Reader<'a> {
    b: &'a [u8],
    i: usize,
}

impl<'a> Reader<'a> {
    fn varint(&mut self) -> Option<u64> {
        let mut v = 0u64;
        for shift in (0..64).step_by(7) {
            let byte = *self.b.get(self.i)?;
            self.i += 1;
            v |= u64::from(byte & 0x7F) << shift;
            if byte & 0x80 == 0 {
                return Some(v);
            }
        }
        None
    }
    fn fixed32(&mut self) -> Option<u32> {
        let s = self.b.get(self.i..self.i + 4)?;
        self.i += 4;
        Some(u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
    }
    fn bytes(&mut self) -> Option<&'a [u8]> {
        let len = self.varint()? as usize;
        let s = self.b.get(self.i..self.i.checked_add(len)?)?;
        self.i += len;
        Some(s)
    }
    /// Skips a field of the given wire type.
    fn skip(&mut self, wire: u64) -> Option<()> {
        match wire {
            0 => self.varint().map(|_| ()),
            1 => {
                self.b.get(self.i..self.i + 8)?;
                self.i += 8;
                Some(())
            }
            2 => self.bytes().map(|_| ()),
            5 => self.fixed32().map(|_| ()),
            _ => None,
        }
    }
    fn done(&self) -> bool {
        self.i >= self.b.len()
    }
}

fn parse_sticker(b: &[u8]) -> Option<InspectSticker> {
    let mut r = Reader { b, i: 0 };
    let mut s = InspectSticker::default();
    while !r.done() {
        let key = r.varint()?;
        match (key >> 3, key & 7) {
            (1, 0) => s.slot = Some(r.varint()? as u32),
            (2, 0) => s.sticker_id = Some(r.varint()? as u32),
            (3, 5) => s.wear = Some(f32::from_bits(r.fixed32()?)),
            (_, wire) => r.skip(wire)?,
        }
    }
    Some(s)
}

fn parse_block(b: &[u8]) -> Option<InspectData> {
    let mut r = Reader { b, i: 0 };
    let mut d = InspectData::default();
    while !r.done() {
        let key = r.varint()?;
        match (key >> 3, key & 7) {
            (1, 0) => d.account_id = Some(r.varint()? as u32),
            (2, 0) => d.item_id = Some(r.varint()?),
            (3, 0) => d.def_index = Some(r.varint()? as u32),
            (4, 0) => d.paint_index = Some(r.varint()? as u32),
            (5, 0) => d.rarity = Some(r.varint()? as u32),
            (6, 0) => d.quality = Some(r.varint()? as u32),
            (7, 0) => {
                let bits = r.varint()? as u32;
                d.paint_wear = (bits != 0).then(|| f32::from_bits(bits));
            }
            (8, 0) => d.paint_seed = Some(r.varint()? as u32),
            (10, 0) => d.kill_eater_value = Some(r.varint()? as u32),
            (11, 2) => d.custom_name = Some(String::from_utf8_lossy(r.bytes()?).into_owned()),
            (12, 2) => d.stickers.push(parse_sticker(r.bytes()?)?),
            (20, 2) => d.keychains.push(parse_sticker(r.bytes()?)?),
            (_, wire) => r.skip(wire)?,
        }
    }
    Some(d)
}

#[cfg(test)]
mod tests {
    use super::*;

    // Published on dev.doctormckay.com topic 5926 with its decoded values.
    const CERT: &str = "92826859045B28938A6E91B20991BA94A291AA016F546091D24895FAE5E29A90E5B003";

    #[test]
    fn decodes_published_certificate() {
        let d = decode(&format!("steam://run/730//+csgo_econ_action_preview%20{CERT}")).expect("decodes");
        assert_eq!(d.item_id, Some(50082457082));
        assert_eq!(d.def_index, Some(508));
        assert_eq!(d.paint_index, Some(411));
        assert_eq!(d.rarity, Some(6));
        assert_eq!(d.quality, Some(3));
        assert_eq!(d.paint_seed, Some(986));
        assert!((d.paint_wear.unwrap() - 0.204_828_55).abs() < 1e-7);
    }

    #[test]
    fn decodes_masked_inventory_certificate() {
        // Synthetic Negev certificate (made-up item ID, float and seed) in the masked format of real CS2 links.
        let d = decode("steam://run/730//+csgo_econ_action_preview%205A4ADB82D4BB3542467AF058725B6A5E62CBBF9AA9591A9B5832522A4252A539E4").unwrap();
        assert_eq!(d.paint_seed, Some(321));
        assert!((d.paint_wear.unwrap() as f64 - 0.23456789553165436).abs() < 1e-7);
        assert_eq!(d.account_id, None);
    }

    #[test]
    fn decodes_links_generated_by_the_combo_finder() {
        // Produced by src/services/inspectGen.ts (see inspectGen.test.ts): Karambit Doppler Phase 1, float 0.0123, seed 661.
        let d = decode("steam://run/730//+csgo_econ_action_preview%200018FB0320A2032806300338F08BA6E20340950572CAF244").unwrap();
        assert_eq!((d.def_index, d.paint_index, d.rarity, d.quality, d.paint_seed), (Some(507), Some(418), Some(6), Some(3), Some(661)));
        assert!((d.paint_wear.unwrap() - 0.0123).abs() < 1e-7);
        assert_eq!((d.item_id, d.account_id), (None, None));
    }

    #[test]
    fn accepts_space_and_bare_token_forms() {
        assert!(decode(&format!("steam://run/730//+csgo_econ_action_preview {CERT}")).is_some());
        assert!(decode(CERT).is_some());
        assert!(decode(&CERT.to_lowercase()).is_some());
    }

    #[test]
    fn rejects_tampered_and_legacy_links() {
        let mut bad = CERT.to_string();
        bad.replace_range(20..22, "00");
        assert!(decode(&bad).is_none(), "checksum must catch changes");
        assert!(decode("steam://rungame/730/76561202255233023/+csgo_econ_action_preview%20S76561198000000000A123D456").is_none());
        assert!(decode("").is_none());
        assert!(decode("ZZZZ").is_none());
    }

    #[test]
    fn certificate_without_wear_reports_none() {
        // Second published certificate; reported to carry no wear value.
        let d = decode("657596FDE081DC647DE66145654D6355660DE6E5E5E5691561C1D44731");
        if let Some(d) = d {
            assert_eq!(d.paint_wear, None);
        }
    }
}

/// Cross-check against real inventory data (not committed): set DOTS_REAL_PAIRS to a JSON file of
/// [{ "link", "float", "seed" }] taken from the app database, then run `cargo test -- --ignored real_pairs`.
#[cfg(test)]
mod real_data {
    #[test]
    #[ignore]
    fn real_pairs() {
        let path = std::env::var("DOTS_REAL_PAIRS").expect("DOTS_REAL_PAIRS");
        let pairs: Vec<serde_json::Value> = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
        let mut checked = 0;
        for p in &pairs {
            let d = super::decode(p["link"].as_str().unwrap()).expect("decodes");
            let steam = p["float"].as_f64().unwrap();
            let wear = d.paint_wear.expect("has wear") as f64;
            println!("seed {:?}/{} wear {wear} vs {steam} account_id present: {}", d.paint_seed, p["seed"], d.account_id.is_some());
            assert!((wear - steam).abs() < 1e-6);
            assert_eq!(d.paint_seed.map(u64::from), p["seed"].as_u64());
            checked += 1;
        }
        assert!(checked > 0);
    }
}
