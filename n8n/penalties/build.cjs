// Prints n8n Workflow SDK code for "Static OS - Automatic penalties":
//   node n8n/penalties/bundle.mjs && node n8n/penalties/build.cjs
// The code nodes carry planner.bundle.js (the app's src/data/autopen.ts and what it uses) in front of their own code.
const fs = require('fs');
const J = JSON.stringify;
const R = (f) => fs.readFileSync(__dirname + '/' + f, 'utf8');
const FB = "{ googleApi: { id: 'P1HrSWrwsJZy44Ur', name: 'PosterPilot Firebase' } }";
const FS = "https://firestore.googleapis.com/v1/projects/{{ $('Settings').first().json.projectId }}/databases/(default)/documents";
const code = (name, file, ap = true) => `node({ type: 'n8n-nodes-base.code', version: 2, config: { name: '${name}', parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${J((ap ? R('planner.bundle.js') + '\n' : '') + R(file))} } } })`;
const http = (name, url, body) => `node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: '${name}', executeOnce: true, credentials: ${FB}, parameters: { method: 'POST', url: expr(${J(url)}), authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: expr(${J(body)}), options: { timeout: 60000 } } } })`;
const doc = (x) => `'projects/' + $('Settings').first().json.projectId + '/databases/(default)/documents/${x}'`;
const iff = (name, value) => `ifElse({ version: 2.2, config: { name: '${name}', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 }, conditions: [ { id: 'c1', leftValue: expr(${J(value)}), rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } } ], combinator: 'and' }, options: {} } } })`;
console.log(`import { workflow, node, trigger, ifElse, expr } from '@n8n/workflow-sdk';
const daily = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.2, config: { name: 'Every morning 6:15 (Cairo)', parameters: { rule: { interval: [ { field: 'cronExpression', expression: '15 6 * * *' } ] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Run Now (manual)' } });
const settings = node({ type: 'n8n-nodes-base.set', version: 3.4, config: { name: 'Settings', parameters: { mode: 'manual', assignments: { assignments: [
  { id: 's-p', name: 'projectId', value: 'poster-pilot-8d35e', type: 'string' },
  { id: 's-t', name: 'testFrom', value: ${J(process.env.TEST_FROM || '')}, type: 'string' },
  { id: 's-d', name: 'dryRun', value: ${process.env.DRY === '1'}, type: 'boolean' }
] } } } });
const read = ${http('Read rules, shifts, last run', FS + ':batchGet', `{{ JSON.stringify({ documents: [${['hr/penalties', 'hr/settings', 'hr/shifts', 'hr/autopen'].map(doc).join(', ')}] }) }}`)};
const which = ${code('Which days', 'which.js', false)};
const go = ${iff('Anything to check?', "{{ $json.go }}")};
const leaves = ${http('Read waiting days off', FS + ':runQuery', `{{ JSON.stringify({ structuredQuery: { from: [{ collectionId: 'leaves' }], where: { fieldFilter: { field: { fieldPath: 'state' }, op: 'EQUAL', value: { stringValue: 'pending' } } }, select: { fields: [{ fieldPath: 'uid' }, { fieldPath: 'from' }, { fieldPath: 'to' }] } } }) }}`)};
const months = ${http('Read attendance months', FS + ':batchGet', "{{ JSON.stringify({ documents: $('Which days').first().json.names }) }}")};
const plan = ${code('Plan penalties', 'plan.js')};
const save = ${iff('Save?', "{{ $json.save }}")};
const write = ${http('Save', FS + ':batchWrite', "{{ JSON.stringify({ writes: $json.writes }) }}")};
export default workflow('auto-penalties', 'Static OS - Automatic penalties')
  .add(daily).to(settings).to(read).to(which).to(go.onTrue(leaves.to(months).to(plan).to(save.onTrue(write))))
  .add(manual).to(settings);
`);
