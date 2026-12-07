/**
 * Section collectors for the environment gap report. Each one reads a single environment through a
 * fetcher (see fetcher.js) and returns:
 *
 *   { id, title, sets: [ { id, title, mode, items | counts, note?, error? } ] }
 *
 *   mode "records": items = { key -> { h, v? } } — compared key by key (missing / different / only right)
 *   mode "counts":  counts = { label -> n }      — compared number by number
 *
 * Sections are collected one call at a time so each request stays short enough for a serverless host.
 * Every set catches its own errors: a form the account can't read shows up as an error on that set
 * rather than failing the whole section.
 */
const { nameMatcher, nameLikeQual } = require('./profile');
const { toItems, joinKey, countBy, hash, cleanValues } = require('./records');

const quote = (s) => `"${String(s).replace(/"/g, '""')}"`;
const errMsg = (err) => err?.response?.data?.[0]?.messageText
  ? `${err.response.data[0].messageText}${err.response.data[0].messageAppendedText ? ': ' + err.response.data[0].messageAppendedText : ''}`
  : (err?.message || String(err));

async function safeSet(id, title, fn) {
  try { return { id, title, ...(await fn()) }; } catch (err) { return { id, title, mode: 'records', items: {}, error: errMsg(err) }; }
}

const orQual = (field, values) => values.map(v => `'${field}'=${typeof v === 'number' ? v : quote(v)}`).join(' OR ');

async function inBatches(values, size, fn) {
  const out = [];
  for (let i = 0; i < values.length; i += size) out.push(...await fn(values.slice(i, i + size)));
  return out;
}

const mentions = (row, text) => JSON.stringify(row).toLowerCase().includes(String(text).toLowerCase());

// ── Foundation ───────────────────────────────────────────────────────────────

function foundationSpecs(company) {
  const cq = `'Company'=${quote(company)}`;
  const c = quote(company);
  return [
    ['company', 'Company', 'COM:Company', cq, ['Company']],
    ['orgs', 'Organizations / departments', 'CTM:People Organization', cq, ['Organization', 'Department']],
    ['sites', 'Site associations', 'SIT:Site Company Association', cq, ['Region', 'Site Group', 'Site']],
    ['opcats', 'Operational categories', 'CFG:Service Catalog Assoc', cq, ['Categorization Tier 1', 'Categorization Tier 2', 'Categorization Tier 3']],
    ['prodcats', 'Product categories', 'PCT:ProductCompanyAssociation', cq, ['Product Categorization Tier 1', 'Product Categorization Tier 2', 'Product Categorization Tier 3', 'Product Name', 'Manufacturer']],
    ['assignment', 'Assignment rules', 'CFG:Assignment', `'Contact Company'=${c} OR 'Company'=${c} OR 'Support Company'=${c}`,
      ['Assignment Event', 'Contact Company', 'Organization', 'Department', 'Site Group', 'Site', 'Categorization Tier 1', 'Categorization Tier 2', 'Categorization Tier 3', 'Product Categorization Tier 1', 'Product Categorization Tier 2', 'Product Categorization Tier 3', 'Product Name']],
    ['approvals', 'Approval definitions', 'APR:SYS-Approval Definition', cq, ['Form Name01', 'Approval Process Name', 'Categorization Tier 1', 'Categorization Tier 2', 'Categorization Tier 3']],
    ['hpdTemplates', 'Incident templates', 'HPD:Template', `'Company'=${c} OR 'Authoring Company'=${c}`, ['Template Name']],
    ['woTemplates', 'Work order templates', 'WOI:Template', `'Company'=${c} OR 'Authoring Company'=${c}`, ['Template Name']],
    ['chgTemplates', 'Change templates', 'CHG:Template', `'Location Company'=${c} OR 'Company3'=${c} OR 'Authoring Company'=${c}`, ['Template Name']],
    ['taskTemplates', 'Task templates', 'TMS:TaskTemplate', `'Company'=${c} OR 'Location Company'=${c}`, ['TaskName']],
    ['contracts', 'Contracts', 'CTR:ContractBase', cq, ['Form Name', 'Summary']],
    ['notifications', 'Notification events', 'NTE:CFG-Notification Events', cq, ['Module Name', 'Notification Event', 'Remedy Login ID', 'Priority']],
    ['hpdRules', 'Incident rules', 'HPD:CFG-Rules', cq, ['Organization', 'Department']],
    ['woRules', 'Work order rules', 'WOI:CFG Rules', cq, ['Company/Group Rule', 'Support Organization', 'Support Group Name']],
    ['chgRules', 'Change rules', 'CHG:CFG Rules', cq, ['Company/Group Rule', 'Support Organization', 'Support Group Name']],
    ['priorities', 'Incident prioritization', 'HPD:CFG-Prioritization', cq, ['Priority Weight', 'Priority']],
    ['decisionTrees', 'Decision trees', 'CFG:Decision Tree', cq, ['Name', 'Description']]
  ];
}

async function foundation(fx, profile) {
  const sets = [];
  for (const [id, title, form, q, keyFields] of foundationSpecs(profile.company)) {
    sets.push(await safeSet(id, title, async () => {
      const rows = await fx.entries(form, { q });
      const { items, duplicates } = toItems(rows, r => joinKey(r, keyFields));
      return { mode: 'records', items, form, ...(duplicates ? { note: `${duplicates} duplicate key(s)` } : {}) };
    }));
  }
  return { id: 'foundation', title: 'Foundation and configuration', sets };
}

// ── People ───────────────────────────────────────────────────────────────────

async function people(fx, profile) {
  const rows = await fx.entries('CTM:People', {
    q: `'Company'=${quote(profile.company)}`,
    fields: ['Full Name', 'Remedy Login ID', 'Profile Status', 'Support Staff']
  }).catch(err => ({ error: errMsg(err) }));
  if (rows.error) return { id: 'people', title: 'People', sets: [{ id: 'counts', title: 'People counts', mode: 'counts', counts: {}, error: rows.error }] };

  const personKey = (r) => String(r['Remedy Login ID'] || r['Full Name'] || '').toLowerCase();
  const distinct = new Set(rows.map(personKey).filter(Boolean)).size;
  const counts = { 'All people records': rows.length, 'Distinct people (login or name)': distinct };
  for (const [k, n] of Object.entries(countBy(rows, r => `Profile status: ${r['Profile Status'] || '(blank)'}`))) counts[k] = n;
  counts['Support staff'] = rows.filter(r => r['Support Staff'] === 'Yes').length;

  const staff = rows.filter(r => r['Support Staff'] === 'Yes');
  const { items } = toItems(staff, r => r['Full Name'], { keep: ['Remedy Login ID', 'Profile Status'] });
  return {
    id: 'people', title: 'People',
    sets: [
      { id: 'counts', title: 'People counts', mode: 'counts', counts },
      { id: 'supportStaff', title: 'Support staff', mode: 'records', items }
    ]
  };
}

// ── Support groups and their members ──────────────────────────────────────────

async function supportGroups(fx, profile) {
  const sets = [];
  let groups = [];
  sets.push(await safeSet('groups', 'Support groups', async () => {
    groups = await fx.entries('CTM:Support Group', { q: `'Company'=${quote(profile.company)}` });
    return { mode: 'records', items: toItems(groups, r => joinKey(r, ['Support Organization', 'Support Group Name'])).items };
  }));
  const idToName = Object.fromEntries(groups.map(g => [g['Support Group ID'], `${g['Support Organization']} / ${g['Support Group Name']}`]));
  const ids = Object.keys(idToName).filter(Boolean);

  const children = [
    ['members', 'Group members', 'CTM:Support Group Association', r => `${r['Login ID'] || r['Full Name']} | ${r['Support Group Association Role'] || ''}`],
    ['roles', 'Functional roles', 'CTM:SupportGroupFunctionalRole', r => `${r['Login ID'] || r['Full Name']} | ${r['Functional Role'] || ''}`],
    ['aliases', 'Group aliases', 'CTM:Support Group Alias', r => r['Support Group Alias Name'] || ''],
    ['shifts', 'Group shifts', 'CTM:Support Group Shifts', r => r['Support Group Shift Name'] || ''],
    ['oncall', 'On-call', 'CTM:Support Group On-Call', r => `${r['Remedy Login ID'] || ''} ${r['Priority'] || ''}`.trim()]
  ];
  for (const [id, title, form, keyOf] of children) {
    sets.push(await safeSet(id, title, async () => {
      if (!ids.length) return { mode: 'records', items: {} };
      const rows = await inBatches(ids, 15, batch => fx.entries(form, { q: orQual('Support Group ID', batch) }));
      return { mode: 'records', items: toItems(rows, r => `${idToName[r['Support Group ID']] || r['Support Group ID']} | ${keyOf(r)}`).items };
    }));
  }
  return { id: 'supportGroups', title: 'Support groups', sets };
}

// ── SLM and business hours ────────────────────────────────────────────────────

async function slm(fx, profile) {
  const sets = [];
  sets.push(await safeSet('targets', 'Service targets (SLTs)', async () => {
    const rows = (await fx.entries('SLM:ServiceTarget')).filter(r => mentions(r, profile.company));
    return { mode: 'records', items: toItems(rows, r => r.Title).items };
  }));

  sets.push(await safeSet('businessHours', 'Business hours segments', async () => {
    const entities = (await fx.entries('Business Time Shared Entity')).filter(r => mentions(r, profile.company));
    if (!entities.length) return { mode: 'records', items: {}, note: 'No business entity mentions this company' };
    const assoc = await fx.entries('Business Segment-Entity Association');
    const segs = await fx.entries('Business Time Segment');
    const byId = {};
    for (const s of segs) for (const k of ['ID', 'Record ID', 'Request ID', 'InternalID']) if (s[k]) byId[s[k]] = s;
    const rows = [];
    for (const e of entities) {
      for (const a of assoc.filter(x => x['Entity ID'] === e['Entity ID'])) {
        const s = byId[a['Segment ID']];
        if (s) rows.push({ ...s, __entity: e['Entity Title'] });
      }
    }
    const keep = ['Description', 'Level', 'Availability', 'Timezone', 'Status', 'Enable', 'Duration Type', 'Start Date', 'End Date', 'Start Time', 'End Time', 'EndOfDay', 'RECURRENCE_TYPE',
      'WEEKLY_SUNDAY', 'WEEKLY_MONDAY', 'WEEKLY_TUESDAY', 'WEEKLY_WEDNESDAY', 'WEEKLY_THURSDAY', 'WEEKLY_FRIDAY', 'WEEKLY_SATURDAY'];
    return { mode: 'records', items: toItems(rows, r => `${r.__entity} | ${r.Description} | ${r['Start Date'] || ''}`, { keep }).items };
  }));
  return { id: 'slm', title: 'SLM and business hours', sets };
}

// ── Custom fields on shared forms ────────────────────────────────────────────

async function customFields(fx, profile) {
  const sets = [];
  for (const form of profile.sharedForms) {
    sets.push(await safeSet(form, form, async () => {
      const fields = await fx.fields(form);
      const items = {};
      for (const f of fields) {
        const id = Number(f.id);
        if (id >= 536870912 && id < 1000000000) items[`${id}: ${f.name}`] = { h: hash(f.name || ''), v: { name: f.name, type: f.data_type || f.datatype || '' } };
      }
      return { mode: 'records', items };
    }));
  }
  return { id: 'customFields', title: 'Custom fields on shared forms', sets };
}

// ── Workflow via the AR System Metadata forms ────────────────────────────────

const WF_TYPES = {
  filter: { form: 'AR System Metadata: filter', idField: 'Filter ID', order: 'fOrder', map: 'AR System Metadata: filter_mapping', mapId: 'filterId', title: 'Filters' },
  actlink: { form: 'AR System Metadata: actlink', idField: 'Active Link ID', order: 'alOrder', map: 'AR System Metadata: actlink_mapping', mapId: 'actlinkId', title: 'Active links' },
  escalation: { form: 'AR System Metadata: escalation', idField: 'Escalation ID', order: null, map: 'AR System Metadata: escal_mapping', mapId: 'escalationId', title: 'Escalations' }
};

async function schemaNames(fx) {
  const rows = await fx.entries('AR System Metadata: arschema', { fields: ['Schema ID', 'name'] });
  return Object.fromEntries(rows.map(r => [r['Schema ID'], r.name]));
}

async function workflowOfType(fx, profile, type) {
  const t = WF_TYPES[type];
  const isMine = nameMatcher(profile.nameTokens);
  const fields = ['name', t.idField, 'enable', 'numActions', 'numElses', 'queryShort', 'queryLong', 'lastChanged']
    .concat(t.order ? [t.order] : ['firetmType', 'tminterval', 'hourmask', 'minute', 'weekday', 'monthday']);

  const sn = await schemaNames(fx);
  const customIds = Object.entries(sn)
    .filter(([, n]) => profile.customFormPrefixes.some(p => n.startsWith(p)) || profile.bundlePrefixes.some(p => n.startsWith(p)))
    .map(([id]) => Number(id));

  // 1) objects named for the customer
  const byName = profile.nameTokens.length
    ? (await fx.entries(t.form, { q: nameLikeQual(profile.nameTokens), fields })).filter(r => isMine(r.name))
    : [];
  // 2) objects attached to the customer's own forms. The mapping forms are a nice-to-have: if a
  //    server doesn't expose one, keep the named objects and say so instead of failing the set.
  let mappingNote = null;
  const mapRows = async (qual) => {
    try { return await fx.entries(t.map, { q: qual, fields: ['schemaId', t.mapId] }); } catch (err) {
      mappingNote = `Could not read ${t.map} (${errMsg(err)}): only objects named for the customer are included, and their forms are not shown`;
      return [];
    }
  };
  const attachedIds = customIds.length
    ? [...new Set((await inBatches(customIds, 30, b => mapRows(orQual('schemaId', b)))).map(r => Number(r[t.mapId])))]
    : [];
  const have = new Set(byName.map(r => Number(r[t.idField])));
  const extra = await inBatches(attachedIds.filter(id => !have.has(id)), 50, b => fx.entries(t.form, { q: orQual(t.idField, b), fields }));
  const objs = byName.concat(extra);

  // which forms each object runs on
  const objIds = objs.map(r => Number(r[t.idField]));
  const maps = mappingNote ? [] : await inBatches(objIds, 50, b => mapRows(orQual(t.mapId, b)));
  const formsOf = {};
  for (const m of maps) (formsOf[m[t.mapId]] = formsOf[m[t.mapId]] || []).push(sn[m.schemaId] || `#${m.schemaId}`);

  const items = {};
  for (const r of objs) {
    const schedule = t.order ? r[t.order] : ['firetmType', 'tminterval', 'hourmask', 'minute', 'weekday', 'monthday'].map(k => r[k]).join('/');
    const def = { enable: String(r.enable), order: String(schedule ?? ''), actions: String(r.numActions), elses: String(r.numElses), qual: hash(`${r.queryShort || ''}${r.queryLong || ''}`) };
    const forms = (formsOf[r[t.idField]] || []).sort().join('; ');
    items[r.name] = {
      h: hash(def),
      v: { enabled: def.enable === '1' ? 'Yes' : 'No', order: def.order, actions: def.actions, elses: def.elses, qualification: def.qual, forms, lastChangedBy: r.lastChanged || '' },
      ignore: ['lastChangedBy']
    };
  }
  return { mode: 'records', items, ...(mappingNote ? { note: mappingNote } : {}) };
}

const workflowFilters = async (fx, p) => ({ id: 'workflowFilters', title: 'Workflow: filters', sets: [await safeSet('filters', 'Filters', () => workflowOfType(fx, p, 'filter'))] });
const workflowActiveLinks = async (fx, p) => ({ id: 'workflowActiveLinks', title: 'Workflow: active links', sets: [await safeSet('activeLinks', 'Active links', () => workflowOfType(fx, p, 'actlink'))] });
const workflowEscalations = async (fx, p) => ({ id: 'workflowEscalations', title: 'Workflow: escalations', sets: [await safeSet('escalations', 'Escalations', () => workflowOfType(fx, p, 'escalation'))] });

async function workflowObjects(fx, profile) {
  const isMine = nameMatcher(profile.nameTokens);
  const isCustomForm = (n) => profile.customFormPrefixes.some(p => n.startsWith(p)) || profile.bundlePrefixes.some(p => n.startsWith(p));
  const like = profile.nameTokens.length ? nameLikeQual(profile.nameTokens) : null;
  const sets = [];

  sets.push(await safeSet('forms', 'Forms', async () => {
    const rows = await fx.entries('AR System Metadata: arschema', { fields: ['name', 'numFields', 'numVuis', 'lastChanged'] });
    const mine = rows.filter(r => isCustomForm(r.name) || isMine(r.name));
    const items = {};
    for (const r of mine) items[r.name] = { h: hash(String(r.numFields)), v: { fields: String(r.numFields), views: String(r.numVuis), lastChangedBy: r.lastChanged || '' }, ignore: ['lastChangedBy'] };
    return { mode: 'records', items };
  }));
  sets.push(await safeSet('menus', 'Menus', async () => {
    if (!like) return { mode: 'records', items: {} };
    const rows = (await fx.entries('AR System Metadata: char_menu', { q: like, fields: ['name', 'lastChanged'] })).filter(r => isMine(r.name));
    return { mode: 'records', items: Object.fromEntries(rows.map(r => [r.name, { h: '', v: { lastChangedBy: r.lastChanged || '' }, ignore: ['lastChangedBy'] }])) };
  }));
  sets.push(await safeSet('guides', 'Guides and other containers', async () => {
    if (!like) return { mode: 'records', items: {} };
    const rows = (await fx.entries('AR System Metadata: arcontainer', { q: like, fields: ['name', 'containerType', 'lastChanged'] })).filter(r => isMine(r.name));
    return { mode: 'records', items: Object.fromEntries(rows.map(r => [r.name, { h: '', v: { type: String(r.containerType), lastChangedBy: r.lastChanged || '' }, ignore: ['lastChangedBy'] }])) };
  }));
  sets.push(await safeSet('views', 'Views on shared and custom forms', async () => {
    const sn = await schemaNames(fx);
    const wanted = Object.entries(sn).filter(([, n]) => profile.sharedForms.includes(n) || isCustomForm(n));
    const items = {};
    for (const [id, form] of wanted) {
      const vuis = await fx.entries('AR System Metadata: vui', { q: `'schemaId'=${Number(id)}`, fields: ['vuiName', 'lastChanged'] });
      for (const v of vuis) {
        if (/_(fr|de|es|it|ja|ko|ru|he|pt_BR|zh_CN|en_CA|fr_CA)$/.test(v.vuiName)) continue; // localized copies
        items[`${form} :: ${v.vuiName}`] = { h: '', v: { lastChangedBy: v.lastChanged || '' }, ignore: ['lastChangedBy'] };
      }
    }
    return { mode: 'records', items, note: 'Presence only: view layouts are not compared' };
  }));
  return { id: 'workflowObjects', title: 'Forms, menus, guides and views', sets };
}

// ── Custom data and Innovation Studio bundles ────────────────────────────────

async function customData(fx, profile) {
  const sets = [];
  const names = await fx.formNames();
  sets.push(await safeSet('recordCounts', 'Records on custom forms', async () => {
    if (!names) return { mode: 'counts', counts: {}, note: 'This server does not list form names' };
    const forms = names.filter(n => profile.customFormPrefixes.some(p => n.startsWith(p))).sort();
    const counts = {};
    for (const form of forms) {
      try { counts[form] = (await fx.entries(form, { fields: ['Submitter'] })).length; } catch (err) { counts[form] = `error: ${errMsg(err)}`; }
    }
    return { mode: 'counts', counts };
  }));
  sets.push(await safeSet('bundles', 'Innovation Studio record definitions', async () => {
    if (!names) return { mode: 'records', items: {}, note: 'This server does not list form names' };
    const forms = names.filter(n => profile.bundlePrefixes.some(p => n.startsWith(p)));
    return { mode: 'records', items: Object.fromEntries(forms.map(n => [n, { h: '' }])) };
  }));
  return { id: 'customData', title: 'Custom data and Innovation Studio', sets };
}

// ── Digital Workplace ────────────────────────────────────────────────────────

async function dwp(fx, profile) {
  const isMine = nameMatcher(profile.nameTokens);
  const sets = [];
  let subtenantId = null;
  sets.push(await safeSet('subtenant', 'DWP subtenant', async () => {
    const rows = (await fx.entries('dwp:Subtenant')).filter(r => String(r.Name || '').toLowerCase() === profile.company.toLowerCase());
    subtenantId = rows[0]?.ID || null;
    return { mode: 'records', items: toItems(rows, r => r.Name, { keep: ['Status', 'External'] }).items };
  }));
  const belongs = (r, nameField) => mentions(r, profile.company) || (subtenantId && mentions(r, subtenantId)) || isMine(r[nameField]);

  sets.push(await safeSet('services', 'Catalog services', async () => {
    const rows = (await fx.entries('myit-sb:mp_product_products')).filter(r => belongs(r, 'name'));
    return { mode: 'records', items: toItems(rows, r => r.name || r.Name, { keep: ['status', 'Status'] }).items };
  }));
  sets.push(await safeSet('pages', 'Pages', async () => {
    const rows = (await fx.entries('dwp:Page', { fields: ['PageName', 'PageStatus', 'SubTenantId'] }))
      .filter(r => (subtenantId && r.SubTenantId === subtenantId) || mentions(r, profile.company) || isMine(r.PageName));
    return { mode: 'counts', counts: countBy(rows, r => `${r.PageName} (${r.PageStatus})`) };
  }));
  const countSets = [['branding', 'Branding configurations', 'dwp:BrandingConfiguration'], ['embedded', 'Embedded app configurations', 'dwp:EmbeddedAppConf'],
    ['catalogCompany', 'Catalog company', 'myit-sb:Company'], ['peopleGroups', 'Catalog people groups', 'myit-sb:PeopleGroup']];
  for (const [id, title, form] of countSets) {
    sets.push(await safeSet(id, title, async () => {
      const rows = (await fx.entries(form)).filter(r => belongs(r, 'Name'));
      return { mode: 'counts', counts: { [title]: rows.length } };
    }));
  }
  return { id: 'dwp', title: 'Digital Workplace', sets };
}

// ── CMDB ─────────────────────────────────────────────────────────────────────

async function cmdb(fx, profile) {
  const sets = [];
  sets.push(await safeSet('breakdown', 'CIs by class, dataset and status', async () => {
    const rows = await fx.entries('AST:BaseElement', {
      q: `'Company'=${quote(profile.company)}`,
      fields: ['Name', 'Class Id', 'Data Set Id', 'AssetLifecycleStatus', 'Mark As Deleted']
    });
    const counts = countBy(rows, r => `${r['Class Id']} | ${r['Data Set Id']} | ${r.AssetLifecycleStatus || '(blank)'}${r['Mark As Deleted'] === 'Yes' ? ' | marked deleted' : ''}`);
    // live person CIs that share a name: a sign of repeated people loads
    const livePeople = rows.filter(r => r['Class Id'] === 'BMC_PERSON' && r['Data Set Id'] === 'BMC.ASSET' && r['Mark As Deleted'] !== 'Yes');
    const names = countBy(livePeople, r => String(r.Name).toLowerCase());
    counts['(check) Extra live person CIs with the same name'] = Object.values(names).reduce((a, n) => a + (n > 1 ? n - 1 : 0), 0);
    counts['(total) All CI rows, every dataset'] = rows.length;
    return { mode: 'counts', counts };
  }));
  return { id: 'cmdb', title: 'CMDB', sets };
}

const SECTIONS = [
  ['foundation', 'Foundation and configuration', foundation],
  ['people', 'People', people],
  ['supportGroups', 'Support groups', supportGroups],
  ['slm', 'SLM and business hours', slm],
  ['customFields', 'Custom fields on shared forms', customFields],
  ['workflowFilters', 'Workflow: filters', workflowFilters],
  ['workflowActiveLinks', 'Workflow: active links', workflowActiveLinks],
  ['workflowEscalations', 'Workflow: escalations', workflowEscalations],
  ['workflowObjects', 'Forms, menus, guides and views', workflowObjects],
  ['customData', 'Custom data and Innovation Studio', customData],
  ['dwp', 'Digital Workplace', dwp],
  ['cmdb', 'CMDB', cmdb]
];

const SECTION_IDS = SECTIONS.map(([id]) => id);

async function collectSection(fx, profile, sectionId) {
  const s = SECTIONS.find(([id]) => id === sectionId);
  if (!s) {
    const err = new Error(`Unknown section "${sectionId}". Known: ${SECTION_IDS.join(', ')}`);
    err.status = 400;
    throw err;
  }
  const started = Date.now();
  const out = await s[2](fx, profile);
  return { ...out, ms: Date.now() - started };
}

module.exports = { SECTIONS: SECTIONS.map(([id, title]) => ({ id, title })), SECTION_IDS, collectSection, cleanValues };
