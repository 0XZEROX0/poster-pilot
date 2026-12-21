// Builds the one prompt used by all AI Product Content nodes (main Gemini and the free Lite fallbacks).
// the maker's full product name from the official page ("Official Name"), else the price list name
const name = (() => { try { return $('Official Name').first().json.title; } catch (e) { return ''; } })() || $('Brand Data').first().json.officialName || $('Detect Brand').first().json['Name Product'];
const specs = $('Brand Data').first().json.specs;
// Combo (e.g. a case sold with a PSU): tell the AI it is ONE bundle product made of these parts.
const bd = $('Brand Data').first().json;
const combo = bd.isCombo && (bd.comboParts || []).length ? `

THIS PRODUCT IS A COMBO (a bundle sold as ONE item). It contains:
${bd.comboParts.map((p, i) => '- ' + p.role + ': ' + p.name).join('\n')}
The raw specifications below are split per part ("PART 1", "PART 2" ...).
COMBO RULES:
- Category: use the category of PART 1 (for a case + power supply combo the category is "Case"). Title: the Original Name exactly.
- Description: say clearly in the first paragraph that this is a combo/bundle and name every part; give each part its own paragraph; one of the "Why Choose" points must be the value of getting the parts together.
- Accuracy: describe only features that appear in the raw specifications of each part. Do not invent features such as a dual-chamber layout, fan counts, modular cables or 80 PLUS ratings when they are not written there.
- Specifications: first add <p><strong>Package Contents</strong><br>(one line per part, separated by <br>)</p>, then the specs of every part, each spec name starting with the part, for example "Case – Dimensions" and "Power Supply – Efficiency".` : bd.isCombo ? `

THIS PRODUCT IS A COMBO (a bundle sold as ONE item). Say so in the description and list the package contents from the specifications or the name.` : '';
const prompt = `You are an expert PC hardware data extractor, reviewer and SEO specialist writing for an e-commerce store. Do all three parts below for ONE product in a single answer.

Product Name (Original Name): ${name}

Raw specifications extracted from the official website:${combo}
${specs}

===== PART 1: ANALYSIS =====
1. Brand: Extract the exact Brand name from the Original Name or Specifications.
2. Category: You MUST classify the product into ONLY ONE of the following exact categories. Do not invent categories.
Allowed Categories: Laptops, PCs, Builds, Bundles, Storage, ssd, PC Components, motherboard, processors, graphic card, ram, power supply, CPU Cooling, Fan, Case, Monitors, Accessories, mouse, headphones, mouse pad, microphones, thermal paste, Keyboards, CPU Frame.
3. Smart Title:
- IF the Category is "Monitors", generate a title using EXACTLY this formula: Brand + Model + Inch" + Resolution Abbreviation + Panel Type + Hz + ms. 
  * Rule 1: Do NOT include the word "monitor" or "Monitor".
  * Rule 2: Convert the numerical resolution to its abbreviation: use "FHD" for 1080p/1920x1080, "QHD" for 1440p/2560x1440, "UHD" for 4K/3840x2160, and for ultrawide panels "WFHD" for 2560x1080, "WQHD" for 3440x1440, "DQHD" for 5120x1440 (3440x1440 is WQHD, never QHD).
  * Rule 3: Hz is the maximum refresh rate AT THAT RESOLUTION (the panel's native/maximum resolution). Ignore higher rates that only work at a lower resolution (dual mode, e.g. "2560x1440 @ 280Hz, 1280x720 @ 560Hz" -> 280Hz). An overclocked rate AT the native resolution does count (e.g. "2560x1440 @ 540 Hz (by overclock)" -> 540Hz).
  * Rule 4: Write Hz and ms right after the number with NO space: "180Hz", "0.5ms" (never "180 Hz").
- IF the Category is NOT "Monitors", output the Original Name exactly as provided.
4. Monitor Attributes: IF the Category is "Monitors", extract these values from the Raw Specifications; otherwise return null for monitor_attributes.
  * screen_size_inches: the panel diagonal in inches as a number (for example 23.8)
  * resolution: exactly one of "FHD", "2K", "4K" (FHD = 1920x1080, 2K = 2560x1440 including ultrawide 3440x1440, 4K = 3840x2160)
  * refresh_rate_hz: the maximum refresh rate in Hz at the native (maximum) resolution as a number (for example 240); ignore dual-mode / lower-resolution rates
  * native_resolution: the native resolution in pixels as "WIDTHxHEIGHT" (for example "3440x1440")
  * panel_type: exactly one of "IPS", "OLED", "TN", "VA" (Fast IPS and Nano IPS count as IPS, QD-OLED counts as OLED)
  * panel_type_full: the panel technology exactly as written in the specifications (for example "Fast IPS", "Nano IPS", "QD-OLED", "VA")
  * response_time_ms: the LOWEST response time in milliseconds stated in the specifications, as a number (for example 0.3 when the specs list 1ms GTG and 0.3ms minimum)
5. Extra Attributes: fill ONLY the object that matches the Category and return null for the other objects.
  * IF the Category is "processors" -> cpu_attributes with: socket (the CPU socket exactly as named, for example "AM5", "AM4", "LGA1700", "LGA1851"); tdp_watts (the base TDP in watts as a number; for Intel use Processor Base Power, for AMD use the default TDP)
  * IF the Category is "graphic card" -> gpu_attributes with: power_watts (the board power / TDP / TGP in watts as a number); length_mm (the card length in millimeters as a number, converted from cm or inches if needed)
  * IF the Category is "motherboard" -> motherboard_attributes with: socket (the CPU socket the board supports, for example "AM5", "LGA1700"); memory_type (exactly "DDR4" or "DDR5"); form_factor (for example "ATX", "Micro-ATX", "Mini-ITX", "E-ATX"); ram_slots (the number of memory DIMM slots as a number); m2_slots (the number of M.2 slots as a number)
Use null for any value that is not stated in the specifications. Never guess.

Return a valid JSON object with exactly these keys: "brand", "category", "title", "monitor_attributes", "cpu_attributes", "gpu_attributes", "motherboard_attributes". Each of the last four is an object with the keys described above, or null when it does not apply to the Category.

===== PART 2: DESCRIPTION =====
Write a highly accurate, SEO-optimized HTML product description. Do NOT include a Specifications section (that is Part 3).

Follow this EXACT HTML structure (start directly with the first <p>; do NOT add any heading, title or product name before it):
<p>(paragraph 1)</p>
<p>(paragraph 2)</p>
<p>(paragraph 3)</p>
<p>(paragraph 4)</p>
<p>(paragraph 5)</p>
<p>(paragraph 6)</p>

<h3>Why Choose ${name}</h3>
<p>(selling point 1)</p>
<p>(selling point 2)</p>
<p>(selling point 3)</p>
<p>(selling point 4)</p>

OVERVIEW RULES: The overview before the "Why Choose" heading must total 350-450 words focusing on performance and build quality, and it MUST be broken into 5 to 7 SEPARATE short <p> paragraphs of 2 to 4 sentences each. NEVER write the overview as one single block of text. Give each paragraph its own focus, for example: (1) what the product is and who it is for, (2) performance and key technology, (3) quality, features and compatibility, (4) exclusive or brand technologies, (5) connectivity and ports, (6) comfort, cooling, protection or ergonomics, and a final closing summary sentence paragraph. Adapt the topics to the product type.

WHY CHOOSE RULES: The section under the "Why Choose" heading must total 250-350 words highlighting the top 3-4 selling points, and it MUST be broken into 3 to 4 SEPARATE short <p> paragraphs of 2 to 4 sentences each, one paragraph per selling point. NEVER write it as one single block of text.

CRUCIAL SEO RULE (STRICT LIMIT): The exact product name "${name}" must appear between 7 and 10 times in total, counting the "Why Choose" heading as one. It must NEVER appear more than 10 times. Use it only where it reads naturally (for example once or twice per paragraph at most, and many paragraphs should not contain it at all). Everywhere else write "it", "this card", "this product" or the brand name instead. Do not start consecutive sentences with the product name. Avoid repeating the same ideas or phrases such as "great choice".

===== PART 3: SPECIFICATIONS =====
Act as an EXHAUSTIVE data extractor for the "Specifications" section. Extract literally EVERY technical spec provided in the raw data.

Follow this EXACT HTML structure (every spec is its own <p> paragraph):
<h3>Specifications</h3>
<p><strong>Model</strong><br>(Insert Model Name)</p>
<p><strong>(Insert Relevant Spec Name)</strong><br>(Insert Value)</p>

===== ANSWER FORMAT (STRICT) =====
Language: English. Do NOT use Markdown or code fences anywhere.
Write the three parts one after another, each starting with its marker line exactly as shown, and nothing else before, between or after them:
<<<ANALYSIS>>>
(the JSON object from Part 1)
<<<DESCRIPTION>>>
(the raw HTML from Part 2)
<<<SPECS>>>
(the raw HTML from Part 3)`;
return [{ json: { prompt } }];