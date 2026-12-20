// AI Check: Prepare. Only PC build posters are checked (user, 2026-12-01: keep the API credit for builds), and only when
// the person pressed Redo (Feedback 'Redo'): the first build may still use a box photo, and the person picks the right part
// photos before pressing Redo. Builds the Claude request for the rendered poster; other posters pass straight on.
const items = $input.all();
const out = [];
let redo = false;
try {
  const rn = $('Merge Photo Paths').first().json.row_number;
  const row = $('Read Posts Rows').all().map(r => r.json).find(r => String(r.row_number) === String(rn)) || {};
  redo = String(row['Feedback'] || '').trim().toLowerCase() === 'redo';
} catch (e) {}
// A poster edited by hand (Hand edit: Apply) keeps the places the person chose: no AI check that would move the parts again.
let handOn = false;
try { handOn = !!$('Hand edit: Apply').first().json.hand_on; } catch (e) {}
const NAMES = { case: 'PC case', mb: 'motherboard', gpu: 'graphics card', cpu: 'processor (CPU)', cooler: 'CPU cooler', ram: 'RAM', ssd: 'SSD', psu: 'power supply' };
for (let i = 0; i < items.length; i++) {
  const it = items[i];
  let req = null;
  try { req = $('Apply Fixed Layout').itemMatching(i).json.screenshot_request; } catch (e) {}
  const html = String((req && req.html) || '');
  const m = html.match(/BUILD=(\{[^\n]*?\});\n/);
  let build = null;
  if (m) { try { build = JSON.parse(m[1]); } catch (e) {} }
  if (!redo || handOn || !build || !Array.isArray(build.roles) || !it.binary || !it.binary.data) {
    out.push({ json: { ai_build: false }, binary: it.binary, pairedItem: { item: i } });
    continue;
  }
  const kinds = [...new Set(build.roles.filter(Boolean))];
  // The person's own redo note (Redo with instructions): already applied as settings; the check must not undo it.
  let wish = '';
  try { const tw = $('Merge Photo Paths').first().json.tweaks; if (tw && tw.note) wish = String(tw.note).slice(0, 500); } catch (e) {}
  const hero = build.roles[build.hero] || build.kind;
  const buf = await this.helpers.getBinaryDataBuffer(i, 'data');
  const prompt = [
    'You are checking a finished PC build advert poster before it is posted.',
    'The poster must show these parts: ' + kinds.map(k => k + ' = ' + (NAMES[k] || k)).join(', ') + '.',
    'The ' + (NAMES[hero] || hero) + ' is the big part in the middle. The other parts sit around it and may overlap it a little.',
    'Check: is every listed part clearly visible and recognisable (at least about two thirds of it showing, not tiny, not hidden behind another part)?',
    'Does any part cover the spec list text, the price, the title or the logo, or go off the edge of the poster?',
    'The graphics card is one of the most important parts: it must stand in front and be clearly seen, never hidden behind the case or another big part.',
    'Every part must stand on the podium / floor line at the bottom: nothing may float in the air above it.',
    'The parts must be packed close together like one group: no big empty gaps between them or under them, but not squeezed so tight that a part is hard to read.',
    'Look for a part whose cut-out is broken (missing pieces, leftover background, white patches) and say so in problems.',
    'Small overlaps between parts are fine and look natural. Ignore the text content, fonts and colours.',
    ...(wish ? ['The shop asked for this change, and it is already applied: ' + wish + '. Do not undo it (for example do not make a part smaller again that they asked to be bigger).'] : []),
    'If everything is fine, answer ok true with no fixes.',
    'If not, answer ok false and give fixes for the parts to move (never the middle part ' + hero + '):',
    'dx = move sideways as a fraction of the middle part width (positive = right, about -0.6 to 0.6),',
    'dy = move up or down as a fraction of the middle part height (positive = up, about -0.4 to 0.4),',
    's = size multiplier (1 = same, 0.6 to 1.5), z = layer (the middle part is 3, higher numbers are in front, 1 to 9),',
    'r = true to turn the part a quarter (a flat graphics card stands upright, an upright one lies flat) when that fills empty space or shows it better.',
    'Use 0 for dx or dy, 1 for s, 0 for z and false for r when you do not want to change them. A part should never be moved up off the floor. Keep problems to one short sentence.'
  ].join('\n');
  const schema = {
    type: 'object', additionalProperties: false, required: ['ok', 'problems', 'fixes'],
    properties: {
      ok: { type: 'boolean' },
      problems: { type: 'string' },
      fixes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['part', 'dx', 'dy', 's', 'z', 'r'],
        properties: { part: { type: 'string', enum: kinds }, dx: { type: 'number' }, dy: { type: 'number' }, s: { type: 'number' }, z: { type: 'integer' }, r: { type: 'boolean' } } } }
    }
  };
  const body = {
    model: 'claude-sonnet-5-5',
    max_tokens: 4000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: it.binary.data.mimeType || 'image/jpeg', data: buf.toString('base64') } },
      { type: 'text', text: prompt }
    ] }]
  };
  out.push({ json: { ai_build: true, ai_hero: hero, ai_body: body }, binary: it.binary, pairedItem: { item: i } });
}
return out;
