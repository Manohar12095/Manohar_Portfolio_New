/* Text helpers used when content arrives from storage or admin imports. */

/* Common "UTF-8 bytes decoded as Windows-1252" sequences. */
const CP1252_FIXES = [
  ["â€”", "—"],
  ["â€“", "–"],
  ["â€™", "’"],
  ["â€˜", "‘"],
  ["â€œ", "“"],
  ["â€\u009d", "”"],
  ["â€¢", "•"],
  ["â€¦", "…"],
  ["â„¢", "™"],
  ["â‚¬", "€"],
  ["Ã©", "é"],
  ["Ã¨", "è"],
  ["Ãª", "ê"],
  ["Ã«", "ë"],
  ["Ã¡", "á"],
  ["Ã\u00a0", "à"],
  ["Ã¢", "â"],
  ["Ã¤", "ä"],
  ["Ã£", "ã"],
  ["Ã¥", "å"],
  ["Ã§", "ç"],
  ["Ã±", "ñ"],
  ["Ã³", "ó"],
  ["Ã²", "ò"],
  ["Ã´", "ô"],
  ["Ã¶", "ö"],
  ["Ãº", "ú"],
  ["Ã¹", "ù"],
  ["Ã»", "û"],
  ["Ã¼", "ü"],
  ["ÃŸ", "ß"],
  ["Ã‰", "É"],
  ["Ã€", "À"],
  ["Ã‡", "Ç"],
  ["Â·", "·"],
  ["Â°", "°"],
  ["Â©", "©"],
  ["Â®", "®"],
  ["Â«", "«"],
  ["Â»", "»"],
  ["Â£", "£"],
  ["Â\u00a0", " "],
];

/* Common "UTF-8 bytes decoded as CP437" sequences seen in admin/DB imports. */
const CP437_FIXES = [
  ["ΓÇö", "—"],
  ["ΓÇô", "–"],
  ["ΓÇ£", "“"],
  ["ΓÇ¥", "”"],
  ["ΓÇÖ", "’"],
  ["ΓÇÿ", "‘"],
  ["ΓÇó", "•"],
  ["ΓÇª", "…"],
  ["┬╖", "·"],
  ["├ù", "×"],
  ["≡ƒÆò", "💕"],
];

const MOJIBAKE_FIXES = [...CP1252_FIXES, ...CP437_FIXES];

/** Repairs common mojibake sequences without touching clean text. */
export function repairMojibake(value) {
  if (typeof value !== "string" || !value) return value;
  let out = value;
  for (const [bad, good] of MOJIBAKE_FIXES) {
    if (out.includes(bad)) out = out.split(bad).join(good);
  }
  return out;
}

/** Repairs mojibake in every string inside a JSON-like value. */
export function repairMojibakeDeep(value) {
  if (typeof value === "string") return repairMojibake(value);
  if (Array.isArray(value)) return value.map(repairMojibakeDeep);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = repairMojibakeDeep(v);
    return out;
  }
  return value;
}
