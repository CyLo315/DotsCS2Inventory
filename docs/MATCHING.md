# Skin matching engine

The Match Finder recommends weapon skins that go with a chosen knife and gloves. Recommendations come from measured colours and fixed rules, not from AI guesses, and every score shows how it was made.

Code: `src-tauri/src/palette.rs` (colour extraction, Rust) and `src/features/match/engine.ts` (tags, scoring, explanations, TypeScript). Weights and the neutral constants live in one place at the top of `engine.ts`.

## 1. Colour palettes

For each catalogue skin (and the chosen knife and gloves):

1. Download the official image from Steam's image CDN at 256×256 (`…/economy/image/<id>/256fx256f`, about 30 KB). Requests go one at a time, 150 ms apart.
2. **Remove the background:** only pixels with alpha ≥ 200 count. The official images have transparent backgrounds.
3. Convert sRGB (D65) to **CIELAB**, which is designed to match human perception.
4. Sample at most 6,000 pixels and run **k-means with k = 5** in Lab. Start points are lightness quantiles, so the result is deterministic. Run up to 15 iterations.
5. **Merge** clusters closer than **CIEDE2000 = 8**, which look the same to the eye. Drop clusters under 4% of the surface. Keep up to 5 colours with their **share** of the visible surface (re-normalised to 1).
6. Store in SQLite (`palettes` table) with an algorithm version. Palettes are computed once and reused; a new version recomputes them.

## 2. Tags

- **Finish family:** gem (Doppler, Gamma Doppler, gems), fade, case-hardened, classic (Crimson Web, Slaughter, Night, Ultraviolet…), camo (DDPAT, Mesh, Forest…), anodized, graphic (everything else). These come from rules on the finish name, plus a small hand-checked table (`TAG_TABLE`) for names that are misleading.
- **Themes:** luxury, neon, futuristic, clean, nature, military, anime. These come from keyword rules plus the same hand-checked table. A skin can have several themes or none.
- **Colour family** of a Lab colour, used for filters and wording: red, orange, gold, green, teal, blue, purple, pink, black, grey or white. It is based on chroma, lightness and the Lab hue angle, calibrated against the sRGB primaries (red ≈ 40°, blue ≈ 306° in Lab).

## 3. Score (0–100)

| Part | Weight | How it is measured |
|---|---|---|
| Colour harmony | 40% | Each coloured area of the candidate (chroma ≥ 15) is judged against the knife/gloves colour it goes with best. **Match** mode: similar hues score high (1 − distance/75°). **Contrast** mode: complementary (≈180°) or triadic (≈120°) hues score high. The result is weighted by colour area and blended with a neutral value (0.55 Match, 0.40 Contrast) by how much of the skin is black, grey or white, because neutrals go with anything but add nothing. |
| Shared colours | 25% | For each candidate colour, the closest knife/gloves colour by **CIEDE2000**; credit = share × max(0, 1 − ΔE00/35). Neutral-to-neutral matches (for example grey metal on both) count 40%, so real shared colours matter more. |
| Finish / pattern fit | 20% | Same family = 1. Related families (for example gem↔fade 0.8, classic↔camo 0.7) score less; unrelated pairs score 0.45, camo↔graphic 0.3. The knife counts fully, the gloves half. |
| Theme | 15% | Shares a theme with the knife or gloves = 1; no theme on one side = 0.5; different themes = 0.2. |

`score = round(100 × (0.40·harmony + 0.25·shared + 0.20·finish + 0.15·theme))`. The same inputs always give the same score. Ties are ordered by name.

## 4. Explanation

The explanation names a real shared colour where there is one, rather than grey or black.

Each result lists its four parts with points and a sentence. Example: "Shares the deep blue of the Doppler Karambit; light pink sits close in hue to the pink of the Vice gloves." Colour names come from the colour families with "deep"/"light" for dark or bright tones.

## 5. Filters and budgets

- Colour filter: at least one colour covering ≥ 15% of the skin is in a chosen family.
- Theme filter: any chosen theme.
- Per-weapon budget: hides candidates whose known price is above the limit. Unknown prices are kept and marked.
- Total budget: compared with the best not-owned pick per weapon.
- Prices are real (CSFloat lowest listing, else Steam lowest listing), priced in Field-Tested where that exterior exists. "Load prices" asks the markets for the shown picks only, to stay within rate limits.

## 6. Limits

- The images are official 2D renders. Colours on the 3D model in game differ with lighting, wear and pattern seed.
- Finish and theme tags are rule-based and imperfect. The weights are a starting point to tune with the owner.

## 7. Tuning history

- 2026-12-18, first live run on 782 skins: neutral skins (grey/black) ranked too high because they shared the Karambit's grey metal and got a flat neutral harmony. Changes: neutral-to-neutral shared credit ×0.4, neutral harmony 0.55/0.40 blended by colour area, harmony judged against each colour's best partner instead of averaging over all base hues.
