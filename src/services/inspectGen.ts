// Builds CS2 inspect links for any skin, float and pattern (the "masked" certificate format of CS2 inspect links).
// The certificate is a CEconItemPreviewDataBlock protobuf, followed by a checksum, XOR-masked with its first byte.
// The decoder in src-tauri/src/inspect.rs reads the same format; the tests check both agree.

export type PreviewItem = {
  defIndex: number;
  paintIndex: number;
  /** 0–1 float (paint wear). */
  float: number;
  /** Pattern seed 0–1000. */
  seed: number;
  /** CS2 rarity id: 6 = Covert / ★ items. */
  rarity?: number;
  /** CS2 quality id: 3 = ★ (knives and gloves), 4 = normal. */
  quality?: number;
  /** Only used in tests; real previews leave the item id out. */
  itemId?: number;
};

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: number[]): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function varint(value: number | bigint): number[] {
  let v = BigInt(value);
  const out: number[] = [];
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v) b |= 0x80;
    out.push(b);
  } while (v);
  return out;
}

const field = (n: number, v: number | bigint) => [...varint(n << 3), ...varint(v)];

/** The float as the 32-bit pattern CS2 stores in the paint wear field. */
function floatBits(f: number): number {
  const buf = new DataView(new ArrayBuffer(4));
  buf.setFloat32(0, f, true);
  return buf.getUint32(0, true);
}

/** Hex certificate for the item, masked with `key` (0 = unmasked). */
export function certificate(item: PreviewItem, key = 0): string {
  const proto = [
    ...(item.itemId ? field(2, item.itemId) : []),
    ...field(3, item.defIndex),
    ...field(4, item.paintIndex),
    ...field(5, item.rarity ?? 6),
    ...field(6, item.quality ?? 3),
    ...field(7, floatBits(item.float)),
    ...field(8, Math.round(item.seed)),
  ];
  const data = [key, ...proto];
  const crc = crc32(data);
  const sum = Number((BigInt(crc & 0xffff) ^ (BigInt(proto.length) * BigInt(crc))) & 0xffffffffn);
  const bytes = [...data, (sum >>> 24) & 0xff, (sum >>> 16) & 0xff, (sum >>> 8) & 0xff, sum & 0xff];
  return bytes.map((b, i) => (i === 0 ? b : b ^ key).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Inspect link that opens CS2 and previews the item with this exact float and pattern. */
export function previewLink(item: PreviewItem): string {
  return `steam://run/730//+csgo_econ_action_preview%20${certificate(item)}`;
}
