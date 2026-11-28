// PosterPilot competitor prices. Reads only the shops' normal public pages, like a customer would.
// For each offer waiting for approval it finds every item at the competitor shops (the list kept in the app:
// Prices > Competitor shops, catalog/shops; the 8 first shops when there is no list yet),
// and saves the result in the post's `market` field (and nothing else). The app shows it on the offer card.
// Only exact matches are saved and shown; look-alikes are dropped.
// Code of the "Check competitor prices" node of Static OS - Competitor Prices (cBTEsBYTVhNS8p7q):
// offers-head.js + match.js + shops.js + offers-tail.js (node build.cjs --code offers).
const cfg = $('Settings').first().json;
const sd = $getWorkflowStaticData('global');
const START = Date.now();
const BUDGET = 80 * 1000;             // stop starting new offers after this, so a run ends before the next one starts (every 2 minutes)
const MAX_OFFERS = 15;          // as many as fit in the time budget; a run stops starting new offers after BUDGET
const ITEM_CACHE = 6 * 3600 * 1000;  // same item checked again within 6 hours uses the saved result
// Raised whenever the matching rules change, so every waiting offer is checked again with the new rules.
const MATCH_VERSION = 16;
