// Prints n8n Workflow SDK code for "Static OS - Price list competitor check": node build.cjs
// The Check products node is check-head.js + match.js (readers and rules) + shops.js (the shop list kept in the app and
// the readers for added shops) + check-tail.js. The offers check (cBTEsBYTVhNS8p7q) uses the same middle part:
// node build.cjs --code offers  prints its "Check competitor prices" node; --code check / --code plan the others here.
const fs = require('fs');
const rd = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
const J = JSON.stringify;
const FS = "{ googleApi: { id: 'P1HrSWrwsJZy44Ur', name: 'PosterPilot Firebase' } }";
const DB = 'https://firestore.googleapis.com/v1/projects/poster-pilot-8d35e/databases/(default)/documents';
const checkCode = rd('check-head.js') + '\n' + rd('match.js') + '\n' + rd('shops.js') + '\n' + rd('check-tail.js');
const offersCode = rd('offers-head.js') + rd('match.js') + '\n' + rd('shops.js') + rd('offers-tail.js');
if (process.argv[2] === '--code') { require('fs').writeSync(1, process.argv[3] === 'plan' ? rd('plan.js') : process.argv[3] === 'offers' ? offersCode : checkCode); process.exit(0); }
console.log(`import { workflow, node, trigger, splitInBatches, nextBatch, expr } from '@n8n/workflow-sdk';
const daily = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.2, config: { name: 'Every day 12 PM', parameters: { rule: { interval: [ { field: 'days', daysInterval: 1, triggerAtHour: 12, triggerAtMinute: 0 } ] } } } });
const asked = trigger({ type: 'n8n-nodes-base.executeWorkflowTrigger', version: 1.1, config: { name: 'When app asks', notes: 'The app engine starts this right after someone presses Check again on a price list product.', parameters: { inputSource: 'passthrough' } } });
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Run Now (manual)' } });
const settings = node({ type: 'n8n-nodes-base.set', version: 3.4, config: { name: 'Settings', executeOnce: true, parameters: { mode: 'manual', assignments: { assignments: [ { id: 'cfg-limit', name: 'limit', value: 0, type: 'number' }, { id: 'cfg-version', name: 'matchVersion', value: 19, type: 'number' } ] } } } });
const shops = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Read shop list', executeOnce: true, alwaysOutputData: true, onError: 'continueRegularOutput', credentials: ${FS}, parameters: { method: 'GET', url: '${DB}/catalog/shops', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', options: { timeout: 30000 } } } });
const read = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Read price list', executeOnce: true, retryOnFail: true, maxTries: 3, waitBetweenTries: 3000, credentials: ${FS}, parameters: { method: 'GET', url: '${DB}/prices?pageSize=100', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', options: { timeout: 60000 } } } });
const plan = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Plan', parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${J(rd('plan.js'))} } } });
const loop = splitInBatches({ version: 3, config: { name: 'A few at a time', parameters: { batchSize: 6, options: {} } } });
const check = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Check products', parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${J(checkCode)} } } });
const save = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Save to the price list', retryOnFail: true, maxTries: 3, waitBetweenTries: 3000, credentials: ${FS}, parameters: { method: 'POST', url: '${DB}:batchWrite', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: expr('{{ { writes: $json.writes } }}'), options: { timeout: 60000 } } } });
export default workflow('static-os-price-list-check', 'Static OS - Price list competitor check')
  .add(daily).to(settings)
  .add(asked).to(settings)
  .add(manual).to(settings)
  .add(settings).to(shops).to(read).to(plan).to(loop.onEachBatch(check.to(save.to(nextBatch(loop)))));
`);
