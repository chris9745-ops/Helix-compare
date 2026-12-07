/**
 * An in-memory stand-in for gap/fetcher.js. Tables are { formName: [values, …] }.
 * Understands the qualifications the collectors send: terms joined by OR, each
 *   'Field'="text" | 'Field'=123 | 'Field' LIKE "%text%"
 * and records every call so tests can check what was asked for.
 */
function parseQual(q) {
  if (!q) return null;
  return q.split(/\s+OR\s+/).map(term => {
    const m = term.trim().match(/^'([^']+)'\s*(=|LIKE)\s*(?:"((?:[^"]|"")*)"|(-?\d+))$/);
    if (!m) throw new Error(`fake fetcher cannot parse qualification term: ${term}`);
    return { field: m[1], op: m[2], value: m[3] !== undefined ? m[3].replace(/""/g, '"') : Number(m[4]) };
  });
}

function matches(row, terms) {
  if (!terms) return true;
  return terms.some(({ field, op, value }) => {
    const v = row[field];
    if (op === '=') return typeof value === 'number' ? Number(v) === value : String(v ?? '') === value;
    const needle = String(value).replace(/^%|%$/g, '').toLowerCase();
    return String(v ?? '').toLowerCase().includes(needle);
  });
}

function createFakeFetcher(tables = {}, { fields = {}, formNames = null, failForms = [] } = {}) {
  const calls = [];
  return {
    calls,
    async entries(form, { q, fields: wanted } = {}) {
      calls.push({ form, q, fields: wanted });
      if (failForms.includes(form)) {
        const err = new Error('Form does not exist on server');
        err.status = 500;
        throw err;
      }
      const rows = (tables[form] || []).filter(r => matches(r, parseQual(q)));
      return wanted ? rows.map(r => Object.fromEntries(wanted.filter(f => f in r).map(f => [f, r[f]]))) : rows.map(r => ({ ...r }));
    },
    async fields(form) { return fields[form] || []; },
    async formNames() { return formNames; }
  };
}

module.exports = { createFakeFetcher, parseQual };
