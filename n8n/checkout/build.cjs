// Prints n8n Workflow SDK code for "Static OS - Checkout leads": node n8n/checkout/build.cjs <data table id>
const fs = require('fs');
const J = JSON.stringify;
const rd = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
const TABLE = process.argv[2] || 'DATA-TABLE-ID';
const DT = `{ __rl: true, mode: 'id', value: ${J(TABLE)}, cachedResultName: 'Static OS - checkout leads' }`;
const FB = "{ googleApi: { id: 'P1HrSWrwsJZy44Ur', name: 'PosterPilot Firebase' } }";
const WP = "{ httpBasicAuth: { id: 'TgWUqdCSPwgd3QRk', name: 'Static website (WordPress login)' } }";
const DB = 'https://firestore.googleapis.com/v1/projects/poster-pilot-8d35e/databases/(default)/documents';
const code = (name, file) => `node({ type: 'n8n-nodes-base.code', version: 2, config: { name: ${J(name)}, parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${J(rd(file))} } } })`;
const post = (name, path, body, retry) => `node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: ${J(name)}, ${retry ? 'retryOnFail: true, maxTries: 3, waitBetweenTries: 3000, ' : ''}credentials: ${FB}, parameters: { method: 'POST', url: '${DB}${path}', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: expr(${J(body)}), options: { timeout: 60000 } } } })`;
const cols = ['rowId', 'sig', 'leadId', 'person'];
console.log(`import { workflow, node, trigger, ifElse, expr } from '@n8n/workflow-sdk';
const timer = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.2, config: { name: 'Every 5 minutes', parameters: { rule: { interval: [ { field: 'minutes', minutesInterval: 5 } ] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Run Now (manual)' } });
const known = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'What we know', alwaysOutputData: true, parameters: { resource: 'row', operation: 'get', dataTableId: ${DT}, matchType: 'anyCondition', filters: { conditions: [] }, returnAll: true } } });
const read = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Read the website list', executeOnce: true, retryOnFail: true, maxTries: 3, waitBetweenTries: 5000, credentials: ${WP}, parameters: { method: 'GET', url: 'https://static-eg.com/wp-json/static-os/v1/checkout-followup', authentication: 'genericCredentialType', genericAuthType: 'httpBasicAuth', sendQuery: true, queryParameters: { parameters: [ { name: 'known', value: expr("{{ ($('What we know').all().find(i => i.json.rowId === '_hash') || { json: {} }).json.sig || '' }}") }, { name: 't', value: expr('{{ Date.now() }}') } ] }, options: { timeout: 30000 } } } });
const plan = ${code('What changed', 'plan.js')};
const docs = ${post('Read these leads', ':batchGet', '{{ JSON.stringify({ documents: $json.docs }) }}', true)};
const decide = ${code('Decide leads', 'decide.js')};
const any = ifElse({ version: 2.2, config: { name: 'Anything to save?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 }, conditions: [ { id: 'save', leftValue: expr('{{ $json.save }}'), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } } ], combinator: 'and' }, options: {} } } });
const save = ${post('Save the leads', ':batchWrite', '{{ JSON.stringify({ writes: $json.writes }) }}', false)};
const rows = ${code('What to remember', 'remember.js')};
const keep = node({ type: 'n8n-nodes-base.dataTable', version: 1.1, config: { name: 'Remember', parameters: { resource: 'row', operation: 'upsert', dataTableId: ${DT}, matchType: 'allConditions', filters: { conditions: [ { keyName: 'rowId', condition: 'eq', keyValue: expr('{{ $json.rowId }}') } ] }, columns: { mappingMode: 'defineBelow', value: { ${cols.map(c => `${c}: expr('{{ $json.${c} }}')`).join(', ')} }, matchingColumns: [], schema: [ ${cols.map(c => `{ id: '${c}', displayName: '${c}', required: false, defaultMatch: false, display: true, type: 'string', canBeUsedToMatch: true }`).join(', ')} ] }, options: {} } } });
export default workflow('checkout-leads', 'Static OS - Checkout leads')
  .add(timer).to(known).to(read).to(plan).to(docs).to(decide).to(any.onTrue(save.to(rows)).onFalse(rows))
  .add(manual).to(known)
  .add(rows).to(keep)
;
`);
