// Prints n8n Workflow SDK code for "Static OS - Website page edit": node edit-hook.cjs > edit-hook.sdk.js
// The app's "Fix website page" box (Prices > product window > Website) posts { token, action, id, ... } to
// /webhook/static-os-webpage-edit. A signed-in member with the right role permission (edit_check.js) may:
//   read     the page's photos, title, link, Rank Math fields and a bit of its text
//   photos   keep / remove / reorder the photos (first = main photo)
//   upload   add a photo from the phone or PC (as main photo when asked)
//   linkread the photos on a page the person pasted (to tick which ones to add)
//   linkadd  add the ticked photos: n8n downloads each one and uploads it to the media library (as main photo, or replace all)
//   seo      change the title, link (slug), focus keyword, SEO title and meta description
//   rewrite  Claude writes the description again (photos, links and Specifications kept), with an optional note
// Every answer is the page as it is after the change (edit_answer.js). Each saved change then gets a line in the app's
// activity log under the person's name (edit_log.js).
const fs = require('fs');
const rd = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
const J = JSON.stringify;
const FS = "{ googleApi: { id: 'P1HrSWrwsJZy44Ur', name: 'PosterPilot Firebase' } }";
const WP = "{ httpBasicAuth: { id: 'TgWUqdCSPwgd3QRk', name: 'Static website (WordPress login)' } }";
const AI = "{ httpHeaderAuth: { id: 'hVncjLBcmoVHeFJK', name: 'Anthropic API' } }";
const ORIGIN = 'https://0xzerox0.github.io';
const KEY = 'AIzaSyAKE9xRlRdLBu3DUr6R2mtE5_duDWX1-3Q';
const CF = "{ httpHeaderAuth: { id: 'RUifClMIkaRml4Qy', name: 'Cloudflare Workers AI' } }";
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const DB = 'https://firestore.googleapis.com/v1/projects/poster-pilot-8d35e/databases/(default)/documents';
const iff = (v, name, cond) => `const ${v} = ifElse({ version: 2.2, config: { name: ${J(name)}, parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, conditions: [ { leftValue: expr(${J('{{ ' + cond + ' }}')}), operator: { type: 'boolean', operation: 'true', singleValue: true } } ], combinator: 'and' } } } });`;
const code = (v, name, src) => `const ${v} = node({ type: 'n8n-nodes-base.code', version: 2, config: { name: ${J(name)}, parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: ${J(src)} } } });`;
const answer = (v, name, body, codeNo) => `const ${v} = node({ type: 'n8n-nodes-base.respondToWebhook', version: 1.4, config: { name: ${J(name)}, parameters: { respondWith: 'json', responseBody: expr(${J('{{ ' + body + ' }}')}), options: { ${codeNo ? 'responseCode: ' + codeNo + ', ' : ''}responseHeaders: { entries: [ { name: 'Access-Control-Allow-Origin', value: '${ORIGIN}' }, { name: 'Cache-Control', value: 'no-store' } ] } } } } });`;
const REWRITE_RULES = [
  'Rewrite this product description so it is clear, well formatted and ranks well in Google (Rank Math 90+).',
  '',
  'NAME: write the product name the way the maker writes it, with the brand in its official spelling (ASUS, MSI, GIGABYTE, AORUS, XPG, ADATA, AMD, NVIDIA, Intel, Corsair, Kingston, Lexar, Xigmatek, GAMEMAX, Antec, DeepCool, Cooler Master, AOC, Philips, ViewSonic, Samsung). Example: "Asus PRIME B450M-K II" is written "ASUS PRIME B450M-K II". Use this same spelling everywhere.',
  '',
  'EXACT STRUCTURE, in this order:',
  '<h2 style="text-align: center;">(the product name)</h2>',
  'Overview: 5 to 7 short <p> paragraphs, 350 to 450 words in total. The first paragraph is the Google snippet: it opens with the exact product name, the plain category noun people search for (for example "micro ATX motherboard", "gaming monitor", "NVMe SSD") and its strongest benefit, all in the first two sentences. Plain text: do not wrap whole paragraphs in <strong>; bold at most one key spec per paragraph.',
  '(a product photo line, if the page has one here)',
  '<h2>Why Choose (the product name)?</h2>',
  '3 to 4 short <p> paragraphs, 250 to 350 words in total, one selling point each, starting with the benefit and backing it with the spec.',
  'The links paragraph, if the page has one (a <p> with links to static-eg.com category or brand pages): keep it word for word.',
  '(a product photo line, if the page has one here)',
  '<h2>Specifications</h2>',
  'Then the specs grouped into logical sections, each under its own <h3> (for example Display, Performance, Color, Connectivity, Ergonomics, Dimensions & Weight, Power, Accessories for a monitor; CPU & Chipset, Memory, Expansion Slots, Storage, Networking & Audio, Rear I/O, Internal I/O, BIOS & Software, Form Factor, Accessories for a motherboard). Inside each section a <ul> with one <li> per spec: <li><strong>(spec name):</strong> (value)</li>. When a value has several lines, keep them in the same <li> separated by <br>. Copy EVERY spec name, value, line, note and link from the current specifications word for word: never drop, shorten, merge or reword one. If the current specifications are <div> blocks, tables, class names or <p> lines, turn them into this format and drop the wrappers and class names.',
  'Never use <h1> (the page already has the product name as its h1) and never put an <img> inside a heading.',
  '',
  'KEEP: every <img> tag and every <a> tag (same src / href), in the same section; a photo inside a heading becomes <p><a ...><img ...></a></p>.',
  'SEO: use the exact product name 7 to 10 times in total, counting the headings, never more. Elsewhere write "it", "this board", "this card" and so on. Naturally work in, once or twice each, the category noun, the headline specs written the way people search them (for example "DDR4", "AM4", "B450", "mATX", "1TB", "180Hz") and the use cases the specs support. Never stuff keywords.',
  'WRITING: clear, simple English (many readers use English as a second language), short sentences, active voice, no hype words, no repeated ideas. Every claim must come from the text below: never invent features, numbers, prices or warranty terms.',
  'OUTPUT: only the HTML of the whole description, with no comments, notes, Markdown or code fences. Then, on its own last line, write <<<META>>> followed by a meta description of 140 to 160 characters that starts with the product name.',
].join('\n');
const REWRITE = `={{ JSON.stringify({
  model: 'claude-opus-5-5',
  max_tokens: 20000,
  output_config: { effort: 'medium' },
  fallbacks: 'default',
  system: 'You rewrite product page descriptions for Static (static-eg.com), an online PC hardware store in Egypt. Your pages must rank in Google and help shoppers decide to buy. Follow the structure you are given exactly.',
  messages: [{ role: 'user', content: 'Product (as saved on the website): ' + $('Get Product').first().json.name + ' | Category: ' + (($('Get Product').first().json.categories || []).map(c => c.name).join(', ')) + ' | Brand: ' + (($('Get Product').first().json.brands || []).map(c => c.name).join(', ')) + '\\n\\n' + ${J(REWRITE_RULES)} + ($('Check request').first().json.note ? '\\n\\nWhat the shop wants this time (follow it): ' + $('Check request').first().json.note : '') + '\\n\\nCURRENT DESCRIPTION:\\n' + String($('Get Product').first().json.description || '') }]
}) }}`;
console.log(`import { workflow, node, trigger, ifElse, expr } from '@n8n/workflow-sdk';
const hook = trigger({ type: 'n8n-nodes-base.webhook', version: 2, config: { name: 'Page from the app', notes: 'The app posts { token, action, id, ... } from the Fix website page box.', parameters: { httpMethod: 'POST', path: 'static-os-webpage-edit', responseMode: 'responseNode', options: { allowedOrigins: '${ORIGIN}', onlyRunIf: "={{ typeof $json.body?.token === 'string' && $json.body.token.length > 200 && $json.body.token.length < 5000 }}" } } } });
const who = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Who is asking', onError: 'continueRegularOutput', parameters: { method: 'POST', url: 'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${KEY}', sendHeaders: true, headerParameters: { parameters: [ { name: 'Referer', value: '${ORIGIN}/' } ] }, sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: expr("{{ { idToken: $('Page from the app').first().json.body.token } }}"), options: { timeout: 20000 } } } });
${iff('signedIn', 'Signed in?', '!!((($json.users || [])[0] || {}).localId)')}
const member = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Member', onError: 'continueRegularOutput', credentials: ${FS}, parameters: { method: 'GET', url: expr("${DB}/members/{{ (($json.users || [])[0] || {}).localId || 'nobody' }}"), authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', options: { timeout: 20000 } } } });
const role = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Role', onError: 'continueRegularOutput', credentials: ${FS}, parameters: { method: 'GET', url: expr("${DB}/roles/{{ (($json.fields || {}).role || {}).stringValue || 'none' }}"), authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', options: { timeout: 20000 } } } });
${code('check', 'Check request', rd('edit_check.js'))}
${iff('ok', 'Request OK?', '$json.ok === true')}
${answer('refuse', 'Refuse', '{ ok: false, error: $json.error || "Not allowed" }', 403)}
const getP = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Get Product', onError: 'continueRegularOutput', credentials: ${WP}, parameters: { method: 'GET', url: expr("https://static-eg.com/wp-json/wc/v3/products/{{ $('Check request').first().json.id }}"), authentication: 'genericCredentialType', genericAuthType: 'httpBasicAuth', options: { timeout: 30000 } } } });
${iff('found', 'Found?', "!!$json.id && $json.status !== 'trash'")}
${answer('missing', 'Answer missing', '{ ok: false, error: "This product is not on the website (or it is in the Trash)" }', 404)}
${iff('isUpload', 'Upload?', "$('Check request').first().json.action === 'upload'")}
${code('file', 'Photo file', rd('edit_file.js'))}
const upload = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Upload Media', onError: 'continueRegularOutput', credentials: ${WP}, parameters: { method: 'POST', url: 'https://static-eg.com/wp-json/wp/v2/media', authentication: 'genericCredentialType', genericAuthType: 'httpBasicAuth', sendHeaders: true, headerParameters: { parameters: [ { name: 'Content-Disposition', value: expr('{{ "attachment; filename=" + $json.fileName }}') }, { name: 'Content-Type', value: expr("{{ $('Check request').first().json.mime }}") } ] }, sendBody: true, contentType: 'binaryData', inputDataFieldName: 'data', options: { timeout: 120000 } } } });
${iff('isLink', 'Link photos?', "$('Check request').first().json.action === 'linkread'")}
const linkHtml = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Link HTML', onError: 'continueRegularOutput', parameters: { url: expr("{{ $('Check request').first().json.link }}"), sendHeaders: true, headerParameters: { parameters: [ { name: 'User-Agent', value: '${UA}' }, { name: 'Accept', value: 'text/html,application/xhtml+xml' } ] }, options: { redirect: { redirect: { followRedirects: true, maxRedirects: 5 } }, response: { response: { outputPropertyName: 'data', responseFormat: 'text' } }, timeout: 30000 } } } });
const linkRender = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Link Render', onError: 'continueRegularOutput', credentials: ${CF}, parameters: { method: 'POST', url: expr("{{ typeof $json.data === 'string' && $json.data.length > 2000 ? 'https://invalid.invalid/' : 'https://api.cloudflare.com/client/v4/accounts/3dd0b278be9f2c2510451057063fe511/browser-rendering/content' }}"), authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendBody: true, specifyBody: 'json', jsonBody: expr("{{ JSON.stringify({ url: $('Check request').first().json.link, gotoOptions: { waitUntil: 'networkidle2', timeout: 45000 } }) }}"), options: { timeout: 90000 } } } });
${code('linkPhotos', 'Link Photos', rd('link_photos.js'))}
${iff('isLinkAdd', 'Link add?', "$('Check request').first().json.action === 'linkadd'")}
${code('linkList', 'Link photo list', rd('edit_link_files.js'))}
// xigmatek.com refuses a browser User-Agent and only answers "n8n" (2026-12-23: 6 case photos of a combo were lost)
const linkGet = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Download Link Photo', onError: 'continueRegularOutput', parameters: { url: expr('{{ $json.url }}'), sendHeaders: true, headerParameters: { parameters: [ { name: 'User-Agent', value: expr("{{ /(^|\\\\.)xigmatek\\\\.com$/i.test((String($json.url).match(/^https?:\\\\/\\\\/([^\\\\/?#]+)/i) || [])[1] || '') ? 'n8n' : '${UA}' }}") }, { name: 'Accept', value: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8' }, { name: 'Referer', value: expr('{{ $json.referer }}') } ] }, options: { redirect: { redirect: { followRedirects: true, maxRedirects: 5 } }, response: { response: { responseFormat: 'file', outputPropertyName: 'data' } }, timeout: 60000 } } } });
${code('linkFiles', 'Link photo files', rd('edit_link_media.js'))}
${iff('isCombo', 'Combo?', "!!$('Check request').first().json.mix")}
${code('comboPage', 'Combo photo page', rd('edit_combo_page.js'))}
const comboRender = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Render Combo Photo', onError: 'continueRegularOutput', credentials: ${CF}, parameters: { method: 'POST', url: expr("{{ $json.skip ? 'https://invalid.invalid/' : 'https://api.cloudflare.com/client/v4/accounts/3dd0b278be9f2c2510451057063fe511/browser-rendering/screenshot' }}"), authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendBody: true, specifyBody: 'json', jsonBody: expr('{{ JSON.stringify($json.screenshot_request || {}) }}'), options: { response: { response: { responseFormat: 'file', outputPropertyName: 'data' } }, timeout: 90000 } } } });
${code('comboFirst', 'Combo photo first', rd('edit_combo_first.js'))}
const linkUp = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Upload Link Media', onError: 'continueRegularOutput', credentials: ${WP}, parameters: { method: 'POST', url: 'https://static-eg.com/wp-json/wp/v2/media', authentication: 'genericCredentialType', genericAuthType: 'httpBasicAuth', sendHeaders: true, headerParameters: { parameters: [ { name: 'Content-Disposition', value: expr('{{ "attachment; filename=" + $json.fileName }}') }, { name: 'Content-Type', value: expr('{{ $json.mime }}') } ] }, sendBody: true, contentType: 'binaryData', inputDataFieldName: 'data', options: { timeout: 120000 } } } });
${iff('isRewrite', 'Rewrite?', "$('Check request').first().json.action === 'rewrite'")}
const rewrite = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Rewrite Ask', onError: 'continueRegularOutput', credentials: ${AI}, parameters: { method: 'POST', url: 'https://api.anthropic.com/v1/messages', authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: { parameters: [ { name: 'anthropic-version', value: '2026-10-21' }, { name: 'anthropic-beta', value: 'server-side-fallback-2026-07-01' }, { name: 'content-type', value: 'application/json' } ] }, sendBody: true, specifyBody: 'json', jsonBody: ${J(REWRITE)}, options: { timeout: 300000 } } } });
${code('plan', 'Plan', rd('edit_plan.js'))}
${iff('hasBody', 'Change it?', '$json.hasBody === true')}
const save = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Save Product', onError: 'continueRegularOutput', credentials: ${WP}, parameters: { method: 'PUT', url: expr("https://static-eg.com/wp-json/wc/v3/products/{{ $('Check request').first().json.id }}"), authentication: 'genericCredentialType', genericAuthType: 'httpBasicAuth', sendBody: true, specifyBody: 'json', jsonBody: expr('{{ JSON.stringify($json.body) }}'), options: { timeout: 60000 } } } });
${code('shape', 'Answer', rd('edit_answer.js'))}
${answer('reply', 'Answer the app', '$json')}
${code('logLine', 'Activity line', rd('edit_log.js'))}
const logSave = node({ type: 'n8n-nodes-base.httpRequest', version: 4.2, config: { name: 'Save activity line', onError: 'continueRegularOutput', credentials: ${FS}, parameters: { method: 'POST', url: '${DB}:commit', authentication: 'predefinedCredentialType', nodeCredentialType: 'googleApi', sendBody: true, specifyBody: 'json', jsonBody: expr('{{ JSON.stringify({ writes: $json.writes }) }}'), options: { timeout: 20000 } } } });
export default workflow('static-os-webpage-edit', 'Static OS - Website page edit')
  .add(hook).to(who).to(signedIn.onTrue(member).onFalse(refuse))
  .add(member).to(role).to(check).to(ok.onTrue(getP).onFalse(refuse))
  .add(getP).to(found.onTrue(isUpload.onTrue(file.to(upload.to(plan))).onFalse(isLink.onTrue(linkHtml.to(linkRender.to(linkPhotos.to(plan)))).onFalse(isLinkAdd.onTrue(linkList.to(linkGet.to(linkFiles.to(isCombo.onTrue(comboPage.to(comboRender.to(comboFirst.to(linkUp)))).onFalse(linkUp))).add(linkUp).to(plan))).onFalse(isRewrite.onTrue(rewrite.to(plan)).onFalse(plan))))).onFalse(missing))
  .add(plan).to(hasBody.onTrue(save.to(shape)).onFalse(shape))
  .add(shape).to(reply).to(logLine).to(logSave);
`);
