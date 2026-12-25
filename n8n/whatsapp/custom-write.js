// "WhatsApp note" in the text/photo/video posts, between "Save results" and "Save to database": what Facebook did with the
// button of a post that just went out goes into its `ex.waSent`: 'yes', or 'refused' (it went out as a normal photo post).
const j = $input.first().json;
const sent = $('Result (fb)').isExecuted ? $('Result (fb)').all().map(i => i.json) : [];
for (const r of sent) {
  if (!r.p || !r.p.waButton || !r.a || !(r.a.id || r.a.post_id) || r.a.error) continue;
  const w = (j.writes || []).find(x => x.update && x.update.name === r.p.name && x.update.fields.ex);
  if (w) w.update.fields.ex.mapValue.fields = { ...(w.update.fields.ex.mapValue.fields || {}), waSent: { stringValue: r.a.waSent === 'yes' ? 'yes' : 'refused' } };
}
return [{ json: j }];
