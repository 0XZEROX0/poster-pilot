// ---------- shop readers and matching ----------
// The matching rules and the readers of the 8 first shops. Used by BOTH competitor checks: the offers check
// (Static OS - Competitor Prices, cBTEsBYTVhNS8p7q: offers-head.js + match.js + shops.js + offers-tail.js) and the
// price list check (check-head.js + match.js + shops.js + check-tail.js). `node build.cjs --code offers|check` prints
// a node's code. When a rule changes, raise the rules version in both checks
// (price list: Settings.matchVersion; offers: MATCH_VERSION in offers-head.js). Rules version now 19.
// Needs `sd` (workflow static data) and `this.helpers` (n8n Code node).
const SIGMA_CACHE = 12 * 3600 * 1000;
const norm = s => ' '+String(s||'').toLowerCase().replace(/\buitra\b/g,'ultra').replace(/\bwi[\s-]*fi(?=\b|\d)/g,'wifi').replace(/\bwifi(\d)/g,'wifi $1').replace(/[^a-z0-9]+/g,' ').trim()+' ';
const words = s => String(s||'').toLowerCase().replace(/\buitra\b/g,'ultra').replace(/[()\[\],\/″"]/g,' ').split(/\s+/).filter(Boolean);
const SKIP = new Set(['tray','box','mpk','mhz','gen4','gen5','nvme','80','80+','gold','bronze','full','modular','pcie','atx','5.1','3.1','fast','ips','qhd','fhd','cpu','liquid','cooler','mm','edition','gaming','processor','core','intel','amd','wifi7','wifi6e','3x','2x','tg','ddr4','ddr5','d4','oc','argb','rgb','black','white']);
const isCap = t => /^\d+(gb|tb|g|w)$/.test(t) || /^\d+x\d+$/.test(t);
// Sizes, speeds and plain numbers: not enough on their own to say two products are the same.
const isSpec = t => (t = String(t).replace(/ /g, ''), isCap(t) || /^\d+(\.\d+)?(x\d+)?(gb|tb|g|t|w|mt|mts|mhz|hz|ms|mm|v|rpm|inch)?$/.test(t) || /^\d+x\d+(gb|g)$/.test(t) || /^(cl|pc|ddr|gddr|lpddr)\d+/.test(t) || /^m\.?2$/.test(t));
// Known brands (with other spellings). The first one in our name must be in the shop's name.
const BRANDS = [['asus','rog'],['gigabyte','aorus'],['msi'],['asrock'],['biostar'],['intel'],['amd'],['wd','western digital'],['samsung'],['kingston'],['hyperx'],['corsair'],['g skill','gskill'],['teamgroup','team group','t force','tforce'],['adata','xpg'],['lexar'],['hiksemi','hikvision'],['crucial'],['seagate'],['toshiba'],['sandisk'],['pny'],['patriot'],['netac'],['kioxia'],['transcend'],['apacer'],['silicon power'],['antec'],['lian li','lianli'],['cooler master','coolermaster'],['deepcool','deep cool'],['thermalright'],['be quiet'],['seasonic','sea sonic'],['nzxt'],['xigmatek'],['darkflash','dark flash'],['montech'],['fractal'],['phanteks'],['noctua'],['arctic'],['thermaltake'],['aerocool'],['fantech'],['redragon'],['logitech'],['razer'],['steelseries'],['zotac'],['palit'],['inno3d'],['sapphire'],['powercolor'],['xfx'],['galax'],['gainward'],['colorful'],['evga'],['benq'],['aoc'],['lg'],['viewsonic'],['philips'],['dell'],['hp'],['lenovo'],['acer'],['fsp'],['super flower'],['1stplayer'],['gamemax'],['arktek'],['id cooling'],['jungle leopard'],['ctrl'],['metaphyuni'],['polartherm'],['thermal grizzly'],['havit'],['gamdias'],['marvo'],['rapoo'],['a4tech'],['onikuma'],['ugreen'],['tp link'],['d link'],['mercusys'],['tenda']];
function brandOf(name){ const O = norm(name); let best = null, at = 1e9; for (const b of BRANDS) for (const a of b) { const i = O.indexOf(' '+a+' '); if (i >= 0 && i < at) { at = i; best = b; } } return best; }
function keyTokens(name){
  const w = words(name).map((t,i,a)=> (/\d/.test(t) && /^[a-z]$/.test(a[i+1]||'')) ? t+' '+a[i+1] : t);
  return w.filter(t => /\d/.test(t) && !SKIP.has(t) && !/^\d+hz$/.test(t) && !/^cl\d+$/.test(t) && !/^\d+mhz$/.test(t) && !/^\d+mt\/s$/.test(t) && !/^\d+(\.\d+)?ms$/.test(t) && !(/^\d+$/.test(t) && Number(t)<100) && !/^\d+mm$/.test(t));
}
function query(name){
  const w = words(name);
  const k = keyTokens(name).filter(t=>!isCap(t));
  const mixed = k.filter(t=>/[a-z]/.test(t) && /\d/.test(t) && t.replace(/[^a-z0-9]/g,'').length>=4).sort((a,b)=>b.length-a.length);
  if (mixed.length) { let q = mixed[0]; if (/^(rtx|rx|gtx)$/.test(w[w.indexOf(q)-1]||'')) q = w[w.indexOf(q)-1]+' '+q; return q; }
  const digits = k.filter(t=>/^\d{3,5}$/.test(t));
  if (digits.length) { const i = w.indexOf(digits[0]); const prev = w[i-1]; const next = w[i+1]; let q = (prev && !/^\d+$/.test(prev) ? prev+' ' : (w[i-2]? w[i-2]+' ':''))+digits[0]; if (/^(ti|super|xt|x3d)$/.test(next||'')) q += ' '+next; return q; }
  return w.filter(t=>!SKIP.has(t)).slice(0,3).join(' ');
}
const MODELW = ['gx','gc','bc','gm','rm','rme','cx','cv','mwe','tx','px','gf','sf'];
const VARIANTS = ['ti','super','xt','xtx','x3d','gre','plus','max','mini','lite','se','digital','horizon','ice','ii','iii','ultra','vision','refined','evo','csm','duo','aero','master','extreme','stealth','apex','hero','formula','tomahawk','carbon','edge','mortar','bazooka','godlike','ace','taichi','riptide','legend','ud','ds3h','gaming x','gaming plus','sonic','phantom gaming'];
const SERIES = ['wifi','dual','prime','tuf','rog','strix','aorus','eagle','windforce','ventus','shadow','inspire','focus','elite','pro','blue','red','green','viper','fury','vengeance','peerless','phantom','burst','frozn','force','gaming'];
function hasTok(title, tok, ours){
  const parts = String(tok).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const t = norm(title).trim();
  if (/^\d+$/.test(tok) && ours) { // a bare number (5600, 5060) only counts next to the same word as ours (Ryzen 5 5600, RTX 5060), never as DDR5-5600
    const ow = norm(ours).trim().split(' '), i = ow.indexOf(tok), prev = ow[i-1];
    const tw = t.split(' ');
    return tw.some((w, j) => w === tok && !/^(ddr\d|pc\d|lpddr\d)$/.test(tw[j-1]||'') && (!prev || tw[j-1] === prev || tw[j-2] === prev));
  }
  const re = new RegExp('(^| )'+parts.join(' ?')+'( |$)');
  return re.test(t) || re.test(t.replace(/(\d+) ?gb\b/g,'$1g')) || re.test(t.replace(/(\d+) g\b/g,'$1g'));
}
const headOf = title => String(title).split(/\s[–—-]\s|\(|\||,|\swith\s|\sfor\s/i)[0];
const pack = s => /\bmpk\b/i.test(s) ? 'MPK' : /\btray\b/i.test(s) ? 'tray' : /\bbox(ed)?\b/i.test(s) ? 'box' : '';
// Tray (Sigma also writes TREY), OEM and MPK, with or without a fan, are one group: the tray. A name without any of these words is the box.
const cpuPackOf = s => / (tray|trey|oem|mpk) /.test(s) ? 'tray' : 'box';
const isCpuName = name => { const O = norm(name); return / (ryzen|core ultra|core i[3579]|i[3579] \d{4,5}[a-z]*|xeon|pentium|celeron|athlon|threadripper|processor) /.test(O) && !/ (cooler|fan|fans|aio|heatsink|liquid|paste|motherboard|board) /.test(O); };
// ---------- motherboard names ----------
// The words after the chipset are the board's model: B550M-K and B550M-K ARGB, B850 MAX GAMING WIFI and the same with W
// (white), B550M-A and B550M-A (WI-FI) are different boards. Any word there that only one of the two names has means
// another board. Only words that shops add as a description are left out.
const BOARD_SAYS = new Set(['motherboard','motherboar','mainboard','board','desktop','ddr4','ddr5','d4','d5','rev','version','ver','new','original','matx','atx','m','micro','mini','itx','eatx','socket','chipset','supports','support','series','gen','usb','hdmi','pcie','lan','the','and','for','with','ready','asus','gigabyte','msi','asrock','biostar','rog','tuf','aorus','prime','intel','amd','gaming','wifi','ax','ac','be','max','ryzen']);
const isBoardName = s => { const O = norm(s); return / (asus|rog|gigabyte|aorus|msi|asrock|biostar) /.test(O) && / [abhxz][4-9][1-9]0[a-z]? /.test(O) && !/ (cooler|psu|case|monitor|laptop|power supply|processor|ryzen|core) /.test(O); };
// Lights a board only supports or has sockets for (ARGB header, Aura Sync RGB support) are not part of its name.
const boardText = s => String(s).replace(/\bw\/(?=\s|\w)/gi,' with ').replace(/\(\s*(wi-?fi(?: ?\d+e?)?|a-?rgb|white|w)\s*\)/gi,' $1 ').replace(/\b(?:\d+ ?x ?)?(?:addressable )?a?-?rgb(?: gen ?\d)? (?:headers?|support|sync|lighting|ready|connectors?)\b/gi,' ').replace(/\ba-rgb\b/gi,'argb').replace(/\bwf(\d+e?)\b/gi,'wifi $1').replace(/\bg5\b/gi,'gen5');
// The part of the name after the chipset: all of it, and up to where the shop starts describing the board.
function boardName(name){
  const H = norm(headOf(boardText(name)).split(/:\s/)[0]), cm = H.match(/ [abhxz][4-9][1-9]0[a-z]? /);
  const full = cm ? H.slice(cm.index + cm[0].length - 1) : ' ';
  return { full, short: full.replace(/ (intel|amd|core|ryzen|lga ?\d*|am[45]|socket|motherboar|motherboard|mainboard|atx|matx|micro|mini itx|m atx|high|dual|reliable|stable|premium|powerful|durable|ultra durable) .*$/, ' ') };
}
function boardWords(name){
  const { full, short } = boardName(name);
  const out = short.trim().split(' ').filter(w => w && !BOARD_SAYS.has(w) && !/^\d+e?$/.test(w) && !/^(gen|wifi|lga|ddr)\d*e?$/.test(w));
  // ARGB is also looked for later in the short name (B550M-K Micro-ATX ARGB Motherboard).
  if (/ argb /.test(full) && !out.includes('argb')) out.push('argb');
  return out;
}
function boardDiff(ours, title){
  const a = boardWords(ours), b = boardWords(title), T = norm(boardText(title)), O = norm(boardText(ours));
  const joined = (list, w) => list.join('').includes(w); // H610M K = H610M-K, DS3H = DS 3H
  return a.filter(w => !T.includes(' '+w+' ') && !joined(b, w)).concat(b.filter(w => !O.includes(' '+w+' ') && !joined(a, w)));
}
// ---------- every other product (cases, coolers, cards, power supplies, SSDs...) ----------
// Antec C5 and C5 Curve, C6 Curve and C6 Wood, Core Reactor II and II VE, Aqua Elite 360 V3 and V6 are different products.
// SAYS: words that only describe a product (what it is, colour, size, praise). Every other word is part of the model.
const SAYS = new Set(('the and with for of in on by to up a an new best original genuine edition version ver series model rev x cm mm m g inch in k s gb tb mb bk al wt handle combo global sff ' +
  'argb rgb frgb addressable led lighting light lights infinity mirror pwm fan fans pack pcs pc reverse reversed standard blade included includes pre installed remote controller smart link easy clip daisy chain hub port ' +
  'black white silver grey gray pink red blue green colour color dark arctic snow ' +
  'case cases chassis computer tower mid full micro mini atx matx eatx itx e gaming gamer tempered glass tg panel side panels front type typec c usb btf support supports ready digital lcd dgt display screen temp temperature steel airflow high vertical ' +
  'cpu cooler cooling cooled liquid water hydro aio all one heatsink heat pipe pipes heatpipe heatpipes tdp radiator pump gen system dual single triple twin thermal paste grease putty compound direct touch copper base performance compact ' +
  'intel amd nvidia geforce radeon ryzen graphics graphic card cards gpu video vga oc overclocked overclock advanced pcie pci express architecture ' +
  'psu power supply unit watt watts modular non fully semi plus gold bronze platinum certified certification true rated braided cables cable tray box flat ' +
  'ssd nvme internal solid state drive sata nand interface consumer spreader heatspreader storage ' +
  'ram memory desktop udimm dimm module kit dram cl xmp expo ' +
  'monitor qhd fhd uhd wqhd ips va tn oled woled qd fast hz ms hdr essential ' +
  'mouse mousepad pad keyboard headset gamepad shooter wired wireless bluetooth tri mode waterproof rubber thickness arm desk mount spring gas vesa frame contact durable hydraulic bearing ' +
  'premium ultimate reliable powerful superior optimized panoramic').split(' '));
// Where the model part of a shop's name ends: the first word that says what the product is or lists its details.
const SAYS_FROM = /^(argb|rgb|frgb|case|chassis|mid|full|micro|mini|atx|matx|eatx|cpu|liquid|water|aio|all|cooler|cooling|air|heatsink|graphics?|gpu|card|monitor|power|psu|supply|ssd|nvme|pcie|pci|sata|gddr\w*|ddr\w*|thermal|fans?|with|for|\d+w|\d+mm|\d+gb?|\d+tb|80|gold|bronze|inch|usb|wired|wireless|memory|black|white)$/;
const saysText = s => norm(String(s).replace(/\bwave ?\(s\)/gi,'wave sata').replace(/™|®|&#\d+;/g,' ').replace(/\bfixed ?rgb\b/gi,'frgb').replace(/\bnon[- ]?a?rgb\b/gi,'nonrgb').replace(/\((s|p)\)/gi,' ').replace(/sata iii\b/gi,'sata').replace(/\bcorereactor\b/gi,'core reactor').replace(/\bcurved? (?:(?:tempered )?glass|tg)\b/gi,'glass').replace(/\bcurved?\b/gi,'curve').replace(/\bair(?=[ -]?(cpu|cooler|cooling|flow)\b)/gi,' ').replace(/(\d)R\b/g,'$1 r').replace(/(\b\w*\d\w*)-R\b/g,'$1'));
const typeOf = s => / (case|chassis) .* (psu|power supply) | (psu|power supply) .* case /.test(s) ? '' : / (graphics?|rtx|gtx|rx) /.test(s) ? 'card' : / (monitor) (?!arm|stand)/.test(s) ? 'monitor' : / (cooler|aio) /.test(s) ? 'cooler' : / (case|chassis) /.test(s) && !/ (fan|fans) case /.test(s) ? 'case' : / (psu|power supply) /.test(s) || (/ \d+w /.test(s) && / (bronze|gold|platinum|80 plus) /.test(s)) ? 'psu' : / (dimm|udimm|sodimm|ram|memory|ddr\d) /.test(s) ? 'ram' : / ssd /.test(s) ? 'ssd' : '';
// The number of fans a case comes with (4 Fan, 7 ARGB Fans), never "up to 8 fans" or "3 x 120mm".
const fanCount = s => { const m = s.replace(/ up to \d+ /g,' ').match(/ (\d) (?:x )?(?:argb |frgb |rgb |pwm |pre installed )*fans? /); return m ? Number(m[1]) : 0; };
const PSU_WATTS = / ([4-9]\d\d|1[0-6]\d\d) ?w /;
function otherModel(ours, title){
  const A = saysText(ours), T = saysText(title);
  let H = saysText(headOf(title).split(/:\s/)[0]);
  const tA = typeOf(A), tT = typeOf(H);
  const brand = new Set((brandOf(ours)||[]).concat(words(ours)[0]).join(' ').split(' '));
  const has = (s, w) => s.includes(' '+w+' ') || (w.length > 3 && s.replace(/ /g,'').includes(w));
  const isModel = w => !SAYS.has(w) && !brand.has(w) && !/\d/.test(w);
  // Each model word of ours must be in the shop's name.
  const out = A.trim().split(' ').filter(w => isModel(w) && !has(T, w));
  // Model words in the shop's name, after the first word of our model and before its description, that we do not have.
  const aw = new Set(A.trim().split(' ').filter(w => !brand.has(w) && !SAYS.has(w)));
  // A name that opens with advertising (Maximize Cooling with the Antec Flux Mesh) has its model further on.
  if (!H.trim().split(' ').some(w => aw.has(w))) H = T;
  const h = H.trim().split(' '), first = h.findIndex(w => aw.has(w)), from = first >= 0 && typeOf(A) === 'ram' ? 0 : first;
  const frame = / frame /.test(A);
  if (from >= 0 && !frame) for (const w of h.slice(from + 1)) { if (w !== 'air' && SAYS_FROM.test(w)) break; if (isModel(w) && !has(A, w)) out.push(w); }
  // V2, V3... is a newer model wherever it stands in the short name.
  if (!frame) for (const v of H.match(/ v[2-9](?= )/g) || []) if (!A.includes(v+' ')) out.push(v.trim());
  // A lone M after the model name is part of it (Flux M is not Flux or DF800 Flux), but not in M-ATX or M.2.
  const loneM = s => [...s.matchAll(/ ([a-z]{3,})(?= m (?!2 |atx ))/g)].map(m => m[1]).filter(isModel);
  if (loneM(A).some(w => !T.includes(' '+w+' m ')) || loneM(H).some(w => !A.includes(' '+w+' m '))) out.push('m');
  if (/ curve /.test(T) && !/ curve /.test(A) && !/ monitor /.test(T)) out.push('curved');
  // No lights / lights, and fixed lights / addressable lights.
  if ((/ nonrgb /.test(T) && / a?rgb /.test(A)) || (/ nonrgb /.test(A) && / a?rgb /.test(T) && !/ nonrgb /.test(T))) out.push('lights');
  if ((/ frgb /.test(H) && / argb /.test(A) && !/ frgb /.test(A)) || (/ frgb /.test(A) && / argb /.test(H) && !/ frgb /.test(T))) out.push('fixed lights');
  // Fans sold with a standard or a reverse blade.
  if ((/ standard blade /.test(A) && / reversed? /.test(T) && !/ standard /.test(T)) || (/ reverse /.test(A) && / standard blade /.test(T) && !/ reversed? /.test(T))) out.push('other blade');
  if (tA && tT && tA !== tT && !/\+/.test(ours)) out.push('not a '+tA);
  if (tA !== 'case' && typeOf(T) === 'cooler') {
    if (/ lcd /.test(A) && !/ (lcd|screen|display) /.test(T)) out.push('no LCD');
    if (/ lcd /.test(H) && !/ (lcd|screen|display|vision|digital|dgt) /.test(A)) out.push('LCD');
  }
  if (tA === 'case' || tT === 'case' || (!tA && fanCount(A))) {
    const a = fanCount(A), b = fanCount(T);
    if (a && b && a !== b) out.push(b+' fans');
    // A case sold together with a power supply is not the case alone.
    if (PSU_WATTS.test(T) && !PSU_WATTS.test(A)) out.push('with power supply');
  }
  if (tA === 'card' && / gaming oc /.test(A) !== / gaming oc /.test(H) && / windforce /.test(A+H)) out.push('GAMING OC');
  if (tA === 'ram') {
    if (/ (sodimm|so dimm|laptop) /.test(T) && !/ (sodimm|so dimm|laptop) /.test(A)) out.push('laptop memory');
    const mhz = s => { const m = s.match(/ (?:ddr\d )?(\d{4}) ?(?:mhz|mt|hz) /) || s.match(/ ddr\d (\d{4}) /); return m ? m[1] : ''; };
    if (mhz(A) && mhz(T) && mhz(A) !== mhz(T)) out.push(mhz(T)+' MHz');
  }
  if (/ nvme /.test(A) && / sata /.test(T) && !/ nvme /.test(T)) out.push('SATA');
  if (/ sata /.test(A) && / nvme /.test(T) && !/ sata /.test(T)) out.push('NVMe');
  return out;
}
function judge(ours, title){
  const O = norm(ours);
  let H = norm(headOf(title)).replace(/ dual (m 2|fan|fans|bios|chamber) /g,' ');
  // A board's name ends where the shop starts listing what it supports (Intel Core Ultra, LGA 1851, AM5...), but only
  // after the chipset: "GIGABYTE AMD AORUS B850 ELITE WIFI7 ICE" keeps its whole name.
  const isBoard = / [abhxz][4-9][1-9]0[a-z]? /.test(O) && !/ (intel|amd|core|ryzen|processor) /.test(O);
  if (isBoard) { const cm = H.match(/ [abhxz][4-9][1-9]0[a-z]? /); const at = cm ? cm.index + cm[0].length - 1 : 0; H = H.slice(0, at) + H.slice(at).replace(/ (intel|amd|core|ryzen|lga|am[45]|socket|motherboard|atx|matx|micro|mini itx) .*$/, ' '); }
  if (/\||\s\+\s|gaming pc|desktop pc|gaming desktop|bundle|\bcombo\b|\bcase with\b.*\b(power supply|psu|\d{3,4} ?w)\b|laptop|\bloq\b|legion|ideapad|vivobook|zenbook|\bnitro\b|victus|\bomen\b|aspire|thinkpad|\btuf gaming [af]\d\d|\bnotebook|\bbuild\b|notebook|\bpc\s(v\d|build)/i.test(title) && !/bundle|laptop/i.test(ours)) return { ok:false, why:'bundle/laptop' };
  if (/\bused\b|refurb|open box/i.test(title)) return { ok:false, why:'used' };
  const miss = keyTokens(ours).filter(k => !hasTok(title, k, ours));
  if (miss.length) return { ok:false, why:'missing '+miss.join(','), capOnly: miss.every(isCap) };
  // No known brand and only sizes/speeds (64GB DDR5 6000MT/s): too weak to match anything.
  const bo = brandOf(ours);
  if (!bo && keyTokens(ours).every(isSpec)) return { ok:false, why:'no brand or model in our name' };
  // A name with no model code (only a size like 750W or 8GB) must have its other words in the shop's name, e.g. Valkyrie.
  if (!keyTokens(ours).some(t => !isCap(t))) {
    const GENERIC = new Set(['wireless','bluetooth','tri','mode','fan','fans','lcd','type','typec','desktop','memory','dimm','ram','motherboard','monitor','keyboard','mouse','power','supply','case','the','and','with','for','plus','led','usb','wired','mechanical','silver','platinum','titanium','dgt']);
    const lack = words(ours).filter(w => /^[a-z]{3,}$/.test(w) && !SKIP.has(w) && !GENERIC.has(w) && !norm(title).includes(' '+w+' '));
    if (lack.length) return { ok:false, why:'missing '+lack.join(',') };
  }
  const h80 = H.replace(/ 80 plus /g,' '), o80 = O.replace(/ 80 plus /g,' ').replace(/ 80 /g,' ');
  const tallW = norm(title).replace(/ 80 plus /g,' ');
  const extra = VARIANTS.filter(v => h80.includes(' '+v+' ') && !o80.includes(' '+v+' '));
  const lacking = VARIANTS.filter(v => o80.includes(' '+v+' ') && !tallW.includes(' '+v+' '));
  const mw = MODELW.filter(v => O.includes(' '+v+' ') !== norm(title).includes(' '+v+' ') && (O.includes(' '+v+' ') || H.includes(' '+v+' ')));
  if (mw.length) extra.push(...mw);
  // A lone X after the model name is its own model (Z890 AORUS ELITE X, ELITE DUO X), not part of a size like 2 x 16GB.
  const lx = s => / x /.test(s) && !/\d[a-z]* x \d/.test(s);
  if (lx(H) && !lx(O)) extra.push('x');
  if (extra.length || lacking.length) return { ok:false, why:'different model ('+extra.concat(lacking).join(',')+')' };
  // Motherboards: Wi-Fi (WIFI, WIFI 6E, WIFI7, AX) and GEN5 are part of the model. A Wi-Fi board is never the same as the
  // board without Wi-Fi (B760M AORUS ELITE WIFI6E GEN5 is not B760M AORUS ELITE GEN5; B850 EAGLE WIFI7 ICE is not B850 EAGLE ICE).
  if (isBoard) {
    const wifi = s => / (wifi\d*e?|ax) /.test(s), gen5 = s => / gen ?5 /.test(s);
    if (wifi(O) && !wifi(norm(title))) return { ok:false, why:'no Wi-Fi' };
    if (!wifi(O) && wifi(H)) return { ok:false, why:'Wi-Fi model' };
    if (gen5(O) && !gen5(norm(title))) return { ok:false, why:'not GEN5' };
    if (!gen5(O) && gen5(H)) return { ok:false, why:'GEN5 model' };
  }
  if (isBoardName(ours)) {
    const wifi = s => / (wifi\d*e?|ax|ac) /.test(s), OB = norm(boardText(ours)), TB = norm(boardText(title));
    if (wifi(OB) && !wifi(TB)) return { ok:false, why:'no Wi-Fi' };
    if (!wifi(OB) && wifi(boardName(title).short)) return { ok:false, why:'Wi-Fi model' };
    const d = boardDiff(ours, title);
    if (d.length) return { ok:false, why:'different board ('+d.join(',')+')' };
  }
  else if (!isCpuName(ours)) {
    const d = otherModel(ours, title);
    if (d.length) return { ok:false, why:'different product ('+d.join(',')+')' };
  }
  // Memory type (D4/DDR4 vs D5/DDR5) must agree: a board name with D4 is a different board from the one without.
  const mem = s => / (d4|ddr4) /.test(s) ? 'd4' : / (d5|ddr5) /.test(s) ? 'd5' : '';
  const mO = mem(O), mT = mO ? (mem(H) || mem(norm(title))) : mem(H);
  if (mO && mT && mO !== mT) return { ok:false, why:'different memory type ('+mT+')' };
  const memDiff = mO === 'd4' ? mT !== 'd4' : mT === 'd4';
  const brand = norm(words(ours)[0]).trim();
  if (!(bo || [brand]).some(b => norm(title).includes(' '+b+' '))) return { ok:false, why:'other brand' };
  const diff = SERIES.filter(v => v!=='gaming' && (O.includes(' '+v+' ') ? !norm(title).includes(' '+v+' ') : H.includes(' '+v+' ')));
  // Motherboards: the series name (AORUS ELITE, EAGLE, UD, PRIME, TUF...) is the model, so any difference means another board.
  if (diff.length && (/ [abhxz][4-9][1-9]0[a-z]? /.test(O) || / motherboard /.test(O)) && !/ (processor|cpu|ryzen|core) /.test(O)) return { ok:false, why:'different board ('+diff.join(',')+')' };
  const notes = [];
  const pO = pack(ours), pT = pack(title); if (pT && pO !== pT) notes.push(pT);
  const soft = ['white','black'].filter(v => O.includes(' '+v+' ') !== norm(title).includes(' '+v+' ')); if (soft.length) notes.push('colour: '+soft.join('/'));
  // Processors: a tray (or MPK/OEM) is not the box. Shops often leave "Box" out of the name, so a listing without tray/MPK/OEM counts as the box.
  const cpuPack = cpuPackOf;
  // An offer for a processor with no pack word is the box, so tray/MPK/OEM listings are only similar.
  const isCpu = isCpuName(ours);
  if (isCpu || / (tray|box|boxed|mpk) /.test(O)) { const a = cpuPack(O), b = cpuPack(norm(title)); if (a !== b) diff.push(b === 'tray' ? 'tray, not box' : 'box, not tray'); }
  if (memDiff) diff.push(mO === 'd4' ? 'no D4 in name' : 'D4');
  if (diff.length) return { ok:true, similar:true, why:'similar, not same: '+diff.join(',') };
  return { ok:true, why: notes.join('; ') };
}

// The model code plus the next one or two name words (Z890 AORUS ELITE, 270K PLUS), for the shops' search boxes.
function richQuery(name){
  const q = query(name), w = words(name), i = w.indexOf(q.split(' ').pop());
  if (i < 0 || !/[a-z]/.test(w[i]) || !/\d/.test(w[i])) return q;
  const more = [];
  for (const t of w.slice(i+1)) { if (more.length === 2 || !/^[a-z]{2,}$/.test(t) || SKIP.has(t) || /^(motherboard|desktop|processor|wifi|graphics|card|monitor)$/.test(t)) break; more.push(t); }
  return [q].concat(more).join(' ');
}
// A normal browser's request headers. Some shops answer bots with an empty page or 403; with these they answer like for a customer.
const UA = {'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36','Accept':'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7','Accept-Language':'en-US,en;q=0.9,ar;q=0.8'};
const sleep = ms => new Promise(r => setTimeout(r, ms));
// "Too many requests" or "busy" gets one more try after a pause, like a person pressing reload.
const get = async (url, retry = true) => { try { const r = await this.helpers.httpRequest({ url, headers: UA, returnFullResponse: true, ignoreHttpStatusErrors: true, encoding: 'text', timeout: 25000 }); const out = { status: r.statusCode, body: typeof r.body==='string'? r.body : JSON.stringify(r.body) }; if (retry && (out.status === 429 || out.status === 503) && !isChallenge(out)) { await sleep(4000); return get(url, false); } return out; } catch(e) { return { status: 'ERR', body: String(e.message) }; } };
// A bot check page (Cloudflare "Just a moment", a captcha, DDoS-Guard, Sucuri...). These are never solved or got around: the shop is then read from its sitemap and product pages, or shown as blocked.
const isChallenge = r => { const b = String(r.body).slice(0, 30000); return /<title>\s*(just a moment|attention required|access denied|ddos-guard)|_cf_chl_opt|cf-chl-|sucuri_cloudproxy|_incapsula_resource|px-captcha/i.test(b) || ((r.status === 403 || r.status === 429 || r.status === 503) && /captcha|cloudflare|challenge/i.test(b)); };
const num = s => { const m = String(s||'').replace(/,/g,'').match(/\d+(\.\d+)?/); return m ? Math.round(Number(m[0])) : null; };
const dec = s => String(s||'').replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/<[^>]+>/g,'').trim();

// Sold-out products are asked for too (unavailable_products=show), so a matched item can be shown as out of stock.
// Shopify shops (Compumarts, Quantum, Elyamama). Stock = Shopify's own 'available'. Its OUT-OF-STOCK tag is often left on items that are back in stock, so it is ignored.
// A processor sold as one product with Tray and Box buttons: the search shows only the cheaper (tray) price, so the wanted
// button's own price and stock are asked for with one more search (product pages are not opened: they answer 429).
async function shopify(site, q, ours){
  const SUG = site+'/search/suggest.json?resources[type]=product&resources[limit]=10&resources[options][unavailable_products]=show&q=';
  const r = await get(SUG+encodeURIComponent(q));
  if (r.status!==200) return { err: 'HTTP '+r.status };
  let ps = []; try { ps = (JSON.parse(r.body).resources?.results?.products)||[]; } catch(e) { return { err: 'bad answer' }; }
  const cpu = isCpuName(ours), want = cpu ? cpuPackOf(norm(ours)) : '';
  let byHandle = null;
  const items = [];
  for (const p of ps) {
    const base = { title: p.title, price: num(p.price), inStock: !!p.available, url: site+'/products/'+p.handle };
    const j = judge(ours, p.title);
    if (cpu && p.price_min !== p.price_max && (j.ok || /tray|box|mpk/i.test(p.title))) {
      if (!byHandle) {
        byHandle = {}; await sleep(700);
        const r2 = await get(SUG+encodeURIComponent(q+' '+want)+'&resources[options][fields]=title,variants.title');
        if (r2.status!==200) return { err: 'HTTP '+r2.status };
        try { for (const x of JSON.parse(r2.body).resources.results.products) byHandle[x.handle] = x.variants||[]; } catch(e) { return { err: 'bad answer' }; }
      }
      // Only the wanted button counts; if the shop does not show it, the product is left out instead of guessing.
      for (const x of (byHandle[p.handle]||[]).filter(x => new RegExp('\\b'+want+'\\b','i').test(x.title)))
        items.push({ title: p.title.replace(/\b(tray|box|mpk)\b/ig,' ').replace(/\s+/g,' ').trim()+' '+x.title, price: num(x.price), inStock: !!x.available, url: base.url+'?variant='+x.id });
      continue;
    }
    if (!j.ok && j.capOnly) {
      const v = await get(site+'/products/'+p.handle+'.js'); await sleep(500);
      try { for (const x of JSON.parse(v.body).variants||[]) items.push({ ...base, title: p.title+' / '+x.title, price: Math.round(x.price/100), inStock: !!x.available }); continue; } catch(e) {}
    }
    items.push(base);
  }
  return { items };
}
// The ribbon on the picture (TRAY, MPK + FAN) is added to the name, because Elbadr often leaves it out of the name.
async function opencart(base, q){
  const r = await get(base+'/index.php?route=product/search&search='+encodeURIComponent(q)+'&limit=50');
  if (r.status!==200) return { err: 'HTTP '+r.status };
  const parts = r.body.split('main-products');
  const main = parts.length>1 ? parts.slice(1).join('main-products') : r.body;
  const cards = main.split(/class="product-layout/).slice(1);
  return { items: cards.map(c => { const nm = c.match(/class="name">\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/); const pr = c.match(/class="price-new">([^<]+)/) || c.match(/class="price-normal">([^<]+)/); const st = c.match(/Stock:<\/span>\s*<span>([^<]+)/); const oos = /out-of-stock/.test(c.slice(0,200)); const lab = dec((c.match(/class="product-labels">([\s\S]*?)<\/div>/)||[])[1]||''); const tag = /mpk\s*\+\s*fan/i.test(lab) ? ' (MPK with Fan)' : /\btray\b/i.test(lab) && !/tray|mpk/i.test(nm ? nm[2] : '') ? ' (Tray)' : ''; return nm ? { title: dec(nm[2])+tag, price: num(pr && pr[1]), inStock: st ? !/out of stock|pre-?order|غير متوفر|نفذ/i.test(st[1]) : (oos ? false : null), url: nm[1].split('?')[0] } : null; }).filter(Boolean) };
}
// Recovery (WooCommerce): its normal search page. Prices are written 10.849,00; stock is on the card.
async function woo(base, q){
  const r = await get(base+'/?s='+encodeURIComponent(q)+'&post_type=product');
  if (r.status!==200) return { err: 'HTTP '+r.status };
  // A search with one result opens that product's page instead of a list.
  if (!/woocommerce-loop-product__title/.test(r.body)) {
    const ld = [...r.body.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m => { try { const g = JSON.parse(m[1]); return (g['@graph']||[g]).find(x => x['@type']==='Product'); } catch(e) { return null; } }).find(Boolean);
    const of = ld && (Array.isArray(ld.offers) ? ld.offers[0] : ld.offers);
    const pr = of && (of.price || (of.priceSpecification && (of.priceSpecification[0]||of.priceSpecification).price));
    return { items: ld && pr ? [{ title: dec(ld.name), price: Math.round(Number(pr)), inStock: /InStock/i.test(of.availability||'') ? true : /OutOfStock/i.test(of.availability||'') ? false : null, url: ld.url || (r.body.match(/<link rel="canonical" href="([^"]+)/)||[])[1] }] : [] };
  }
  const cards = r.body.split(/<(?:li|div)[^>]*class="[^"]*\bproduct type-product\b/).slice(1);
  return { items: cards.map(c => {
    const nm = c.match(/woocommerce-loop-product__title[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    const box = (c.match(/class="price">([\s\S]*?)<div/)||[])[1] || '';
    const amt = [...(box.match(/<ins[\s\S]*?<\/ins>/) || [box])[0].matchAll(/<bdi>([\d.,]+)/g)].map(m => Math.round(Number(m[1].replace(/\./g,'').replace(',','.'))));
    const cls = c.slice(0, c.indexOf('"'));
    return nm && amt.length ? { title: dec(nm[2]), price: amt[0], inStock: /\boutofstock\b/.test(cls) ? false : /\binstock\b/.test(cls) ? true : null, url: nm[1] } : null;
  }).filter(Boolean) };
}
// Puzzle: its normal search page (/search/<words>), which already has name, price and stock on each card.
async function puzzle(q){
  const base = 'https://www.puzzle-technology.com';
  const r = await get(base+'/search/'+encodeURIComponent(q));
  if (r.status!==200) return { err: 'HTTP '+r.status };
  return { items: r.body.split('<a class="block w-full" href="/product/').slice(1).map(c => {
    const nm = c.match(/<h3[^>]*>([\s\S]*?)<\/h3>/); const pr = c.match(/<span class="text-green[^"]*">([\d,.]+)/);
    const st = dec((c.split('</h3>')[1]||'').replace(/<[^>]+>/g,' '));
    return nm ? { title: dec(nm[1]), price: num(pr && pr[1]), inStock: /out of stock|sold out/i.test(st) ? false : /in stock|low stock/i.test(st) ? true : null, url: base+'/product/'+c.slice(0, c.indexOf('"')) } : null;
  }).filter(Boolean) };
}
// Sigma: its public search page and the item sitemap for search engines (both allowed in robots.txt; the sitemap lists only ~1000 items),
// then each product page's public price data. The API is never used.
async function sigmaLoad(){
  if (sd.sigma && Date.now() - sd.sigma.at < SIGMA_CACHE && sd.sigma.list.length) return sd.sigma.list;
  const list = [];
  const r = await get('https://sigma-computer.com/en/item/sitemap.xml');
  for (const m of r.body.matchAll(/<loc>(https:\/\/sigma-computer\.com\/en\/item\?id=[^<]+)<\/loc>/g)) {
    const url = m[1]; if (!list.some(x => x[0] === url)) list.push([url, url.split('id=')[1].replace(/-[a-z0-9]{12}$/,'').replace(/-/g,' ')]);
  }
  if (list.length) sd.sigma = { at: Date.now(), list };
  return list;
}
async function sigma(q, ours){
  const list = (await sigmaLoad()).slice();
  const s = await get('https://sigma-computer.com/en/search?q='+encodeURIComponent(q));
  for (const m of s.status === 200 ? s.body.matchAll(/item\?id=([a-z0-9-]+)/g) : []) {
    const url = 'https://sigma-computer.com/en/item?id='+m[1]; if (!list.some(x => x[0] === url)) list.push([url, m[1].replace(/-[a-z0-9]{12}$/,'').replace(/-/g,' ')]);
  }
  if (!list.length) return { err: 'product list not readable' };
  // Candidates must have our model code; the ones whose short name already matches are opened first. At most 4 pages.
  const cands = list.map(([url, slug]) => ({ url, slug, j: judge(ours, slug) })).filter(x => x.j.ok || x.j.capOnly || keyTokens(ours).every(k => hasTok(x.slug, k, ours)))
    .sort((a, b) => (b.j.ok && !b.j.similar) - (a.j.ok && !a.j.similar) || a.slug.length - b.slug.length).slice(0, 4);
  const items = [];
  for (const c of cands) {
    const p = await get(c.url); await sleep(700);
    const ld = (p.body.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)||[])[1];
    try { const g = JSON.parse(ld); const prod = (g['@graph']||[g]).find(x=>x['@type']==='Product'); const av = prod && prod.offers && prod.offers.availability || ''; if (prod) items.push({ title: dec(prod.name), price: num(prod.offers && prod.offers.price), inStock: /InStock/i.test(av) ? true : /OutOfStock|SoldOut/i.test(av) ? false : null, url: c.url }); } catch(e) {}
  }
  return { items };
}
// The shop list (SHOPS) and the readers for shops added in the app are in shops.js, which comes right after this file.

// One item at every shop: the cheapest same product per shop (in stock first; out of stock is still shown, marked).
// The shops are asked at the same time (each shop still gets its requests one after another, with pauses).
// A competitor price below half or above double ours is a wrong match or a wrong price, so it is dropped.
const sane = (price, ours) => price > 0 && (!ours || (price >= ours * 0.5 && price <= ours * 2));
async function checkShop(shop, fn, name, q, rq, ours){
  // The fuller name first (Z890 AORUS ELITE), so the right product is in the shop's first results; the short code if that finds nothing.
  let res = await fn(rq, name); await sleep(600);
  if (!res.err && !res.items.length && rq !== q) { res = await fn(q, name); await sleep(600); }
  if (!res.err && !res.items.length && !NO_BRAND_RETRY.has(shop)) { res = await fn(words(name)[0]+' '+q, name); await sleep(600); }
  if (res.err) return null;
  const judged = res.items.filter(x => x.price && x.price > 50).map(it => ({ it, j: judge(name, it.title) }));
  const pick = list => { const ok = list.filter(x => x.it.inStock !== false).sort((a,b)=>a.it.price-b.it.price); return ok[0] || list.sort((a,b)=>a.it.price-b.it.price)[0]; };
  // Look-alikes are never saved or shown (the user asked for exact matches only).
  const e = pick(judged.filter(x => x.j.ok && !x.j.similar && sane(x.it.price, ours)));
  if (!e) return { shop, empty: !res.items.length };
  const h = { shop, price: e.it.price, inStock: e.it.inStock, title: String(e.it.title).slice(0,160), url: e.it.url }; if (e.j.why) h.note = e.j.why;
  return { shop, hit: h };
}
async function checkItem(name, ours){
  const q = query(name), rq = richQuery(name);
  const res = await Promise.all(SHOPS.map(([shop, fn]) => checkShop(shop, fn, name, q, rq, ours).catch(() => null)));
  const ok = res.filter(Boolean);
  return { exact: ok.filter(r => r.hit).map(r => r.hit), similar: [], answered: ok.map(r => r.shop), empty: ok.filter(r => r.empty).map(r => r.shop) };
}
