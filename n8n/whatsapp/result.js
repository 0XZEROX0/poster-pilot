// "Answer" Code node: what the caller gets for this post.
//   { id, waSent: 'yes' }          it is on the Page with the button
//   { fallback: true, reason }     Facebook did not make it, and nothing is public: the caller sends a normal photo post
//   { error }                      it may or may not be public (Facebook did not answer clearly): never post a second one
const textOf = a => {
  const e = a && a.error;
  if (!e) return '';
  const raw = typeof e === 'string' ? e : [e.message, e.description].filter(Boolean).join(' ');
  const m = raw.match(/"message"\s*:\s*"((?:[^"\\]|\\.)+)"/) || raw.match(/\\"message\\"\s*:\s*\\"(.+?)\\"/);
  return (m ? m[1] : raw).replace(/\s+/g, ' ').slice(0, 200);
};
const of = name => ($(name).isExecuted ? $(name).first().json || {} : {});
const state = of('Post made?');
if (state.next !== 'publish') {
  return [{ json: { fallback: true, reason: textOf(of('Make button post')) || textOf(of('Photo link')) || 'Facebook did not make the post in time' } }];
}
const out = of('Is it out?');
if (of('Publish post').success === true || out.is_published === true) return [{ json: { id: state.id, waSent: 'yes' } }];
const gone = of('Delete hidden post');
const reason = textOf(of('Publish post')) || 'Facebook did not publish it';
if (gone.success === true) return [{ json: { fallback: true, reason } }];
return [{ json: { error: 'WhatsApp button post: Facebook did not say if it went out. Look at the Page before posting again. ' + reason } }];
