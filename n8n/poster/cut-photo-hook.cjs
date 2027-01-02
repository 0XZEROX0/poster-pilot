// Prints n8n Workflow SDK code for "Static OS - Cut photo": node cut-photo-hook.cjs > cut-photo.sdk.js
// The app's "Edit by hand" editor asks { token, url, name, cut } for a photo of static-eg.com without its background, and gets the
// picture itself. A signed-in member only. The photo goes through the very same steps as in the poster workflow, so the poster made
// after Save has the same cut-out: 'Check Transparency', 'Clean Cut Out' and 'RAM: Keep Whole Photo' are word for word copies of its
// nodes (check-transparency.js, clean-cut-out.js, ram-keep-whole-photo.js: change them in both workflows). Those nodes read the
// photo's link and name from a node called 'Loop Over Items', so here the node that holds them has that name too.
const fs = require('fs');
const rd = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
const J = JSON.stringify;
const FS = "{ googleApi: { id: 'P1HrSWrwsJZy44Ur', name: 'PosterPilot Firebase' } }";
const ORIGIN = 'https://0xzerox0.github.io';
const KEY = 'AIzaSyAKE9xRlRdLBu3DUr6R2mtE5_duDWX1-3Q';
const iff = (v, name, cond) => `const ${v} = ifElse({ version: 2.2, config: { name: ${J(name)}, parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [ { leftValue: expr(${J('{{ ' + cond + ' }}')}), operator: { type: 'boolean', operation: 'true', singleValue: true } } ], combinator: 'and' } } } });`;
const code = (v, name, src, each) => `const ${v} = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: ${J(name)}, parameters: { mode: ${J(each ? 'runOnceForEachItem' : 'runOnceForAllItems')}, language: 'javaScript', jsCode: ${J(src)} } } });`;
const answer = (v, name, body, codeNo) => `const ${v} = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.4, config: { name: ${J(name)}, parameters: { respondWith: 'json', responseBody: expr(${J('{{ ' + body + ' }}')}), options: { responseCode: ${codeNo}, responseHeaders: { entries: [ { name: 'Access-Control-Allow-Origin', value: '${ORIGIN}' } ] } } } } });`;
const cutter = (v, name, url, id, cred) => `const ${v} = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: ${J(name)}, onError: 'continueErrorOutput', credentials: { httpHeaderAuth: { id: ${J(id)}, name: ${J(cred)} } }, parameters: { method: 'POST', url: ${J(url)}, authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendBody: true, contentType: 'binaryData', inputDataFieldName: 'data', options: { response: { response: { responseFormat: 'file' } }, timeout: 60000 } } } });`;
console.log(`import { workflow, node, trigger, ifElse, expr } from '@n8n/workflow-sdk';
const hook = trigger({ type: 'n8n-nodes-base.webhook', version: 2, config: { name: 'Photo from the app', notes: 'The app asks { token, url, name, cut } for a website photo without its background. A signed-in member only.', parameters: { httpMethod: 'POST', path: 'static-os-cut-photo', responseMode: 'responseNode', options: { allowedOrigins: '${ORIGIN}', onlyRunIf: "={{ typeof $json.body?.token === 'string' && $json.body.token.length > 200 && $json.body.token.length < 5000 }}" } } } });
const who = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Who is asking', onError: 'continueRegularOutput', parameters: { method: 'POST', url: 'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${KEY}', sendHeaders: true, headerParameters: { parameters: [ { name: 'Referer', value: '${ORIGIN}/' } ] }, sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: expr("{{ { idToken: $('Photo from the app').first().json.body.token } }}"), options: { timeout: 20000 } } } });
${iff('signedIn', 'Signed in?', '!!((($json.users || [])[0] || {}).localId)')}
const member = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Member', onError: 'continueRegularOutput', credentials: ${FS}, parameters: { method: 'GET', url: expr("https://firestore.googleapis.com/v1/projects/poster-pilot-8d35e/databases/(default)/documents/members/{{ (($json.users || [])[0] || {}).localId || 'nobody' }}"), authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', options: { timeout: 20000 } } } });
${code('check', 'Check request', rd('cut-photo-check.js'))}
${iff('ok', 'Request OK?', '$json.ok === true')}
${answer('refuse', 'Refuse', '{ ok: false, error: typeof $json.error === "string" && $json.error ? $json.error : "Not allowed" }', 403)}
const manual = trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Try it by hand' } });
${code('sample', 'Sample photo', rd('cut-photo-sample.js'))}
${code('loop', 'Loop Over Items', '// The photo to cut: { item_name, product_image_url, manual_link_input, cut_mode }. Named like the node of the poster workflow, which the copied nodes read.\nreturn $input.all();\n')}
const get = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Download Web Photo', onError: 'continueErrorOutput', parameters: { url: expr('{{ $json.product_image_url }}'), sendHeaders: true, headerParameters: { parameters: [ { name: 'User-Agent', value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' }, { name: 'Accept', value: 'image/png,image/jpeg,image/*;q=0.9,*/*;q=0.8' }, { name: 'Accept-Language', value: 'en-US,en;q=0.9' }, { name: 'Referer', value: 'https://static-eg.com/' } ] }, options: { response: { response: { responseFormat: 'file' } }, timeout: 30000 } } } });
${code('alpha', 'Check Transparency', rd('check-transparency.js'), true)}
${iff('already', 'Photo Already Transparent', '$json.already_cut_out === true')}
${cutter('cut', 'Cut Out Product', 'https://product-cutout.ahmedrstaticchatgpt.workers.dev/', 'RUifClMIkaRml4Qy', 'Cloudflare Workers AI')}
${cutter('cut2', 'Cut Out Product (Backup Account)', 'https://product-cutout.samyaboelyamin6.workers.dev/', 'ttGC33dWxpMJubC8', 'Cutout Worker (backup)')}
${code('clean', 'Clean Cut Out', rd('clean-cut-out.js'), true)}
${code('ram', 'RAM: Keep Whole Photo', rd('ram-keep-whole-photo.js'), true)}
const photo = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.4, config: { name: 'Answer photo', parameters: { respondWith: 'binary', responseDataSource: 'set', inputFieldName: 'data', options: { responseHeaders: { entries: [ { name: 'Access-Control-Allow-Origin', value: '${ORIGIN}' }, { name: 'Cache-Control', value: 'no-store' } ] } } } } });
${answer('failed', 'Answer failed', '{ ok: false, error: "cut" }', 502)}
export default workflow('static-os-cut-photo', 'Static OS - Cut photo')
  .add(hook).to(who).to(signedIn.onTrue(member).onFalse(refuse))
  .add(member).to(check).to(ok.onTrue(loop).onFalse(refuse))
  .add(manual).to(sample).to(loop)
  .add(loop).to(get)
  .add(get.output(0).to(alpha))
  .add(get.output(1).to(failed))
  .add(alpha).to(already.onTrue(photo).onFalse(cut))
  .add(cut.output(0).to(clean))
  .add(cut.output(1).to(cut2))
  .add(cut2.output(0).to(clean))
  .add(cut2.output(1).to(failed))
  .add(clean).to(ram).to(photo);
`);
