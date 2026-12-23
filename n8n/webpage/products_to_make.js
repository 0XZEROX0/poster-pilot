// "Products to make" Code node: the products to make website pages for, in the shape the rest of this workflow reads
// (was the Google Sheet "Enter Product in Static"). They come from Static OS (workflow "Static OS - New product pages"
// calls this one with price list products that are not on the website: cat, pid, name, brand, type, specs)
// or from "Test product" when this workflow is run by hand. link: a product page a person pasted in Static OS (read by Link Page).
// cats: the website categories chosen there, as "665,833", the main one first (none: Assemble Product chooses).
return $input.all().map((it, i) => {
  const j = it.json || {};
  return { json: { 'Name Product': String(j.name || '').trim(), Brand: String(j.brand || ''), Type: String(j.type || ''), Specs: String(j.specs || ''), Link: String(j.link || ''), Cats: String(j.cats || ''), Status: '', cat: String(j.cat || ''), pid: String(j.pid || '') }, pairedItem: { item: i } };
}).filter((x) => x.json['Name Product']);
