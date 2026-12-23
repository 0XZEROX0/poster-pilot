// Prints n8n Workflow SDK code for "Static OS - First comment": node build.cjs
const fs = require('fs');
const rd = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
const J = JSON.stringify;
const FS = "{ googleApi: { id: 'P1HrSWrwsJZy44Ur', name: 'PosterPilot Firebase' } }";
const META = "{ httpHeaderAuth: { id: 'mkgnFIzTWTgamXBY', name: 'Meta Page Token' } }";
const DB = 'https://firestore.googleapis.com/v1/projects/poster-pilot-8d35e/databases/(default)/documents';
// Posts whose first comment needs a look now: commentDue <= now (one read when there are none).
const QUERY = "={{ JSON.stringify({ structuredQuery: { from: [{ collectionId: 'posts' }], where: { fieldFilter: { field: { fieldPath: 'commentDue' }, op: 'LESS_THAN_OR_EQUAL', value: { integerValue: String(Date.now()) } } }, orderBy: [{ field: { fieldPath: 'commentDue' }, direction: 'ASCENDING' }], limit: 10 } }) }}";
console.log(`import { workflow, node, trigger, ifElse, expr } from '@n8n/workflow-sdk';
const timer = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.2, config: { name: 'Every 5 minutes', parameters: { rule: { interval: [ { field: 'minutes', minutesInterval: 5 } ] } } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Run Now (manual)' } });
const find = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Find posts with a comment to post', executeOnce: true, retryOnFail: true, maxTries: 3, waitBetweenTries: 3000, credentials: ${FS}, parameters: { method: 'POST', url: '${DB}:runQuery', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: ${J(QUERY)}, options: { timeout: 60000 } } } });
const plan = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Plan', parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${J(rd('plan.js'))} } } });
const check = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Is the post out?', onError: 'continueRegularOutput', credentials: ${META}, notes: 'Asks Facebook whether the post is published (a post without a Facebook id asks for the Page, so every post gets one answer).', parameters: { method: 'GET', url: expr('{{ $json.checkUrl }}'), authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', options: { timeout: 30000 } } } });
const calls = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Calls', parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${J(rd('calls.js'))} } } });
const ask = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Ask Facebook and Instagram', onError: 'continueRegularOutput', credentials: ${META}, notes: 'Posts, changes or deletes the comment. No retry: a lost answer would post the comment twice.', parameters: { method: expr('{{ $json.method }}'), url: expr('{{ $json.url }}'), authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: expr('{{ JSON.stringify($json.body) }}'), options: { timeout: 30000 } } } });
const save = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Save', parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${J(rd('save.js'))} } } });
const write = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Save on the posts', retryOnFail: true, maxTries: 3, waitBetweenTries: 3000, credentials: ${FS}, parameters: { method: 'POST', url: '${DB}:batchWrite', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: expr('{{ { writes: $json.writes } }}'), options: { timeout: 60000 } } } });
const pub = ifElse({ version: 2.2, config: { name: 'Page still hidden?', parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [ { leftValue: expr("{{ $('Save').first().json.publish }}"), operator: { type: 'boolean', operation: 'true', singleValue: true } } ], combinator: 'and' } } } });
const offers = node({ type: 'n8n-nodes-base.executeWorkflow', version: 1.2, config: { name: 'Make it public', executeOnce: true, onError: 'continueRegularOutput', parameters: { source: 'database', workflowId: { __rl: true, mode: 'id', value: 'VxHTLa1Rv6xqbgH8' }, mode: 'once', options: { waitForSubWorkflow: false } } } });
// Workflow settings (set after create): timezone Africa/Cairo, error workflow Static OS - Health XxYpVBwSu4KLRwCS, successful runs not saved.
export default workflow('static-os-first-comment', 'Static OS - First comment')
  .add(timer).to(find)
  .add(manual).to(find)
  .add(find).to(plan).to(check).to(calls).to(ask).to(save).to(write).to(pub.onTrue(offers));
`);
