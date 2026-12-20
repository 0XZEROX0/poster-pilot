// Prints n8n Workflow SDK code for "Static OS - Design page": node design-page-hook.cjs > design-page.sdk.js
// The app's "Edit by hand" editor asks { token, id } for the saved page of a post's poster (AI Designs / Editable pages /
// page-<id>.html, kept by the poster workflow's 'Hand edit: Page copy'). A signed-in member only. Answers the HTML, or
// 404 { ok: false, error: 'missing' } when the poster was made before pages were kept.
const fs = require('fs');
const rd = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
const J = JSON.stringify;
const FS = "{ googleApi: { id: 'P1HrSWrwsJZy44Ur', name: 'PosterPilot Firebase' } }";
const DRIVE = "{ googleDriveOAuth2Api: { id: 'DGga87o4UiwLGddI', name: 'Google Drive account' } }";
const ORIGIN = 'https://0xzerox0.github.io';
const FOLDER = '1YJ43m1m2vHUbtVxtXFWvsmQoZrnMScT5';
const KEY = 'AIzaSyAKE9xRlRdLBu3DUr6R2mtE5_duDWX1-3Q';
const iff = (v, name, cond) => `const ${v} = ifElse({ version: 2.2, config: { name: ${J(name)}, parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [ { leftValue: expr(${J('{{ ' + cond + ' }}')}), operator: { type: 'boolean', operation: 'true', singleValue: true } } ], combinator: 'and' } } } });`;
const code = (v, name, src) => `const ${v} = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: ${J(name)}, parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${J(src)} } } });`;
const answer = (v, name, body, codeNo) => `const ${v} = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.4, config: { name: ${J(name)}, parameters: { respondWith: 'json', responseBody: expr(${J('{{ ' + body + ' }}')}), options: { ${codeNo ? 'responseCode: ' + codeNo + ', ' : ''}responseHeaders: { entries: [ { name: 'Access-Control-Allow-Origin', value: '${ORIGIN}' } ] } } } } });`;
console.log(`import { workflow, node, trigger, ifElse, expr } from '@n8n/workflow-sdk';
const hook = trigger({ type: 'n8n-nodes-base.webhook', version: 2, config: { name: 'Page from the app', notes: 'The app asks { token, id } for the saved poster page of post id. A signed-in member only.', parameters: { httpMethod: 'POST', path: 'static-os-design-page', responseMode: 'responseNode', options: { allowedOrigins: '${ORIGIN}', onlyRunIf: "={{ typeof $json.body?.token === 'string' && $json.body.token.length > 200 && $json.body.token.length < 5000 }}" } } } });
const who = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Who is asking', onError: 'continueRegularOutput', parameters: { method: 'POST', url: 'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${KEY}', sendHeaders: true, headerParameters: { parameters: [ { name: 'Referer', value: '${ORIGIN}/' } ] }, sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: expr("{{ { idToken: $('Page from the app').first().json.body.token } }}"), options: { timeout: 20000 } } } });
${iff('signedIn', 'Signed in?', '!!((($json.users || [])[0] || {}).localId)')}
const member = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Member', onError: 'continueRegularOutput', credentials: ${FS}, parameters: { method: 'GET', url: expr("https://firestore.googleapis.com/v1/projects/poster-pilot-8d35e/databases/(default)/documents/members/{{ (($json.users || [])[0] || {}).localId || 'nobody' }}"), authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', options: { timeout: 20000 } } } });
${code('check', 'Check request', rd('design-page-check.js'))}
${iff('ok', 'Request OK?', '$json.ok === true')}
${answer('refuse', 'Refuse', '{ ok: false, error: $json.error || "Not allowed" }', 403)}
const find = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Find page', retryOnFail: true, maxTries: 3, waitBetweenTries: 3000, credentials: ${DRIVE}, parameters: { method: 'GET', url: expr("https://www.googleapis.com/drive/v3/files?q='${FOLDER}'+in+parents+and+name+%3D+'{{ $json.name }}'+and+trashed+%3D+false&fields=files(id,modifiedTime)&orderBy=modifiedTime+desc"), authentication: 'predefinedCredentialType', nodeCredentialType: 'googleDriveOAuth2Api', options: { timeout: 30000 } } } });
${iff('has', 'Has page?', '!!((($json.files || [])[0] || {}).id)')}
const download = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Download page', retryOnFail: true, maxTries: 3, waitBetweenTries: 3000, credentials: ${DRIVE}, parameters: { method: 'GET', url: expr("https://www.googleapis.com/drive/v3/files/{{ $json.files[0].id }}?alt=media"), authentication: 'predefinedCredentialType', nodeCredentialType: 'googleDriveOAuth2Api', options: { timeout: 60000, response: { response: { responseFormat: 'text', outputPropertyName: 'data' } } } } } });
const page = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.4, config: { name: 'Answer page', parameters: { respondWith: 'text', responseBody: expr('{{ $json.data }}'), options: { responseHeaders: { entries: [ { name: 'Access-Control-Allow-Origin', value: '${ORIGIN}' }, { name: 'Content-Type', value: 'text/html; charset=utf-8' }, { name: 'Cache-Control', value: 'no-store' } ] } } } } });
${answer('missing', 'Answer missing', '{ ok: false, error: "missing" }', 404)}
export default workflow('static-os-design-page', 'Static OS - Design page')
  .add(hook).to(who).to(signedIn.onTrue(member).onFalse(refuse))
  .add(member).to(check).to(ok.onTrue(find).onFalse(refuse))
  .add(find).to(has.onTrue(download.to(page)).onFalse(missing));
`);
