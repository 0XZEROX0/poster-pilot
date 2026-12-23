# Unfinished website checkouts -> Leads (n8n "Static OS - Checkout leads")

The website plugin "Static Checkout Steps" saves everyone who fills in page 1 of the checkout on static-eg.com and
presses Next; those who have not ordered 15 minutes later are on its page WooCommerce > Checkout follow-up. This
workflow brings them into Leads in Static OS by itself.

## How it works
- `snippet.php` is a Code Snippet on static-eg.com ("Static OS - read Checkout follow-up"). It adds one address,
  `GET /wp-json/static-os/v1/checkout-followup`, that only a login that manages the shop can read, and only reads.
  It answers the open rows, the ids of the rows that ordered, and a hash of both; when the caller already has that
  hash it answers `{ same: true }`.
- Every 5 minutes the workflow asks with the last hash. Nothing changed: the run ends there, no Firestore read.
- `plan.js` compares the rows with the data table "Static OS - checkout leads" (one row per website row, and `_hash`),
  `decide.js` makes the writes, `remember.js` saves what was handled (a refused write is done again next run).
- `checkoutLeads/C<website row id>`: a lead (`src/data/leads.ts`) plus `email, address, cart, total, delivery, orderId`.
  A collection of its own, so the database rules can hold the permission `leads.checkout`.

## What it does
- New unfinished checkout: a new lead, status New.
- The same customer (phone, else email) comes back and leaves again: a line in the log of the open lead and the newest
  basket. A lead marked Did not buy opens again. After a lead that was bought, a new one starts.
- The customer orders on the website after all: the lead is marked Bought, with the order number.
- A lead deleted in the app stays deleted. Nothing is written back to the website.

n8n workflow id: `jPvfiK8kCN1eULZv`.

`node n8n/checkout/build.cjs <data table id>` prints the Workflow SDK code. Tests: `tests/checkout-n8n.test.ts`.
