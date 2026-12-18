# DotsCS2Inventory user guide

DotsCS2Inventory (or "Dots") is a Windows app for looking at your CS2 skins, planning loadouts and watching prices. It **only reads** information. It can't trade, buy, sell or move your items, and it never asks for your Steam password.

## 1. Install

1. Run `DotsCS2Inventory_1.0.0_x64-setup.exe`. It installs just for you and doesn't need admin rights. (The `.msi` installs for everyone on the PC and asks for admin rights.)
2. Windows may say **"Windows protected your PC"**. This appears because the app isn't code-signed (signing needs a paid certificate). Click **More info**, check that the app name is DotsCS2Inventory, then click **Run anyway**.
3. Click through the installer. Dots then appears in the Start menu.

## 2. Sign in with Steam

1. Open Dots and click **Sign in with Steam**.
2. Your web browser opens Steam's own sign-in page. Sign in there, or confirm if you're already signed in. Dots never sees your password; it only receives your public Steam ID.
3. Back in the app, you can join the Discord or skip that step.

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

**Dashboard.** Overview of your inventory value, recent prices and quick links.

**Inventory.** All your CS2 items with float, pattern, stickers and prices.
- Search, filter (by type, exterior, rarity, StatTrak, Souvenir, stickers or trade hold) and sort.
- Switch between grid and list view.
- Click an item for details.
- Click **Compare** to see 2–4 items side by side.
- **Refresh** reloads from Steam. To avoid Steam blocking requests, this is allowed at most once every 5 minutes.
- **Update prices** fetches prices that are missing or more than 6 hours old.

**Loadout Studio.** Plan your T and CT loadouts.
- Click a slot to pick one of your items, or a market skin you don't own yet (marked "Not owned").
- Set a budget per slot or for the whole loadout.
- Use **New** and **Duplicate** to keep several loadouts, and **Compare** to put two side by side.

**Match Finder.** Pick a knife and gloves, then press **Analyse colours** once. Choose **Match** for similar colours or **Contrast** for opposite ones. Dots suggests the top 3 skins for each main weapon, each with a 0–100 score and a short explanation. **Add to T / CT** puts a pick in your loadout.

**Market Explorer.** Search any skin and see its Steam (and CSFloat) prices. You can add it to your wishlist.

**Skin Workshop.** Try stickers on a weapon:
- up to five slots, each sticker with a scrape level
- the total sticker cost
- save crafts and compare two of them
- send a craft's stickers to your wishlist

Sticker positions are approximate, and the preview is 2D.

**Item Inspector.** Everything about one item:
- float, with exterior labels
- pattern (paint seed), paint index and collection
- stickers and how scraped they are
- every price source and recent CSFloat sales
- **Inspect in CS2**, which opens the item in the game

**Wishlist.** Skins you want, each with a target price. It shows the total at current prices and at your targets. The **☰** button on an item lets you:
- set an optional float range or pattern (these need a CSFloat key)
- see a small chart of the prices Dots has recorded for that item

**Valuation.** What your inventory is worth on Steam and CSFloat, and what you'd receive after selling fees (marked "Estimate"). It also shows:
- value by category, and for knives and gloves
- each loadout's cost against its budget
- your planned purchases

**Settings.** Account and sign-out, currency, the Discord link, alerts, selling fees, API keys and the item catalogue.

**About.** Version, data sources, privacy and the Discord link.

## 6. Price alerts and the tray

1. On the **Wishlist**, set a target price and turn **Alert on**.
2. Dots checks those items on a schedule (every 60 minutes unless you change it in **Settings → Alerts**). When the price is at or below your target, a Windows notification pops up. It won't repeat the same price for 12 hours unless the price drops further.
3. **Check alerts now** runs a check straight away. **Send a test notification** in Settings checks that notifications work. If nothing appears, check that notifications are on for DotsCS2Inventory in Windows Settings → System → Notifications.

Checks only run while Dots is running. Closing the window **hides Dots in the tray** (the icon by the clock) so alerts keep working. Click the tray icon or choose **Open** to bring the window back. Choose **Quit** to close Dots completely. If you'd rather closing the window quit the app, turn off **Close to tray** in Settings.

## 7. Prices: where they come from

- Every price says its source (Steam Market or CSFloat), its currency and how old it is.
- **Steam lowest listing:** the cheapest offer on the Steam Market right now. **Steam median:** the typical sale price over the last 24 hours.
- Steam is asked for one price every few seconds, so a large inventory takes a while. If Steam says "too many requests", Dots pauses Steam prices for 30 minutes.
- Steam's full price history needs a logged-in Steam session, so Dots doesn't use it. Instead, the charts use prices Dots has saved itself.

## 8. Your data

- Everything is stored on your PC in `%APPDATA%\com.dots.cs2inventory\dots.db`. API keys are in Windows Credential Manager.
- Dots only contacts Steam, CSFloat (only with your key) and GitHub (for the item list). It has no accounts of its own and no tracking.
- Signing out keeps your data for next time.

## 9. Update or uninstall

- **Update:** run the new installer. Your data and sign-in are kept.
- **Uninstall:** Windows Settings → Apps → Installed apps → DotsCS2Inventory → Uninstall. Your data folder is kept, so a reinstall picks up where you left off. To remove everything, delete `%APPDATA%\com.dots.cs2inventory` after uninstalling. Saved API keys can be removed in Settings before uninstalling, or later in Windows Credential Manager (look for `com.dots.cs2inventory`).

## 10. Help

Join the Discord from the sidebar or the About page.
