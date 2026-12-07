const RU = 'The Rockefeller University';

// A small Dev and Prod, shaped like the real Rockefeller findings.

function devTables() {
  return {
    'COM:Company': [{ Company: RU, 'Company Type': 'Operating Company', Status: 'Enabled', 'Create Date': '2024-01-01T00:00:00.000+0000' }],
    'CTM:People Organization': [{ Company: RU, Organization: 'IT', Department: 'BT' }],
    'SIT:Site Company Association': [{ Company: RU, Region: 'North America', 'Site Group': 'United States', Site: 'New York' }],
    'WOI:Template': [{ Company: RU, 'Template Name': 'DWP_AV_Events' }, { Company: RU, 'Template Name': 'Test IT Work Order Template_RF' }],
    'CTM:People': [
      { Company: RU, 'Full Name': 'Jai Kasturi', 'Remedy Login ID': 'jkasturi', 'Profile Status': 'Enabled', 'Support Staff': 'Yes' },
      { Company: RU, 'Full Name': 'Pat User', 'Remedy Login ID': '', 'Profile Status': 'Enabled', 'Support Staff': 'No' }
    ],
    'CTM:Support Group': [{ Company: RU, 'Support Organization': 'BT Support', 'Support Group Name': 'AV', 'Support Group ID': 'SGP000000000101' }],
    'CTM:Support Group Association': [{ 'Support Group ID': 'SGP000000000101', 'Full Name': 'Jai Kasturi', 'Login ID': 'jkasturi', 'Support Group Association Role': 'Member' }],
    'CTM:SupportGroupFunctionalRole': [{ 'Support Group ID': 'SGP000000000101', 'Login ID': 'jkasturi', 'Functional Role': 'CAB-Manager' }],
    'SLM:ServiceTarget': [
      { Title: 'RF Incident Response - Low', SLMGoalType: 'Incident Response Time', TargetHours: '16', TermsAndConditions: `'Contact Company' = "${RU}"` },
      { Title: 'Other customer SLT', SLMGoalType: 'Incident Response Time', TargetHours: '4', TermsAndConditions: `'Contact Company' = "Germania"` }
    ],
    'Business Time Shared Entity': [{ 'Entity Title': RU, 'Entity ID': 'E1' }],
    'Business Segment-Entity Association': [{ 'Entity ID': 'E1', 'Segment ID': 'S1' }],
    'Business Time Segment': [{ ID: 'S1', Description: 'Off Weekends EST', 'Start Date': '2024-06-02', Level: 2, Timezone: 'Eastern Standard Time - America/New_York' }],
    'AR System Metadata: arschema': [
      { 'Schema ID': 10, name: 'WOI:WorkOrder', numFields: 900, numVuis: 4 },
      { 'Schema ID': 20, name: 'NN:CGB:Subscription', numFields: 120, numVuis: 1 },
      { 'Schema ID': 21, name: 'NN:CGB:AdminConsole_POC', numFields: 40, numVuis: 1 }
    ],
    'AR System Metadata: filter': [
      { name: 'NN:WOI:CGB:WorkOrder_CalculateHourlyCharge', 'Filter ID': 1, enable: 1, numActions: 2, numElses: 0, queryShort: 'q1', fOrder: 500, lastChanged: 'nfoy' },
      { name: 'CGB:SUB:Audit', 'Filter ID': 2, enable: 1, numActions: 1, numElses: 0, queryShort: 'q2', fOrder: 900, lastChanged: 'nfoy' },
      { name: 'NN:SUB:NoTokenButOnCustomForm', 'Filter ID': 3, enable: 1, numActions: 1, numElses: 0, queryShort: 'q3', fOrder: 100, lastChanged: 'nfoy' },
      { name: 'SRS:IME:Import_PerformPostStagingTasks', 'Filter ID': 4, enable: 1, numActions: 1, numElses: 0, queryShort: 'q4', fOrder: 100, lastChanged: 'ARSERVER' }
    ],
    'AR System Metadata: filter_mapping': [
      { schemaId: 10, filterId: 1 }, { schemaId: 20, filterId: 2 }, { schemaId: 20, filterId: 3 }
    ],
    'AR System Metadata: vui': [{ schemaId: 10, vuiName: 'SV_View' }, { schemaId: 10, vuiName: 'RF_CB_View' }, { schemaId: 10, vuiName: 'SV_View_fr' }],
    'AST:BaseElement': [
      { Company: RU, Name: 'jkasturi', 'Class Id': 'BMC_PERSON', 'Data Set Id': 'BMC.ASSET', AssetLifecycleStatus: 'Deployed' },
      { Company: RU, Name: 'jkasturi', 'Class Id': 'BMC_PERSON', 'Data Set Id': 'BMC.ASSET', AssetLifecycleStatus: 'Deployed' },
      { Company: RU, Name: 'old', 'Class Id': 'BMC_PERSON', 'Data Set Id': 'BMC.ASSET', AssetLifecycleStatus: 'Delete', 'Mark As Deleted': 'Yes' }
    ],
    'NN:CGB:Subscription': [{ Submitter: 'nfoy' }, { Submitter: 'nfoy' }],
    'dwp:Subtenant': [{ Name: RU, ID: 'ST1', Status: 'Enabled' }],
    'myit-sb:mp_product_products': [{ name: 'I Have an Issue_RF', status: 'Staged' }, { name: 'Guest Wifi', status: 'Staged', company: RU }, { name: 'Someone else', status: 'Staged' }],
    'dwp:Page': [{ PageName: 'Rockefeller Service Center', PageStatus: 'ACTIVE', SubTenantId: 'ST1' }]
  };
}

function prodTables() {
  const t = devTables();
  t['SIT:Site Company Association'] = [];
  t['WOI:Template'] = [];
  t['CTM:SupportGroupFunctionalRole'] = [];
  t['SLM:ServiceTarget'][0] = { ...t['SLM:ServiceTarget'][0], SLMGoalType: 'Incident Resolution Time', TargetHours: '6' };
  t['Business Time Segment'][0] = { ...t['Business Time Segment'][0], Level: 3, Timezone: 'Eastern Standard Time - America/Indianapolis' };
  t['AR System Metadata: filter'] = t['AR System Metadata: filter'].filter(r => r['Filter ID'] !== 1).map(r => (r['Filter ID'] === 2 ? { ...r, enable: 0 } : r));
  t['AST:BaseElement'] = t['AST:BaseElement'].slice(0, 1);
  t['NN:CGB:Subscription'] = [];
  t['myit-sb:mp_product_products'] = [];
  t['dwp:Page'] = [];
  return t;
}

module.exports = { RU, devTables, prodTables };
