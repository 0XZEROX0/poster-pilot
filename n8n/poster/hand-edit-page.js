// Hand edit: Page copy (2026-12-20), right after 'Upload To AI Designs Folder'. Keeps a copy of the poster page that was
// just rendered (the HTML sent to the screenshot service; for a PC build whose AI check made a second render, that one)
// in Drive: AI Designs / Editable pages / page-<post id>.html, replaced on every new poster. The app's "Edit by hand"
// editor opens this page (webhook "Static OS - Design page") so the person moves the real products.
// Gives { page_name, page_meta, page_html } or { page_skip: true }. The nodes after it
// never stop the run; 'Hand edit: Back to upload' hands the upload's answer on to the next steps.
const FOLDER = '1YJ43m1m2vHUbtVxtXFWvsmQoZrnMScT5';
const info = $('Merge Photo Paths').first().json;
const id = String(info.row_number || '');
let html = '';
try { html = String($('Apply Fixed Layout').first().json.screenshot_request.html || ''); } catch (e) { html = ''; }
try {
  const prep = $('AI Check: Prepare').first().json;
  if (prep && prep.ai_build) {
    const d = $('AI Check: Decide').first().json;
    if (d && d.ai_redo && d.screenshot_request && d.screenshot_request.html) html = String(d.screenshot_request.html);
  }
} catch (e) {}
if (!/^[\w-]{6,80}$/.test(id) || !html) return [{ json: { page_skip: true } }];
const name = 'page-' + id + '.html';
// The first part of a Drive multipart upload (the file's name and folder); 'Hand edit: New page' adds the page after it.
const meta = JSON.stringify({ name, parents: [FOLDER], mimeType: 'text/html' });
return [{ json: { page_skip: false, page_name: name, page_folder: FOLDER, page_meta: meta, page_html: html } }];
