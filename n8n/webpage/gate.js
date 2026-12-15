// "Anything new?" Code node of "Static OS - New product pages". Goes on when the price list version moved (someone
// asked for a page, a page ended) or, while pages are asked, being made or waiting to be published, every 15 minutes
// (to see stuck ones, and pages published or set back to draft on the website). Otherwise it stops here: no price list reads.
const sd = $getWorkflowStaticData('global');
const version = Number((($json.fields || {}).version || {}).integerValue || 0);
const recheck = sd.watch && Date.now() - (sd.lastAt || 0) >= 15 * 60000;
if ($execution.mode !== 'manual' && sd.version === version && !recheck) return [];
sd.version = version;
sd.lastAt = Date.now();
return [{ json: { version } }];
