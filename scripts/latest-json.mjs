// Writes latest.json for the Tauri updater from the signed NSIS installer of the current build.
// usage: node scripts/latest-json.mjs [notes]   (after `npm run tauri build` with TAURI_SIGNING_PRIVATE_KEY set)
import { readFileSync, writeFileSync } from "node:fs";

const version = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")).version;
const exe = `DotsSkinSync_${version}_x64-setup.exe`;
const dir = "src-tauri/target/release/bundle/nsis";
const signature = readFileSync(`${dir}/${exe}.sig`, "utf8").trim();
const latest = {
  version,
  notes: process.argv[2] ?? `DotsSkinSync ${version}`,
  pub_date: new Date().toISOString(),
  platforms: {
    "windows-x86_64": { signature, url: `https://github.com/CyLo315/DotsSkinSync/releases/download/v${version}/${exe}` },
  },
};
writeFileSync(`${dir}/latest.json`, JSON.stringify(latest, null, 2) + "\n");
console.log(`${dir}/latest.json for ${version}`);
