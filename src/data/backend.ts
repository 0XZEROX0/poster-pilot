import type { EngineJob } from './nudge'
import type { CaptionTemplate, CommentTemplate, Data, LogEntry, NewPost, Post, VersionPhotos } from './types'

/** Where the app's data lives. The screens only use this, so the store behind it can change. */
export interface Backend {
  /** Calls back with the whole data set now and after every change. Returns the function that stops it. */
  subscribe(onData: (data: Data) => void, onError: (message: string) => void): () => void
  /** Resolves to the new post's id. */
  addPost(post: NewPost): Promise<string>
  updatePost(id: string, patch: Partial<Post>): Promise<void>
  removePost(id: string): Promise<void>
  saveTemplates(templates: CaptionTemplate[]): Promise<void>
  /** First comment templates (catalog/commentTemplates). */
  saveCommentTemplates(items: CommentTemplate[]): Promise<void>
  /** The history of one post, now and after every new entry, while the caller listens. */
  watchLog(postId: string, onLog: (entries: LogEntry[]) => void, onError: (message: string) => void): () => void
  /** The last entry of every post that is gone (deleted in the app or removed from the sheet). */
  deletedLog(): Promise<LogEntry[]>
  /** Asks the engine (n8n) to start these workflows now. Missing where there is no engine (demo). Resolves to false when it could not ask. */
  runNow?(jobs: EngineJob[]): Promise<boolean>
  /**
   * Asks the engine for every photo the website has of one product (with the option each photo belongs to), to pick
   * versions from in New offer. Calls back now and when the answer comes. Returns the function that stops listening.
   */
  versionPhotos?(name: string, onData: (v: VersionPhotos | null) => void, onError: (message: string) => void): () => void
}
