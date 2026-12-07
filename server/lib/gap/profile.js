/**
 * A gap-report profile says which customer to look at on a shared (multi-tenant) server:
 *
 *   company          the Company value on foundation records ("The Rockefeller University")
 *   nameTokens       short tokens in that customer's workflow / template / service names
 *                    ("RF", "Rock", "CGB"). Tokens of 3 letters or fewer match case-sensitively and
 *                    only between non-letters (so "RF" matches "NN:WOI:RF:x" but not "Perform");
 *                    longer tokens match anywhere, any case.
 *   customFormPrefixes  custom forms that belong to this customer ("NN:CGB"). Their record counts
 *                    are compared, and any workflow attached to them counts as the customer's.
 *   bundlePrefixes   Innovation Studio bundle ids ("com.rock.") whose record definitions to compare.
 *   sharedForms      shared ITSM forms whose custom fields (id 536870912–999999999) to compare.
 *   leaveOut         regexes for names that are expected to differ (Test IT, UAT, POC …). Matches
 *                    are reported separately instead of as gaps.
 */

const DEFAULT_SHARED_FORMS = [
  'WOI:WorkOrder', 'HPD:Help Desk', 'WOI:WorkOrderInterface_Create', 'HPD:IncidentInterface_Create',
  'AST:BaseElement', 'CTR:ContractBase', 'CTM:People', 'SRM:Request', 'NN:RequestBridge_Interface'
];

const DEFAULT_LEAVE_OUT = ['Test IT', '\\bUAT\\b', 'POC', 'Backfill', 'OneTime', 'PITDemo', '^NN:EU'];

const list = (v) => (Array.isArray(v) ? v : String(v || '').split(/[\n,]+/))
  .map(s => String(s).trim()).filter(Boolean);

function normalizeProfile(input = {}) {
  const company = String(input.company || '').trim();
  if (!company) {
    const err = new Error('profile.company is required');
    err.status = 400;
    throw err;
  }
  const leaveOut = list(input.leaveOut ?? DEFAULT_LEAVE_OUT);
  for (const p of leaveOut) {
    try { new RegExp(p); } catch {
      const err = new Error(`Leave-out pattern is not a valid regular expression: ${p}`);
      err.status = 400;
      throw err;
    }
  }
  return {
    company,
    nameTokens: list(input.nameTokens),
    customFormPrefixes: list(input.customFormPrefixes),
    bundlePrefixes: list(input.bundlePrefixes),
    sharedForms: list(input.sharedForms ?? DEFAULT_SHARED_FORMS),
    leaveOut
  };
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A predicate: does this object name belong to the customer? */
function nameMatcher(tokens) {
  if (!tokens.length) return () => false;
  const parts = tokens.map(t => (t.length <= 3
    ? { re: new RegExp(`(^|[^A-Za-z])${escapeRe(t)}([^a-z]|$)`) }
    : { re: new RegExp(escapeRe(t), 'i') }));
  return (name) => parts.some(p => p.re.test(String(name || '')));
}

function leaveOutMatcher(patterns) {
  const res = patterns.map(p => new RegExp(p, 'i'));
  return (text) => res.some(re => re.test(String(text || '')));
}

/** An AR qualification that pre-filters by name: 'name' LIKE "%tok%" OR … (case handled later). */
function nameLikeQual(tokens, field = 'name') {
  return tokens.map(t => `'${field}' LIKE "%${t.replace(/"/g, '""')}%"`).join(' OR ');
}

module.exports = { normalizeProfile, nameMatcher, leaveOutMatcher, nameLikeQual, DEFAULT_SHARED_FORMS, DEFAULT_LEAVE_OUT };
