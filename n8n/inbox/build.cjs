// Prints n8n Workflow SDK code for "Static OS - Messages": node n8n/inbox/build.cjs <credential id of Meta Page Token>
// HOOK_PATH and CHECK_WORD stay in n8n only (this repository is public).
const fs = require('fs');
const J = JSON.stringify;
const rd = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
const PATH = process.env.HOOK_PATH || 'static-messages-SECRET-ADDRESS-KEPT-IN-N8N';
const WORD = process.env.CHECK_WORD || 'CHECK-WORD-KEPT-IN-N8N';
const CRED = process.argv[2];
const META = CRED ? `credentials: { httpHeaderAuth: { id: ${J(CRED)}, name: 'Meta Page Token' } }, ` : `credentials: { httpHeaderAuth: newCredential('Meta Page Token') }, `;
const FB = "{ googleApi: { id: 'P1HrSWrwsJZy44Ur', name: 'PosterPilot Firebase' } }";
const DB = 'https://firestore.googleapis.com/v1/projects/poster-pilot-8d35e/databases/(default)/documents';
const GRAPH = 'https://graph.facebook.com/v26.0/242283423247894/conversations';
const FIELDS = 'id,updated_time,link,participants,messages.limit(20){id,created_time,from,message,sticker,attachments{id,mime_type,name,size,image_data,video_data,file_url},shares{link,name}}';
const code = (name, file) => `node({ type: 'n8n-nodes-base.code', version: 2, config: { name: ${J(name)}, parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${J(rd(file))} } } })`;
const q = o => `{ parameters: [ ${Object.entries(o).map(([k, v]) => `{ name: '${k}', value: ${v.startsWith('{{') ? `expr(${J(v)})` : J(v)} }`).join(', ')} ] }`;
const meta = (name, query, more = '') => `node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: ${J(name)}, retryOnFail: true, maxTries: 3, waitBetweenTries: 3000, ${META}parameters: { method: 'GET', url: '${GRAPH}', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendQuery: true, queryParameters: ${q(query)}, options: { timeout: 60000${more} } } } })`;
const pages = `, pagination: { pagination: { paginationMode: 'responseContainsNextURL', nextURL: expr('{{ $response.body.paging?.next }}'), paginationCompleteWhen: 'other', completeExpression: expr('{{ !$response.body.paging?.next || $response.body.data.some(c => Date.parse(c.updated_time) < Date.now() - 604800000) }}'), limitPagesFetched: true, maxRequests: 20, requestInterval: 500 } }`;
const post = (name, path, body, more) => `node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: ${J(name)}, ${more}credentials: ${FB}, parameters: { method: 'POST', url: '${DB}${path}', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: expr(${J(body)}), options: { timeout: 60000 } } } })`;
console.log(`import { workflow, node, trigger, newCredential, expr } from '@n8n/workflow-sdk';
const check = trigger({ type: 'n8n-nodes-base.webhook', version: 2, config: { name: 'Meta checks the address', parameters: { httpMethod: 'GET', path: ${J(PATH)}, responseMode: 'responseNode', options: {} } } });
const answer = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.1, config: { name: 'Answer the check', parameters: { respondWith: 'text', responseBody: expr(${J(`{{ $json.query['hub.verify_token'] === '${WORD}' ? $json.query['hub.challenge'] : 'no' }}`)}), options: {} } } });
const hook = trigger({ type: 'n8n-nodes-base.webhook', version: 2, config: { name: 'New message', parameters: { httpMethod: 'POST', path: ${J(PATH)}, responseMode: 'onReceived', options: {} } } });
const who = ${code('Who wrote', 'hook.js')};
const chat = ${meta('Read this chat', { platform: '{{ $json.pf }}', user_id: '{{ $json.person }}', fields: FIELDS })};
const timer = trigger({ type: 'n8n-nodes-base.scheduleTrigger', version: 1.2, config: { name: 'Every 5 minutes', parameters: { rule: { interval: [ { field: 'minutes', minutesInterval: 5 } ] } } } });
const fb = ${meta('Newest Messenger chats', { platform: 'messenger', limit: '15', fields: FIELDS })};
const ig = ${meta('Newest Instagram chats', { platform: 'instagram', limit: '15', fields: FIELDS })};
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Import the past week (manual)' } });
const fbAll = ${meta('Messenger chats of the week', { platform: 'messenger', limit: '25', fields: FIELDS }, pages)};
const igAll = ${meta('Instagram chats of the week', { platform: 'instagram', limit: '25', fields: FIELDS }, pages)};
const pack = ${code('Which chats changed', 'pack.js')};
const docs = ${post('Read saved chats', ':batchGet', '{{ JSON.stringify({ documents: $json.docs }) }}', 'retryOnFail: true, maxTries: 3, waitBetweenTries: 2000, ')};
const decide = ${code('Add the new messages', 'decide.js')};
const save = ${post('Save the chats', ':commit', '{{ JSON.stringify({ writes: $json.writes || [] }) }}', "onError: 'continueRegularOutput', ")};
const keep = ${code('Remember', 'remember.js')};
export default workflow('messages', 'Static OS - Messages')
  .add(check).to(answer)
  .add(hook).to(who).to(chat).to(pack).to(docs).to(decide).to(save).to(keep)
  .add(timer).to(fb).to(pack)
  .add(timer).to(ig).to(pack)
  .add(manual).to(fbAll).to(pack)
  .add(manual).to(igAll).to(pack)
;
`);
