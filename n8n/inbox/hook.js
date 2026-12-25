// "Who wrote" Code node: a call from Meta says who wrote and which ad brought them. The message itself is not taken from
// the call: the next node reads the chat from Meta with our own token, so a made-up call can never put words in a chat.
const body = $input.first().json.body || {};
const pf = body.object === 'page' ? 'messenger' : body.object === 'instagram' ? 'instagram' : '';
const cut = (s, n) => (typeof s === 'string' ? s.trim().slice(0, n) : '');
const people = new Map();
if (pf) for (const entry of (Array.isArray(body.entry) ? body.entry : []).slice(0, 50)) {
  const own = String(entry.id || '');
  for (const e of [...(entry.messaging || []), ...(entry.standby || [])]) {
    // Our own answers come back too ("echo"): there the customer is the one who receives.
    const echo = Boolean(e.message && e.message.is_echo);
    const person = String((echo ? e.recipient : e.sender)?.id || '');
    if (!/^\d{5,30}$/.test(person) || person === own) continue;
    // Seen and delivered notices carry no news for us.
    if (!e.message && !e.postback && !e.referral) continue;
    const r = e.referral || (e.message && e.message.referral) || (e.postback && e.postback.referral);
    const x = r && r.ads_context_data ? r.ads_context_data : {};
    const ad = r && (r.ad_id || r.source === 'ADS')
      ? { id: cut(String(r.ad_id || ''), 40), title: cut(x.ad_title, 300), photo: cut(x.photo_url || x.video_url, 1500), post: cut(String(x.post_id || ''), 80), ref: cut(r.ref, 200), at: Number(e.timestamp) || Date.now() }
      : null;
    const was = people.get(person);
    people.set(person, { pf, person, ad: ad || (was ? was.ad : null) });
  }
}
return [...people.values()].map(json => ({ json }));
