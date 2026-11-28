// Prints the update_workflow operations applied to the App engine (qRX3fplFZLoSmgir): run=pricecheck starts
// "Static OS - Price list competitor check" (TOrBycKyy6pcuPtW). node engine-ops.cjs
const fs = require('fs');
const cond = "$json.run.includes('pricecheck')";
const rule = { outputKey: 'Price list check', renameOutput: true, conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'loose' }, combinator: 'and', conditions: [{ leftValue: '={{ ' + cond + ' }}', operator: { type: 'boolean', operation: 'true', singleValue: true } }] } };
const ops = [
  { type: 'setNodeParameter', nodeName: 'What to run', path: '/jsCode', value: fs.readFileSync(__dirname + '/../runnow/what-to-run.js', 'utf8') },
  { type: 'setNodeParameter', nodeName: 'Run which', path: '/rules/values/12', value: rule },
  { type: 'addNode', node: { name: 'Start price list check', type: 'n8n-nodes-base.executeWorkflow', typeVersion: 1.2, position: [1120, 80], parameters: { mode: 'once', options: { waitForSubWorkflow: false }, source: 'database', workflowId: { __rl: true, mode: 'id', value: 'TOrBycKyy6pcuPtW', cachedResultName: 'Static OS - Price list competitor check' } } } },
  { type: 'setNodeSettings', nodeName: 'Start price list check', settings: { onError: 'continueRegularOutput' } },
  { type: 'addConnection', source: 'Run which', target: 'Start price list check', sourceIndex: 12 },
];
console.log(JSON.stringify(ops));
