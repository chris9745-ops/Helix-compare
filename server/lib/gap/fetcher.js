/**
 * A small read-only data source over one connection, so the collectors stay pure and testable:
 *
 *   entries(form, { q, fields, max })  every matching record's values (pages of 2,000)
 *   fields(form)                      field definitions [{ id, name, ... }]
 *   formNames()                       every form name, or null when the server won't list them
 *
 * Tests pass a fake with the same three functions.
 */
const helix = require('../helixClient');

const PAGE = 2000;

function createFetcher(conn) {
  return {
    async entries(form, { q, fields, max = 100000 } = {}) {
      const out = [];
      for (let offset = 0; offset < max; offset += PAGE) {
        const data = await helix.queryEntries(conn, form, {
          q,
          fields: fields && fields.length ? `values(${fields.join(',')})` : undefined,
          limit: PAGE,
          offset
        });
        const page = (data?.entries || []).map(e => e.values || {});
        out.push(...page);
        if (page.length < PAGE) break;
      }
      return out;
    },
    async fields(form) {
      const data = await helix.getFormFields(conn, form);
      return Array.isArray(data) ? data : (data?.fields || data?.items || []);
    },
    async formNames() {
      try { return await helix.listFormNames(conn); } catch { return null; }
    }
  };
}

module.exports = { createFetcher };
