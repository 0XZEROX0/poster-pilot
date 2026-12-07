const info = $('Merge Photo Paths').first().json;
// Background comes from the cache step (a saved background or a freshly generated one).
const bg = $('Attach Background').first().json.bg_base64 || '';
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

// Static layout overlay (logos, delivery badge, phone, website). Comes in as the binary of the previous node when present.
let overlay = '';
try {
  const buf = await this.helpers.getBinaryDataBuffer($itemIndex, 'data');
  overlay = buf.toString('base64');
} catch (e) {}

// Layout is designed on a 1000 x 1000 square and rendered at 2.5x = 2500 x 2500 px.
// Overlay safe zones (design px): header band y 0-72, footer band y 928-1000. Nothing of ours may enter them.
const S = 1000;
const OUT = 2500;
const SCALE = OUT / S;

const accent = /^#[0-9a-fA-F]{6}$/.test(String(info.accent_color || '')) ? info.accent_color : '#FFFFFF';
const rgba = (hex, a) => 'rgba(' + parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16) + ',' + a + ')';

// Fixed stage geometry: the podium top surface is centered at y = PODIUM_Y.
const PODIUM_Y = 700;
const PODIUM_W = 640;
const BASE_Y = PODIUM_Y + 8;
const PX = (S - PODIUM_W) / 2;

// Product photo: an embedded photo (items folder or downloaded web photo) wins, otherwise the plain web link.
const embedded = info.item_photo_data_url ? String(info.item_photo_data_url) : '';
const url = info.product_image_url ? esc(info.product_image_url) : '';
let product = '';
if (embedded) {
  product = '<div class="reflclip"><div class="reflbox"><img id="prod2" class="product refl"></div></div><div class="stage"><img id="prod" class="product" src="' + embedded + '"><div class="lit pm" id="rimL"></div><div class="lit pm" id="rimR"></div><div class="tone pm" id="tone"></div></div>';
} else if (url) {
  product = '<div class="stage"><img id="prod" class="product" src="' + url + '" data-src="' + url + '"></div>';
}
// The white-removal filter eats white products, so it is only used for plain links (no embedded photo).
const cutFilter = embedded ? '' : 'url(#cutout) ';

// Names of PC builds and bundles from Prices start with 'PC build:' / 'Bundle:'; the poster starts with the items' names (user, 2026-12-07).
const noKind = s => { const all = String(s || ''); const rest = all.replace(/^\s*(?:pc\s*builds?|bundles?|تجميعة|باندل)(?=[\s:\-\u2013\u2014|]|$)\s*[:\-\u2013\u2014|]*\s*/i, ''); return rest.trim() ? rest : all; };
const name = noKind(info.item_name).trim();
const nameSize = name.length > 60 ? 28 : (name.length > 35 ? 34 : 40);
const fmt = v => {
  const n = Number(String(v).replace(/[^0-9.]/g, ''));
  return isFinite(n) && n > 0 ? n.toLocaleString('en-US') : '';
};
const num = v => Number(String(v).replace(/[^0-9.]/g, ''));
const after = fmt(info.price_after);
const before = fmt(info.price_before);
const showBefore = before && after && num(info.price_before) > num(info.price_after);

const css = 'html,body{margin:0;padding:0;background:#000}' +
  '.poster{position:relative;width:' + S + 'px;height:' + S + 'px;overflow:hidden;background:#000;font-family:Saira,Cairo,Arial,sans-serif}' +
  '.bg{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover}' +
  '.pbody{position:absolute;left:' + PX + 'px;top:' + PODIUM_Y + 'px;width:' + PODIUM_W + 'px;height:150px;background:linear-gradient(to right,#050506 0%,#2b2b30 30%,#18181b 62%,#040405 100%);border-radius:0 0 ' + (PODIUM_W / 2) + 'px ' + (PODIUM_W / 2) + 'px / 0 0 70px 70px;box-shadow:0 20px 36px rgba(0,0,0,0.65),0 10px 30px ' + rgba(accent, 0.22) + '}' +
  '.pband{position:absolute;left:' + PX + 'px;top:' + (PODIUM_Y + 76) + 'px;width:' + PODIUM_W + 'px;height:0;border-bottom:2px solid ' + rgba(accent, 0.75) + ';border-radius:0 0 ' + (PODIUM_W / 2) + 'px ' + (PODIUM_W / 2) + 'px / 0 0 70px 70px;box-shadow:0 6px 14px ' + rgba(accent, 0.35) + '}' +
  '.ptop{position:absolute;left:' + PX + 'px;top:' + (PODIUM_Y - 70) + 'px;width:' + PODIUM_W + 'px;height:140px;box-sizing:border-box;border-radius:50%;background:radial-gradient(ellipse at 50% 38%,#4a4a52 0%,#26262b 55%,#0e0e10 100%);border:2px solid ' + rgba(accent, 0.8) + ';box-shadow:0 0 18px ' + rgba(accent, 0.35) + ',inset 0 -10px 30px rgba(0,0,0,0.55)}' +
  '.shadow{position:absolute;left:50%;top:' + (BASE_Y - 26) + 'px;width:440px;height:52px;transform:translateX(-50%);background:radial-gradient(ellipse at center,rgba(0,0,0,0.9) 0%,rgba(0,0,0,0.6) 45%,rgba(0,0,0,0) 72%);filter:blur(6px)}' +
  '.stage{position:absolute;left:50%;width:560px;height:460px;bottom:' + (S - BASE_Y) + 'px;transform:translateX(-50%)}' +
  '.product{display:block;width:100%;height:100%;object-fit:contain;object-position:center bottom;filter:' + cutFilter + 'brightness(0.97) contrast(1.05) saturate(1.04) drop-shadow(0 0 2px ' + rgba(accent, 0.4) + ') drop-shadow(0 14px 12px rgba(0,0,0,0.55))}' +
  '.reflclip{position:absolute;left:0;top:0;width:100%;height:100%;clip-path:ellipse(316px 66px at 500px 700px);pointer-events:none}' +
  '.reflbox{position:absolute;left:220px;top:708px;width:560px;height:460px;opacity:0.5;-webkit-mask-image:linear-gradient(to bottom,#000 0px,rgba(0,0,0,0) 95px);mask-image:linear-gradient(to bottom,#000 0px,rgba(0,0,0,0) 95px)}' +
  '.refl{transform:scaleY(-1);filter:blur(1.2px) brightness(0.75) !important}' +
  '.pm{display:none;position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;-webkit-mask-size:contain;-webkit-mask-position:center bottom;-webkit-mask-repeat:no-repeat;mask-size:contain;mask-position:center bottom;mask-repeat:no-repeat}' +
  '#rimL{background:linear-gradient(to right,var(--lc,rgba(0,0,0,0)) 0%,rgba(0,0,0,0) 17%);mix-blend-mode:screen}' +
  '#rimR{background:linear-gradient(to left,var(--rc,rgba(0,0,0,0)) 0%,rgba(0,0,0,0) 17%);mix-blend-mode:screen}' +
  '#tone{background:var(--tc,rgba(0,0,0,0));mix-blend-mode:soft-light}' +
  '.tint{position:absolute;left:0;top:0;width:100%;height:100%;background:linear-gradient(to bottom,rgba(0,0,0,0.30) 0%,rgba(0,0,0,0) 20%,rgba(0,0,0,0) 74%,rgba(0,0,0,0.38) 100%)}' +
  '.vig{position:absolute;left:0;top:0;width:100%;height:100%;background:radial-gradient(ellipse at 50% 55%,rgba(0,0,0,0) 55%,rgba(0,0,0,0.38) 100%)}' +
  '.name{position:absolute;left:200px;right:200px;top:88px;text-align:center;color:#fff;font-weight:800;font-size:' + nameSize + 'px;line-height:1.12;letter-spacing:1px;text-transform:uppercase;text-shadow:0 3px 14px rgba(0,0,0,0.85);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}' +
  '.name:after{content:"";display:block;width:90px;height:4px;margin:10px auto 0;background:' + accent + ';border-radius:2px}' +
  '.prices{position:absolute;left:50%;bottom:64px;transform:translateX(-50%);display:flex;align-items:center;gap:20px;padding:8px 26px;background:rgba(0,0,0,0.6);border:2px solid ' + accent + ';border-radius:20px;white-space:nowrap}' +
  '.before{color:#cfcfcf;font-weight:600;font-size:26px;text-decoration:line-through;text-decoration-color:#ff3b3b;text-decoration-thickness:3px}' +
  '.after{color:' + accent + ';font-weight:800;font-size:54px;line-height:1}' +
  '.cur{font-size:22px;font-weight:700;color:#fff;margin-left:6px}' +
  '.overlay{position:absolute;left:0;top:0;width:100%;height:100%}';

const svg = '<svg width="0" height="0" style="position:absolute"><filter id="cutout" color-interpolation-filters="sRGB">' +
  '<feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  -100 -100 -100 0 298.5" result="k"/>' +
  '<feComposite in="k" in2="SourceAlpha" operator="in"/></filter></svg>';

const fonts = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Saira:wght@600;700;800&family=Cairo:wght@600;700;800&display=swap">';

// Browser-side cutout safety net (the AI cutout Worker normally already removed the background).
const script = String.raw`(function(){
var el=document.getElementById('prod');if(!el)return;
function sync(){try{var s=el.src,r=document.getElementById('prod2');if(r&&r.src!==s)r.src=s;['rimL','rimR','tone'].forEach(function(id){var m=document.getElementById(id);if(m){m.style.webkitMaskImage='url("'+s+'")';m.style.maskImage='url("'+s+'")';m.style.display='block';}});}catch(e){}}
sync();
var p=new Image();p.crossOrigin='anonymous';
p.onload=function(){try{
var T=22,MAX=1600;
var s=Math.min(1,MAX/Math.max(p.naturalWidth,p.naturalHeight));
var W=Math.max(1,Math.round(p.naturalWidth*s)),H=Math.max(1,Math.round(p.naturalHeight*s));
var c=document.createElement('canvas');c.width=W;c.height=H;
var x=c.getContext('2d');x.drawImage(p,0,0,W,H);
var im=x.getImageData(0,0,W,H),d=im.data;
var rs=[],gs=[],bs=[],tr=0,n=0;
function samp(px,py){var k=(py*W+px)*4;n++;if(d[k+3]<20){tr++;}else{rs.push(d[k]);gs.push(d[k+1]);bs.push(d[k+2]);}}
for(var i=0;i<W;i+=2){samp(i,0);samp(i,H-1);}
for(var j=0;j<H;j+=2){samp(0,j);samp(W-1,j);}
function med(a){a.sort(function(m,q){return m-q;});return a[a.length>>1];}
var hasBg=false,br=0,bg=0,bb=0;
if(rs.length>n*0.3){br=med(rs);bg=med(gs);bb=med(bs);var ok=0;for(var m=0;m<rs.length;m++){if(Math.abs(rs[m]-br)+Math.abs(gs[m]-bg)+Math.abs(bs[m]-bb)<=T*2.5)ok++;}hasBg=ok>rs.length*0.7;}
if(!hasBg&&tr<n*0.3)return;
var N=W*H,bgm=new Uint8Array(N),st=new Int32Array(N),sp=0;
function isBg(k){var q=k*4;return d[q+3]<20||(hasBg&&Math.abs(d[q]-br)+Math.abs(d[q+1]-bg)+Math.abs(d[q+2]-bb)<=T);}
function push(k){if(!bgm[k]&&isBg(k)){bgm[k]=1;st[sp++]=k;}}
for(var a=0;a<W;a++){push(a);push((H-1)*W+a);}
for(var b=0;b<H;b++){push(b*W);push(b*W+W-1);}
while(sp>0){var k=st[--sp],kx=k%W,ky=(k-kx)/W;if(kx>0)push(k-1);if(kx<W-1)push(k+1);if(ky>0)push(k-W);if(ky<H-1)push(k+W);}
var lab=new Int32Array(N),comps=[],cid=0;
for(var q=0;q<N;q++){
if(bgm[q]||lab[q])continue;
cid++;var area=0,x0=W,y0=H,x1=-1,y1=-1;lab[q]=cid;sp=0;st[sp++]=q;
while(sp>0){var k2=st[--sp],cx=k2%W,cy=(k2-cx)/W;area++;if(cx<x0)x0=cx;if(cx>x1)x1=cx;if(cy<y0)y0=cy;if(cy>y1)y1=cy;
for(var dy=-1;dy<=1;dy++){for(var dx=-1;dx<=1;dx++){var nx=cx+dx,ny=cy+dy;if(nx<0||ny<0||nx>=W||ny>=H)continue;var nk=ny*W+nx;if(!bgm[nk]&&!lab[nk]){lab[nk]=cid;st[sp++]=nk;}}}}
comps[cid]={area:area,x0:x0,y0:y0,x1:x1,y1:y1};
}
var big=0;
for(var u=1;u<=cid;u++){if(!big||comps[u].area>comps[big].area)big=u;}
if(!big)return;
var minArea=Math.max(20,N*0.00004);
var keep=[],X0=W,Y0=H,X1=-1,Y1=-1;
for(var v=1;v<=cid;v++){var o=comps[v];var corner=o.x1<W*0.35&&o.y1<H*0.28;
if(v===big||(o.area>=minArea&&!corner)){keep[v]=1;if(o.x0<X0)X0=o.x0;if(o.y0<Y0)Y0=o.y0;if(o.x1>X1)X1=o.x1;if(o.y1>Y1)Y1=o.y1;}}
for(var e=0;e<N;e++){
var L=lab[e],ptr=e*4;
if(!L||!keep[L]){d[ptr+3]=0;continue;}
if(hasBg){var ex=e%W,ey=(e-ex)/W;
var edge=(ex>0&&bgm[e-1])||(ex<W-1&&bgm[e+1])||(ey>0&&bgm[e-W])||(ey<H-1&&bgm[e+W]);
if(edge){var ds=Math.abs(d[ptr]-br)+Math.abs(d[ptr+1]-bg)+Math.abs(d[ptr+2]-bb);
if(ds<T*1.6){d[ptr+3]=Math.round(d[ptr+3]*Math.max(0.5,(ds-T)/(T*0.6)));}}}
}
x.putImageData(im,0,0);
X0=Math.max(0,X0-2);Y0=Math.max(0,Y0-2);X1=Math.min(W-1,X1+2);Y1=Math.min(H-1,Y1+2);
var w=X1-X0+1,h=Y1-Y0+1;
if(w<20||h<20)return;
var o2=document.createElement('canvas');o2.width=w;o2.height=h;
o2.getContext('2d').drawImage(c,X0,Y0,w,h,0,0,w,h);
el.src=o2.toDataURL('image/png');sync();
}catch(err){}};
p.src=el.getAttribute('data-src')||el.src;
})();`;

const nameHtml = name ? '<div class="name">' + esc(name) + '</div>' : '';
const pricesHtml = after ? '<div class="prices">' + (showBefore ? '<span class="before">' + before + '</span>' : '') + '<span class="after">' + after + '<span class="cur">EGP</span></span></div>' : '';
const podium = '<div class="pbody"></div><div class="pband"></div><div class="ptop"></div><div class="shadow"></div>';
const overlayHtml = overlay ? '<img class="overlay" src="data:image/png;base64,' + overlay + '">' : '';

const html = '<!doctype html><html><head><meta charset="utf-8">' + fonts + '<style>' + css + '</style></head><body>' + svg +
  '<div class="poster"><img class="bg" src="data:image/jpeg;base64,' + bg + '">' + podium + product + '<div class="tint"></div><div class="vig"></div>' + nameHtml + pricesHtml + overlayHtml + '</div><script>' + script + '</script></body></html>';

return {
  json: {
    screenshot_request: {
      html: html,
      viewport: { width: S, height: S, deviceScaleFactor: SCALE },
      screenshotOptions: { type: 'jpeg', quality: 92 },
      gotoOptions: { waitUntil: 'networkidle0', timeout: 45000 },
      waitForTimeout: 1500
    }
  }
};