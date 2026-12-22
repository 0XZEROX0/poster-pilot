# Captions

`lines.js` is the rule for posts with more than one product: every product on its own line, 🔵 and 🟠 in turn, and all the
parts of a PC build (from `Build parts`). It is pasted into three Code nodes of the scheduler (`Oa5WOuoSdrNquHHe`):

- **Build Missing Captions**: `build-missing-captions.js`
- **Find Changed Posts**: `../attime/find-changed-posts.js`
- **Plan Queue**: `../attime/plan-queue.js`

The app has the same rule in `captionLines` and `buildCaption` (`src/data/logic.ts`). Change them together, or the engine
rewrites the app's captions. A post already on Facebook's schedule keeps its old ` + ` caption until something else changes.
