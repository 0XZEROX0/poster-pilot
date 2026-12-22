// "Static photos to redo" Code node of "Static OS - Website page edit" (action linkadd): Cloudflare's online browser takes
// only a few photos a minute (it answers 429 "Try spacing your requests out"). A photo whose first render worked keeps it
// (carried on here); the others go to "Render Static Photo again" after a short wait.
const pages = $('Static photo pages').all();
const out = [];
for (let i = 0; i < pages.length; i++) {
  const pg = pages[i].json || {};
  let ok1 = false;
  if (!pg.skip) {
    try {
      const buf = await this.helpers.getBinaryDataBuffer(i, 'data');
      ok1 = !!(buf && buf.length > 5000 && buf[0] === 0xff && buf[1] === 0xd8);
    } catch (e) {}
  }
  const item = { json: { ...pg, ok1, skip: !!pg.skip || ok1 } };
  if (ok1) item.binary = { data: $input.all()[i].binary.data };
  out.push(item);
}
return out;
