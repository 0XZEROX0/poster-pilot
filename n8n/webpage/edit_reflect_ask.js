// "Reflection ask" Code node of "Static OS - Website page edit" (action linkadd, Static background): a studio photo on a
// glossy floor shows the product mirrored under it (Static, 12-23: ASUS PRIME B550M-A box photo, "what is that cut out??").
// Each photo is sent to Claude ("Reflection check"), which says where the floor line is; "Static photo pages" clears
// everything under it ("Photos and reflections" joins each photo with its answer).
const OK = /^image\/(jpeg|png|webp|gif)$/;
const out = [];
for (let i = 0; i < $input.all().length; i++) {
  const f = $input.all()[i];
  // the photo goes to Claude inside the ask (Claude could not download maker photos by link in time); the photo itself
  // goes to "Photos and reflections" straight from "Static background?", so it is not kept twice
  let b64 = '';
  try {
    const buf = await this.helpers.getBinaryDataBuffer(i, 'data');
    if (buf && buf.length > 1000 && buf.length < 3700000) b64 = buf.toString('base64');
  } catch (e) {}
  const req = b64 && OK.test(f.json.mime) ? {
    model: 'claude-opus-5-5',
    max_tokens: 400,
    output_config: { effort: 'low' },
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: f.json.mime, data: b64 } },
      { type: 'text', text: 'This is a product photo for a shop page. Does it show a mirror reflection of the product on a shiny floor below it (an upside-down, usually fainter copy of the product\'s lower part)? Answer with JSON only, no other text: {"reflection": true or false, "line": [[x, y], ...]}. When there is a reflection, "line" is 2 to 6 points along the bottom edge of the real product(s), where the reflection starts, from left to right; x and y are fractions of the image width and height (0 = left/top, 1 = right/bottom). When there is none, "line" is [].' },
    ] }],
  } : null;
  out.push({ json: { n: f.json.n, req } });
}
return out;
