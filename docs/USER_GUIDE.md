# DotsSkinSync user guide

DotsSkinSync (or "Dots") is a Windows app for looking at your CS2 skins, planning loadouts and watching prices. It **only reads** information. It can't trade, buy, sell or move your items, and it never asks for your Steam password.

## 1. Install

1. Run `DotsSkinSync_1.2.0_x64-setup.exe`. It installs just for you and doesn't need admin rights. (The `.msi` installs for everyone on the PC and asks for admin rights.)
2. Windows may say **"Windows protected your PC"**. This appears because the app isn't code-signed (signing needs a paid certificate). Click **More info**, check that the app name is DotsSkinSync, then click **Run anyway**.
3. Click through the installer. Dots then appears in the Start menu.

## 2. Sign in with Steam

1. Open Dots and click **Sign in with Steam**.
2. Your web browser opens Steam's own sign-in page. Sign in there, or confirm if you're already signed in. Dots never sees your password; it only receives your public Steam ID.
3. Back in the app, click **Join Discord and continue**. Joining the Dots Discord is required to use the app; the invite opens in your browser.

## 3. Make your inventory public

Dots can only see your items if your Steam **inventory** is public. This is a separate setting from your profile privacy.

Steam → your profile → **Edit Profile** → **Privacy Settings** → **Inventory: Public**.

If the inventory is private, the Inventory page tells you so. Change the setting and press **Refresh**.

## 4. Add a CSFloat key (optional)

Steam prices work without a key. To also see CSFloat prices, listings and sales:

1. Sign in at csfloat.com, open your profile, then **Developers**, and create an API key.
2. In Dots, open **Settings → CSFloat API key**, paste the key and save.

The key is stored in Windows Credential Manager, not in a file. Settings only shows whether a key is saved, and you can remove it there at any time. Without a key, everything still works using Steam prices.

## 5. The sections

**Every launch** Dots refreshes in the background: your Steam inventory (added and removed items), prices, the item list (if older than a day) and the app version. A line at the bottom of the sidebar shows what it is doing.

**Dashboard.** Your inventory value, most valuable items, rarity mix, which markets the prices come from, and quick links.

**Inventory.** All your CS2 items with float, pattern, stickers and prices.
- Search, filter (by type, exterior, rarity, StatTrak, Souvenir, stickers or trade hold) and sort.
- Switch between grid and list view.
- Click an item to open the **inspector** beside the list:
  - float bar with exterior labels, pattern seed, paint index and collection
  - stickers and charms with how scraped they are
  - prices from Steam, Skinport and CSFloat
  - recent CSFloat sales (with a CSFloat key)
  - **Inspect in CS2** to see the item in the game, and **Wishlist**
- Use ← and → to step through items, and Esc to close the inspector.
- Click **Compare** to see 2–4 items side by side.
- **Staying in sync:** every launch, and every 15 minutes while the app runs, Dots compares your Steam inventory with the last load. New items get a **New** badge and a note says what changed (for example "2 new, 1 removed"). If a removed item was in a loadout, that slot keeps the skin but shows it as **Not owned**. A Windows notification can tell you too (Settings → Inventory sync).
- **Refresh** reloads from Steam. To avoid Steam blocking requests, this is allowed at most once every 5 minutes.
- **Update prices** gives every item a price within a few seconds (from Skinport), then updates Steam prices one at a time, most valuable items first.

**Loadout Studio.** Plan your T and CT loadouts.
- Click a slot to pick one of your items, or a market skin you don't own yet (marked "Not owned").
- Set a budget per slot or for the whole loadout.
- Use **New** and **Duplicate** to keep several loadouts, and **Compare** to put two side by side.

**Combo Finder.** Try any knife with any gloves.
- Choose the knife type and finish, and the glove type and finish. Doppler and Gamma Doppler phases (Ruby, Sapphire, Phase 2…) are listed separately. **Colour** narrows the finishes to a main colour.
- Set the **wear**: click FN, MW, FT, WW or BS, or drag the float slider. Only the exteriors that finish comes in can be picked, and the float stays inside the skin's range.
- Set the **pattern seed** (0–1000), or press Random. A note explains what the seed changes for that finish (for example the blue on Case Hardened).
- The pictures are the official 2D artwork with a standard pattern; they don't change with float or seed. **Preview in CS2** opens the game and shows the item with your exact float and seed.
- See the Steam and Skinport price for the chosen exterior, and a colour match score for the pair.
- **Guns that go with this combo:** below the knife and gloves, the best skins for 16 main guns (AK-47, M4A4, M4A1-S, AWP, Desert Eagle, USP-S, Glock-18 and more), three each. Choose **Match** (colours that sit with the combo) or **Contrast** (colours that stand out), filter by colour or set a maximum price per gun. Each pick shows a 0–100 score, the reason in plain words, Owned / Not owned and a real price, and can go into your T or CT loadout or your wishlist. The first time, press **Measure colours** (it measures the official images once).
- Save combos to come back to them to come back to them, use **Random combo** for ideas, put the pair into your loadout (Terrorist or Counter-Terrorist), or add either piece to your wishlist.

**Skin Workshop.** Try stickers on a weapon:
- up to five slots, each sticker with a scrape level
- the total sticker cost
- save crafts and compare two of them
- send a craft's stickers to your wishlist

Sticker positions are approximate, and the preview is 2D.

**Wishlist.** Skins you want, each with a target price. **Add item** searches every skin and shows its current price. The page shows the total at current prices and at your targets. The **☰** button on an item lets you:
- set an optional float range or pattern (these need a CSFloat key)
- see a small chart of the prices Dots has recorded for that item

**Settings.** Account and sign-out, currency, the Discord link, **Appearance**, alerts, selling fees, API keys and the item catalogue.
- **Appearance:** pick any colour for the background, panels, accent and the accent's hover/pressed state, or start from a preset (Graphite & amber, Navy & gold, Carbon & red, Forest & mint, Slate & violet, Daylight). Changes show straight away; on light colours the text turns dark so it stays readable. **Reset to default** brings back the original look.
- **Inventory sync:** turn the 15-minute check and the change notification on or off.
- **Updates:** see your version, **Check now**, and choose whether updates install automatically when the app starts.
- **Background overlay** (off by default): Particles, Fog, Embers, Grid ripple or Aurora. Each one reacts to your mouse and can use any colour and intensity. It pauses while the app is hidden in the tray. If Windows is set to reduce animations, overlays are not shown.

**About.** Version, data sources, privacy, license and the Discord link.

## 6. Price alerts and the tray

1. On the **Wishlist**, set a target price and turn **Alert on**.
2. Dots checks those items on a schedule (every 60 minutes unless you change it in **Settings → Alerts**). When the price is at or below your target, a Windows notification pops up. It won't repeat the same price for 12 hours unless the price drops further.
3. **Check alerts now** runs a check straight away. **Send a test notification** in Settings checks that notifications work. If nothing appears, check that notifications are on for DotsSkinSync in Windows Settings → System → Notifications.

Checks only run while Dots is running. Closing the window **hides Dots in the tray** (the icon by the clock) so alerts keep working. Click the tray icon or choose **Open** to bring the window back. Choose **Quit** to close Dots completely. If you'd rather closing the window quit the app, turn off **Close to tray** in Settings.

## 7. Prices: where they come from

- Every price says its source (Steam Market or CSFloat), its currency and how old it is.
- **Steam lowest listing:** the cheapest offer on the Steam Market right now. **Steam median:** the typical sale price over the last 24 hours.
- **Skinport lowest listing:** the cheapest offer on Skinport, another marketplace. Skinport answers for every item in one request, so all your items get a price within seconds. Its prices are often lower than Steam's.
- An item's value uses the CSFloat price if there is one, else Steam, else Skinport.
- Steam is asked for one price every few seconds, so a large inventory takes a while. If Steam says "too many requests", Dots pauses Steam prices for 30 minutes.
- Steam's full price history needs a logged-in Steam session, so Dots doesn't use it. Instead, the charts use prices Dots has saved itself.

## 8. Your data

- Everything is stored on your PC in `%APPDATA%\com.dots.cs2inventory\dots.db`. API keys are in Windows Credential Manager.
- Dots only contacts Steam, Skinport, CSFloat (only with your key) and GitHub (for the item list). It has no accounts of its own and no tracking.
- Signing out keeps your data for next time.

## 9. Update or uninstall

- **Update:** the app checks for a new version every time it starts and shows **Update now**; or switch on automatic updates in Settings → Updates. Installing closes the app, runs the installer and opens the new version. Your data and sign-in are kept. (You can also download the installer from GitHub and run it.)
- **Coming from DotsCS2Inventory:** that was the old name. Installing DotsSkinSync removes it and keeps all your data.
- **Uninstall:** Windows Settings → Apps → Installed apps → DotsSkinSync → Uninstall. Your data folder is kept, so a reinstall picks up where you left off. To remove everything, delete `%APPDATA%\com.dots.cs2inventory` after uninstalling. Saved API keys can be removed in Settings before uninstalling, or later in Windows Credential Manager (look for `com.dots.cs2inventory`).

## 10. Help

Join the Discord from the sidebar or the About page.
