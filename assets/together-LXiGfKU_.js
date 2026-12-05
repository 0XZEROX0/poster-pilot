import{L as e,St as t,bt as n,dt as r}from"./kept-De4E8p2U.js";function i(e){let t=e.match(/drive\.google\.com\/file\/d\/([\w-]{20,80})/)??e.match(/[?&]id=([\w-]{20,80})/)??e.match(/googleusercontent\.com\/d\/([\w-]{20,80})/);return t?t[1]:``}function a(e){if(e.kind===`image`)return(e.media??[]).filter(e=>e.type===`image`);if(e.kind)return[];let t=i(e.posterUrl);return t?[{id:t,type:`image`}]:[]}function o(e,t){return!!e.album&&t.some(t=>t.id===e.album)}function s(e){if(e.albumOf?.length||e.takeDown)return!1;let r=t(e),i=r===`fix`&&e.feedback===`Done`&&[`facebook`,`instagram`].includes(n(e)?.kind??``);return r!==`scheduled`&&!i||/^published/i.test(e.fbStatus.trim())||/^(published|posted)/i.test(e.igStatus.trim())?!1:a(e).length>0}var c=e=>r(e)&&!/^published/i.test(e.fbStatus.trim());function l(t,n){let r=[...new Set(t.map(t=>(t.caption.trim()||(t.kind?``:e(t,n))).trim()).filter(Boolean))].map(e=>e.split(`
`));if(!r.length)return``;if(r.length===1)return r[0].join(`
`);let i=0,a=Math.min(...r.map(e=>e.length));for(;i<a&&r.every(e=>e[e.length-1-i].trim()===r[0][r[0].length-1-i].trim());)i++;i===a&&(i=Math.max(0,a-1));let o=r.map(e=>e.slice(0,e.length-i).join(`
`).trim()).filter(Boolean),s=[...new Set(o)],c=r[0].slice(r[0].length-i).join(`
`).trim(),l=s.every(e=>!e.includes(`
`));return[s.join(l?`
`:`

`),c].filter(Boolean).join(l?`
`:`

`)}export{l as a,a as i,o as n,c as r,s as t};