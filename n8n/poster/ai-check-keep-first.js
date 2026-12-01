// AI Check: Keep First Render. The redo render failed, so upload the first render instead.
return $input.all().map((it, i) => {
  let prep = null;
  try { prep = $('AI Check: Prepare').itemMatching(i); } catch (e) {}
  return { json: { ai_redo_failed: true }, binary: prep ? prep.binary : undefined, pairedItem: { item: i } };
});
