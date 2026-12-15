// Prints n8n Workflow SDK code for "Static OS - New product pages": node n8n/webpage/build.cjs
const fs = require('fs');
const J = JSON.stringify;
const R = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
const FB = "{ googleApi: { id: 'P1HrSWrwsJZy44Ur', name: 'PosterPilot Firebase' } }";
const FS = 'https://firestore.googleapis.com/v1/projects/poster-pilot-8d35e/databases/(default)/documents';
const MAKER = 'xaWdLQQXxzGR2ZB1';
const code = (name, src) => `node({ type: 'n8n-nodes-base.code', version: 2, config: { name: ${J(name)}, parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${J(src)} } } })`;
const get = (name, path) => `node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: ${J(name)}, executeOnce: true, retryOnFail: true, maxTries: 2, waitBetweenTries: 3000, credentials: ${FB}, parameters: { method: 'GET', url: ${J(FS + path)}, authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', options: { timeout: 60000 } } } })`;
const ifs = (name, left) => `ifElse({ version: 2.2, config: { name: ${J(name)}, parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 }, conditions: [ { id: ${J(name)}, leftValue: expr(${J(left)}), rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } } ], combinator: 'and' }, options: {} } } })`;
console.log(`import { workflow, node, trigger, ifElse, expr } from '@n8n/workflow-sdk';
const every = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.2, config: { name: 'Every 2 minutes', parameters: { rule: { interval: [ { field: 'minutes', minutesInterval: 2 } ] } } } });
const version = ${get('Read version', '/prices/_meta')};
const gate = ${code('Anything new?', R('gate.js'))};
const list = ${get('Read price list', '/prices?pageSize=100')};
const cat = ${get('Read website catalog', '/web/products')};
const plan = ${code('What to do', R('../website/match.js') + '\n' + R('plan.js'))};
const has = ${ifs('Anything to save?', '{{ $json.writes.length > 0 }}')};
const save = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Save to the app', retryOnFail: true, maxTries: 2, waitBetweenTries: 3000, credentials: ${FB}, parameters: { method: 'POST', url: ${J(FS + ':batchWrite')}, authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: expr('{{ { writes: $json.writes } }}'), options: { timeout: 60000 } } } });
const go = ${ifs('Make a page?', "{{ !!$('What to do').first().json.start }}")};
const pick = node({ type: 'n8n-nodes-base.set', version: 3.4, config: { name: 'Product to make', parameters: { mode: 'raw', jsonOutput: expr("{{ JSON.stringify($('What to do').first().json.start) }}"), options: {} } } });
const make = node({ type: 'n8n-nodes-base.executeWorkflow', version: 1.2, config: { name: 'Make product page', parameters: { source: 'database', workflowId: { __rl: true, mode: 'id', value: ${J(MAKER)} }, workflowInputs: { mappingMode: 'defineBelow', value: { cat: expr('{{ $json.cat }}'), pid: expr('{{ $json.pid }}'), name: expr('{{ $json.name }}'), brand: expr('{{ $json.brand }}'), type: expr('{{ $json.type }}'), specs: expr('{{ $json.specs }}'), link: expr('{{ $json.link }}') }, matchingColumns: [], schema: [ { id: 'cat', displayName: 'cat', type: 'string', required: false, display: true, canBeUsedToMatch: true, removed: false }, { id: 'pid', displayName: 'pid', type: 'string', required: false, display: true, canBeUsedToMatch: true, removed: false }, { id: 'name', displayName: 'name', type: 'string', required: false, display: true, canBeUsedToMatch: true, removed: false }, { id: 'brand', displayName: 'brand', type: 'string', required: false, display: true, canBeUsedToMatch: true, removed: false }, { id: 'type', displayName: 'type', type: 'string', required: false, display: true, canBeUsedToMatch: true, removed: false }, { id: 'specs', displayName: 'specs', type: 'string', required: false, display: true, canBeUsedToMatch: true, removed: false }, { id: 'link', displayName: 'link', type: 'string', required: false, display: true, canBeUsedToMatch: true, removed: false } ], attemptToConvertTypes: false, convertFieldsToString: true }, options: { waitForSubWorkflow: false } } } });
export default workflow('new-product-pages', 'Static OS - New product pages')
  .add(every).to(version).to(gate).to(list).to(cat).to(plan).to(has.onTrue(save.to(go.onTrue(pick.to(make)))));
`);
