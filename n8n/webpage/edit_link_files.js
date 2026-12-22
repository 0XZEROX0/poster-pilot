// "Link photo list" Code node of "Static OS - Website page edit" (action linkadd): one item per ticked photo link, in
// the ticked order, so n8n downloads each photo itself (some makers refuse the website's own download: assets.adata.com
// answers WordPress "Forbidden") and uploads it to the website's media library.
const c = $('Check request').first().json;
const origin = (u) => ((String(u).match(/^https?:\/\/[^\/?#]+/i) || [])[0] || '');
return c.urls.map((url, i) => ({ json: { url, n: i, referer: origin(url) + '/' } }));
