// "Static photos to redo" Code node of "Static OS - Website page edit" (action linkadd): Cloudflare's online browser takes
// only a few pages a minute, shared with the poster workflows (it answers 429 "Try spacing your requests out"). Each page
// holds up to 3 photos and comes back with each finished photo written in it (<pre id="r<n>">data:image/jpeg;base64,...).
// This node runs after every pass: a page whose photos came back keeps them (carried on here as `got`); the others are
// sent again ("Redo left?" -> "Wait before redo" -> "Render Static Photo again" -> back here), up to 4 passes
// (Static, 12-23: a photo uploaded without the Static background when it was refused twice).
const prev = $runIndex === 0 ? $('Static photo pages').all() : $('Static photos to redo').all(0, $runIndex - 1);
const answers = $input.all();
const out = [];
for (let i = 0; i < prev.length; i++) {
  const pg = prev[i].json || {};
  const got = { ...(pg.got || {}) };
  if (!pg.skip) {
    const html = String((answers[i] && answers[i].json && answers[i].json.result) || '');
    for (const n of pg.ns || []) {
      if (got[n]) continue;
      const m = html.match(new RegExp('<pre id="r' + n + '">data:image/jpeg;base64,([A-Za-z0-9+/=]+)</pre>'));
      if (m && m[1].length > 5000) got[n] = m[1];
    }
  }
  const done = (pg.ns || []).every((n) => got[n]);
  // the page itself is not carried on (it is big): "Render Static Photo again" takes it from "Static photo pages"
  const { content_request, ...rest } = pg;
  out.push({ json: { ...rest, got, skip: !!pg.skip || done, pass: $runIndex + 1 } });
}
return out;
