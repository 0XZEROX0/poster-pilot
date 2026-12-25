// Prints n8n Workflow SDK code for "Static OS - WhatsApp": node n8n/inbox/build-whatsapp.cjs
// HOOK_PATH and CHECK_WORD stay in n8n only (this repository is public).
const fs = require('fs');
const J = JSON.stringify;
const PATH = process.env.HOOK_PATH || 'static-whatsapp-SECRET-ADDRESS-KEPT-IN-N8N';
const WORD = process.env.CHECK_WORD || 'CHECK-WORD-KEPT-IN-N8N';
const DB = 'https://firestore.googleapis.com/v1/projects/poster-pilot-8d35e/databases/(default)/documents';
const code = (name, file) => `node({ type: 'n8n-nodes-base.code', version: 2, config: { name: ${J(name)}, parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${J(fs.readFileSync(__dirname + '/' + file, 'utf8'))} } } })`;
const post = (name, path, body, more) => `node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: ${J(name)}, ${more}credentials: { googleApi: { id: 'P1HrSWrwsJZy44Ur', name: 'PosterPilot Firebase' } }, parameters: { method: 'POST', url: '${DB}${path}', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: expr(${J(body)}), options: { timeout: 60000 } } } })`;
const AGAIN = 'retryOnFail: true, maxTries: 5, waitBetweenTries: 3000, ';
const WRITES = '{{ JSON.stringify({ writes: $json.writes || [] }) }}';
console.log(`import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';
const check = trigger({ type: 'n8n-nodes-base.webhook', version: 2, config: { name: 'Meta checks the address', parameters: { httpMethod: 'GET', path: ${J(PATH)}, responseMode: 'responseNode', options: {} } } });
const answer = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.1, config: { name: 'Answer the check', parameters: { respondWith: 'text', responseBody: expr(${J(`{{ $json.query['hub.verify_token'] === '${WORD}' ? $json.query['hub.challenge'] : 'no' }}`)}), options: {} } } });
const hook = trigger({ type: 'n8n-nodes-base.webhook', version: 2, config: { name: 'New message', parameters: { httpMethod: 'POST', path: ${J(PATH)}, responseMode: 'onReceived', options: {} } } });
const read = ${code('WhatsApp messages', 'whatsapp.js')};
const pack = ${code('Which chats changed', 'whatsapp-pack.js')};
const docs = ${post('Read saved chats', ':batchGet', '{{ JSON.stringify({ documents: $json.docs }) }}', AGAIN)};
const decide = ${code('Add the new messages', 'decide.js')};
const save = ${post('Save the chats', ':commit', WRITES, "onError: 'continueRegularOutput', ")};
const again = ${code('Refused chats', 'whatsapp-again.js')};
const wait = node({ type: 'n8n-nodes-base.wait', version: 1.1, config: { name: 'Wait a moment', parameters: { amount: expr('{{ 1 + Math.floor(Math.random() * 8) }}'), unit: 'seconds' } } });
const names = ${code('Names from the phone', 'whatsapp-names.js')};
const saveNames = ${post('Save the names', ':commit', WRITES, AGAIN)};
const chats = ${post('Read their chats', ':batchGet', "{{ JSON.stringify({ documents: $('Names from the phone').item.json.docs, mask: { fieldPaths: ['name'] } }) }}", AGAIN)};
const noName = ${code('Chats without a name', 'whatsapp-name-chats.js')};
const nameThem = ${post('Name the chats', ':commit', WRITES, AGAIN)};
export default workflow('whatsapp', 'Static OS - WhatsApp')
  .add(check).to(answer)
  .add(hook).to(read).to(pack).to(docs).to(decide).to(save).to(again).to(wait).to(pack)
  .add(hook).to(names).to(saveNames).to(chats).to(noName).to(nameThem)
;
`);
