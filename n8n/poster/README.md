# Poster builder (n8n "Static OS - Build Posters", fxLNBzuRpZjweUgr)

`multi-item-layout.js` is the code of the "Multi Item Layout" Code node: it places 2-4 products on one poster.
Posts with versions of one product (`post.variants`, up to 4 items) show the shared name once, a smaller line with
the versions, and for 4 items a grid / staggered stack. The Posts store gives each row read-only columns
`Title`, `Options` and `Variants` (see `n8n/direct/lib.js`, `variantsOf`).

## Designs for waiting offers (2026-11-28)

`Build Prompt Per Item` makes a poster for an offer that is still waiting for approval, not only for an approved one;
only a sent-back offer (`Offer approval` = Rejected) is skipped. `queuesOf` in `n8n/direct/lib.js` (engine
"Plan app changes" and Posts store "Apply") puts waiting offers in the `poster` queue the same way, so a new offer gets
its design at once and the person approving it sees the design on the offer card. After approval it goes to Review.
