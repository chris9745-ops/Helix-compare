const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createFakeFetcher } = require('./fakeGapFetcher');
const { collectSection, SECTION_IDS } = require('../lib/gap/collectors');
const { normalizeProfile, nameMatcher } = require('../lib/gap/profile');
const { compareSnapshots } = require('../lib/gap/compare');
const { gapMarkdown, gapCsv } = require('../lib/gap/report');
const { cleanValues } = require('../lib/gap/records');

const RU = 'The Rockefeller University';
const profile = normalizeProfile({
  company: RU,
  nameTokens: ['RF', 'Rock', 'CGB'],
  customFormPrefixes: ['NN:CGB'],
  bundlePrefixes: ['com.rock.'],
  sharedForms: ['WOI:WorkOrder']
});

const { devTables, prodTables } = require('./gapFixtures');

const fx = (tables, opts) => createFakeFetcher(tables, {
  fields: { 'WOI:WorkOrder': [{ id: 536870913, name: 'NN_CorporateIDFlag' }, { id: 537888105, name: 'PTAEO Account' }, { id: 1000000001, name: 'Location Company' }] },
  formNames: ['NN:CGB:Subscription', 'com.rock.rfchargeback:Chargeback_Subscription', 'WOI:WorkOrder'],
  ...opts
});

async function snapshot(name, f) {
  const sections = {};
  for (const id of SECTION_IDS) sections[id] = await collectSection(f, profile, id);
  return { name, takenAt: '2026-12-07T00:00:00Z', profile, sections };
}

// ── profile ──────────────────────────────────────────────────────────────────

test('short tokens match only as whole tokens, long tokens anywhere', () => {
  const m = nameMatcher(['RF', 'Rock']);
  assert.ok(m('NN:WOI:RF:AllowDWPRequesterUpdate_450'));
  assert.ok(m('RF_CB_PTAEOServiceAccount'));
  assert.ok(m('Rockefeller Service Center'));
  assert.ok(!m('SRS:IME:Import_PerformPostStagingTasks'), '"Perform" is not RF');
  assert.ok(!m('NN:Surf'));
});

test('profile needs a company and valid leave-out patterns', () => {
  assert.throws(() => normalizeProfile({}), /company is required/);
  assert.throws(() => normalizeProfile({ company: 'X', leaveOut: ['('] }), /not a valid regular expression/);
  assert.deepEqual(normalizeProfile({ company: 'X', nameTokens: 'RF, CGB\nRock' }).nameTokens, ['RF', 'CGB', 'Rock']);
});

test('environment-specific values are dropped before hashing', () => {
  const v = cleanValues({ Company: RU, 'Create Date': '2024-01-01T00:00:00Z', 'Support Group ID': 'SGP000000000101', Other: 'AGGIBQ4GBZZ14AS7UNNHS7UNNHJKN3', Status: 'Enabled' });
  assert.deepEqual(v, { Company: RU, Status: 'Enabled' });
});

// ── collectors ───────────────────────────────────────────────────────────────

test('workflow: named objects plus objects on the customer\'s own forms, with the forms they run on', async () => {
  const s = await collectSection(fx(devTables()), profile, 'workflowFilters');
  const items = s.sets[0].items;
  assert.deepEqual(Object.keys(items).sort(), ['CGB:SUB:Audit', 'NN:SUB:NoTokenButOnCustomForm', 'NN:WOI:CGB:WorkOrder_CalculateHourlyCharge']);
  assert.equal(items['NN:WOI:CGB:WorkOrder_CalculateHourlyCharge'].v.forms, 'WOI:WorkOrder');
  assert.equal(items['CGB:SUB:Audit'].v.enabled, 'Yes');
});

test('people: counts plus the support staff list', async () => {
  const s = await collectSection(fx(devTables()), profile, 'people');
  const counts = s.sets.find(x => x.id === 'counts').counts;
  assert.equal(counts['All people records'], 2);
  assert.equal(counts['Support staff'], 1);
  assert.deepEqual(Object.keys(s.sets.find(x => x.id === 'supportStaff').items), ['Jai Kasturi']);
});

test('SLM keeps only targets that mention the company; business hours follow the entity to its segments', async () => {
  const s = await collectSection(fx(devTables()), profile, 'slm');
  assert.deepEqual(Object.keys(s.sets.find(x => x.id === 'targets').items), ['RF Incident Response - Low']);
  assert.deepEqual(Object.keys(s.sets.find(x => x.id === 'businessHours').items), [`${RU} | Off Weekends EST | 2024-06-02`]);
});

test('views skip localized copies; custom fields keep only the custom id range', async () => {
  const objs = await collectSection(fx(devTables()), profile, 'workflowObjects');
  assert.deepEqual(Object.keys(objs.sets.find(x => x.id === 'views').items).sort(), ['WOI:WorkOrder :: RF_CB_View', 'WOI:WorkOrder :: SV_View']);
  const cf = await collectSection(fx(devTables()), profile, 'customFields');
  assert.deepEqual(Object.keys(cf.sets[0].items).sort(), ['536870913: NN_CorporateIDFlag', '537888105: PTAEO Account']);
});

test('a form the account cannot read becomes an error on that set, not a failed section', async () => {
  const s = await collectSection(fx(devTables(), { failForms: ['WOI:Template'] }), profile, 'foundation');
  const set = s.sets.find(x => x.id === 'woTemplates');
  assert.match(set.error, /does not exist/);
  assert.ok(Object.keys(s.sets.find(x => x.id === 'company').items).length === 1);
});

test('unknown section is a 400', async () => {
  await assert.rejects(collectSection(fx({}), profile, 'nope'), e => e.status === 400);
});

// ── compare + report ─────────────────────────────────────────────────────────

test('Dev vs Prod finds the gaps the Rockefeller check found, and leaves Test IT out', async () => {
  const report = compareSnapshots(await snapshot('HMS Dev', fx(devTables())), await snapshot('HMS Prod', fx(prodTables())), profile);
  const set = (sec, id) => report.sections.find(s => s.id === sec).sets.find(s => s.id === id);

  const wot = set('foundation', 'woTemplates');
  assert.deepEqual(wot.missing.map(r => r.key), ['DWP_AV_Events']);
  assert.deepEqual(wot.leftOut.map(r => r.key), ['Test IT Work Order Template_RF']);

  assert.deepEqual(set('foundation', 'sites').missing.map(r => r.key), ['North America | United States | New York']);
  assert.equal(set('supportGroups', 'roles').summary.missing, 1);

  const svt = set('slm', 'targets').different[0];
  assert.equal(svt.key, 'RF Incident Response - Low');
  assert.deepEqual(svt.changes.map(c => c.field).sort(), ['SLMGoalType', 'TargetHours']);
  assert.deepEqual(set('slm', 'businessHours').different[0].changes.map(c => c.field).sort(), ['Level', 'Timezone']);

  const filters = set('workflowFilters', 'filters');
  assert.deepEqual(filters.missing.map(r => r.key), ['NN:WOI:CGB:WorkOrder_CalculateHourlyCharge']);
  assert.deepEqual(filters.different[0].changes.map(c => c.field), ['enabled'], 'lastChangedBy is ignored');

  const counts = set('customData', 'recordCounts').rows.find(r => r.label === 'NN:CGB:Subscription');
  assert.deepEqual([counts.left, counts.right, counts.differs], [2, 0, true]);
  assert.deepEqual(set('dwp', 'services').missing.map(r => r.key), ['Guest Wifi', 'I Have an Issue_RF']);
  const dup = set('cmdb', 'breakdown').rows.find(r => r.label.startsWith('(check)'));
  assert.deepEqual([dup.left, dup.right], [1, 0]);

  const md = gapMarkdown(report);
  assert.match(md, /# Environment gap report: The Rockefeller University/);
  assert.match(md, /Missing in target \(1\)/);
  const csv = gapCsv(report);
  assert.match(csv, /Workflow: filters,Filters,Missing in target,NN:WOI:CGB:WorkOrder_CalculateHourlyCharge/);
});

// ── routes ───────────────────────────────────────────────────────────────────

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'helix-gap-'));
process.env.HELIX_DATA_DIR = dataDir;
delete process.env.HELIX_MODE;
const { createApp } = require('../app');

let server, base;
test.before(async () => {
  server = http.createServer(createApp()).listen(0);
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const call = async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, type: res.headers.get('content-type'), disposition: res.headers.get('content-disposition') };
};

test('routes: sections, validation, compare and downloads', async () => {
  const s = await call('GET', '/api/gap/sections');
  assert.equal(s.status, 200);
  assert.deepEqual(s.json.sections.map(x => x.id), SECTION_IDS);

  assert.equal((await call('POST', '/api/gap/collect', { section: 'people', profile })).status, 400);
  assert.equal((await call('POST', '/api/gap/collect', { connId: 'nope', section: 'people', profile })).status, 404);
  assert.equal((await call('POST', '/api/gap/collect', { connId: 'x', section: 'people', profile: {} })).status, 400);
  assert.equal((await call('POST', '/api/gap/compare', { left: {}, right: {} })).status, 400);

  const left = await snapshot('HMS Dev', fx(devTables()));
  const right = await snapshot('HMS Prod', fx(prodTables()));
  const cmp = await call('POST', '/api/gap/compare', { left, right, profile });
  assert.equal(cmp.status, 200);
  assert.ok(cmp.json.totals.missing > 0);

  const md = await call('POST', '/api/gap/report', { report: cmp.json, format: 'md' });
  assert.match(md.type, /text\/markdown/);
  assert.match(md.disposition, /gap-The-Rockefeller-University-HMS-Dev-vs-HMS-Prod-\d{4}-\d{2}-\d{2}\.md/);
  const csv = await call('POST', '/api/gap/report', { report: cmp.json, format: 'csv' });
  assert.match(csv.type, /text\/csv/);
});

test('workflow still works when a server has no mapping form', async () => {
  const s = await collectSection(fx(devTables(), { failForms: ['AR System Metadata: filter_mapping'] }), profile, 'workflowFilters');
  const set = s.sets[0];
  assert.ok(!set.error);
  assert.match(set.note, /Could not read AR System Metadata: filter_mapping/);
  assert.deepEqual(Object.keys(set.items).sort(), ['CGB:SUB:Audit', 'NN:WOI:CGB:WorkOrder_CalculateHourlyCharge']);
});
