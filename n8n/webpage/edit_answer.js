// "Answer" Code node of "Static OS - Website page edit": the page as the app shows it (after the change, if any).
const safe = (n) => { try { return $(n).first().json; } catch (e) { return null; } };
const plan = safe('Plan') || { ok: true };
const saved = safe('Save Product');
const p = (saved && saved.id ? saved : null) || $('Get Product').first().json || {};
const meta = (k) => String(((p.meta_data || []).find((m) => m.key === k) || {}).value || '');
const link = safe('Link Photos');
const text = String(p.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const error = link && !link.found.length ? (link.read ? 'No product photos found on that page' : 'Could not open that page') : plan.ok === false ? plan.error : saved && !saved.id ? 'The website did not save it' + (saved.message ? ': ' + saved.message : saved.error ? ': ' + String(saved.error.message || '').replace(/^\d+ - /, '').slice(0, 200) : '') : '';
return [{ json: {
  ok: !error,
  error,
  found: link ? link.found : undefined,
  combo: (() => { for (const n of ['Static photos ready', 'Combo photo first']) { try { if ($(n).all().some((x) => x.json && x.json.combo)) return true; } catch (e) {} } return false; })(),
  // link photos: how many went on the Static background, and in how many a floor reflection was cut off
  onStatic: (() => { try { return $('Static photos ready').all().filter((x) => x.json && x.json.onStatic).length; } catch (e) { return undefined; } })(),
  reflections: (() => { try { return $('Static photo pages').all().reduce((t, x) => t + ((x.json && x.json.reflections) || []).length, 0); } catch (e) { return undefined; } })(),
  skipped: (() => { try { const c = $('Check request').first().json; return c.action === 'linkadd' ? Math.max(0, c.urls.length - $('Upload Link Media').all().filter((x) => x.json && x.json.id && !x.json.combo).length) : 0; } catch (e) { return 0; } })(),
  product: {
    id: p.id, name: p.name, slug: p.slug, status: p.status, permalink: p.permalink,
    images: (p.images || []).map((im) => ({ id: im.id, src: im.src, alt: im.alt })),
    focus: meta('rank_math_focus_keyword'), seoTitle: meta('rank_math_title'), metaDesc: meta('rank_math_description'),
    text: text.slice(0, 600), words: text ? text.split(' ').length : 0,
  },
} }];
