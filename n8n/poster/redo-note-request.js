// Redo note: Build request. One Claude request per post with a new note: the current poster as a picture (when there is one),
// the person's note, the parts / items on it and the settings already saved. Claude answers with settings only (structured
// output); 'Redo note: Read answer' checks them and saves them on the post.
const prep = $('Redo note: Prepare').all().map(i => i.json);
const items = $input.all();
const out = [];
const DESCR = {
  size: 'size compared with the automatic size: 1 = automatic, 1.15 = a little bigger, 1.3 = clearly bigger, 0.85 = a little smaller (0.5 to 1.8)',
  move_x: 'move sideways: positive = right, as a fraction of the ' + 'REF' + ' width (about -0.5 to 0.5; 0 = no move)',
  move_y: 'move up or down: positive = up, as a fraction of the REF height (about -0.4 to 0.4; 0 = no move). Products stand on the podium: only move one up if the note asks for it',
  layer: "'front' = in front of the others, 'back' = behind the others, 'auto' = the poster decides",
  turn: 'true = turn the part a quarter (upright <-> flat); PC builds only, mostly for the graphics card',
  photo_cut: "how the product is cut out of its photo: 'whole' = keep EVERYTHING in the photo except its plain background (use it when the cut-out lost part of the product, for example a case sold together with its power supply where only one of them is left, or a missing cable / stand / box that belongs to it); 'main' = keep ONLY the biggest object in the photo and drop the smaller separate things next to it (use it when the note wants something removed from a product's picture, for example a case photo that also shows its power supply, a box, a remote or a cable, and only the case should stay); 'normal' = back to the usual AI cut-out (only to undo an earlier 'whole' or 'main'); 'keep' = no change. Look at the picture: something the note wants removed that is NOT its own entry in the list above is part of another product's photo, so use 'main' on that product",
  next_photo: 'true = use the next photo of this product from the website (when the note says the photo itself is wrong: wrong product, wrong colour, a box instead of the product...)'
};
for (let i = 0; i < prep.length; i++) {
  const p = prep[i];
  if (!p.ask) continue;
  const it = items[i] || {};
  let img = null;
  try {
    if (it.binary && it.binary.data) {
      const buf = await this.helpers.getBinaryDataBuffer(i, 'data');
      if (buf && buf.length > 1000) img = { mime: it.binary.data.mimeType || 'image/jpeg', b64: buf.toString('base64') };
    }
  } catch (e) {}
  const isBuild = !!p.build;
  const ref = isBuild ? 'middle part' : (p.parts.length > 1 ? 'product area' : 'product');
  const keys = p.parts.map(x => x.key);
  const cur = (p.tweaks && p.tweaks.parts) || {};
  const lines = [
    'You help a computer shop (Static, Egypt) fix a product advert poster that is made automatically.',
    'A person looked at the poster and wrote what is wrong. Turn the note into poster settings. You cannot draw or edit pixels: you can only change the settings below, and the poster is then made again from the product photos.',
    img ? 'The picture is the current poster.' : 'There is no picture of the current poster.',
    isBuild
      ? 'It is a PC build poster. The ' + (p.parts.find(x => x.key === p.build.hero) || { kind: 'middle part' }).kind + ' stands big in the middle; the other parts stand around it on the podium; CPU, RAM and SSD stand small in front. Making the middle part bigger makes all the others smaller, so prefer changing the parts the note is about.'
      : (p.parts.length > 1 ? 'It shows ' + p.parts.length + ' products side by side on a podium.' : 'It shows one product on a podium.'),
    'The products on the poster (key = what you write in "key"):',
    ...p.parts.map(x => '- ' + x.key + ': ' + x.kind + ' - ' + x.name),
    'Settings already saved from earlier notes (keep them unless the note changes them; your values replace them, they are not added): ' + (Object.keys(cur).length ? JSON.stringify(cur) : 'none') + '.',
    'For each product the note is about, give one entry in "parts" with:',
    ...Object.keys(DESCR).map(k => '- ' + k + ': ' + DESCR[k].replace(/REF/g, ref)),
    'Products the note is not about: leave them out of "parts".',
    'If the note mixes languages or is voice-typed, read what it most likely means. Small steps: "a little" is about 15-20%.',
    'In "understood" write one or two short plain sentences for the person (in the language of the note) saying what will change. If something in the note cannot be done with these settings (text, price, background, fonts...), say it in "cannot", else leave it empty.',
    'The note: """' + p.note + '"""'
  ];
  const schema = {
    type: 'object', additionalProperties: false, required: ['understood', 'cannot', 'parts'],
    properties: {
      understood: { type: 'string' },
      cannot: { type: 'string' },
      parts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'size', 'move_x', 'move_y', 'layer', 'turn', 'photo_cut', 'next_photo'],
        properties: { key: { type: 'string', enum: keys }, size: { type: 'number' }, move_x: { type: 'number' }, move_y: { type: 'number' },
          layer: { type: 'string', enum: ['auto', 'front', 'back'] }, turn: { type: 'boolean' }, photo_cut: { type: 'string', enum: ['keep', 'whole', 'main', 'normal'] }, next_photo: { type: 'boolean' } } } }
    }
  };
  const content = [];
  if (img) content.push({ type: 'image', source: { type: 'base64', media_type: img.mime, data: img.b64 } });
  content.push({ type: 'text', text: lines.join('\n') });
  const body = {
    model: 'claude-opus-5-5',
    max_tokens: 8000,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
    fallbacks: 'default',
    messages: [{ role: 'user', content }]
  };
  out.push({ json: { row_number: p.row_number, ai_body: body, had_picture: !!img }, pairedItem: { item: i } });
}
return out.length ? out : [{ json: { skip: true } }];
