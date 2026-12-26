// "Check products" Code node of Static OS - Price list competitor check. Gets a few price list products (from Plan,
// in batches) and looks each one up at the competitor shops (the list kept in the app, catalog/shops), reading only their normal public pages, like a customer would.
// Saves on each product, in prices/{category}.items.<id>.mkt (nothing else):
//   { at, v, name, ours, hits: [{ shop, price, inStock, title, url, note, stale?, seen? }], shops: [shops that answered], err }
// The app decides from the hits which shops are cheaper than the website price, so a changed price shows at once.
const sd = $getWorkflowStaticData('global');
const MATCH_VERSION = Number($('Settings').first().json.matchVersion) || 0; // the rules' version (Settings); the same rules as the offers check (cBTEsBYTVhNS8p7q)
const AT_ONCE = 2;        // products looked up at the same time (each asks all shops together)
