// The static-eg.com category of a product, from its price list category. Put in front of "Assemble Product" (product
// pages) and of "Build" in "Static OS - Offer to website", so both use the same table.
// cat: the price list category id (mb, cpu...) or the name offers use for it (MB, CPU, Case Fans...). 0 = not known.
const WEB_CAT = { mb: 35, cpu: 38, vga: 36, ssd: 50, ram: 37, cooler: 59, fans: 102, 'case fans': 102, psu: 40, monitor: 23, case: 130,
  laptop: 680, keyboard: 129, mouse: 61, pad: 64, headset: 62, gamepad: 817, stand: 818, speaker: 819, accfan: 28, 'acc fan': 28,
  paste: 74, thermalpaste: 74, acc: 28, pc: 665, 'pc build': 665, bundles: 673 };
const webCategoryOf = (cat, name) => {
  const id = WEB_CAT[String(cat || '').trim().toLowerCase()] || 0;
  const n = String(name || '');
  if (id === 59) return /liquid|\baio\b|water|(?:^|\D)(240|280|360|420)(?!\d)/i.test(n) ? 802 : /\bair\b|tower|heat ?pipes?/i.test(n) ? 801 : 59;
  if (id === 50) return /\bhdd\b|hard ?(disk|drive)/i.test(n) ? 666 : 50;
  if (id === 28 || id === 74) {
    if (/\b(cpu|contact|am5|am4|lga ?\d+) (contact )?frame\b/i.test(n)) return 304;
    if (/\bfan hub\b|\bhub\b.*\bfan|\bfan controller\b/i.test(n)) return 803;
    if (/\bmicrophone\b/i.test(n)) return 68;
  }
  return id;
};
