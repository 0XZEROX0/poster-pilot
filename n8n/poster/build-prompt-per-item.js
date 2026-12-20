// The Style column of the Posts sheet holds the NAME of a background image in the Backgrounds folder in Drive (file name without extension).
// A blank or unknown name uses the default background below ('Static Dark'; the old name 'Static' means the same picture).
// A row with 2 or 3 items becomes 2 or 3 photo jobs (one per item); they are put back together into one poster later (Group Jobs By Row).
// Next photo: with Feedback = Redo, every item whose 'Next photo N' box is ticked (N = the item column, Item 1/2/3) gets the next store photo;
// the other items keep their photo. Feedback = 'Redo next image' still moves every item to its next photo.
// Manual photo N: a link pasted next to Item N. It wins over the items folder, the cache and the store for that item.
// PC build sent from Prices ('Build parts' column): one photo job for each part kind that goes on the poster (case, motherboard,
// graphics card, CPU, cooler, RAM, SSD, PSU; the first part of each kind), up to 8; Multi Item Layout puts them around the hero part.
// The build itself (Item 1) gets no photo. 'Redo next image' moves every part to its next photo.
// 'Part photos' (JSON { slot: link }, chosen by hand in the app): a part's link wins over every other photo for that part.
const listing = $('List Background Files').first().json;
const files = Array.isArray(listing.files) ? listing.files : [];
const posts = $('Read Posts Rows').all().map(i => i.json);
const DEFAULT_BG = 'Static Dark';
// Manufacturer websites used to look for product photos (taken from the old Style tab).
const SITES = { asus: 'asus.com', gigabyte: 'gigabyte.com' };
const norm = s => String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim();
const stripExt = n => norm(n).replace(/\.(png|jpe?g|webp|gif)$/i, '').trim();
const keyOf = s => stripExt(s).toLowerCase();
const byKey = new Map();
for (const f of files) { const k = keyOf(f.name); if (k && !byKey.has(k)) byKey.set(k, f); }
const findBg = name => byKey.get(keyOf(name));
// 'Static' was renamed 'Static Dark' in Drive on 2026-11-28; old posts that still say 'Static' keep the same background.
if (!byKey.has('static') && byKey.has('static dark')) byKey.set('static', byKey.get('static dark'));
if (!byKey.has(keyOf(DEFAULT_BG)) && files.length) byKey.set(keyOf(DEFAULT_BG), byKey.get('static') || files[0]);
const siteFor = text => SITES[norm(text).split('+')[0].trim().split(' ')[0].toLowerCase()] || '';
const cellLines = v => String(v === undefined || v === null ? '' : v).split(/\r?\n/).map(x => x.trim());
const ticked = v => /^(true|yes|1)$/i.test(norm(v));
const BUILD_PHOTO = ['case', 'mb', 'gpu', 'cpu', 'cooler', 'ram', 'ssd', 'psu'];
const buildPhotos = p => {
  let list = null;
  try { const v = JSON.parse(String(p['Build parts'] || '')); if (Array.isArray(v)) list = v; } catch (e) {}
  if (!list) return null;
  const out = [];
  for (const k of BUILD_PHOTO) { const q = list.find(x => x && x.slot === k && norm(x.name)); if (q) out.push({ slot: k, name: norm(q.name) }); }
  return out.length >= 2 ? out : null;
};

// Offer approval column: a poster is made for a waiting offer too (so the design shows on the offer before anyone approves it)
// and for an approved one; only a sent-back offer ('Rejected') gets none until it is sent again.
// If the sheet has no such column, every row counts as approved, as before.
const hasOfferGate = posts.some(p => Object.prototype.hasOwnProperty.call(p, 'Offer approval'));
// Redo with instructions (2026-12-04): the settings Claude made from the person's note ('Redo note: Read answer' in this run,
// else the saved 'Poster tweaks' column). Every job carries the post's tweaks, its own key (build part kind or item1..4),
// its photo cut ('whole' keeps the whole photo, see 'RAM: Keep Whole Photo'), cut_at (a saved cut-out older than it is not
// reused, see 'Match Items Folder Photo') and next photo (this run only).
let freshAns = null;
try { freshAns = $('Redo note: Read answer').first().json; } catch (e) {}
const tweaksOf = p => {
  if (freshAns && freshAns.tweaks && freshAns.tweaks[p.row_number]) return freshAns.tweaks[p.row_number];
  try { const o = JSON.parse(String(p['Poster tweaks'] || '')); return o && typeof o === 'object' ? o : null; } catch (e) { return null; }
};
// Edit designs by hand (2026-12-20): where the person moved, sized and turned the products ('Hand edit' column,
// post.hand), applied to the page by 'Hand edit: Apply'.
const handOf = p => { try { const o = JSON.parse(String(p['Hand edit'] || '')); return o && typeof o === 'object' && o.parts ? o : null; } catch (e) { return null; } };
const freshOf = p => (freshAns && freshAns.fresh && freshAns.fresh[p.row_number]) || { next: {}, recut: {} };
const out = [];
for (const p of posts) {
  if (hasOfferGate && norm(p['Offer approval']).toLowerCase() === 'rejected') continue;
  // Item 4 is only filled for a post with versions of one product (2-4 colours etc.).
  const bphotos = buildPhotos(p);
  const slotNums = bphotos ? bphotos.map((x, i) => 100 + i) : [1, 2, 3, 4].filter(n => norm(p['Item ' + n]) !== '');
  const names = bphotos ? bphotos.map(x => x.name) : slotNums.map(n => norm(p['Item ' + n]));
  let partLinks = {};
  try { const v = JSON.parse(String(p['Part photos'] || '{}')); if (v && typeof v === 'object') partLinks = v; } catch (e) {}
  const manualOf = (idx, slot) => norm(bphotos ? partLinks[bphotos[idx].slot] : p['Manual photo ' + slot]).replace(/,+$/, '');
  if (names.length === 0) continue;
  // Price after is the main price; when it is empty, Price before is used as the main price (and no old price is shown).
  const priceAfter = norm(p['Price after']) !== '' ? p['Price after'] : p['Price before'];
  const priceBefore = norm(p['Price after']) !== '' ? p['Price before'] : '';
  if (norm(priceAfter) === '') continue;

  // Feedback column: Ignore and Done are never processed; Redo is always processed again.
  const feedback = norm(p.Feedback).toLowerCase();
  if (feedback === 'ignore' || feedback === 'done') continue;
  const nextAll = feedback === 'redo next image';
  const redo = feedback === 'redo' || nextAll;
  // Rows already rendered are skipped, unless their product photo was missing (retried every run) or marked Redo.
  const missing = /^MISSING\b/.test(norm(p['Photo status']).toUpperCase());
  // A manual photo link that could not be downloaded (the site refused it) is not tried again until the link changes
  // or that item's Next photo is ticked. The row shows the problem in the app instead of being built forever.
  const failedLink = (norm(p['Photo status']).match(/^MISSING - PHOTO LINK FAILED: (\S+)/i) || [])[1] || '';
  if (failedLink && slotNums.some((n, i) => manualOf(i, n) === failedLink && !(nextAll || (redo && ticked(p['Next photo ' + n]))))) continue;
  // A row left on 'WORKING <time>' for more than 30 minutes was dropped by a run that never finished it: build it again (the items keep their photos).
  const wm = norm(p['Photo status']).match(/^WORKING\s+(\S+)/i);
  const stuck = !!wm && isFinite(Date.parse(wm[1])) && Date.now() - Date.parse(wm[1]) > 30 * 60 * 1000;
  if (norm(p['Image link']) !== '' && !missing && !redo && !stuck) continue;
  // Photo # = which of the store product images was used last, one number per item ("1,2,1"); a single number is used for every item.
  const idxList = String(p['Photo #'] === undefined || p['Photo #'] === null ? '' : p['Photo #']).split(/[\s,;]+/).map(Number).filter(n => Number.isFinite(n) && n >= 1).map(Math.floor);

  const choice = norm(p.Style);
  const bgFile = (choice && findBg(choice)) || findBg(DEFAULT_BG);
  const used = bgFile ? stripExt(bgFile.name) : DEFAULT_BG;
  const rowNumber = p.row_number;
  // Product image / Cached from cells: one line per item (item 1 on the first line).
  const productLines = cellLines(p['Product image']);
  const cachedLines = cellLines(p['Cached from']);

  const tw = tweaksOf(p);
  const fr = freshOf(p);
  const keys = slotNums.map((n, i) => bphotos ? bphotos[i].slot : 'item' + n);
  names.forEach((itemName, idx) => {
    const slot = slotNums[idx];
    const key = keys[idx];
    const nextImage = nextAll || (redo && ticked(p['Next photo ' + slot])) || !!fr.next[key];
    const cur = idxList[idx] || idxList[0] || 1;
    const photoIndex = nextImage ? cur + 1 : cur;
    const website = siteFor(p.Company) && names.length === 1 ? siteFor(p.Company) : (siteFor(itemName) || (names.length === 1 ? siteFor(p.Company) : ''));
    // The Product image column also records a Drive link when the photo came from the Drive cache or items folder.
    // Only real web links are treated as a manual override; Drive links are ignored here, and so is the link when the next image is wanted.
    const rawOverride = norm(productLines[idx] || '');
    const manualRaw = manualOf(idx, slot);
    const manualLink = (!nextImage && /^https?:\/\//i.test(manualRaw)) ? manualRaw : '';
    const manualInputOk = !!manualLink;
    const override = manualInputOk ? manualLink : ((nextImage || /drive\.google\.com|docs\.google\.com/i.test(rawOverride)) ? '' : rawOverride);
    out.push({
      json: {
        row_number: rowNumber,
        item_index: idx,
        item_count: names.length,
        item_name: itemName,
        row_item_name: bphotos ? norm(p['Item 1']) : names.join(' + '),
        build_part: !!bphotos,
        company: norm(p.Company),
        style_choice: choice,
        style_used: used,
        bg_file_id: bgFile ? bgFile.id : '',
        accent_color: '',
        price_before: priceBefore,
        price_after: priceAfter,
        prompt: '',
        has_podium: true,
        file_name: ('poster-row' + rowNumber + '-' + used).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 80),
        website: website,
        search_query: website ? ('site:' + website + ' ' + itemName) : '',
        product_image_override: override,
        manual_link_input: manualInputOk,
        cached_from_line: norm(cachedLines[idx] || ''),
        next_image: nextImage,
        photo_index: photoIndex,
        tweak_key: key,
        tweak_keys: keys,
        tweaks: tw,
        hand: handOf(p),
        cut_mode: (tw && tw.parts && tw.parts[key] && tw.parts[key].cut) || '',
        cut_at: (tw && tw.parts && tw.parts[key] && tw.parts[key].cutAt) || ''
      },
      pairedItem: { item: 0 }
    });
  });
}
return out;
