/* Card of the day: the same card for everyone on a given (UTC) day. Shared by the app and the Worker. */
/** FNV-1a hash of the date string -> index into a pool of `size` cards */
export function cotdIndex(day, size) {
  let h = 2166136261; for (const ch of day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) % size;
}
/** pool: cards with keywords and at least 4 rules topics, no lands/tokens/joke cards (row = cards.json entry, cx = topics) */
export const inCotdPool = (row, cx) => !row[5] && !/\bLand\b|Token|Basic/.test(row[1]) && row[3].length >= 1 && (cx || []).length >= 4;
