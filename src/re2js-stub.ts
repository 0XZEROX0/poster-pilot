// Firebase brings a 260 KB regular-expression engine (re2js) that only its "pipelines" query functions
// (like, regexContains, regexMatch) use. Static OS never uses pipelines, so the engine is swapped for this
// stand-in to keep it out of the first download. Firebase already catches the error, should it ever be reached.
export const RE2JS = {
  compile(): never {
    throw new Error('Regular-expression pipeline queries are not used in Static OS.')
  },
}
