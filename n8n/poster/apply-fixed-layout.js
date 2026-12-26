// Backgrounds with a row in the 'Layouts' tab get a fixed layout: the product box, the name area, the price area and (optional) the monitor spec icons area
// are given in percent of the poster. The product(s) stand inside the box (on its bottom edge), the name is centred in its area (font shrinks to fit),
// the price is centred in its area (scaled to fit) and, for a single monitor, the spec icons are spread along a curve inside their area (the middle one lowest,
// the outer ones higher and tilted), to follow the curve of a round podium. 'Specs curve %' sets how far the middle icon drops (0 = straight).
// A Specs area lower than 5.5% (a thin podium edge) gets the icon beside its text, in white, so both fit on the edge (user, 2026-12-24).
// If the row has no Specs numbers, the icons are not shown (a monitor's specs are under its name anyway). Backgrounds without a row are left exactly as they are.
const item = JSON.parse(JSON.stringify($('Place Text Smartly').first().json));
const info = $('Merge Photo Paths').first().json;
const rows = ($input.first().json && $input.first().json.values) || [];
// Names on the poster, on every background: a name a person typed in the app (post.posterNames, column 'Poster names') is used exactly
// as typed. With 2+ products, the other names (cut to 7 words) never end on a dash or a half phrase ('Monitor Arm – Up to' becomes
// 'Monitor Arm'). PC builds (a spec list) and versions of one product (one shared name) have no typed names. The app shows the
// automatic names with the same rules (src/data/posterNames.ts).
const safe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const key = s => String(s === undefined || s === null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase();
const tidy = l => l.replace(/(?:[\s,\-\u2013\u2014\/|]+(?:up|to|with|for|and|of)?)+$/i, '') || l;
const count = Number(info.item_count) || 1;
// Monitors (user, 2026-12-26): the model on top and the specs in a smaller line under it, always in the same order: screen size,
// resolution, panel, Hz, ms ('Lenovo Legion 25-1P' / '25" FHD IPS 320Hz 0.5ms'). A typed name is split the same way, so what is typed is
// what shows. The two functions also go into the page (window.__monLine), where 'Edit by hand' shows typed names (hand-text.js).
// The app has the same rules in src/data/posterNames.ts (monitorName); tests/poster-names.test.ts checks they match.
function monSplit(raw) {
  const SPECS = [
    /(?<![\d.])\d{2}(?:\.\d)?\s*-?\s*(?:″|”|"|''|′′|inch\b|in\b)/gi,
    /\b(?:UWQHD|WQHD|QHD|2K|4K|UHD|FHD|Full\s?HD)\b/gi,
    /\b(?:(?:SS|Fast|Rapid|Nano)[\s-]+)?(?:QD[\s-]?OLED|W-?OLED|OLED|Mini[\s-]?LED|IPS|VA|TN)\b/gi,
    /\b\d{2,3}\s*hz\b/gi,
    /\b\d+(?:\.\d+)?\s*ms\b/gi,
  ];
  let model = String(raw).replace(/\s+/g, ' ').trim();
  const found = SPECS.map(re => { const hit = model.match(re) || []; model = model.replace(re, ' '); return hit; });
  // The pixels (1080p, 1920x1080) are only shown when the name has no short word for them.
  const px = /\b(?:\d{3,4}\s*[x×]\s*\d{3,4}|(?:1080|1440|2160)p)\b/gi;
  const pixels = model.match(px) || [];
  model = model.replace(px, ' ');
  if (!found[1].length) found[1] = pixels.slice(0, 1);
  const say = [
    s => parseFloat(s) + '"',
    s => (/^full/i.test(s) ? 'FHD' : s.replace(/\s/g, '').toUpperCase().replace(/[X×]/, 'x').replace(/P$/, 'p')),
    s => s.toUpperCase().replace(/^(FAST|RAPID|NANO)\b/, w => w[0] + w.slice(1).toLowerCase()).replace(/^MINI/, 'Mini').replace(/^QD OLED/, 'QD-OLED'),
    s => parseInt(s, 10) + 'Hz',
    s => parseFloat(s) + 'ms',
  ];
  const specs = found.map((hit, i) => (i === 2 ? hit : hit.slice(0, 1)).map(say[i]).join(' ')).filter(Boolean).join(' ');
  model = model.replace(/[(\[]\s*[)\]]/g, ' ').replace(/\s+/g, ' ').replace(/(?:[\s,\-\u2013\u2014\/|]+(?:up|to|with|for|and|of)?)+$/i, '').trim();
  return { model, specs };
}
function monLine(raw) {
  const e = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const m = monSplit(raw);
  return m.specs ? e(m.model) + (m.model ? ' ' : '') + '<span class="mon">' + e(m.specs) + '</span>' : e(m.model);
}
// Names of PC builds and bundles from Prices start with 'PC build:' / 'Bundle:'; the poster starts with the items' names (user, 2026-12-07).
const noKind = s => { const all = String(s || ''); const rest = all.replace(/^\s*(?:pc\s*builds?|bundles?|تجميعة|باندل)(?=[\s:\-\u2013\u2014|]|$)\s*[:\-\u2013\u2014|]*\s*/i, ''); return rest.trim() ? rest : all; };
let typedList = [], shared = false, sharedTitle = '', prow = {};
try {
  prow = $('Read Posts Rows').all().map(i => i.json).find(r => r.row_number === info.row_number) || {};
  sharedTitle = String(prow['Title'] || '').trim();
  shared = !!sharedTitle;
  typedList = JSON.parse(String(prow['Poster names'] || '[]'));
} catch (e) {}
const typedFor = raw => { const hit = Array.isArray(typedList) && !shared ? typedList.find(x => x && key(x.for) === key(raw)) : null; return hit ? String(hit.name || '').replace(/\s+/g, ' ').trim() : ''; };
const typedOne = count <= 1 ? typedFor(info.item_name) : '';
const isMon = raw => !/\b(?:arm|stand|mount|holder)\b/i.test(raw) && [1, 2, 3, 4].some(k => key(prow['Item ' + k]) === key(raw) && /monitor/i.test(String(prow['Category ' + k] || '')));
// A cut name of a poster with several products: at most 7 words, like 'Multi Item Layout'.
const first7 = raw => { const m = monSplit(raw); return (tidy(m.model.split(' ').slice(0, 7).join(' ')) + ' ' + m.specs).trim(); };
const monLines = []; // the lines of the name block that are monitors
if (item.screenshot_request && item.screenshot_request.html) {
  const prods = count > 1 && Array.isArray(info.products) ? info.products : [];
  const isBuild = String(prow['Build parts'] || '').trim().length > 2;
  const oneMon = count <= 1 && !isBuild && isMon(info.item_name);
  if (oneMon) monLines.push(0);
  const lineOf = (l, i) => {
    const p = prods[i];
    if (!p || isBuild) return tidy(l);
    if (shared ? i > 0 || !isMon(p.name) : !isMon(p.name)) return shared ? tidy(l) : safe(typedFor(p.name)) || tidy(l);
    monLines.push(i);
    if (!shared) return monLine(typedFor(p.name) || first7(p.name));
    const at = l.indexOf('<span class="opts">');
    return monLine(first7(sharedTitle)) + (at < 0 ? '' : l.slice(at));
  };
  if (typedOne || oneMon || count > 1) item.screenshot_request.html = item.screenshot_request.html.replace(/<div class="name">([\s\S]*?)<\/div>/, (all, t) => '<div class="name">'
    + (oneMon ? monLine(typedOne || noKind(info.item_name)) : typedOne ? safe(typedOne) : t.split('<br>').map(lineOf).join('<br>')) + '</div>');
  if (monLines.length) item.screenshot_request.html = item.screenshot_request.html.replace('</style>', () => '.name{-webkit-line-clamp:6 !important}'
    + '.name .mon{display:block;font-size:0.68em;font-weight:700;letter-spacing:0.5px;line-height:1.25;text-transform:none}.name .mon+br{display:none}</style>'
    + '<script>' + monSplit + monLine + 'window.__monLine=monLine;window.__monLines=' + JSON.stringify(monLines) + ';</script>');
}
if (!item.screenshot_request || !item.screenshot_request.html || !rows.length) return [{ json: item }];
const norm = s => String(s || '').toLowerCase().replace(/\.(png|jpe?g|webp|gif)$/, '').replace(/\s*\[[^\]]*\]\s*/g, ' ').replace(/\s+/g, ' ').trim();
const want = norm(info.style_used);
const row = rows.find(r => norm(r[0]) === want);
if (!row) return [{ json: item }];
const num = i => Number(String(row[i]).replace(',', '.'));
const has = i => row[i] !== undefined && row[i] !== null && String(row[i]).trim() !== '';
const box = [num(1), num(2), num(3), num(4)], name = [num(5), num(6), num(7), num(8)], price = [num(9), num(10), num(11), num(12)];
if ([...box, ...name, ...price].some(v => !isFinite(v))) return [{ json: item }];
const specRect = [num(13), num(14), num(15), num(16)];
const hasSpec = [13, 14, 15, 16].every(has) && specRect.every(v => isFinite(v));
const curve = has(17) && isFinite(num(17)) ? Math.max(0, num(17)) : 3.5;
let h = item.screenshot_request.html;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
// One item (not a monitor, those are written above) and no spec area: the full name.
if (!typedOne && !monLines.length && !hasSpec && (Number(info.item_count) || 1) <= 1 && info.item_name) {
  h = h.replace(/<div class="name">[\s\S]*?<\/div>/, () => '<div class="name">' + esc(noKind(info.item_name).trim()) + '</div>');
}
const thinCss = '.mspecs.thin .mchip{flex-direction:row;justify-content:center;gap:8px}.mspecs.thin .mchip>*{flex:none}.mspecs.thin [class^="mi"]{width:32px;height:32px;background:#fff !important;filter:drop-shadow(0 1px 4px rgba(0,0,0,.6))}';
const css = (hasSpec ? thinCss : '.mspecs{display:none !important}') + '.name:after{display:none !important}';
// Column S (optional): accent colour for this background (price, frame line), e.g. #FF9A1F. Empty = the brightest neon colour of the background.
const accentCol = has(18) && /^#[0-9a-fA-F]{6}$/.test(String(row[18]).trim()) ? String(row[18]).trim() : '';
const css2 = css + (accentCol ? ':root{--acc:' + accentCol + ' !important}.after{color:' + accentCol + ' !important}.prices{border-color:' + accentCol + ' !important}' : '');
const script = String.raw`<script>(function(){
var LAY=__LAYOUT__;
function put(el,k,v){el.style.setProperty(k,v,'important');}
function go(){try{
var st=document.querySelector('.stage'),sh=document.querySelector('.shadow'),nm=document.querySelector('.name'),pr=document.querySelector('.prices'),ib=document.querySelector('.infoblock'),sp=document.querySelector('.mspecs'),bg=document.querySelector('img.bg');
var B=LAY.box,NM=LAY.name,PR=LAY.price,SPC=LAY.specs;
if(st){var cx=(B[0]+B[2])*5;put(st,'left',cx+'px');put(st,'width',((B[2]-B[0])*10)+'px');put(st,'height',((B[3]-B[1])*10)+'px');put(st,'bottom',(1000-B[3]*10)+'px');
document.body.classList.add('podium');
if(sh){sh.style.display='block';sh.style.left=cx+'px';sh.style.top=(B[3]*10-26)+'px';}}
var cv=document.createElement('canvas');cv.width=100;cv.height=100;var c2=cv.getContext('2d');c2.drawImage(bg,0,0,100,100);
function lum(r){var x0=Math.max(0,Math.floor(r[0])),y0=Math.max(0,Math.floor(r[1])),x1=Math.min(100,Math.ceil(r[2])),y1=Math.min(100,Math.ceil(r[3])),d=c2.getImageData(x0,y0,Math.max(1,x1-x0),Math.max(1,y1-y0)).data,s=0,n=0,i;for(i=0;i<d.length;i+=4){s+=.299*d[i]+.587*d[i+1]+.114*d[i+2];n++;}return s/n;}
if(nm){var rx=NM[0]*10,ry=NM[1]*10,rw=(NM[2]-NM[0])*10,rh=(NM[3]-NM[1])*10;
put(nm,'position','absolute');put(nm,'left',rx+'px');put(nm,'right','auto');put(nm,'width',rw+'px');put(nm,'display','block');put(nm,'-webkit-line-clamp','unset');put(nm,'text-align','center');put(nm,'overflow','visible');put(nm,'line-height','1.08');
var fs=Math.min(58,rh*0.95);put(nm,'font-size',fs+'px');put(nm,'top',ry+'px');
while(fs>18&&nm.scrollHeight>rh+2){fs-=2;put(nm,'font-size',fs+'px');}
put(nm,'top',(ry+(rh-nm.offsetHeight)/2)+'px');
var dark=lum(NM)>150;put(nm,'color',dark?'#0e1838':'#ffffff');put(nm,'text-shadow',dark?'0 1px 6px rgba(255,255,255,.85)':'0 3px 14px rgba(0,0,0,.85)');}
if(pr){if(ib&&ib.contains(pr)){ib.parentNode.insertBefore(pr,ib);if(sp)ib.parentNode.insertBefore(sp,ib);ib.parentNode.removeChild(ib);}
if(sp&&!SPC)sp.style.display='none';
var px0=PR[0]*10,py0=PR[1]*10,pw=(PR[2]-PR[0])*10,ph=(PR[3]-PR[1])*10;
put(pr,'position','absolute');put(pr,'bottom','auto');put(pr,'transform','none');put(pr,'left',px0+'px');put(pr,'top',py0+'px');
var w=pr.offsetWidth,hh=pr.offsetHeight,k=Math.min(1,pw/w,ph/hh);
put(pr,'left',(px0+pw/2)+'px');put(pr,'top',(py0+ph/2)+'px');put(pr,'transform','translate(-50%,-50%) scale('+k+')');}
if(sp&&SPC&&!sp.getAttribute('data-curved')){var sx=SPC[0]*10,sy=SPC[1]*10,sw=(SPC[2]-SPC[0])*10,sht=(SPC[3]-SPC[1])*10;
var chips=[].slice.call(sp.children),nc=chips.length,thin=sht<55;
if(nc){if(thin)sp.classList.add('thin');var cw=chips[0].offsetWidth,chh=chips[0].offsetHeight;
put(sp,'display','block');put(sp,'position','absolute');put(sp,'left',sx+'px');put(sp,'top',sy+'px');put(sp,'right','auto');put(sp,'width',sw+'px');put(sp,'height',sht+'px');put(sp,'transform','none');
if(thin){cw=0;chips.forEach(function(c){c.style.cssText='position:absolute;width:max-content;min-width:0';cw=Math.max(cw,c.offsetWidth);});chh=chips[0].offsetHeight;}
var slot=sw/nc,k=Math.min(1,slot*(thin?0.94:0.98)/Math.max(cw,1)),sag=(LAY.curve||0)*10,i2,t,u,yy,ang;
for(i2=0;i2<nc;i2++){t=(i2+0.5)/nc;u=2*t-1;yy=sht/2-sag/2+sag*(1-u*u);ang=Math.atan(-4*sag*u/sw)*180/Math.PI;
chips[i2].style.cssText='position:absolute;margin:0;width:'+cw+'px;left:'+(slot*(i2+0.5)-cw/2)+'px;top:'+(yy-chh/2)+'px;transform:rotate('+ang+'deg) scale('+k+');transform-origin:center center';}
sp.setAttribute('data-curved','1');}}
}catch(e){}}
function start(){setTimeout(go,900);}
function ready(){if(document.fonts&&document.fonts.ready){document.fonts.ready.then(start);}else{start();}}
var b0=document.querySelector('img.bg');
if(b0&&b0.complete&&b0.naturalWidth)ready();else if(b0)b0.addEventListener('load',ready);
})();</script>`.replace('__LAYOUT__', JSON.stringify({ box, name, price, specs: hasSpec ? specRect : null, curve }));
// Column T (optional): 'Middle' = backgrounds with no podium; the product is centred in the box instead of standing on its bottom edge,
// and the podium shadow/reflection are hidden (added 2026-12-13 for Static x Jungle Leopard).
const alignMid = has(19) && /^(middle|mid|centre|center)/i.test(String(row[19]).trim());
const css3 = css2 + (alignMid ? '.stage .product,.stage img{object-position:center center !important}.shadow,.reflclip,.reflbox{display:none !important}' : '');
h = h.replace('</style>', css3 + '</style>');
h = h.replace('</body>', script + '</body>');
item.screenshot_request.html = h;
return { json: item };
