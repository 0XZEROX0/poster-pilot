// Prints n8n Workflow SDK code for "Static OS - Attendance device": node n8n/attendance/build.cjs
// (no node on the server: tar c n8n/attendance | docker exec -i n8n sh -c 'cd /tmp && tar x && node n8n/attendance/build.cjs')
const fs = require('fs');
const J = JSON.stringify;
const R = (f) => J(fs.readFileSync(__dirname + '/' + f, 'utf8'));
const FB = "{ googleApi: { id: 'P1HrSWrwsJZy44Ur', name: 'PosterPilot Firebase' } }";
const FS = "https://firestore.googleapis.com/v1/projects/{{ $('Settings').first().json.projectId }}/databases/(default)/documents";
const code = (name, file) => `node({ type: 'n8n-nodes-base.code', version: 2, config: { name: '${name}', parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${R(file)} } } })`;
const http = (name, method, url, body, extra = '') => `node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: '${name}', executeOnce: true, ${extra} credentials: ${FB}, parameters: { method: '${method}', url: expr(${J(url)}), authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: expr(${J(body)}), options: { timeout: 60000 } } } })`;
console.log(`import { workflow, node, trigger, ifElse, expr } from '@n8n/workflow-sdk';
const every = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.2, config: { name: 'Every 2 minutes', parameters: { rule: { interval: [ { field: 'minutes', minutesInterval: 2 } ] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Run Now (manual)' } });
const settings = node({ type: 'n8n-nodes-base.set', version: 3.4, config: { name: 'Settings', parameters: { mode: 'manual', assignments: { assignments: [
  { id: 's-p', name: 'projectId', value: 'poster-pilot-8d35e', type: 'string' },
  { id: 's-b', name: 'bridge', value: 'http://127.0.0.1:8370', type: 'string' },
  { id: 's-f', name: 'backfillFrom', value: '2026-11-01', type: 'string' },
  { id: 's-d', name: 'dayStartsAt', value: 5, type: 'number' },
  { id: 's-n', name: 'devName', value: 'face-device', type: 'string' },
  { id: 's-r', name: 'dryRun', value: false, type: 'boolean' }
] } } } });
const read = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Read the device', onError: 'continueRegularOutput', alwaysOutputData: true, executeOnce: true, parameters: { method: 'GET', url: expr("{{ $json.bridge }}/sync?since={{ Math.max(Date.parse($json.backfillFrom + 'T00:00:00+02:00'), Date.now() - 40 * 86400000) }}"), options: { timeout: 90000 } } } });
const plan = ${code('What changed', 'plan.js')};
const people = ${http('Read matches and shifts', 'POST', FS + ':batchGet', "{{ JSON.stringify({ documents: ['hr/device', 'hr/shifts'].map(x => 'projects/' + $('Settings').first().json.projectId + '/databases/(default)/documents/' + x) }) }}")};
const members = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Read members (once a day)', executeOnce: true, onError: 'continueRegularOutput', alwaysOutputData: true, credentials: ${FB}, parameters: { method: 'GET', url: expr(${J(FS + "/{{ $('What changed').first().json.needMembers ? 'members?pageSize=300&mask.fieldPaths=name&mask.fieldPaths=email' : 'hr/device?mask.fieldPaths=sync' }}")}), authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', options: { timeout: 60000 } } } });
const match = ${code('Match and pick documents', 'match.js')};
const days = ${http('Read attendance months', 'POST', FS + ':batchGet', "{{ JSON.stringify({ documents: $json.names }) }}")};
const writes = ${code('Plan the writes', 'writes.js')};
const save = ${http('Save', 'POST', FS + ':batchWrite', "{{ JSON.stringify({ writes: $json.writes }) }}")};
const dry = ifElse({ version: 2.2, config: { name: 'Dry run?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 }, conditions: [ { id: 'd1', leftValue: expr("{{ $('Settings').first().json.dryRun }}"), rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } } ], combinator: 'and' }, options: {} } } });
const remember = ${code('Remember', 'remember.js')};
export default workflow('attendance-device', 'Static OS - Attendance device')
  .add(every).to(settings).to(read).to(plan).to(people).to(members).to(match).to(days).to(writes).to(dry.onFalse(save.to(remember)))
  .add(manual).to(settings);
`);
