/** Where a post's story goes. */
export type StoryWhere = '' | 'fb' | 'ig' | 'fb+ig'

/** One product on a poster. A post holds 1 to 3 of them (the sheet's Item 1 to 3 columns), or up to 4 versions of one product. */
/** A part of a PC build on a poster: the Builder slot ('case', 'mb', 'gpu'...), the price list name and how many. */
export type PostBuildPart = { slot: string; name: string; qty: number }
/** Which part stands in the middle of a PC build poster. '' = the poster decides (the case, else the motherboard, else the graphics card). */
export type BuildHero = '' | 'case' | 'mb' | 'gpu'
export type PostBuild = { parts: PostBuildPart[]; hero: BuildHero }

/** `for`: the item's name in the price list (with its version). `name`: what the poster shows instead. */
export type PosterName = { for: string; name: string }

export type PostItem = {
  category: string
  name: string
  /** A photo link that overrides the automatic search (sheet: Manual photo N). */
  manualPhoto: string
  /** Ask the engine to try the next search result (sheet: Next photo N). */
  nextPhoto: boolean
  /** Set by the engine: this is the item whose photo could not be found. */
  photoMissing?: boolean
  /**
   * Versions of one product picked from the website photos: what tells this version apart ("Jungle Panda").
   * `name` stays the price list name, so the price check still finds it; the poster and caption show both.
   */
  label?: string
  /** The sheet column the item was in (1 to 4), set by the engine. The offer editor numbers them again in their order. */
  slot?: number
  /**
   * Where this product stands on a poster with more than one product: in front, in the middle or at the back.
   * Not set (or empty): the poster builder decides (the biggest product goes to the back).
   */
  layer?: ItemLayer
}

/** Where a product stands on a poster with more than one product. */
export type ItemLayer = '' | 'front' | 'middle' | 'back'

/**
 * A post the person writes and uploads in the app instead of a product poster: 'text' (Facebook only, Instagram does
 * not allow a post without a picture), 'image' (1 to 10 photos; more than one is an album on Facebook and a carousel
 * on Instagram) or 'video' (a video on Facebook and a Reel on Instagram).
 */
export type PostKind = 'text' | 'image' | 'video'
/** Where such a post goes. A text post always goes to Facebook only. */
export type PostPlaces = 'fb+ig' | 'fb' | 'ig'
/** One uploaded file of a post: its Google Drive id (in AI Designs / Uploads, shared by link), and its size in pixels. */
export type PostMedia = { id: string; type: 'image' | 'video'; w?: number; h?: number }

/** What the person decided about a finished poster (sheet: Feedback). */
export type Feedback = '' | 'Done' | 'Redo' | 'Redo next image' | 'ignore' | 'Cancel'

/** One row of the Posts sheet. Dates and times are Cairo local strings, as the engine writes them. */
export type Post = {
  id: string
  /** Set for a text, photo or video post made in the app (no product poster). Missing for a product poster. Never changes. */
  kind?: PostKind
  /** With kind 'image' or 'video': the uploaded photos (up to 10) or the video. */
  media?: PostMedia[]
  /** With kind: where it goes. Missing = Facebook and Instagram (a text post: Facebook only). */
  places?: PostPlaces
  /**
   * "Post together": this photo post was made from several approved designs (their ids, in order), so they go out as
   * one Facebook album and one Instagram carousel. Set when it is made; never changes.
   */
  albumOf?: string[]
  /**
   * This design was put into the "Post together" post with this id. While that post exists, this one is hidden from the
   * Planner and never posted on its own (its time is emptied). Deleting that post brings it back.
   */
  album?: string
  /** Position in the list, lowest first. */
  order: number
  items: PostItem[]
  /** The items are versions (colours, switches...) of one product: one name and one price on the poster, up to 4 items. */
  variants?: boolean
  /** With variants: the product name shown once on the poster and in the caption. */
  title?: string
  /**
   * A PC build sent from Prices (perm 'prices.builds.send'): its parts, so the poster shows every part around one
   * hero part (case, motherboard or graphics card) with the spec list in a text block. The only item is the build itself.
   */
  build?: PostBuild
  /**
   * PC build posters: a photo link chosen by hand for a part, by part kind ('case', 'mb'...). It wins over the photo the
   * poster builder finds itself. Empty or missing: the poster builder finds one.
   */
  partPhotos?: Partial<Record<string, string>>
  /**
   * App only: "Redo with instructions" on a sent-back design. The poster workflow gives the note to Claude, which turns it
   * into poster settings (`tweaks`), and builds the poster again with them.
   */
  redoAsk?: RedoAsk
  /** Engine only: the poster settings Claude made from the latest redo note, kept for every later rebuild. */
  tweaks?: PosterTweaks
  /**
   * "Edit design by hand" (designs.hand): products moved, resized and turned in the editor, kept for every later
   * rebuild of the poster (see src/data/hand.ts).
   */
  hand?: HandEdit | null
  /**
   * Names typed by hand for the poster (perm 'posters.names'), by the item's own name, so they follow the product when the
   * order changes and are forgotten when it is swapped. A product not listed gets its automatic name (data/posterNames.ts).
   */
  posterNames?: PosterName[]
  company: string
  priceBefore: string
  priceAfter: string
  style: string
  details: string
  /** Link to the finished poster (sheet: Image link). Empty while it is being built. */
  posterUrl: string
  /** '' while building, 'OK', or an error text such as 'MISSING' or 'AI ERROR'. */
  photoStatus: string
  feedback: Feedback
  /** 'YYYY-MM-DD' and 'HH:mm' the person asked for. Empty means the next free slot. */
  postDate: string
  postTime: string
  /** 'YYYY-MM-DD HH:mm' once the engine has scheduled it. */
  scheduledFor: string
  caption: string
  captionStyle: string
  /** '', 'Scheduled', 'Published', or an error text. */
  fbStatus: string
  igStatus: string
  fbPostId: string
  createdAt: number
  /** The decision on the offer itself, before any poster is made (sheet: Offer approval). Missing on posts from before offers existed. */
  offer?: '' | 'Approved' | 'Rejected'
  /** App only: why the offer was sent back, and who decided. */
  offerNote?: string
  offerBy?: string
  /**
   * App only: what kind of offer this is, chosen on the Offers page (perm 'offers.page'): one product, a hardware
   * bundle, an accessories bundle, a full PC build, a gift with any order above `giftMin` EGP, or something else.
   * Missing on offers from before (and on posts sent from Prices).
   */
  offerType?: OfferType
  /** App only: with offerType 'gift', the order total (EGP) above which the gift is given. */
  giftMin?: number
  /**
   * App only: an approved offer stays on the Offers page as a current offer until someone finishes it (perm
   * 'offers.finish'): when that was (ms) and who. 0 = put back. Missing: still running. A post
   * that is not out yet comes off the schedule with it and leaves the Planner (finishPatch and isOffPlanner in logic.ts).
   */
  offerEnded?: number
  offerEndedBy?: string
  /** App only: 'yes' when finishing the offer hid its website page, so putting it back shows the page again. */
  offerWeb?: 'yes' | ''
  /** App only: who made the post in the app. */
  createdBy?: string
  createdByName?: string
  /** True until the engine has written a post made in the app into the sheet. */
  appNew?: boolean
  /** 'yes' after someone confirmed "Post now": the engine publishes it on Facebook and Instagram at once (not scheduled),
   * then empties it and sets Post date / Post time to the minute it went out. */
  postNow?: string
  /**
   * Also post this as a story: '' (no story), 'fb', 'ig' or 'fb+ig'. The engine makes a 1080x1920 story picture from
   * the poster and publishes it on its own when the post goes out (plus `storyDelay` minutes). Neither Facebook nor
   * Instagram can hold a story on a schedule, so the engine posts it at that minute.
   */
  story?: StoryWhere
  /** Minutes after the post that the story goes out, as text ('' or '0' = the same minute). */
  storyDelay?: string
  /** Engine only: link to the story picture in Drive, made from the poster. Empty until it is made. */
  storyImage?: string
  /** Engine only: '', 'Waiting', 'Posted', or an error text, for each place the story goes. */
  storyFbStatus?: string
  storyIgStatus?: string
  /** The story as designed in the story editor (layers, as JSON text), so it can be opened and changed again. App only. */
  storyDesign?: string
  /** Engine only: link to the story video in Drive, when the designed story moves (GIFs, moving stickers). */
  storyVideo?: string
  /** Engine only: when the designed story picture was saved. */
  storyDesignedAt?: string
  /**
   * "Delete from Facebook and Instagram" on a published post: 'asked' after someone confirmed it, then the engine sets
   * 'working', and 'done' (gone from both) or 'failed' (see takeDownNote; it can be asked again).
   */
  takeDown?: '' | 'asked' | 'working' | 'done' | 'failed'
  /** When it was asked (ms) and who asked. */
  takeDownAt?: number
  takeDownBy?: string
  /** Engine only: what Facebook and Instagram answered, with the Cairo time. */
  takeDownNote?: string
  /**
   * "Also add to the website": the offer goes on static-eg.com as a product in its own category, with the poster as its
   * photo, Price before crossed out and Price after as the price. It goes live when the post goes out.
   * The app writes 'asked' (on, or something changed) or 'remove' (off); the engine then writes where it stands:
   * 'working', 'waiting' (no approved poster or no date and time yet), 'scheduled' (made, goes live at webAt),
   * 'live', 'failed' (see webNote), 'removed' (hidden on the website again), 'soldout' (a finished offer: still public, out of stock). '' or missing: off.
   */
  webAdd?: WebAdd
  /** The name a person gave a PC build or bundle for the website (permission 'schedule.webname'). '' or missing: the usual name (webNameOf). App only. */
  webName?: string
  /** The website categories a person chose, the first one is the main one (permission 'web.cats'). [] or missing: automatic. App only. */
  webCats?: number[]
  /** Engine only: the website product, its page, what happened last (with the Cairo time), and when it goes live (Cairo 'YYYY-MM-DD HH:mm'). */
  webProductId?: number
  webLink?: string
  webNote?: string
  webAt?: string
  /**
   * "WhatsApp button" ('schedule.whatsapp'): 'yes' = on Facebook a bar with a WhatsApp button shows under the picture. Such a post
   * cannot be on Facebook's schedule: it waits in the app and is posted at its time. Instagram has no such button.
   * App only; what Facebook did with it is in ex.waSent ('yes', or 'refused': it went out as a normal post).
   */
  waButton?: 'yes' | ''
  /**
   * "Website link in the first comment": a link (normally the product's page on static-eg.com) that is posted as the
   * first comment on the Facebook post once it is published, and on Instagram too when commentIg is on (the link
   * is plain text there, Instagram does not make links in comments clickable). App only.
   */
  firstComment?: string
  commentIg?: boolean
  /** Text the comment shows before and after the link (each optional). The comment is: before, the link, after, one per line. */
  commentBefore?: string
  commentAfter?: string
  /**
   * Where the first comment stands. The app writes 'asked' (new or changed link, or Try again) or 'remove' (link
   * taken away after the comment went out); the engine then writes 'waiting' (the post is not out yet), 'done',
   * 'failed' (see commentNote) or '' (removed).
   */
  commentState?: CommentState
  /** When the engine should look at this post again (ms). The app writes 0 (look now); the engine removes it when nothing is left to do. */
  commentDue?: number
  /** Engine only: the Facebook and Instagram comment ids, and what happened last (with the Cairo time). */
  commentId?: string
  commentIgId?: string
  commentNote?: string
  /**
   * Posts made from designs posted together (an album): a first comment of its own on each photo of the Facebook album
   * ('comment.photos'), by the photo's Drive id (media[].id). Facebook only: an Instagram carousel takes comments on the
   * whole post, not on one photo. Uses commentState and commentDue with the post's own first comment. App only.
   */
  photoComments?: PhotoComment[]
  /** Engine only: each photo's Facebook comment id and the text it was sent with, by the photo's Drive id. */
  photoCommentIds?: Record<string, string>
  photoCommentSent?: Record<string, string>
  /** App only: the error text the person chose to ignore. The problem is hidden while the text stays the same. */
  ignoredProblem?: string
  /** App only: a missing Price before the person chose to ignore, for these products (category|name per item). Empty: shown again. */
  priceIgnored?: string
  /** App only: when the person last asked for a redo, so a retry that fails again can be told apart from one still running. */
  retriedAt?: number
  /** Engine only: competitor prices for this offer. */
  market?: Market
  /** App only: when someone pressed Check again. */
  marketAsk?: number
  /** App only: when someone asked for the website photos of the items. The engine removes it when it has answered. */
  photoAsk?: number
  /** Engine only: every photo the website has for each item, for the photo picker. */
  photoChoices?: PhotoChoices
}

export type CommentState = '' | 'asked' | 'waiting' | 'done' | 'failed' | 'remove'
/** The first comment on one photo of an album: the photo (its Drive id), the link and the text before and after it. */
export type PhotoComment = { media: string; link: string; before: string; after: string }
export type WebAdd = '' | 'asked' | 'working' | 'waiting' | 'scheduled' | 'live' | 'failed' | 'remove' | 'removed' | 'soldout'

/** One photo of a product on the website: the full photo and a small one for the picker. */
export type WebPhoto = { src: string; thumb: string; /** The website option this photo belongs to ("Jungle Panda"), when it is an option's own photo. */ label?: string }

/** Someone's request for the website photos of one product, to pick versions from in New offer (photoAsks/{uid}). */
export type VersionPhotos = { name: string; asked: number; answered: number; choice: PhotoChoiceItem | null }

/** What the engine found on the website for one item: the product it matched and all its photos. Empty when there is none. */
export type PhotoChoiceItem = {
  name: string
  product: string
  page: string
  photos: WebPhoto[]
  /** When the website has no product that is this exact item: the closest products, so a photo can still be chosen by eye. */
  near?: { product: string; page: string; photos: WebPhoto[] }[]
  error?: string
}

/** The website photos of a post's items, in the same order as its items. `asked` is the photoAsk it answers. */
export type PhotoChoices = { checkedAt: number; asked: number; items: PhotoChoiceItem[] }

/** One competitor listing the engine found for an item. */
/** The kinds of offer the Offers page knows (see OFFER_TYPES in data/offers.ts). */
export type OfferType = 'single' | 'hardware' | 'accessories' | 'build' | 'gift' | 'other'

export type MarketHit = { shop: string; price: number; inStock: boolean | null; title: string; url: string; note?: string }

/** What the engine found for one item of an offer: the cheapest same product, other shops, and look-alikes that are never counted. */
export type MarketItem = { name: string; best: MarketHit | null; others: MarketHit[]; similar: MarketHit[] }

/** Competitor prices for an offer, written by the engine only. `key` is the items and price it was checked for. */
export type Market = { checkedAt: number; key: string; items: MarketItem[]; shops: string[]; error?: string }

export type Product = { category: string; name: string; price: string; company: string }

export type CaptionTemplate = { name: string; text: string }
/** A saved text for the first comment: what goes before and after the website link (catalog/commentTemplates). */
export type CommentTemplate = { name: string; before: string; after: string }

/** Written by the engine so the app can show that it is alive. */
export type Health = { lastSync: number; note: string }

/** Facebook numbers for one published post (any can be missing: Meta did not give it, or the token may not read it). */
export type FbResults = { reach?: number; views?: number; reactions?: number; comments?: number; shares?: number; clicks?: number }
/** Instagram numbers for one published post. */
export type IgResults = { reach?: number; views?: number; likes?: number; comments?: number; saved?: number; shares?: number; interactions?: number }
/** One post's numbers. `at` = when the engine last got them (ms). */
export type PostResults = { fb?: FbResults; ig?: IgResults; igLink?: string; at?: number }
/**
 * Written twice a day by the engine (workflow "Static OS - Post results") to status/results.
 * `need` lists what the Meta token may not read yet: 'fbIns' (Facebook reach), 'fbEng' (Facebook reactions,
 * comments, shares), 'igIns' (Instagram reach, saves, shares).
 */
export type Results = { at: number; need: string[]; posts: Record<string, PostResults> }

export type Data = {
  loaded: boolean
  posts: Post[]
  products: Product[]
  styles: string[]
  templates: CaptionTemplate[]
  /** Saved texts for the first comment (before and after the link). */
  commentTemplates?: CommentTemplate[]
  health: Health | null
  /** Facebook and Instagram numbers of the published posts. Null until the engine has written them. */
  results: Results | null
}

export type NewPost = Pick<Post, 'items' | 'variants' | 'title' | 'company' | 'priceBefore' | 'priceAfter' | 'style' | 'details' | 'captionStyle' | 'postDate' | 'postTime' | 'story' | 'kind' | 'media' | 'places'> & Partial<Pick<Post, 'caption' | 'albumOf' | 'build' | 'offerType' | 'giftMin'>>
/** What a "Post together" album carries from the start: its approval, its time (or Post now) and its first comments. */
export type TogetherExtra = Pick<Post, 'feedback' | 'postDate' | 'postTime'> & Partial<Pick<Post, 'postNow' | 'firstComment' | 'commentIg' | 'commentBefore' | 'commentAfter' | 'commentState' | 'commentDue' | 'photoComments'>>

export const emptyData: Data = { loaded: false, posts: [], products: [], styles: [], templates: [], health: null, results: null }

/** One field that changed in a log entry, as short text. */
export type LogChange = { f: string; from: string; to: string }

/**
 * One line of a post's history (Firestore `log/{id}`). Written by the app in the same step as the
 * change, or by the engine for what happened in the sheet and the workflows. Entries are never changed.
 * `by` is the person's id, or 'sheet' (someone typed in the Posts sheet) or 'system' (a workflow).
 */
export type LogEntry = { id: string; postId: string; at: number; by: string; byName: string; act: string; note?: string; changes?: LogChange[]; title?: string }

/** A redo note: what is wrong with the design, in the person's own words. */
/** One product moved by hand: page pixels to the side (x) and down (y), size (s, 1 = as made) and turn in degrees (r). */
export interface HandPart { x: number; y: number; s: number; r: number }
/**
 * A hand edit: the changed products by their place on the poster ('1'..'8'), the ones shown as a gift (perm designs.gift), how many products the poster had (the
 * edit is left out when that changes), their depth (`order`: places from the back to the front), the name and price moved or sized
 * (`texts`), typed lines of a name block without product names (`lines`: PC builds and versions), the AI check's fixes of a PC build the editor showed (kept so the poster stays
 * the same), and who saved it when.
 */
export type HandGift = 'ribbon' | 'box'
export type HandText = 'name' | 'price'
export interface HandEdit { parts: Record<string, HandPart>; gifts?: Record<string, HandGift>; order?: number[]; texts?: Partial<Record<HandText, HandPart>>; lines?: PosterName[]; n: number; fix: string; at: number; by: string; byName: string }
export interface RedoAsk { note: string; at: number; by: string; byName: string }
/** What the poster workflow understood from a redo note (`summary`), what it could not do (`cannot`), and when. */
export interface PosterTweaks { askAt?: number | string; note?: string; by?: string; at?: number | string; summary?: string; cannot?: string; parts?: Record<string, unknown> }
