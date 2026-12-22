/**
 * A forum's settings as the edit form holds them (the web's ForumSettingsEditor): what makes a
 * tag list valid, and the document a save sends. Existing tags keep their ids, so posts keep
 * their tags; a new tag goes out with id "0" and the server gives it one.
 */
import { MAX_FORUM_TAG_NAME, type ForumEmoji, type ForumSettings, type ForumTag } from '@web/api/spaces';

const NEW_TAG = 'new-';

export function newForumTag(seq: number): ForumTag {
  return { id: `${NEW_TAG}${seq}`, name: '' };
}

export interface ForumDraft {
  tags: ForumTag[];
  requireTag: boolean;
  reaction: ForumEmoji | undefined;
  sort: number;
  layout: number;
}

export function forumDraft(f: ForumSettings): ForumDraft {
  return {
    tags: f.tags.map((tag) => ({ ...tag })),
    requireTag: f.require_tag === true,
    reaction: f.default_reaction,
    sort: f.sort_order,
    layout: f.layout,
  };
}

/** The settings to save, or null when a tag has no name, a long one, or another tag's name. */
export function forumSettingsOf(d: ForumDraft): ForumSettings | null {
  const names = new Set<string>();
  const tags: ForumTag[] = [];
  for (const tag of d.tags) {
    const name = tag.name.trim();
    if (!name || name.length > MAX_FORUM_TAG_NAME || names.has(name)) return null;
    names.add(name);
    tags.push({ ...tag, name, id: tag.id.startsWith(NEW_TAG) ? '0' : tag.id });
  }
  return {
    tags,
    require_tag: d.requireTag,
    ...(d.reaction ? { default_reaction: d.reaction } : {}),
    sort_order: d.sort,
    layout: d.layout,
  };
}
