/**
 * Turning raw AR records into comparable items: { key -> { h, v } }.
 *   v  the values worth showing (system, environment-specific and id fields removed)
 *   h  a hash of v, so two environments can be compared without shipping every value
 */
const crypto = require('crypto');

// Field NAMES that always differ between environments or carry no configuration meaning
const NOISE_FIELD = /^(Request ID|Submitter|Create Date|Submit Date|Last Modified By|Modified Date|Assigned To|Status History|Status-History|Short Description|DataTags|GUID|Notifier Listening|Record ID)$|Assignee Groups|_SortOrder|SortOrder|Instance ?Id|InstanceID|GUID|^z|Date\/Time$|^Create|LastModified|Last Modified|Attachment|^SV_| ID$|_ID$|ID\d*$|Id$|^txt|^tbl|_txt$|Locale|^col|_col$|Search Range|Counter|Timestamp|^Next Free|^Earliest|^Latest/i;

// VALUES that are environment-specific even when the field isn't flagged: timestamps and generated ids
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const GENERATED_ID = /^(AG[0-9A-Z]{20,}|OI-[0-9A-F]{20,}|[A-Z]{2,5}\d{9,}|[0-9A-F]{32})$/;

function cleanValues(values, { keep } = {}) {
  const out = {};
  for (const [k, raw] of Object.entries(values || {})) {
    if (keep && !keep.includes(k)) continue;
    if (!keep && NOISE_FIELD.test(k)) continue;
    if (raw === null || raw === undefined || raw === '' || typeof raw === 'object') continue;
    const s = String(raw);
    if (ISO_DATETIME.test(s) || GENERATED_ID.test(s)) continue;
    out[k] = s.length > 200 ? `${s.slice(0, 200)}…` : s;
  }
  return out;
}

function stable(obj) {
  return JSON.stringify(Object.keys(obj).sort().reduce((a, k) => { a[k] = obj[k]; return a; }, {}));
}

const hash = (v) => crypto.createHash('sha1').update(typeof v === 'string' ? v : stable(v)).digest('hex').slice(0, 12);

/** Index records by key; later duplicates are counted, not silently dropped. */
function toItems(rows, keyOf, { keep, show = true } = {}) {
  const items = {};
  let duplicates = 0;
  for (const row of rows) {
    const key = keyOf(row);
    if (key === null || key === undefined || key === '') continue;
    const v = cleanValues(row, { keep });
    if (items[key]) { duplicates++; items[key].n = (items[key].n || 1) + 1; continue; }
    items[key] = show ? { h: hash(v), v } : { h: hash(v) };
  }
  return { items, duplicates };
}

const joinKey = (row, fields) => fields.map(f => row[f] ?? '').join(' | ');

function countBy(rows, f) {
  const out = {};
  for (const r of rows) { const k = f(r); out[k] = (out[k] || 0) + 1; }
  return out;
}

module.exports = { cleanValues, hash, toItems, joinKey, countBy, stable };
