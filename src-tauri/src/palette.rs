//! Colour palettes of skin images: transparent background removed, k-means in CIELAB,
//! 3–5 dominant colours with their share of the visible surface. Cached in SQLite.
use crate::db::now;
use crate::error::{AppError, AppResult};
use crate::http::{Http, Provider};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Version of the algorithm; palettes from an older version are recomputed.
pub const VERSION: i64 = 1;
const MAX_SAMPLES: usize = 6000;
const K: usize = 5;
const MIN_SHARE: f32 = 0.04;
const MERGE_DE: f32 = 8.0;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaletteColor {
    pub l: f32,
    pub a: f32,
    pub b: f32,
    pub hex: String,
    /// Fraction of the visible (non-transparent) surface, 0–1.
    pub share: f32,
}

// ---------- Colour maths ----------

fn srgb_to_linear(c: u8) -> f32 {
    let c = c as f32 / 255.0;
    if c <= 0.04045 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) }
}

/// sRGB (D65) to CIELAB.
pub fn rgb_to_lab(r: u8, g: u8, b: u8) -> [f32; 3] {
    let (r, g, b) = (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b));
    let x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
    let y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b;
    let z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / 1.08883;
    let f = |t: f32| if t > 216.0 / 24389.0 { t.cbrt() } else { (24389.0 / 27.0 * t + 16.0) / 116.0 };
    let (fx, fy, fz) = (f(x), f(y), f(z));
    [116.0 * fy - 16.0, 500.0 * (fx - fy), 200.0 * (fy - fz)]
}

/// CIELAB back to an sRGB hex string (clamped).
pub fn lab_to_hex(lab: [f32; 3]) -> String {
    let fy = (lab[0] + 16.0) / 116.0;
    let fx = fy + lab[1] / 500.0;
    let fz = fy - lab[2] / 200.0;
    let inv = |t: f32| if t.powi(3) > 216.0 / 24389.0 { t.powi(3) } else { (116.0 * t - 16.0) / (24389.0 / 27.0) };
    let (x, y, z) = (inv(fx) * 0.95047, inv(fy), inv(fz) * 1.08883);
    let r = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
    let g = -0.9692660 * x + 1.8760108 * y + 0.0415560 * z;
    let b = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;
    let enc = |c: f32| {
        let c = c.clamp(0.0, 1.0);
        let v = if c <= 0.0031308 { 12.92 * c } else { 1.055 * c.powf(1.0 / 2.4) - 0.055 };
        (v * 255.0).round() as u8
    };
    format!("#{:02x}{:02x}{:02x}", enc(r), enc(g), enc(b))
}

/// CIEDE2000 colour difference (Sharma, Wu, Dalal 2005).
pub fn ciede2000(c1: [f32; 3], c2: [f32; 3]) -> f32 {
    let (l1, a1, b1) = (c1[0] as f64, c1[1] as f64, c1[2] as f64);
    let (l2, a2, b2) = (c2[0] as f64, c2[1] as f64, c2[2] as f64);
    let c_bar = ((a1 * a1 + b1 * b1).sqrt() + (a2 * a2 + b2 * b2).sqrt()) / 2.0;
    let g = 0.5 * (1.0 - (c_bar.powi(7) / (c_bar.powi(7) + 25f64.powi(7))).sqrt());
    let (a1p, a2p) = ((1.0 + g) * a1, (1.0 + g) * a2);
    let (c1p, c2p) = ((a1p * a1p + b1 * b1).sqrt(), (a2p * a2p + b2 * b2).sqrt());
    let hue = |b: f64, a: f64| if b == 0.0 && a == 0.0 { 0.0 } else { b.atan2(a).to_degrees().rem_euclid(360.0) };
    let (h1p, h2p) = (hue(b1, a1p), hue(b2, a2p));
    let dl = l2 - l1;
    let dc = c2p - c1p;
    let dh = if c1p * c2p == 0.0 {
        0.0
    } else if (h2p - h1p).abs() <= 180.0 {
        h2p - h1p
    } else if h2p - h1p > 180.0 {
        h2p - h1p - 360.0
    } else {
        h2p - h1p + 360.0
    };
    let dhh = 2.0 * (c1p * c2p).sqrt() * (dh.to_radians() / 2.0).sin();
    let l_bar = (l1 + l2) / 2.0;
    let c_bar_p = (c1p + c2p) / 2.0;
    let h_bar = if c1p * c2p == 0.0 {
        h1p + h2p
    } else if (h1p - h2p).abs() <= 180.0 {
        (h1p + h2p) / 2.0
    } else if h1p + h2p < 360.0 {
        (h1p + h2p + 360.0) / 2.0
    } else {
        (h1p + h2p - 360.0) / 2.0
    };
    let t = 1.0 - 0.17 * (h_bar - 30.0).to_radians().cos() + 0.24 * (2.0 * h_bar).to_radians().cos()
        + 0.32 * (3.0 * h_bar + 6.0).to_radians().cos()
        - 0.20 * (4.0 * h_bar - 63.0).to_radians().cos();
    let d_theta = 30.0 * (-((h_bar - 275.0) / 25.0).powi(2)).exp();
    let rc = 2.0 * (c_bar_p.powi(7) / (c_bar_p.powi(7) + 25f64.powi(7))).sqrt();
    let sl = 1.0 + 0.015 * (l_bar - 50.0).powi(2) / (20.0 + (l_bar - 50.0).powi(2)).sqrt();
    let sc = 1.0 + 0.045 * c_bar_p;
    let sh = 1.0 + 0.015 * c_bar_p * t;
    let rt = -(2.0 * d_theta).to_radians().sin() * rc;
    (((dl / sl).powi(2) + (dc / sc).powi(2) + (dhh / sh).powi(2) + rt * (dc / sc) * (dhh / sh)).sqrt()) as f32
}

fn dist2(a: &[f32; 3], b: &[f32; 3]) -> f32 {
    (a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)
}

// ---------- Palette extraction ----------

/// Dominant colours of the opaque pixels of an RGBA image (deterministic).
pub fn extract(width: u32, height: u32, rgba: &[u8]) -> Vec<PaletteColor> {
    let total = (width as usize) * (height as usize);
    let opaque: Vec<[f32; 3]> = (0..total)
        .filter(|i| rgba.get(i * 4 + 3).is_some_and(|a| *a >= 200))
        .map(|i| rgb_to_lab(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]))
        .collect();
    if opaque.is_empty() {
        return vec![];
    }
    let step = opaque.len().div_ceil(MAX_SAMPLES).max(1);
    let mut pts: Vec<[f32; 3]> = opaque.iter().step_by(step).copied().collect();
    // Deterministic start: centroids at lightness quantiles.
    pts.sort_by(|a, b| a[0].total_cmp(&b[0]));
    let k = K.min(pts.len());
    let mut centers: Vec<[f32; 3]> = (0..k).map(|i| pts[(pts.len() - 1) * (2 * i + 1) / (2 * k)]).collect();
    let mut assign = vec![0usize; pts.len()];
    for _ in 0..15 {
        for (i, p) in pts.iter().enumerate() {
            assign[i] = (0..k).min_by(|&x, &y| dist2(p, &centers[x]).total_cmp(&dist2(p, &centers[y]))).unwrap_or(0);
        }
        let mut sums = vec![[0f32; 3]; k];
        let mut counts = vec![0usize; k];
        for (i, p) in pts.iter().enumerate() {
            let c = assign[i];
            counts[c] += 1;
            for d in 0..3 {
                sums[c][d] += p[d];
            }
        }
        let mut moved = false;
        for c in 0..k {
            if counts[c] > 0 {
                let n = counts[c] as f32;
                let next = [sums[c][0] / n, sums[c][1] / n, sums[c][2] / n];
                if dist2(&next, &centers[c]) > 0.01 {
                    moved = true;
                }
                centers[c] = next;
            }
        }
        if !moved {
            break;
        }
    }
    let n = pts.len() as f32;
    let mut clusters: Vec<([f32; 3], f32)> = (0..k).map(|c| (centers[c], assign.iter().filter(|a| **a == c).count() as f32 / n)).filter(|(_, s)| *s > 0.0).collect();
    clusters.sort_by(|a, b| b.1.total_cmp(&a.1));
    // Merge clusters that look the same to the eye.
    let mut merged: Vec<([f32; 3], f32)> = Vec::new();
    for (c, s) in clusters {
        if let Some(m) = merged.iter_mut().find(|(mc, _)| ciede2000(*mc, c) < MERGE_DE) {
            let total = m.1 + s;
            for d in 0..3 {
                m.0[d] = (m.0[d] * m.1 + c[d] * s) / total;
            }
            m.1 = total;
        } else {
            merged.push((c, s));
        }
    }
    merged.retain(|(_, s)| *s >= MIN_SHARE);
    let kept: f32 = merged.iter().map(|(_, s)| s).sum();
    merged.sort_by(|a, b| b.1.total_cmp(&a.1));
    merged
        .into_iter()
        .take(5)
        .map(|(c, s)| PaletteColor { l: round1(c[0]), a: round1(c[1]), b: round1(c[2]), hex: lab_to_hex(c), share: ((s / kept) * 1000.0).round() / 1000.0 })
        .collect()
}

fn round1(x: f32) -> f32 {
    (x * 10.0).round() / 10.0
}

pub fn extract_from_png(bytes: &[u8]) -> AppResult<Vec<PaletteColor>> {
    let img = image::load_from_memory(bytes).map_err(|e| AppError::validation(format!("Could not read the skin image: {e}")))?.to_rgba8();
    Ok(extract(img.width(), img.height(), img.as_raw()))
}

// ---------- Cache ----------

pub fn get_many(conn: &Connection, ids: &[String]) -> AppResult<HashMap<String, Vec<PaletteColor>>> {
    let mut out = HashMap::new();
    let mut stmt = conn.prepare("SELECT colors_json FROM palettes WHERE skin_id = ?1 AND version = ?2")?;
    for id in ids {
        if let Some(json) = stmt.query_row(params![id, VERSION], |r| r.get::<_, String>(0)).optional()? {
            if let Ok(colors) = serde_json::from_str(&json) {
                out.insert(id.clone(), colors);
            }
        }
    }
    Ok(out)
}

pub fn store(conn: &Connection, id: &str, colors: &[PaletteColor]) -> AppResult<()> {
    conn.execute(
        "INSERT INTO palettes (skin_id, version, colors_json, analysed_at) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (skin_id) DO UPDATE SET version = excluded.version, colors_json = excluded.colors_json, analysed_at = excluded.analysed_at",
        params![id, VERSION, serde_json::to_string(colors)?, now()],
    )?;
    Ok(())
}

pub fn count(conn: &Connection) -> AppResult<i64> {
    Ok(conn.query_row("SELECT COUNT(*) FROM palettes WHERE version = ?1", [VERSION], |r| r.get(0))?)
}

/// Downloads a small version of the image (Steam image CDN size suffix) and extracts its palette.
pub async fn analyse(http: &Http, image_url: &str) -> AppResult<Vec<PaletteColor>> {
    if !image_url.starts_with("https://") {
        return Err(AppError::invalid("Skin has no image"));
    }
    let url = if image_url.contains("/economy/image/") { format!("{}/256fx256f", image_url.trim_end_matches('/')) } else { image_url.to_string() };
    let bytes = http.get_bytes(Provider::Images, &url).await?;
    extract_from_png(&bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn image(pixels: &[(u8, u8, u8, u8)], w: u32) -> (u32, u32, Vec<u8>) {
        let h = (pixels.len() as u32) / w;
        (w, h, pixels.iter().flat_map(|(r, g, b, a)| [*r, *g, *b, *a]).collect())
    }

    #[test]
    fn lab_conversion_matches_reference_values() {
        let white = rgb_to_lab(255, 255, 255);
        assert!((white[0] - 100.0).abs() < 0.05 && white[1].abs() < 0.05 && white[2].abs() < 0.05);
        let red = rgb_to_lab(255, 0, 0);
        assert!((red[0] - 53.24).abs() < 0.1 && (red[1] - 80.09).abs() < 0.2 && (red[2] - 67.20).abs() < 0.2);
        assert_eq!(lab_to_hex(rgb_to_lab(0x12, 0x80, 0xee)), "#1280ee");
    }

    #[test]
    fn ciede2000_reference_pairs() {
        // Sharma et al. test data, pairs 1 and 17.
        assert!((ciede2000([50.0, 2.6772, -79.7751], [50.0, 0.0, -82.7485]) - 2.0425).abs() < 0.001);
        assert!((ciede2000([50.0, 2.5, 0.0], [73.0, 25.0, -18.0]) - 27.1492).abs() < 0.001);
        assert_eq!(ciede2000([60.0, 10.0, 10.0], [60.0, 10.0, 10.0]), 0.0);
    }

    #[test]
    fn ignores_transparent_background_and_finds_shares() {
        // 3/4 red, 1/4 blue, plus a transparent border that must not count.
        let mut px = vec![(0, 0, 0, 0); 40];
        px.extend(std::iter::repeat_n((220, 20, 30, 255), 120));
        px.extend(std::iter::repeat_n((20, 40, 220, 255), 40));
        let (w, h, raw) = image(&px, 10);
        let pal = extract(w, h, &raw);
        assert_eq!(pal.len(), 2);
        assert!((pal[0].share - 0.75).abs() < 0.01);
        assert!((pal[1].share - 0.25).abs() < 0.01);
        assert!(pal[0].a > 50.0, "dominant colour is red");
        assert!(pal[1].b < -40.0, "second colour is blue");
    }

    #[test]
    fn merges_near_identical_shades_and_is_deterministic() {
        let px: Vec<_> = (0..400).map(|i| if i % 2 == 0 { (200, 200, 200, 255) } else { (204, 204, 204, 255) }).collect();
        let (w, h, raw) = image(&px, 20);
        let a = extract(w, h, &raw);
        let b = extract(w, h, &raw);
        assert_eq!(a, b);
        assert_eq!(a.len(), 1);
        assert_eq!(a[0].share, 1.0);
    }

    #[test]
    fn empty_or_fully_transparent_image() {
        let (w, h, raw) = image(&[(0, 0, 0, 0); 16], 4);
        assert!(extract(w, h, &raw).is_empty());
    }

    #[test]
    fn decodes_png_and_caches() {
        let mut png = Vec::new();
        let img = image::RgbaImage::from_fn(8, 8, |x, _| if x < 4 { image::Rgba([250, 200, 0, 255]) } else { image::Rgba([0, 0, 0, 0]) });
        img.write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png).unwrap();
        let pal = extract_from_png(&png).unwrap();
        assert_eq!(pal.len(), 1);
        let conn = crate::db::open_in_memory().unwrap();
        store(&conn, "skin-x", &pal).unwrap();
        let got = get_many(&conn, &["skin-x".into(), "skin-y".into()]).unwrap();
        assert_eq!(got.len(), 1);
        assert_eq!(got["skin-x"], pal);
        assert_eq!(count(&conn).unwrap(), 1);
        assert!(extract_from_png(b"not an image").is_err());
    }
}
