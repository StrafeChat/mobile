/**
 * What the composer of each conversation is doing: replying to a message, editing one, and
 * its unsent text. Shared between the message list (which starts a reply or an edit from a
 * message's actions) and the composer (which shows the reply strip / edit mode and sends).
 *
 * Kept per room (a thread is its own room id), unlike the web client, which reuses one
 * composer across rooms and loses a draft when you switch: on a phone people hop between
 * conversations constantly, so a half-written message and its reply target stay with their
 * conversation until sent or cancelled. In memory only - drafts are not written to disk
 * (an encrypted conversation's draft would otherwise sit there in the clear).
 *
 * Editing happens in the composer itself (Discord mobile), not inline in the list: the edit
 * text lives in `editText`, beside the unsent `draft`, so editing a message never throws
 * away what you were typing - cancel or save and the draft is back.
 *
 * Read with useSolid(() => composerFor(roomId)); change through the functions below.
 */
import { createStore, produce } from 'solid-js/store';
import { settings } from '@web/stores/settings';

export interface ComposerRoomState {
  /** The message being replied to. */
  replyTo: string | null;
  /**
   * Notify the replied-to author (Discord's reply mention switch): starts as the "Mention people
   * when you reply" setting. The composer offers and sends it only where it does something
   * (useReplyTarget's `canMention`).
   */
  replyMention: boolean;
  /** The message being edited; the composer shows its text and saves instead of sending. */
  editing: string | null;
  /** The edit buffer while `editing` is set (null until the composer seeds it). */
  editText: string | null;
  /** Unsent text. */
  draft: string;
  /** Why the last send failed ('' = none); the composer offers a retry beside it. */
  sendError: string;
  /** Bumped to ask the composer to focus its input (a reply or an edit was started); the
   * composer acts on it through takeFocusRequest. */
  focusRequest: number;
}

const EMPTY: ComposerRoomState = {
  replyTo: null,
  replyMention: true,
  editing: null,
  editText: null,
  draft: '',
  sendError: '',
  focusRequest: 0,
};

const [state, setState] = createStore<Record<string, ComposerRoomState>>({});

/**
 * A focus request is acted on by the composer that is mounted when it is made, or - when the
 * room is still opening (a push notification's "Reply" opens the room and asks for the
 * keyboard) - by the composer that mounts within this window. An older request is never
 * replayed: coming back to a room later must not pop the keyboard.
 */
export const FOCUS_REQUEST_TTL_MS = 5000;
/** When each room's latest focus request was made, and which one its composer took. */
const focusRequestedAt = new Map<string, number>();
const focusTaken = new Map<string, number>();

function bumpFocus(roomId: string, s: ComposerRoomState): void {
  s.focusRequest += 1;
  focusRequestedAt.set(roomId, Date.now());
}

/**
 * For the composer of `roomId` (on mount and whenever `focusRequest` changes): whether there is
 * a focus request it has not acted on yet, made recently enough to honour. Marks it taken.
 */
export function takeFocusRequest(roomId: string, now: number = Date.now()): boolean {
  const n = state[roomId]?.focusRequest ?? 0;
  if (n === 0 || focusTaken.get(roomId) === n) return false;
  focusTaken.set(roomId, n);
  return now - (focusRequestedAt.get(roomId) ?? 0) < FOCUS_REQUEST_TTL_MS;
}

/** The composer state of a room (a fresh empty one when it has none). */
export function composerFor(roomId: string): ComposerRoomState {
  return state[roomId] ?? EMPTY;
}

function update(roomId: string, fn: (s: ComposerRoomState) => void): void {
  setState(
    produce((all) => {
      const cur = all[roomId] ?? { ...EMPTY };
      fn(cur);
      all[roomId] = cur;
    }),
  );
}

/** Reply to `messageId` (ends an edit in progress; the draft stays). */
export function startReply(roomId: string, messageId: string, mention = settings.replyMention): void {
  update(roomId, (s) => {
    s.replyTo = messageId;
    s.replyMention = mention;
    s.editing = null;
    s.editText = null;
    bumpFocus(roomId, s);
  });
}

export function cancelReply(roomId: string): void {
  update(roomId, (s) => {
    s.replyTo = null;
    s.replyMention = true;
  });
}

export function setReplyMention(roomId: string, mention: boolean): void {
  update(roomId, (s) => {
    s.replyMention = mention;
  });
}

/** Edit `messageId` in the composer (ends a reply in progress; the draft is kept aside). */
export function startEdit(roomId: string, messageId: string): void {
  update(roomId, (s) => {
    if (s.editing !== messageId) s.editText = null;
    s.editing = messageId;
    s.replyTo = null;
    bumpFocus(roomId, s);
  });
}

/** Leave edit mode without saving; the draft comes back. */
export function cancelEdit(roomId: string): void {
  update(roomId, (s) => {
    s.editing = null;
    s.editText = null;
  });
}

/** The edit was saved: leave edit mode, keep the draft. */
export function finishEdit(roomId: string): void {
  cancelEdit(roomId);
}

export function setEditText(roomId: string, text: string): void {
  update(roomId, (s) => {
    s.editText = text;
  });
}

export function setDraft(roomId: string, text: string): void {
  update(roomId, (s) => {
    s.draft = text;
  });
}

export function setSendError(roomId: string, message: string): void {
  update(roomId, (s) => {
    s.sendError = message;
  });
}

/** Ask the composer of `roomId` to focus its input (opens the keyboard). */
export function requestComposerFocus(roomId: string): void {
  update(roomId, (s) => {
    bumpFocus(roomId, s);
  });
}

/** After a send: the draft and the reply target go; the mention preference resets. */
export function clearAfterSend(roomId: string): void {
  update(roomId, (s) => {
    s.draft = '';
    s.replyTo = null;
    s.replyMention = true;
    s.editing = null;
    s.editText = null;
    s.sendError = '';
  });
}

/**
 * A send failed: put the text and the reply target back (unless something new was typed in
 * the meantime, which is kept rather than overwritten) and say why.
 */
export function restoreAfterFailedSend(roomId: string, failed: { text: string; replyTo: string | null; replyMention: boolean }, message: string): void {
  update(roomId, (s) => {
    if (s.draft.trim() === '') s.draft = failed.text;
    if (s.replyTo === null && s.editing === null) {
      s.replyTo = failed.replyTo;
      s.replyMention = failed.replyMention;
    }
    s.sendError = message;
  });
}

/** Sign-out / account switch reloads the app, but a room that went away clears its state. */
export function forgetComposer(roomId: string): void {
  focusRequestedAt.delete(roomId);
  focusTaken.delete(roomId);
  setState(
    produce((all) => {
      delete all[roomId];
    }),
  );
}
