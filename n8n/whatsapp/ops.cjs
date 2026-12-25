// Prints the update_workflow operations of the WhatsApp button (2026-12-25), one list per workflow:
//   node ops.cjs button            -> "Static OS - WhatsApp button post" (starts from only its trigger, "When a post asks")
//   node ops.cjs sched <button id> -> scheduler Oa5WOuoSdrNquHHe
//   node ops.cjs store             -> Posts store e0uQUJm6ImAuoEfV
//   node ops.cjs custom <button id> <live "One action each"> -> text/photo/video posts loraXApCLeMZ2aP8
const fs = require('fs');
const rd = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
const PAGE = '242283423247894', ADS = 'act_791250320077160', GRAPH = 'https://graph.facebook.com/v26.0/';
const META = { httpHeaderAuth: { id: 'mkgnFIzTWTgamXBY', name: 'Meta Page Token' } };
const link = (source, target, sourceIndex) => ({ type: 'addConnection', source, target, ...(sourceIndex ? { sourceIndex } : {}) });
const unlink = (source, target, sourceIndex) => ({ type: 'removeConnection', source, target, ...(sourceIndex ? { sourceIndex } : {}) });
const code = (name, position, js) => ({ type: 'addNode', node: { name, type: 'n8n-nodes-base.code', typeVersion: 2, position, parameters: { mode: 'runOnceForAllItems', language: 'javaScript', jsCode: js } } });
const iff = (name, position, c) => ({ type: 'addNode', node: { name, type: 'n8n-nodes-base.if', typeVersion: 2.2, position, parameters: {
  conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, combinator: 'and',
    conditions: [{ leftValue: '={{ ' + c + ' }}', operator: { type: 'boolean', operation: 'true', singleValue: true } }] }, options: {} } } });
// Meta calls never retry; an error comes out as $json.error and the next step decides.
const meta = (name, position, method, url, body) => [
  { type: 'addNode', node: { name, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position, credentials: META, parameters: {
    method, url, authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
    ...(body ? { sendBody: true, contentType: 'json', specifyBody: 'json', jsonBody: '={{ ' + body + ' }}' } : {}), options: { timeout: 60000 } } } },
  { type: 'setNodeSettings', nodeName: name, settings: { onError: 'continueRegularOutput' } }];
const ASK = "$('When a post asks').first().json";
const field = (id, type) => ({ id, displayName: id, required: false, defaultMatch: false, display: true, canBeUsedToMatch: true, type, removed: false });
const call = (id, position, photoId, caption) => [{ type: 'addNode', node: { name: 'Post with WhatsApp button', type: 'n8n-nodes-base.executeWorkflow', typeVersion: 1.2, position, parameters: {
  source: 'database', mode: 'each', options: { waitForSubWorkflow: true }, workflowId: { __rl: true, mode: 'id', value: id, cachedResultName: 'Static OS - WhatsApp button post' },
  workflowInputs: { mappingMode: 'defineBelow', matchingColumns: [], attemptToConvertTypes: false, convertFieldsToString: false,
    schema: [field('photoId', 'string'), field('caption', 'string'), field('test', 'boolean')], value: { photoId: '={{ ' + photoId + ' }}', caption: '={{ ' + caption + ' }}', test: false } } } } },
  { type: 'setNodeSettings', nodeName: 'Post with WhatsApp button', settings: { onError: 'continueRegularOutput' } }];

const what = process.argv[2], id = process.argv[3];
let ops = [];
if (what === 'button') {
  const creative = `JSON.stringify({ name: 'Static OS WhatsApp button post', object_story_spec: { page_id: '${PAGE}', link_data: { message: String(${ASK}.caption || ''), name: 'Static', link: 'https://api.whatsapp.com/send', picture: (($json.images || []).slice().sort((a, b) => b.width - a.width)[0] || {}).source || '', call_to_action: { type: 'WHATSAPP_MESSAGE', value: { app_destination: 'WHATSAPP' } } } } })`;
  ops = [
    ...meta('Photo link', [220, 0], 'GET', '=' + GRAPH + '{{ $json.photoId }}?fields=images'),
    // Without a picture Facebook would still make the post, with nothing but the bar.
    iff('Got the picture?', [330, 200], '!!($json.images && $json.images[0] && $json.images[0].source)'),
    ...meta('Make button post', [440, 0], 'POST', GRAPH + ADS + '/adcreatives', creative),
    { type: 'addNode', node: { name: 'Give Facebook a moment', type: 'n8n-nodes-base.wait', typeVersion: 1.1, position: [660, 0], parameters: { resume: 'timeInterval', amount: 10, unit: 'seconds' } } },
    ...meta('Look for its post', [880, 0], 'GET', "=" + GRAPH + "{{ $('Make button post').first().json.id || '0' }}?fields=effective_object_story_id"),
    code('Post made?', [1100, 0], rd('found.js')),
    iff('Look again?', [1320, 0], "$json.next === 'wait'"),
    iff('Ready to publish?', [1540, 100], "$json.next === 'publish'"),
    iff('Only a test?', [1760, 0], ASK + '.test === true'),
    ...meta('Publish post', [1980, 100], 'POST', '=' + GRAPH + '{{ $json.id }}', 'JSON.stringify({ is_published: true })'),
    ...meta('Is it out?', [2200, 100], 'GET', "=" + GRAPH + "{{ $('Post made?').first().json.id }}?fields=is_published"),
    iff('On the Page?', [2420, 100], "$('Publish post').first().json.success === true || $json.is_published === true"),
    ...meta('Delete hidden post', [2640, 0], 'DELETE', "=" + GRAPH + "{{ $('Post made?').first().json.id }}"),
    code('Answer', [2860, 200], rd('result.js')),
    link('When a post asks', 'Photo link'), link('Photo link', 'Got the picture?'), link('Got the picture?', 'Make button post'), link('Got the picture?', 'Answer', 1), link('Make button post', 'Give Facebook a moment'),
    link('Give Facebook a moment', 'Look for its post'), link('Look for its post', 'Post made?'), link('Post made?', 'Look again?'),
    link('Look again?', 'Give Facebook a moment'), link('Look again?', 'Ready to publish?', 1),
    link('Ready to publish?', 'Only a test?'), link('Ready to publish?', 'Answer', 1),
    link('Only a test?', 'Delete hidden post'), link('Only a test?', 'Publish post', 1),
    link('Publish post', 'Is it out?'), link('Is it out?', 'On the Page?'), link('On the Page?', 'Answer'), link('On the Page?', 'Delete hidden post', 1),
    link('Delete hidden post', 'Answer')
  ];
}
if (what === 'sched') {
  const PLAN = "$('Plan Queue').item.json", UP = "$('Upload Photo (Unpublished)').item.json.id";
  ops = [
    { type: 'updateNodeParameters', nodeName: 'Plan Queue', parameters: { jsCode: rd('../attime/plan-queue.js') } },
    { type: 'updateNodeParameters', nodeName: 'Find Changed Posts', parameters: { jsCode: rd('../attime/find-changed-posts.js') } },
    { type: 'updateNodeParameters', nodeName: 'Timers to start', parameters: { jsCode: "// One timer per post that waits in the app and is under 30 minutes away: it runs the queue at that minute. A post with a\n// WhatsApp button that is further away has no `waitUntil` yet; the 15-minute run gives it one later.\nreturn $input.all().filter(i => i.json.waitUntil).map(i => ({ json: { at: i.json.waitUntil, target: 'posters', id: i.json.row_number } }));\n" } },
    iff('WhatsApp button?', [1296, 128], PLAN + '.waButton === true && ' + PLAN + '.postNow === true'),
    ...call(id, [1408, 0], UP, PLAN + '.caption'),
    iff('Send as a normal post?', [1520, 0], '$json.fallback === true'),
    { type: 'setNodeParameter', nodeName: 'Schedule Facebook Post', path: '/jsonBody', value: `={{ ${PLAN}.postNow ? { message: ${PLAN}.caption, published: true, attached_media: [{ media_fbid: ${UP} }] } : { message: ${PLAN}.caption, published: false, scheduled_publish_time: ${PLAN}.slotUnix, attached_media: [{ media_fbid: ${UP} }] } }}` },
    { type: 'setNodeParameter', nodeName: 'Save Slot To Sheet', path: '/workflowInputs/value/cols', value: '@COLS@' },
    unlink('Photo Uploaded?', 'Schedule Facebook Post'), link('Photo Uploaded?', 'WhatsApp button?'),
    link('WhatsApp button?', 'Post with WhatsApp button'), link('WhatsApp button?', 'Schedule Facebook Post', 1),
    link('Post with WhatsApp button', 'Send as a normal post?'), link('Send as a normal post?', 'Schedule Facebook Post'), link('Send as a normal post?', 'Save Slot To Sheet', 1)
  ];
  // The live value is argv[4]: only the new column is added to it.
  const live = fs.readFileSync(process.argv[4], 'utf8'), at = '"Scheduled for": (';
  if (live.split(at).length !== 2) throw new Error('Save Slot To Sheet changed');
  ops.find(o => o.value === '@COLS@').value = live.replace(at, `"WhatsApp sent": ($json.id && ${PLAN}.waButton ? ($json.waSent === 'yes' ? 'yes' : 'refused') : ''), ` + at);
}
if (what === 'store') {
  ops = [
    code('WhatsApp column (read)', [1344, 192], rd('store-read.js')), code('WhatsApp column (write)', [1008, 0], rd('store-write.js')),
    link('Answer (nothing saved)', 'WhatsApp column (read)'),
    unlink('Anything to save?', 'Save to database'), link('Anything to save?', 'WhatsApp column (write)'), link('WhatsApp column (write)', 'Save to database')
  ];
}
if (what === 'custom') {
  const P = "$('One action each').item.json", BODY = "$('Facebook photo post').item.json";
  const swap = (live, mark, src) => { const at = live.indexOf(mark); if (at < 0) throw new Error('not found: ' + mark); return live.slice(0, at) + src.slice(src.indexOf(mark)); };
  const one = fs.readFileSync(process.argv[4], 'utf8');
  ops = [
    { type: 'updateNodeParameters', nodeName: 'One action each', parameters: { jsCode: swap(one, '// "Plan" Code node', rd('../custom/plan.js')) } },
    code('WhatsApp note', [3472, 960], rd('custom-write.js')), unlink('Save results', 'Save to database'), link('Save results', 'WhatsApp note'), link('WhatsApp note', 'Save to database'),
    iff('WhatsApp button?', [2352, 192], P + '.waButton === true && ' + P + '.now === true'),
    ...call(id, [2464, 64], BODY + '.photoIds[0]', P + '.caption'),
    iff('Send as a normal post?', [2576, 64], '$json.fallback === true'),
    { type: 'setNodeParameter', nodeName: 'Post photos on Facebook', path: '/jsonBody', value: `={{ ${BODY}.body }}` },
    unlink('Photos uploaded?', 'Post photos on Facebook'), link('Photos uploaded?', 'WhatsApp button?'),
    link('WhatsApp button?', 'Post with WhatsApp button'), link('WhatsApp button?', 'Post photos on Facebook', 1),
    link('Post with WhatsApp button', 'Send as a normal post?'), link('Send as a normal post?', 'Post photos on Facebook'), link('Send as a normal post?', 'Result (fb)', 1)
  ];
}
console.log(JSON.stringify(ops));
