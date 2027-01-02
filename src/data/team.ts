import { type User } from 'firebase/auth'
import { dropProfile, myNameFor } from './profiles'
import { track } from './activity'
import { collection, deleteDoc, doc, getDoc, getDocFromServer, getDocs, onSnapshot, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore } from 'firebase/firestore'

// Who may use the system (see firestore.rules):
//   members/{uid}    { email, name, role, joinedAt }    the people inside
//   requests/{uid}   { email, name, code, createdAt }   someone who typed the code and waits
//   secret/code      { code, changedAt, resetAt, lastJoin }   the system code, seen by owner and admins; a new one after every accept
//   config/access    { emails }                         the first list, from before codes existed

//   roles/{id}       { name, perms, pages }                    the roles the owner made, and what each may do

/** What a role may do. The same list is in firestore.rules, which is what really enforces it. */
export const PERMS = ['offers.view', 'offers.create', 'offers.approve', 'designs.approve', 'fix', 'schedule', 'delete', 'people', 'prices.edit', 'cost', 'quotes.all', 'quotes.discount', 'quotes.edit', 'templates.edit', 'activity.view', 'brainstorm', 'prices.web', 'tickets', 'tickets.edit', 'social.delete', 'orders', 'orders.edit', 'orders.change', 'orders.delete', 'hr.clock', 'hr.fix', 'hr', 'health.view', 'offers.manage', 'prices.categories', 'prices.builds', 'prices.bulk', 'prices.designer', 'prices.bundles.send', 'prices.builds.send', 'builds.photos', 'designs.building', 'prices.quick', 'schedule.together', 'schedule.comment', 'comment.templates', 'comment.photos', 'hr.device', 'hr.staff', 'hr.leave', 'hr.rules', 'hr.auto', 'hr.report', 'hr.kpis', 'hr.mykpi', 'hr.bonus', 'hr.pen', 'leads', 'leads.edit', 'leads.delete', 'leads.checkout', 'designs.sendto', 'notify', 'hub', 'hub.task', 'hub.chat', 'prices.sendto', 'prices.tags', 'hub.admin', 'hr.mypen', 'designs.redonote', 'fix.items', 'hub.all', 'hub.edit', 'hub.progress', 'hub.delete', 'followups.save', 'followups', 'followups.edit', 'followups.delete', 'prices.filters', 'activity.where', 'prices.weblink', 'prices.order', 'prices.soon', 'prices.webpage', 'prices.webpage.link', 'prices.onlybuild', 'prices.webpage.publish', 'offers.page', 'offers.cost', 'offers.style', 'offers.finish', 'offers.state', 'schedule.webname', 'web.cats', 'schedule.whatsapp', 'quotes.ask', 'quotes.asks', 'orders.product', 'sales.product', 'filters.multi', 'designs.hand', 'prices.webpage.photos', 'prices.webpage.seo', 'prices.webpage.text', 'posters.names', 'prices.history', 'designs.gift', 'designs.editor', 'quotes.vat', 'designs.photos'] as const
export type Perm = (typeof PERMS)[number]
export const PERM_LABEL: Record<Perm, [string, string]> = {
  'offers.page': ['Open Offers', 'Open Offers in Shop: put an offer together (what kind of offer, its products and its price), see the products added up and how the price compares with the competitors, and follow it until it is approved and goes to Designer.'],
  'offers.cost': ['See cost in offers', 'In a new offer, press the eye to see what each product costs the shop, the total cost of the offer and the profit at the offer price. Needs See and edit cost too.'],
  'offers.style': ['Choose the design when approving offers', 'When you approve an offer, a window asks for its design style, caption layout and details line before it goes to Designer. A different style makes its design again. Without it, Approve sends the offer with the default style.'],
  'offers.state': ['Post state filter in Offers', 'A Post state drop-down on the Offers page: see only the offers whose post is published, scheduled, needs a time, is being built and so on. It only narrows what the person already sees.'],
  'offers.finish': ['Finish offers', 'An approved offer stays on the Offers page under Current offers until this person presses Finish offer. If its post is not published yet, finishing also takes it off the schedule and out of the Planner. Its page on the website is hidden. Finished offers can be put back.'],
  'offers.view': ['See offers', 'See the offers and their price comparison, without approving or changing anything.'],
  'offers.create': ['Create offers', 'Make a new post and edit its items, prices and caption.'],
  'offers.approve': ['Approve offers', 'Approve or send back offers made by other people. An approved offer goes to Designer for its poster.'],
  'offers.manage': ['Manage all offers', 'For management: edit any offer (products, prices, caption), also after it was approved, and delete it, as long as it is not on the Facebook schedule or posted. Approved offers wait in the Planner.'],
  'designs.approve': ['Approve designs', 'Approve, redo or skip finished posters (Designs).'],
  fix: ['Fix problems', 'Retry, change photos and ignore errors in Fix.'],
  'posters.names': ['Edit names on posters', 'Under each product of a design, a box with the name its poster shows. It can be changed or shortened, and the poster is made again with it. The price list name stays the same.'],
  'fix.items': ['Change products in Fix', 'On a post in Fix, change, remove or add its products (and the parts of a PC build), then the poster is made again with them. It comes back to Review.'],
  schedule: ['Schedule', 'Set, move and cancel times in the Planner.'],
  'comment.templates': ['Manage first comment templates', 'Save, change and delete the ready texts (before and after the website link) that anyone with "Website link in the first comment" can pick.'],
  'schedule.webname': ['Name builds and bundles on the website', 'With Also add to the website turned on, type the name a PC build or bundle gets on static-eg.com. Needs Schedule too.'],
  'web.cats': ['Choose website categories', 'With Also add to the website turned on, choose one or more static-eg.com categories for the offer. Without it, Static OS chooses the category. Needs Schedule too.'],
  'schedule.whatsapp': ['WhatsApp button on Facebook posts', 'Tick a box on a post to put a bar with a WhatsApp button under its picture on Facebook. Needs Schedule too.'],
  'schedule.comment': ['Website link in the first comment', 'Add a link (for example the product on static-eg.com) that is posted as the first comment on the Facebook post (and Instagram if chosen) once it goes out. Needs Schedule too.'],
  'comment.photos': ['First comment on each photo of an album', 'On a post of designs posted together, give each photo of the Facebook album its own first comment (for example each colour\'s page on static-eg.com). Facebook only: Instagram takes comments on the whole carousel. Needs "Website link in the first comment" too.'],
  'schedule.together': ['Post designs together', 'Tick several approved designs in the Planner (for example one product in 4 colours) and post them as one post: an album on Facebook and a carousel on Instagram, at one date and time. Needs Schedule too.'],
  brainstorm: ['Brainstorm posts', 'Use the Brainstorm page: plan which approved post goes out on which day of a week. It is only a plan and never schedules anything.'],
  'templates.edit': ['Edit caption templates', 'See and change the caption templates in Settings, Posters.'],
  delete: ['Delete posts', 'Delete posts that are not on the schedule.'],
  'social.delete': ['Delete from Facebook and Instagram', 'Take a published post off the Facebook Page and Instagram for good. This cannot be undone. The owner always may.'],
  people: ['Manage people', 'See the system code, accept and remove people.'],
  'prices.edit': ['Edit prices', 'Change prices, add, hide and delete products in the price list.'],
  'prices.categories': ['Manage price categories', 'Add a new category to the price list, rename one, and delete an empty one (Prices, Categories).'],
  'prices.soon': ['Mark products Coming soon', 'In Prices, set a product to Coming soon (besides In stock and Out of stock). On static-eg.com it shows "Coming soon" instead of the price and cannot be bought (no pre-orders), and when it arrives and is set to In stock it shows "New arrival". Needs Edit prices too.'],
  'prices.webpage.publish': ['Make website pages public', 'This person can publish a draft page that Static OS made, from the product window (Make it public on the website), without opening the website. Pages published or set back to draft on the website show here by themselves too. Needs Edit prices too.'],
  'prices.webpage.link': ['Make a page from a link', 'When Static OS could not find a product\'s official specs, this person can paste the link of the product\'s page (the maker\'s page or a shop page) and the website page is made from what that page says and shows. Needs Make website pages too.'],
  'prices.onlybuild': ['Mark products Only build', 'In a product\'s window (Website), turn on Only build: on static-eg.com the product shows the red "Only Build" mark and can be bought only inside a PC build. Changes made on the website come back to Static OS. Needs Edit prices too, and the product must be linked to the website.'],
  'prices.webpage.photos': ['Change website photos', 'In a product\'s window (Website, Fix website page), this person can remove photos from the product\'s page on static-eg.com, choose its main photo, change the order and upload a new photo, without making the page again. Needs Edit prices too.'],
  'prices.webpage.seo': ['Change website title and SEO', 'In a product\'s window (Website, Fix website page), this person can change the page\'s title, link (slug), focus keyword, SEO title and meta description on static-eg.com. Needs Edit prices too.'],
  'prices.webpage.text': ['Rewrite website text', 'In a product\'s window (Website, Fix website page), this person can have the page\'s description written again by AI, with a note of what to change. Photos and specs stay. Needs Edit prices too.'],
  'prices.webpage': ['Make website pages', 'When this person adds a product to Prices that is not on static-eg.com, its page is made by itself: title, description, specs and photos (AI), saved as a draft to check and publish. Also shows the Make a website page button in the product window. Needs Edit prices too.'],
  'prices.history': ['See item history', 'A clock on every product in Prices opens its history: when it was added, every edit and price change, who made it and when. It opens from the Changes list too, also for deleted products. Website prices and cost show only to roles that may see them.'],
  'prices.order': ['Change category order', 'Move categories up and down in Prices, Categories. The price list shows the categories in that order.'],
  'prices.builds': ['Add builds and bundles', 'Make a PC build or a bundle from price-list products and save it in the price list with its own fixed price (Prices, Build / bundle). Needs Edit prices too.'],
  'prices.bulk': ['Change many products at once', 'Tick several products in Prices (or all of them) and delete them, or change their category, stock, company, warranty, group or prices together. Needs Edit prices too.'],
  'prices.designer': ['Send products to Designer', 'Tick products in Prices and send them to Designer as offers, choosing the design and caption there, one offer for each product or one offer with all of them. Works without Create offers. With Approve designs too, these offers skip offer approval and go straight to their design.'],
  'prices.tags': ['See New arrival and Back in stock', 'In Prices, a product added to the list shows "New arrival" and one that was out of stock and comes back (in the app or on the website) shows "Back in stock", for 3 days. The Stock drop-down can show only those.'],
  'prices.sendto': ['Send products to a member', 'Tick products in Prices and send them to a member as a task: what to do (make a design, an ad, post it on Facebook and Instagram, add it to the website, check the price), a note and, if needed, the day. It shows under their bell and in their Hub tasks, and opening it shows only those products in Prices.'],
  'prices.bundles.send': ['Send bundles to Designer', 'A Send to Designer button on bundles in Prices (and in their Quick view) that sends the bundle to Designer as an offer, like Send products to Designer. With Approve designs too, the offer skips offer approval and goes straight to its design.'],
  'designs.building': ['See posters being built', 'Designer shows the posters that are still being made (offers sent to Designer and posters being made again) under "Being built", with a filter to see only them.'],
  'builds.photos': ['Choose photos of PC build parts', 'In Designer, a PC build offer shows each part that goes on its poster (case, motherboard, graphics card...). A photo link can be pasted, or a website photo chosen, for each part, and the poster is made again with it.'],
  'prices.builds.send': ['Send PC builds to Designer', 'A Send to Designer button on PC builds in Prices (and in their Quick view). The build goes to Designer as an offer, and its poster shows every part around one part in the middle (the case, the motherboard or the graphics card) with the spec list and the price. With Approve designs too, the offer skips offer approval and goes straight to its design.'],
  'prices.filters': ['Brand and price filters', 'In Prices, a Brand drop-down (from the Company column, with product lines like Asus Prime and Asus Tuf under Asus) and a Price drop-down with price bands. It only narrows the list, so it also works for people who can only look at prices.'],
  'prices.quick': ['Quick view of builds and bundles', 'See a Quick view button on PC builds and bundles in Prices that opens a large window with all their parts and prices, and copy the list. It changes nothing, so it also works for people who can only look at prices.'],
  'prices.weblink': ['Review website links', 'Products are linked to static-eg.com on their own when the whole name matches (Box or Tray, colour, size and model all the same). This person sees the Needs review list in Prices and can confirm a suggested link, pick another website product, keep a link that looks wrong, or mark a product as not on the website. Needs Edit prices too.'],
  'prices.web': ['See website prices', 'See Price before and Price after (the static-eg.com prices) in Prices, the product form and the price changes. Hidden from everyone else. The owner always sees them.'],
  cost: ['See and edit cost', 'See and change what each product costs the shop, in Prices and in the Builder, with the profit. Hidden from everyone else.'],
  'quotes.all': ["See everyone's quotes", "Watch the quote each person is building, live, and see everyone's saved quotes with who made them. Without it, people see only their own."],
  'quotes.discount': ['Give extra discount', "Add an extra discount to someone's quote while they build it (from Live quotes). It shows in their quote at once, with your name."],
  'activity.where': ['Activity by place', 'In Activity, a Where drop-down (Designer, Planner, Prices, Orders, HR and the rest) with a Section drop-down inside each place, and Show by to list lines by day, by place or by person. It only narrows what the log already shows.'],
  'activity.view': ['See the activity log', 'Open Activity: everything everyone did in the app (offers, prices, quotes, people, settings, engine and website), with filters. Nobody can change or remove a line. The owner always sees it.'],
  'health.view': ['See system health', 'Open System health: whether the server, its internet, n8n, the workflows, the website and Facebook/Instagram are working, failed runs and app errors, and the red banner when the server stops answering. The owner always sees it.'],
  leads: ['See and add leads', 'See the Leads page, add leads, and log follow-ups and status changes on any lead. The details of a lead can be changed only by the person who added it.'],
  'leads.edit': ['Edit any lead', 'Change the details of any lead (name, number, product, salesperson, notes), not only the ones they added.'],
  'leads.checkout': ['See unfinished checkouts', 'In Leads, also see the customers who filled in the checkout on static-eg.com and left without ordering: their number, address and basket. They are added by themselves. Needs See and add leads to follow them up.'],
  'leads.delete': ['Delete leads', 'Delete a lead together with its whole follow-up log.'],
  'followups.save': ['Save quotes for follow-up', 'A Save for follow-up button in the Builder: the quotation goes to Store follow-up with the customer\'s name, phone and a note, so the online team can call them later. It does not open the Store follow-up page.'],
  followups: ['See and follow up store quotes', 'Open Store follow-up: the quotations saved for follow-up, call or WhatsApp the customer, log each call and what they said, set why they did not buy (with the price they found and the shop) and when to call again.'],
  'followups.edit': ['Edit store follow-ups', 'Change the customer\'s name, phone and notes on a saved follow-up.'],
  'followups.delete': ['Delete store follow-ups', 'Delete a saved follow-up together with its quotation and all its calls.'],
  'designs.redonote': ['Redo with instructions', 'Pressing Redo on a design opens a box to type what is wrong (for example "scale the CPU up a little" or "the cut-out should include the case with the power supply"). Claude reads the note and the poster, turns it into poster settings (size, position, front or back, cut-out) and the design is made again with them. Left empty, it is a plain Redo. A sent-back design goes back to waiting for offer approval. Each note uses the Claude API.'],
  'designs.sendto': ['Send designs to a member', 'Send to on an offer or design: choose which member gets it, with a note. It goes to Sent back and shows under that member\'s bell. Sending it at all still needs Approve offers.'],
  hub: ['Open the Hub', 'Open the Hub: the team around the Static logo, and My tasks with every task sent to them, where they mark it Working on it or Done, and Sent tasks to follow what they sent.'],
  'hub.chat': ['Message members', 'In the Hub, write to any member and read what they write back, one conversation per person. New messages show under the bell. Each conversation keeps its latest 200 messages.'],
  'hub.all': ['See everyone\'s tasks', 'In the Hub, All tasks shows every task members sent each other (designs, products and Hub tasks) and where each one stands. Penalty notices from HR are not shown.'],
  'hub.edit': ['Edit any task', 'In the Hub, change what any task says: what to do, the note and the day it is due. Penalty notices from HR cannot be changed.'],
  'hub.progress': ['Change any task\'s progress', 'In the Hub, set any task to New, Seen, Working on it or Done, for whoever it was sent to. Penalty notices from HR cannot be changed.'],
  'hub.delete': ['Delete any task', 'In the Hub, delete any task members sent each other. Penalty notices from HR cannot be deleted. The owner always can.'],
  'hub.admin': ['Manage who is in the Hub', 'In the Hub, open Hub members to add or take out people and choose who can send tasks and messages and who only receives. The owner always can.'],
  'hub.task': ['Send tasks to a member', 'In the Hub, tap a member to send them a task: what to do, a note and, if needed, the day it should be done by. It shows under their bell and in their tasks.'],
  notify: ['Notifications', 'The bell next to Static OS: see the designs other members sent them, open them, and mark them done.'],
  tickets: ['Open maintenance tickets', 'See the Maintenance page, open new tickets, print the receipt and message the customer on WhatsApp. Without Edit tickets, a ticket cannot be changed after it is opened.'],
  'tickets.edit': ['Edit maintenance tickets', 'Change a ticket\'s details and add steps to its log (given to warranty, fixed, replaced, delivered and so on). Only the owner can delete a ticket or take a step out.'],
  orders: ['See website orders', 'See the Orders page: the orders customers place on static-eg.com, with their name, phone, address, items, payments and log, and message them on WhatsApp. Without Handle orders, nothing can be changed.'],
  'orders.edit': ['Handle website orders', 'Confirm, complete and cancel orders (the website order changes too), set the pickup or delivery date and time, the agreed price and payments, and add steps to the log. Changing what an order holds needs Change order details, removing it needs Delete orders. Only the owner can take a step out.'],
  'orders.change': ['Change order details', 'Change what an order holds after it is placed: the items and quantities (for example when the customer adds more at pickup), pickup or delivery, the delivery fee, the name, phone and address. Each change is written in the order log. A website order changes in the app only; the order on the website stays as it was.'],
  'orders.product': ['Product filter in Orders', 'A Product drop-down on the Orders list: pick or type a product and see only the orders that hold it. It works together with the search and the other filters.'],
  'sales.product': ['Sales by product', 'In Orders > Sales, a Product drop-down that shows only the orders that hold one product, and Product in the Sales breakdown: every product sold in the period with its orders, pieces sold and sales (and profit for roles that see cost).'],
  'orders.delete': ['Delete orders', 'Remove an order from the app for good (a website order stays on the website). The owner can always do it.'],
  'hr.clock': ['Clock in and out', "Open HR to clock in and out at the shop (only from inside the shop's location), and see their own shifts, late minutes and penalties."],
  'hr.fix': ['Fix clock-ins and clock-outs', 'Add or correct a clock-in or clock-out for anyone who forgot, from HR (Today and Report). Cannot give penalties, change shifts or see employee files.'],
  'hr.device': ['Attendance device', "Open HR, Attendance device: see whether the face/fingerprint machine is syncing, and set which employee each person on the machine is (matches made by name are marked until someone checks them)."],
  'hr.leave': ['Leave balances and rules', "Open HR, Days off and set how many annual, casual and sick days everyone gets a year (and different numbers for one person), how many days of notice casual and annual leave need, and when the leave year starts."],
  'hr.rules': ['Penalty rules', "Open HR, Penalty rules and change the shop's penalty list: each violation, what it costs the 1st, 2nd, 3rd and 4th time, how long repeats count, and the most a month's penalties can take. Everyone who clocks in can read the list."],
  'hr.kpis': ['KPIs and targets', "Open HR, KPIs and targets: set the measures (like Sales), give each person their monthly targets, and at the end of the month type in what each one really did. Sees everyone's targets and scores."],
  'hr.bonus': ['Bonuses', 'Open HR, Bonuses: set the perfect-attendance bonus (how much, and how many absences or late days still count as perfect), give one-time bonuses with the reason, and take any back. Recorded for the month-end report; nothing is paid yet.'],
  'hr.mypen': ['Penalty and warning notifications', 'Get a notification under the bell when they are given a penalty or a warning, by hand or automatic: what is taken off (or that it is only a warning), the reason and the day. Opening it shows My attendance.'],
  'hr.mykpi': ['See my KPIs', 'See their own monthly targets, the real numbers once HR types them, and their score, on My attendance.'],
  'hr.report': ['Month-end report', "Open HR, Report and print or download the month-end report for everyone: days worked, days off by kind, absences, late and early, overtime and penalties. Read only: it changes nothing and takes nothing off any salary."],
  'hr.pen': ['Add penalties quickly', 'An Add penalty button at the top of HR and on each person in Today: choose the person, the rule (or type one), the day, and save. They can see earlier penalties to count repeats, but cannot take a penalty back, change shifts or see employee files.'],
  'hr.auto': ['Automatic penalties', 'Switch automatic penalties on or off, add, change and remove the automatic rules, choose the day they start and who is left out. Each morning the system gives the penalties those rules set for yesterday.'],
  'hr.staff': ['Add employees without an account', 'Add an employee who does not use Static OS (HR, Shifts or Attendance device), so their shifts and attendance from the attendance machine show in HR. Changing their shifts needs Manage HR.'],
  hr: ['Manage HR', "Set the shop location, everyone's shifts and days off, fix clock-in times, give penalties, and see everyone's attendance and the monthly report."],
  'quotes.ask': ['Ask for a better price', "An Ask for a better price button in the Builder: the quote goes to everyone who gets better price requests, with a sound, and their answer (an extra discount or no better price) comes back with a sound too."],
  'quotes.vat': ['Add VAT to quotes', 'A VAT switch in the Builder, under the discounts: adds 14% on the price after discount, also on the printed quotation and the saved quote.'],
  'quotes.asks': ['Get better price requests', "Hear a sound and see it on screen when someone asks for a better price from the Builder, see their quote, and answer: give an extra discount (needs 'Give extra discount') or say there is no better price, with a short reply."],
  'designs.hand': ['Edit designs by hand', 'An Edit by hand button on designs: the poster opens in an editor where its products can be moved, made bigger or smaller and turned a little, seen at once. Save makes the poster again exactly like that, and the changes stay for later redos. Not after it is on Facebook.'],
  'designs.gift': ['Show products as gifts', 'In Edit by hand, a product can get a red ribbon tied around it, or come out of a gift box. Needs Edit designs by hand.'],
  'designs.editor': ['Arrange products and texts by hand', 'In Edit by hand, products can be brought forward or sent back, and the name and the price can be moved and resized. Needs Edit designs by hand. Typing names needs Edit names on posters.'],
  'designs.photos': ['Change product photos by hand', 'In Edit by hand, select a product, choose another of its photos from the website, and see it cut out and in place on the poster within seconds. Needs Edit designs by hand.'],
  'filters.multi': ['Choose several options in filters', 'In the filter drop-downs of every list (Prices, Orders, Sales, Offers, Designer, Planner, Activity, Leads and more), tick several options at once, for example two brands or three categories, instead of one. It only narrows what the person already sees.'],
  'quotes.edit': ['Edit live quotes', "Change someone's quote while they build it (from Live quotes): parts, quantities, build discount and extra discount. They see each change at once, with your name."],
}
/** 'owner', or the id of a role in `roles`. */
export type Role = string
/** The pages a role can be shown or not. Home and Settings are always there. */
export const PAGES = ['prices', 'builder', 'offers', 'review', 'fix', 'calendar', 'posted', 'database'] as const
export type Page = (typeof PAGES)[number]
/** The pages that show posts. Which of them a role sees decides which posts it may read. */
export const POST_PAGES: Page[] = ['offers', 'review', 'fix', 'calendar', 'posted', 'database']
/** The app where designs (posters) are approved (it was Review, then Offers & Approvals). Its tab id is still `offers`. */
export const OFFERS_APP = 'Designer'
/**
 * Role pages. 'offers' is the Offers app in Shop (tab `deals`) and 'review' is Designer (tab `offers`, an old name).
 * Each also decides which posts a role may read (offers, designs), in the rules too.
 */
export const PAGE_LABEL: Record<Page, string> = { prices: 'Prices', builder: 'Builder', offers: 'Offers', review: OFFERS_APP, fix: 'Fix', calendar: 'Planner', posted: 'Posted', database: 'Database' }
/**
 * Stored page ids that are one app in the menu. From 2026-11-30 to 2026-12-15 Offers and Designs were one Designer app;
 * Offers has its own app in Shop again, so none are joined now. Roles saved then have both, so they keep both apps.
 */
export const PAGE_PARTS: Partial<Record<Page, Page[]>> = {}
export const partsOf = (p: Page): Page[] => PAGE_PARTS[p] ?? [p]
/** Whether a role has a menu page: 'all' of its stored ids, 'some' of them, or 'none'. */
export const pageState = (pages: Page[], p: Page): 'all' | 'some' | 'none' => {
  const n = partsOf(p).filter((x) => pages.includes(x)).length
  return n === 0 ? 'none' : n === partsOf(p).length ? 'all' : 'some'
}
/** The pages as Settings > Roles shows them. */
export const MENU_PAGES: Page[] = PAGES.filter((p) => !Object.entries(PAGE_PARTS).some(([k, parts]) => k !== p && parts!.includes(p)))
/** One part of the app in Settings > Roles: the pages it adds to the menu and its permissions, in small sections. */
export type PermGroup = { id: string; title: string; hint: string; icon: string; pages: Page[]; sections: { title: string; perms: Perm[] }[]; perms: Perm[] }
const group = (g: Omit<PermGroup, 'perms'>): PermGroup => ({ ...g, perms: g.sections.flatMap((x) => x.perms) })
/**
 * How Settings > Roles groups the tick boxes, by the app they belong to. Every permission must be in a group, or nobody
 * can be given it. Only the screen is arranged here: the stored permission ids never change.
 */
export const PERM_GROUPS: PermGroup[] = [
  group({ id: 'prices', title: 'Shop', hint: 'The price list, PC builds and bundles, quotes, and offers.', icon: 'prices', pages: ['prices', 'builder', 'offers'], sections: [
    { title: 'Price list', perms: ['prices.edit', 'prices.soon', 'prices.categories', 'prices.order', 'prices.bulk', 'prices.builds', 'prices.quick', 'prices.tags', 'prices.filters', 'prices.history'] },
    { title: 'Hidden prices', perms: ['prices.web', 'cost'] },
    { title: 'Website', perms: ['prices.weblink', 'prices.webpage', 'prices.webpage.link', 'prices.webpage.publish', 'prices.webpage.photos', 'prices.webpage.seo', 'prices.webpage.text', 'prices.onlybuild'] },
    { title: 'Send to Designer', perms: ['prices.designer', 'prices.bundles.send', 'prices.builds.send'] },
    { title: 'Send to a member', perms: ['prices.sendto'] },
    { title: 'Quotes', perms: ['quotes.all', 'quotes.discount', 'quotes.edit', 'quotes.ask', 'quotes.asks', 'quotes.vat'] },
    { title: 'Offers', perms: ['offers.page', 'offers.view', 'offers.create', 'offers.approve', 'offers.manage', 'offers.cost', 'offers.style', 'offers.finish', 'offers.state'] },
  ] }),
  group({ id: 'designer', title: OFFERS_APP, hint: 'The posters of approved offers, fixing problems, and the database.', icon: 'designer', pages: ['review', 'fix', 'database'], sections: [
    { title: 'Designs', perms: ['designs.approve', 'designs.building', 'designs.sendto', 'designs.redonote', 'designs.hand', 'designs.gift', 'designs.editor', 'designs.photos'] },
    { title: 'Photos, fixes and captions', perms: ['builds.photos', 'fix', 'fix.items', 'posters.names', 'templates.edit'] },
    { title: 'Deleting', perms: ['delete'] },
  ] }),
  group({ id: 'planner', title: 'Planner and posting', hint: 'When posts go out on Facebook and Instagram.', icon: 'calendar', pages: ['calendar', 'posted'], sections: [
    { title: 'Schedule', perms: ['schedule', 'schedule.webname', 'web.cats', 'schedule.whatsapp', 'schedule.together', 'brainstorm'] },
    { title: 'First comment', perms: ['schedule.comment', 'comment.templates', 'comment.photos'] },
    { title: 'Facebook and Instagram', perms: ['social.delete'] },
  ] }),
  group({ id: 'orders', title: 'Orders', hint: 'Orders from static-eg.com and orders added by hand.', icon: 'cart', pages: [], sections: [
    { title: 'Orders', perms: ['orders', 'orders.edit', 'orders.change', 'orders.delete'] },
    { title: 'Filters', perms: ['orders.product', 'sales.product'] },
  ] }),
  group({ id: 'leads', title: 'Leads', hint: 'Customers who asked about a product online, and following up with them.', icon: 'user', pages: [], sections: [
    { title: '', perms: ['leads', 'leads.edit', 'leads.checkout', 'leads.delete'] },
  ] }),
  group({ id: 'followups', title: 'Store follow-up', hint: 'Quotations from the shop saved in the Builder, and calling those customers to learn why they did not buy.', icon: 'phone', pages: [], sections: [
    { title: 'In the Builder', perms: ['followups.save'] },
    { title: 'Store follow-up page', perms: ['followups', 'followups.edit', 'followups.delete'] },
  ] }),
  group({ id: 'tickets', title: 'Maintenance', hint: 'Maintenance and warranty tickets.', icon: 'wrench', pages: [], sections: [
    { title: '', perms: ['tickets', 'tickets.edit'] },
  ] }),
  group({ id: 'hr', title: 'HR', hint: 'Clocking in, shifts, days off, penalties, KPIs and bonuses.', icon: 'clock', pages: [], sections: [
    { title: 'For every employee', perms: ['hr.clock', 'hr.mykpi'] },
    { title: 'Attendance', perms: ['hr', 'hr.fix', 'hr.staff', 'hr.device'] },
    { title: 'Days off and penalties', perms: ['hr.leave', 'hr.pen', 'hr.rules', 'hr.auto', 'hr.mypen'] },
    { title: 'Pay and reports', perms: ['hr.kpis', 'hr.bonus', 'hr.report'] },
  ] }),
  group({ id: 'hub', title: 'Hub', hint: 'The team, and tasks members send each other.', icon: 'hub', pages: [], sections: [
    { title: '', perms: ['hub', 'hub.chat', 'hub.task', 'hub.all', 'hub.progress', 'hub.edit', 'hub.delete', 'hub.admin'] },
  ] }),
  group({ id: 'people', title: 'People and system', hint: 'Who is in the system, what everyone did, and how the system is doing.', icon: 'users', pages: [], sections: [
    { title: '', perms: ['people', 'activity.view', 'activity.where', 'health.view', 'notify'] },
    { title: 'Every page', perms: ['filters.multi'] },
  ] }),
]
/**
 * The kinds of posts a set of pages may read. Every post carries a `zone` the engine keeps up to date
 * (offer, design, fix, approved, posted). The database rules hold the same table. Null means everything.
 */
export function zonesFor(pages: Page[]): string[] | null {
  if (POST_PAGES.every((p) => pages.includes(p))) return null
  const has = (...list: Page[]) => list.some((p) => pages.includes(p))
  return [has('offers') && 'offer', has('review', 'database') && 'design', has('review', 'fix', 'database') && 'fix', has('calendar', 'database') && 'approved', has('calendar', 'posted', 'database') && 'posted'].filter((z): z is string => Boolean(z))
}
/** `pages` is what the role sees in the menu. A page also needs its permission, so this can only hide. */
export type RoleDef = { id: string; name: string; perms: Perm[]; pages: Page[] }
/** The two roles every system starts with. The owner can change what they may do. */
export const BUILT_IN: RoleDef[] = [
  { id: 'admin', name: 'Admin', perms: [...PERMS], pages: [...PAGES] },
  { id: 'member', name: 'Member', perms: PERMS.filter((p) => p !== 'people' && p !== 'cost' && p !== 'offers.cost' && p !== 'activity.view' && p !== 'activity.where' && p !== 'quotes.all' && p !== 'quotes.discount' && p !== 'quotes.edit' && p !== 'quotes.asks' && p !== 'tickets.edit' && p !== 'social.delete' && p !== 'orders' && p !== 'orders.edit' && p !== 'orders.change' && p !== 'orders.delete' && p !== 'orders.product' && p !== 'sales.product' && p !== 'hr.clock' && p !== 'hr.fix' && p !== 'hr' && p !== 'health.view' && p !== 'offers.manage' && p !== 'prices.categories' && p !== 'prices.order' && p !== 'prices.builds' && p !== 'prices.bulk' && p !== 'hr.device' && p !== 'hr.staff' && p !== 'hr.leave' && p !== 'hr.rules' && p !== 'hr.auto' && p !== 'hr.report' && p !== 'hr.kpis' && p !== 'hr.mykpi' && p !== 'hr.bonus' && p !== 'hr.pen' && p !== 'leads' && p !== 'leads.edit' && p !== 'leads.delete' && p !== 'leads.checkout' && p !== 'hub.admin' && p !== 'hub.all' && p !== 'hub.edit' && p !== 'hub.progress' && p !== 'hub.delete' && p !== 'designs.redonote' && p !== 'designs.hand' && p !== 'designs.gift' && p !== 'designs.editor' && p !== 'designs.photos' && p !== 'followups' && p !== 'followups.edit' && p !== 'followups.delete' && p !== 'prices.webpage.photos' && p !== 'prices.webpage.seo' && p !== 'prices.webpage.text'), pages: [...PAGES] },
]
export type Member = { uid: string; email: string; name: string; role: Role; joinedAt: number }
export type JoinRequest = { uid: string; email: string; name: string; createdAt: number }
/** Where a signed-in person stands. 'legacy' means the database still runs the old access list. */
export type Access = 'checking' | 'legacy' | 'in' | 'outside' | 'waiting'
/** Where the person stands, and with which role once inside. */
export type Standing = { access: Access; role: Role; roleName: string; perms: Perm[]; pages: Page[] }

/** A request nobody answered for this long no longer counts. */
export const REQUEST_DAYS = 7

const denied = (e: unknown) => (e as { code?: string }).code === 'permission-denied'
const millis = (v: unknown) => (typeof v === 'number' ? v : (v as { toMillis?: () => number } | null)?.toMillis?.() ?? 0)

/** A new system code: easy to copy and paste, far too long to guess. */
export function newCode(): string {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  const letters = [...bytes].map((b) => abc[b % abc.length]).join('')
  return `STATIC-${letters.match(/.{4}/g)!.join('-')}`
}

const out = (access: Access): Standing => ({ access, role: '', roleName: '', perms: [], pages: [] })
/** Permissions that came after roles were first saved. A role saved before one existed (no `v`, or a lower one) keeps seeing it, so nothing disappears. */
const ROLE_VERSION = 42
// HR is off unless the owner ticks it for a role (they test it with some people first), so 'hr.clock' is not given to older roles.
// Quick view of builds and bundles only shows what the role already sees, so roles saved before it get it too.
// Everyone already in gets the bell (notifications), the Hub (their own tasks), messages, the New arrival / Back in stock tags
// and hearing about their own penalties and warnings. Saving a Builder quote for follow-up is plain shop work, so everyone gets it too,
// and so are the Brand and Price filters in Prices, asking for a better price from the Builder, adding VAT to a quote, and choosing several options in filters.
const ADDED_IN: [number, Perm][] = [[2, 'prices.web'], [4, 'prices.quick'], [9, 'notify'], [10, 'hub'], [11, 'hub.chat'], [13, 'prices.tags'], [15, 'hr.mypen'], [19, 'followups.save'], [20, 'prices.filters'], [28, 'quotes.ask'], [30, 'filters.multi'], [41, 'quotes.vat']]
// Sending bundles (and later PC builds) to Designer goes to roles saved before it that approve designs or send products to Designer.
const ADDED_IF: [number, Perm, Perm[]][] = [[5, 'prices.bundles.send', ['designs.approve', 'prices.designer']], [6, 'prices.builds.send', ['designs.approve', 'prices.designer']],
  // Choosing the photos of PC build parts goes to roles saved before it that could already change a poster's photos.
  [7, 'builds.photos', ['offers.create', 'designs.approve', 'fix', 'offers.manage']],
  // Seeing posters being built in Designer goes to roles saved before it that make, send or approve posters.
  [8, 'designs.building', ['offers.create', 'offers.approve', 'designs.approve', 'fix', 'offers.manage', 'prices.designer', 'prices.bundles.send', 'prices.builds.send']],
  // Choosing who gets a sent-back design goes to roles saved before it that could send back. The database rules hold the same.
  [9, 'designs.sendto', ['offers.approve']],
  // Sending tasks from the Hub goes to roles saved before it that manage people or could already send designs to a member.
  [10, 'hub.task', ['people', 'designs.sendto']],
  // Sending ticked products to a member goes to roles saved before it that edit prices or send products to Designer.
  [12, 'prices.sendto', ['prices.edit', 'prices.designer']],
  // Managing who is in the Hub goes to roles saved before it that manage people. The database rules hold the same.
  [14, 'hub.admin', ['people']],
  // Changing products in Fix goes to roles saved before it that could already change an approved post's products.
  [16, 'fix.items', ['offers.approve', 'designs.approve', 'offers.manage']],
  // Seeing everyone's tasks in the Hub goes to roles saved before it that manage people. The database rules hold the same.
  [17, 'hub.all', ['people']],
  // Changing, moving along and deleting anyone's tasks goes to roles saved before it that manage people. The rules hold the same.
  [18, 'hub.edit', ['people']], [18, 'hub.progress', ['people']], [18, 'hub.delete', ['people']],
  // Looking at the activity log by place goes to roles saved before it that could already open the log.
  [21, 'activity.where', ['activity.view']],
  // Reviewing website links goes to roles saved before it that edit prices (they could confirm and change links before).
  [22, 'prices.weblink', ['prices.edit']],
  // Changing the order of categories goes to roles saved before it that manage categories. The database rules hold the same.
  [23, 'prices.order', ['prices.categories']],
  // Marking products Coming soon goes to roles saved before it that edit prices (they could already set the stock).
  [24, 'prices.soon', ['prices.edit']],
  // The Offers app in Shop goes to roles saved before it that could already see, make, approve or manage offers.
  // The database rules hold the same.
  [25, 'offers.page', ['offers.view', 'offers.create', 'offers.approve', 'offers.manage']],
  // Seeing cost in offers goes to roles saved before it that could already see cost in Prices and the Builder.
  [26, 'offers.cost', ['cost']],
  // Choosing the design when approving goes to roles saved before it that approve offers. The database rules hold the same.
  [27, 'offers.style', ['offers.approve']],
  // Finishing current offers goes to roles saved before it that approve or manage offers. The database rules hold the same.
  [31, 'offers.finish', ['offers.approve', 'offers.manage']],
  // The Post state filter goes to roles saved before it that could already open Offers.
  [40, 'offers.state', ['offers.page', 'offers.view', 'offers.create', 'offers.approve', 'offers.manage']],
  // Editing names on posters goes to roles saved before it that could already change a post. The database rules hold the same.
  [35, 'posters.names', ['offers.create', 'designs.approve', 'fix', 'offers.manage']],
  // Naming builds and bundles on the website goes to roles saved before it that schedule posts. The database rules hold the same.
  [32, 'schedule.webname', ['schedule']],
  // Choosing website categories goes to roles saved before it that schedule posts. The database rules hold the same.
  [34, 'web.cats', ['schedule']],
  // The WhatsApp button goes to roles saved before it that schedule posts. The database rules hold the same.
  [39, 'schedule.whatsapp', ['schedule']],
  // The history of one product goes to roles saved before it that could already see it in the product window.
  [36, 'prices.history', ['prices.edit', 'cost']],
  // Ribbons and gift boxes in Edit by hand go to roles saved before them that edit designs by hand. The database rules hold the same.
  [37, 'designs.gift', ['designs.hand']],
  // Depth and moved texts in Edit by hand go to roles saved before them that edit designs by hand. The database rules hold the same.
  [38, 'designs.editor', ['designs.hand']],
  // Another photo of a product in Edit by hand goes to roles saved before it that edit designs by hand. The database rules hold the same.
  [42, 'designs.photos', ['designs.hand']],
  // Unfinished website checkouts go to roles saved before them that could already open Leads. The database rules hold the same.
  [33, 'leads.checkout', ['leads', 'leads.edit', 'leads.delete']],
  // Getting better price requests from the Builder goes to roles saved before it that could already give an extra discount.
  // The database rules hold the same.
  [28, 'quotes.asks', ['quotes.discount']],
  // The Product filters in Orders and Sales go to roles saved before them that could already open Orders.
  [29, 'orders.product', ['orders', 'orders.edit', 'orders.change', 'orders.delete']], [29, 'sales.product', ['orders', 'orders.edit', 'orders.change', 'orders.delete']]]
export const asRole = (id: string, data: { name?: string; perms?: string[]; pages?: string[]; v?: number } | undefined): RoleDef | null => {
  if (!data) return null
  const v = typeof data.v === 'number' ? data.v : 1
  const given = (p: Perm) => Boolean(data.perms?.includes(p)) || ADDED_IN.some(([n, q]) => q === p && v < n)
    || ADDED_IF.some(([n, q, any]) => q === p && v < n && any.some((x) => Boolean(data.perms?.includes(x))))
  // A role saved before pages existed sees every page.
  return { id, name: data.name ?? id, perms: PERMS.filter(given), pages: PAGES.filter((p) => !Array.isArray(data.pages) || data.pages.includes(p)) }
}

/** What a role may do. A built-in role the owner never saved works as it always did. */
async function standing(db: Firestore, role: Role): Promise<Standing> {
  if (role === 'owner') return { access: 'in', role, roleName: 'Owner', perms: [...PERMS], pages: [...PAGES] }
  const fallback = BUILT_IN.find((r) => r.id === role) ?? { id: role, name: role, perms: [], pages: [...PAGES] }
  const snap = await getDoc(doc(db, 'roles', role)).catch(() => null)
  const def = (snap?.exists() ? asRole(role, snap.data()) : null) ?? fallback
  return { access: 'in', role, roleName: def.name, perms: def.perms, pages: def.pages }
}

const profile = (user: User, role: Role) => ({ email: user.email ?? '', name: myNameFor(user), role, joinedAt: Date.now() })

/**
 * Finds out where the person stands, and lets the people of the first list in: the owner is its
 * first email, the others become members. Everyone else has to ask with the code.
 */
export async function findAccess(db: Firestore, user: User): Promise<Standing> {
  const mine = doc(db, 'members', user.uid)
  try {
    const snap = await getDocFromServer(mine)
    if (snap.exists()) return standing(db, snap.data().role as Role)
  } catch (e) {
    // Old rules know nothing about members: carry on as before.
    if (denied(e)) return out('legacy')
    // Offline: trust what this device last saw.
    const cached = await getDoc(mine).catch(() => null)
    return cached?.exists() ? standing(db, cached.data().role as Role) : out('checking')
  }
  for (const role of ['owner', 'member'] as const) {
    try {
      await setDoc(mine, profile(user, role))
      if (role === 'owner') await setDoc(doc(db, 'secret', 'code'), { code: newCode(), changedAt: Date.now() }).catch(() => {})
      return standing(db, role)
    } catch (e) {
      if (!denied(e)) throw e
    }
  }
  const asked = await getDocFromServer(doc(db, 'requests', user.uid)).catch(() => null)
  return out(asked?.exists() && Date.now() - millis(asked.data().createdAt) < REQUEST_DAYS * 86400000 ? 'waiting' : 'outside')
}

/** Asks to join with the system code. Returns false when the code is not the right one. */
export async function askToJoin(db: Firestore, user: User, code: string): Promise<boolean> {
  try {
    await setDoc(doc(db, 'requests', user.uid), { email: user.email ?? '', name: myNameFor(user), code: code.trim().toUpperCase(), createdAt: serverTimestamp() })
    return true
  } catch (e) {
    if (denied(e)) return false
    throw e
  }
}

export const cancelRequest = (db: Firestore, uid: string) => deleteDoc(doc(db, 'requests', uid))

/** Tells a waiting person the moment they are let in. */
export const watchMembership = (db: Firestore, uid: string, onRole: (role: Role) => void) =>
  onSnapshot(doc(db, 'members', uid), (snap) => snap.exists() && onRole(snap.data().role as Role), () => {})

export type Team = { code: string; members: Member[]; requests: JoinRequest[]; roles: RoleDef[] }

/** Everything the Members section shows. Read once when it opens, not listened to. */
export async function loadTeam(db: Firestore): Promise<Team> {
  const [code, members, requests, saved] = await Promise.all([getDoc(doc(db, 'secret', 'code')), getDocs(collection(db, 'members')), getDocs(collection(db, 'requests')), getDocs(collection(db, 'roles')).catch(() => null)])
  const roles = (saved?.docs ?? []).map((d) => asRole(d.id, d.data())!).filter(Boolean)
  for (const r of [...BUILT_IN].reverse()) if (!roles.some((x) => x.id === r.id)) roles.unshift(r)
  const rank = (role: Role) => (role === 'owner' ? -1 : roles.findIndex((r) => r.id === role))
  const order = { get: rank }
  return {
    roles,
    code: (code.data()?.code as string | undefined) ?? '',
    members: members.docs.map((d) => ({ ...(d.data() as Omit<Member, 'uid'>), uid: d.id })).sort((a, b) => order.get(a.role) - order.get(b.role) || a.email.localeCompare(b.email)),
    requests: requests.docs
      .map((d) => ({ uid: d.id, email: d.data().email as string, name: d.data().name as string, createdAt: millis(d.data().createdAt) }))
      .filter((r) => Date.now() - r.createdAt < REQUEST_DAYS * 86400000)
      .sort((a, b) => a.createdAt - b.createdAt),
  }
}

export async function accept(db: Firestore, r: JoinRequest) {
  const run = (rotate: boolean) => {
    const batch = writeBatch(db)
    batch.set(doc(db, 'members', r.uid), { email: r.email, name: r.name, role: 'member', joinedAt: Date.now() })
    batch.delete(doc(db, 'requests', r.uid))
    // The code is used up: the next person needs the new one. The database insists on this.
    if (rotate) batch.set(doc(db, 'secret', 'code'), { code: newCode(), changedAt: Date.now(), lastJoin: r.uid }, { merge: true })
    return batch.commit()
  }
  // A database still on the earlier rules knows nothing about changing the code here.
  await run(true).catch((e) => (denied(e) ? run(false) : Promise.reject(e)))
  track('people', 'join.accepted', { what: personLabel(r), ref: r.uid })
}

/** How a person is named in the activity log. */
const personLabel = (p: { name?: string; email?: string }) => [p.name, p.email].filter(Boolean).join(' · ')

export async function decline(db: Firestore, r: JoinRequest) {
  await deleteDoc(doc(db, 'requests', r.uid))
  track('people', 'join.declined', { what: personLabel(r), ref: r.uid })
}

/** Removes a person, and takes them off the first list so they cannot walk back in. */
export async function removeMember(db: Firestore, m: Member) {
  const list = doc(db, 'config', 'access')
  const emails = ((await getDoc(list).catch(() => null))?.data()?.emails as string[] | undefined) ?? []
  if (emails.includes(m.email) && emails[0] !== m.email) await updateDoc(list, { emails: emails.filter((e) => e !== m.email) })
  await deleteDoc(doc(db, 'members', m.uid))
  // Their picture goes too, so the Hub and Send to stop listing them.
  await deleteDoc(doc(db, 'profiles', m.uid)).catch(() => {})
  dropProfile(m.uid)
  track('people', 'member.removed', { what: personLabel(m), ref: m.uid })
}

/** Gives a person a role. The database accepts only a role that exists. */
export async function setRole(db: Firestore, m: Member, role: Role, names: { from: string; to: string }) {
  await updateDoc(doc(db, 'members', m.uid), { role })
  track('people', 'member.role', { what: personLabel(m), note: `${names.from} → ${names.to}`, ref: m.uid })
}

export async function saveRole(db: Firestore, r: RoleDef) {
  const old = r.perms.filter((p) => !ADDED_IN.some(([, q]) => q === p))
  await setDoc(doc(db, 'roles', r.id), { name: r.name.trim(), perms: r.perms, pages: r.pages, v: ROLE_VERSION })
    // Rules published before 'See website prices' existed refuse it and `v`: save as before (the role then keeps seeing website prices).
    .catch((e) => (denied(e) ? setDoc(doc(db, 'roles', r.id), { name: r.name.trim(), perms: old, pages: r.pages }) : Promise.reject(e)))
    // Rules published before pages existed refuse the field. A role that hides nothing can still be saved without it.
    .catch((e) => (denied(e) && r.pages.length === PAGES.length ? setDoc(doc(db, 'roles', r.id), { name: r.name.trim(), perms: old }) : Promise.reject(e)))
  track('people', 'role.saved', { what: r.name.trim(), note: `${r.perms.length} permissions: ${r.perms.join(', ') || '-'} · pages: ${r.pages.join(', ') || '-'}`, ref: r.id })
}
export async function deleteRole(db: Firestore, r: { id: string; name: string }) {
  await deleteDoc(doc(db, 'roles', r.id))
  track('people', 'role.deleted', { what: r.name, ref: r.id })
}
/** An id for a new role: short, and never one of the reserved names. */
export const newRoleId = () => `r${Date.now().toString(36)}`

/** A new code. Requests made with the old one can no longer be accepted. */
export async function resetCode(db: Firestore): Promise<string> {
  const code = newCode()
  await setDoc(doc(db, 'secret', 'code'), { code, changedAt: Date.now(), resetAt: serverTimestamp() })
  // The code itself is never written into the log.
  track('people', 'code.reset')
  return code
}
