// App engine: carries out what people did in the app that needs the engine (runs every minute).
// - A post deleted in the app is removed, unless it is on Facebook's schedule (then it is refused with a note).
// - A post made in the app gets its place in the list, its Price before and Company from the product list.
// - Any other change: Price before / Company again if the items changed, and the post's zone and queues.
// The poster and scheduling workflows then find the post in their queue; when a post needs a poster now,
// the engine also starts the poster workflow at once ('Build now?').
const PROJECT = 'poster-pilot-8d35e';
const docs = $('Find app changes').all().map(i => i.json).filter(j => j && j.document).map(j => docOf(j.document));
const cat = $('Read product list').all().map(i => i.json).find(j => j && j.found);
const products = cat ? ((docOf(cat.found).f.items) || []) : [];
const last = $('Last post').all().map(i => i.json).find(j => j && j.document);
let maxOrder = last ? Number(docOf(last.document).f.order) || 0 : 0;
const at = new Date().toISOString();
const FLAGS = ['appDirty', 'appEdits', 'appNew', 'appNote'];
const fileIdOf = v => { const m = str(v).match(/\/d\/([\w-]+)/) || str(v).match(/[?&]id=([\w-]+)/); return m ? m[1] : (/^[\w-]{20,}$/.test(clean(v)) ? clean(v) : ''); };
const writes = []; const bin = []; const notes = [];
let build = false;
let customNow = false;
// Parts of the scheduling workflow to start at once, instead of at their next 5-15 minute check.
const sched = new Set();
for (const d of docs) {
  const f = d.f;
  if (f.appDeleted === true) {
    const out = /^(published|posted)/i, queued = /^scheduled/i;
    const isOut = out.test(clean(f.fbStatus)) || out.test(clean(f.igStatus)) || /^published/i.test(clean(f.feedback));
    if (queued.test(clean(f.fbStatus)) || queued.test(clean(f.igStatus)) || (!isOut && clean(f.fbPostId) !== '')) {
      writes.push({ update: { name: d.name, fields: fieldsOf({ appDirty: false, appDeleted: false, appNote: 'This post is on the schedule, so it was not deleted. Cancel its schedule first.' }) }, updateMask: { fieldPaths: FLAGS.concat(['appDeleted']) }, currentDocument: { updateTime: d.updateTime } });
      writes.push(logWrite(PROJECT, d.id, 'delete.refused', '', '', at));
      continue;
    }
    if (/^(WORKING|PHOTO FOUND)/i.test(clean(f.photoStatus))) { notes.push('delete waits, poster being built: ' + d.id); continue; }
    writes.push({ delete: d.name, currentDocument: { updateTime: d.updateTime } });
    for (const v of [f.posterUrl, f.ex && f.ex.scheduledImage]) { const id = fileIdOf(v); if (id && !bin.includes(id)) bin.push(id); }
    continue;
  }
  const g = { ...f };
  const mask = new Set(FLAGS);
  const edits = (f.appEdits && typeof f.appEdits === 'object') ? f.appEdits : {};
  if (f.appNew === true) {
    g.order = ++maxOrder; mask.add('order');
    g.offer = clean(f.offer) === 'Approved' ? 'Approved' : ''; mask.add('offer');
    g.items = (Array.isArray(f.items) ? f.items : []).filter(it => it && clean(it.name)).slice(0, f.build ? 3 : 4).map((it, i) => ({ slot: i + 1, category: clean(it.category), name: clean(it.name), manualPhoto: clean(it.manualPhoto), nextPhoto: it.nextPhoto === true, ...(clean(it.label) ? { label: clean(it.label) } : {}) })); mask.add('items');
    if (!clean(g.style)) { g.style = 'Static Dark'; mask.add('style'); }
    if (!g.ex || typeof g.ex !== 'object') { g.ex = {}; mask.add('ex'); }
  }
  const custom = kindOf(f);
  if ((f.appNew === true || 'items' in edits) && !custom) {
    const p = pricesFrom(g.items, products, g.variants === true);
    // A number already there is kept: the app works Price before out again itself when the products change, so a new photo
    // or a new post never loses a typed price. Only an empty one or 'Check item' is filled from the list.
    if (products.length) { if (!isNum(f.priceBefore)) { g.priceBefore = p.priceBefore; mask.add('priceBefore'); } g.company = p.company; mask.add('company'); }
  }
  // ownBefore: this Price before was typed by a person (it is not the list's), so a later price list change leaves it alone.
  if ((f.appNew === true || 'priceBefore' in edits) && !custom && products.length) {
    const list = pricesFrom(g.items, products, g.variants === true).priceBefore;
    const own = isNum(g.priceBefore) && !(isNum(list) && toNum(list) === toNum(g.priceBefore));
    if (own !== (f.ownBefore === true)) { g.ownBefore = own; mask.add('ownBefore'); }
  }
  // Stories: a place the person chose (again) waits for the Stories part, unless its story is out already; a failure
  // is cleared, so "Try the story again" works; a place taken off is emptied.
  if ('story' in edits || 'storyDelay' in edits) {
    const places = storyPlaces(g);
    for (const [k, place] of [['storyFbStatus', 'fb'], ['storyIgStatus', 'ig']]) {
      const want = places.includes(place) ? (storyDone(g[k]) ? clean(g[k]) : 'Waiting') : (storyDone(g[k]) ? clean(g[k]) : '');
      if (clean(g[k]) !== want) { g[k] = want; mask.add(k); }
    }
    // The Stories part runs with Instagram's: start it now, so a story asked for after the post went out is not held back.
    if (places.length) sched.add('instagram');
  }
  // Text, photo and video posts: a Facebook or Instagram problem waits for the person; any change to what goes out or
  // when (or a new approval) clears it, so the next run tries again. A post taken off Facebook and Instagram never is.
  if (custom && !clean(g.takeDown) && ['caption', 'media', 'places', 'postDate', 'postTime', 'postNow', 'feedback'].some(k => k in edits)) {
    for (const k of ['fbStatus', 'igStatus']) if (isFail(g[k])) { g[k] = ''; mask.add(k); }
  }
  g.zone = zoneOf(g); g.q = queuesOf(g); mask.add('zone'); mask.add('q');
  // "Static OS - Text, photo and video posts" starts at once when this post now has something to send or cancel.
  if (custom && g.q.includes('custom')) customNow = true;
  // Starts the poster workflow right away (instead of at its next 3-minute check) when this post now needs a poster:
  // just approved, a Redo, or a missing photo to try again.
  if (g.q.includes('poster') && (!/\/d\//.test(str(g.posterUrl)) || /^redo/i.test(clean(g.feedback)) || /^MISSING/i.test(clean(g.photoStatus)))) build = true;
  // Scheduling: a Done post that now has its Post date and Post time is scheduled at once; a cancel or a change
  // to a scheduled post is carried out at once; a post without a caption gets one at once.
  if (g.q.includes('queue') && clean(g.postDate) && clean(g.postTime)) sched.add('queue');
  if (!custom && (low(g.feedback) === 'cancel' || (clean(g.scheduledFor) && g.q.includes('changes')))) sched.add('changes');
  if (g.q.includes('caption') && !clean(g.caption)) sched.add('captions');
  const fields = { appDirty: false, appNote: '' };
  for (const k of mask) if (!FLAGS.includes(k)) fields[k] = g[k];
  writes.push({ update: { name: d.name, fields: fieldsOf(fields) }, updateMask: { fieldPaths: [...mask] }, currentDocument: { updateTime: d.updateTime } });
}
return [{ json: { writes, bin, notes, build, custom: customNow, sched: [...sched], count: docs.length } }];
