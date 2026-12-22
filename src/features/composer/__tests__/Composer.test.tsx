/**
 * The composer against the real web stores: autocomplete insertion and wire serialization on
 * send, typing announcements, the reply strip, edit mode (readable mentions in, wire syntax
 * out; ended by a deletion, not by a jump), a failed send coming back with its reason,
 * slowmode, the closed states (official account, no encryption engine), and a pick recovered
 * after Android restarted the app going to the room it was for.
 */
import '@/ui/__tests__/setup';
import '@/data/testing/webMocks';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { TextInput } from 'react-native';
import { setSpellcheck } from '@web/stores/settings';
import { setRooms } from '@web/stores/rooms';
import { setMessages } from '@web/stores/messages';
import { startSlowmode, clearSlowmode } from '@web/stores/slowmode';
import { ME, group, message, pm, resetStores, user } from '@/data/testing/fixtures';
import { Composer } from '../Composer';
import { FOCUS_REQUEST_TTL_MS, composerFor, forgetComposer, requestComposerFocus, startEdit, startReply } from '../state';
import { discardAttachmentQueue } from '../attachmentQueues';

jest.mock('react-native-keyboard-controller', () => require('react-native-keyboard-controller/jest'));

jest.mock('expo-audio', () => ({
  useAudioPlayer: () => ({ playing: false, play: () => undefined, pause: () => undefined, seekTo: async () => undefined }),
  useAudioPlayerStatus: () => ({ playing: false, currentTime: 0, duration: 0, didJustFinish: false }),
}));

jest.mock('expo-image', () => {
  const React = require('react');
  const RN = require('react-native');
  return { Image: (p: { testID?: string }) => React.createElement(RN.View, { testID: p.testID }) };
});

jest.mock('@web/api/rooms', () => ({ ...jest.requireActual<object>('@web/api/rooms'), sendTyping: (...a: unknown[]) => mockSendTyping(...a) }));

jest.mock('@web/stores/externalLink', () => ({ requestOpenExternalLink: () => undefined }));

/** The expression panel's latest props while it is open (the panel itself is pickers.test.tsx's,
 * its placement panel.test.tsx's). */
type MockPanelProps = {
  onPickGif: (gif: { id: string; url: string }) => void;
  onPickEmoji: (pick: { unicode?: string; custom?: { id: string; name: string; url: string } }) => void;
  onBackspace: () => void;
  gifAllowed: boolean;
};
let mockPanel: MockPanelProps | null = null;
jest.mock('../panel/ExpressionPanel', () => ({
  ExpressionPanel: (p: MockPanelProps) => {
    mockPanel = p;
    return null;
  },
}));

jest.mock('expo-router', () => ({ useIsFocused: () => true }));

jest.mock('@/shell/SwipeShell', () => ({
  HorizontalGestureOwner: ({ children }: { children: unknown }) => children,
  useShellGesture: () => ({ pan: null, progress: null }),
}));

jest.mock('@/platform/crypto/host', () => {
  let state = 'ready';
  const listeners = new Set<Function>();
  return {
    cryptoHost: {
      get state() {
        return state;
      },
      onStateChange(l: Function) {
        listeners.add(l);
        return () => listeners.delete(l);
      },
      mockSet(next: string) {
        state = next;
        listeners.forEach((l) => l(next));
      },
    },
  };
});

type MockItem = { localId: string; file: { uri: string; name: string; type: string; size: number }; previewUrl?: string };
const mockRecover = jest.fn(async (): Promise<unknown> => null);

jest.mock('@/platform/media', () => {
  const { createSignal } = require('solid-js');
  let n = 0;
  function createAttachmentDraft() {
    const [items, setItems] = createSignal([] as MockItem[]);
    const [error, setError] = createSignal('');
    return {
      items,
      error,
      setError,
      addFiles: async (files: MockItem['file'][]) => {
        setItems((prev: MockItem[]) => [...prev, ...[...files].map((f) => ({ localId: `l${++n}`, file: f, previewUrl: f.uri }))]);
      },
      remove: (id: string) => setItems((prev: MockItem[]) => prev.filter((x) => x.localId !== id)),
      take: () => {
        const list = items();
        setItems([]);
        return list;
      },
      restore: (list: MockItem[]) => setItems((prev: MockItem[]) => [...list, ...prev]),
      clear: () => setItems([]),
    };
  }
  class VoiceRecorderError extends Error {
    reason: string;
    constructor(reason: string) {
      super(reason);
      this.reason = reason;
    }
  }
  return {
    createAttachmentDraft,
    asWebPendingAttachments: (l: unknown) => l,
    isVoiceRecordingSupported: () => true,
    recoverPendingPick: () => mockRecover(),
    startVoiceRecording: async () => {
      throw new VoiceRecorderError('denied');
    },
    VOICE_MESSAGE_MAX_MS: 300000,
    VoiceRecorderError,
    playExclusive: async () => undefined,
    useExclusivePlayback: () => undefined,
    pickFromLibrary: async () => ({ status: 'cancelled' }),
    takePhoto: async () => ({ status: 'cancelled' }),
    recordVideo: async () => ({ status: 'cancelled' }),
    pickDocuments: async () => ({ status: 'cancelled' }),
  };
});

const sendMessage = jest.fn(async (..._args: unknown[]) => ({ id: 'sent' }) as unknown);
const editMessage = jest.fn(async (..._args: unknown[]) => ({ id: 'edited' }) as unknown);
const mockSendTyping = jest.fn(async (..._a: unknown[]) => undefined);
const sendTyping = mockSendTyping;

beforeEach(() => {
  jest.useFakeTimers();
  resetStores();
  Object.assign(jest.requireMock<object>('@web/stores/messages'), { sendMessage, editMessage, jumpToMessage: jest.fn(async () => undefined) });
  sendMessage.mockClear();
  editMessage.mockClear();
  sendTyping.mockClear();
  mockRecover.mockReset().mockResolvedValue(null);
  setRooms({
    rooms: [
      pm('r', user('1', { username: 'alice', display_name: 'Alice' })),
      pm('o', user('9', { username: 'strafe', display_name: 'Strafe', system: true })),
    ],
  });
  setMessages('byRoom', 'r', [message('r', '5', ME, { plaintext: 'hey <@1>' }), message('r', '6', '1', { plaintext: 'hello there' })]);
});

afterEach(() => {
  for (const id of ['r', 'o', 'alice']) {
    forgetComposer(id);
    discardAttachmentQueue(id);
  }
  clearSlowmode('r');
  setSpellcheck(true);
  jest.clearAllTimers();
  jest.useRealTimers();
});

const input = () => screen.getByTestId('composer-input');
/** The TextInput mock's focus(), shared by every instance. */
const focusSpy = (TextInput.prototype as unknown as { focus: jest.Mock }).focus;

async function type(text: string) {
  await fireEvent(input(), 'focus');
  await fireEvent.changeText(input(), text);
  await fireEvent(input(), 'selectionChange', { nativeEvent: { selection: { start: text.length, end: text.length } } });
}

describe('Composer', () => {
  test('autocomplete inserts @username, and send serializes it to the wire', async () => {
    await render(<Composer roomId="r" spaceId={null} />);
    expect(input().props.placeholder).toBe('');
    expect(screen.getByTestId('composer-placeholder').props.numberOfLines).toBe(1);
    expect(input().props.accessibilityLabel).toBe('Message @Alice');
    await type('hi @al');
    await fireEvent.press(screen.getByTestId('completion-user:1'));
    expect(input().props.value).toBe('hi @alice ');
    expect(sendTyping).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('composer-send'));
    expect(sendMessage).toHaveBeenCalledWith('r', 'hi <@1>', undefined, [], false);
    expect(input().props.value).toBe('');
    expect(composerFor('r').draft).toBe('');
  });

  test('a reply shows its strip and goes out with the message', async () => {
    await render(<Composer roomId="r" spaceId={null} />);
    await act(async () => startReply('r', '6'));
    expect(screen.getByTestId('composer-reply-strip')).toBeTruthy();
    expect(screen.getByText('hello there')).toBeTruthy();
    await type('sure');
    await fireEvent.press(screen.getByTestId('composer-send'));
    expect(sendMessage).toHaveBeenCalledWith('r', 'sure', '6', [], false);
    expect(screen.queryByTestId('composer-reply-strip')).toBeNull();
  });

  test('a reply in a group notifies its author unless switched off', async () => {
    setRooms({ rooms: [group('r', [user('1', { username: 'alice', display_name: 'Alice' })])] });
    await render(<Composer roomId="r" spaceId={null} />);
    await act(async () => startReply('r', '6'));
    await type('one');
    await fireEvent.press(screen.getByTestId('composer-send'));
    expect(sendMessage).toHaveBeenLastCalledWith('r', 'one', '6', [], true);

    await act(async () => startReply('r', '6'));
    await fireEvent.press(screen.getByTestId('composer-reply-mention'));
    await type('two');
    await fireEvent.press(screen.getByTestId('composer-send'));
    expect(sendMessage).toHaveBeenLastCalledWith('r', 'two', '6', [], false);
  });

  test('edit mode shows mentions as @names, saves wire syntax, and gives the draft back', async () => {
    await render(<Composer roomId="r" spaceId={null} />);
    await type('my draft');
    await act(async () => startEdit('r', '5'));
    expect(screen.getByTestId('composer-edit-strip')).toBeTruthy();
    expect(input().props.value).toBe('hey @alice');
    await fireEvent.changeText(input(), 'hey @alice!');
    await fireEvent.press(screen.getByTestId('composer-send'));
    expect(editMessage).toHaveBeenCalledWith('r', '5', 'hey <@1>!');
    expect(sendMessage).not.toHaveBeenCalled();
    expect(screen.queryByTestId('composer-edit-strip')).toBeNull();
    expect(input().props.value).toBe('my draft');
  });

  test('saving an emptied edit cancels instead of deleting', async () => {
    await render(<Composer roomId="r" spaceId={null} />);
    await act(async () => startEdit('r', '5'));
    await fireEvent.changeText(input(), '   ');
    await fireEvent.press(screen.getByTestId('composer-send'));
    expect(editMessage).not.toHaveBeenCalled();
    expect(composerFor('r').editing).toBeNull();
  });

  test('an edit survives the loaded window being replaced, and saves once the message is back', async () => {
    const messagesMock = jest.requireMock<{ jumpToMessage: jest.Mock }>('@web/stores/messages');
    await render(<Composer roomId="r" spaceId={null} />);
    await act(async () => startEdit('r', '5'));
    await fireEvent.changeText(input(), 'hey @alice, edited');
    // A jump to an older message (a reply's original, a pin) swaps the window for one around it.
    await act(async () => {
      setMessages('byRoom', 'r', [message('r', '1', '1'), message('r', '2', '1')]);
      setMessages('hasMoreNewer', 'r', true);
    });
    expect(composerFor('r').editing).toBe('5');
    expect(input().props.value).toBe('hey @alice, edited');
    // Saving brings the message back first (an encrypted edit carries its attachments over).
    messagesMock.jumpToMessage.mockImplementation(async () => {
      setMessages('byRoom', 'r', [message('r', '5', ME, { plaintext: 'hey <@1>' })]);
    });
    await fireEvent.press(screen.getByTestId('composer-send'));
    expect(messagesMock.jumpToMessage).toHaveBeenCalledWith('r', '5');
    expect(editMessage).toHaveBeenCalledWith('r', '5', 'hey <@1>, edited');
    expect(screen.queryByTestId('composer-edit-strip')).toBeNull();
  });

  test('a save that cannot bring the message back saves nothing', async () => {
    await render(<Composer roomId="r" spaceId={null} />);
    await act(async () => startEdit('r', '5'));
    await fireEvent.changeText(input(), 'changed');
    await act(async () => {
      setMessages('byRoom', 'r', [message('r', '1', '1')]);
      setMessages('hasMoreNewer', 'r', true);
    });
    await fireEvent.press(screen.getByTestId('composer-send'));
    expect(editMessage).not.toHaveBeenCalled();
    expect(composerFor('r').editing).toBe('5');
    expect(input().props.value).toBe('changed');
  });

  test('deleting the message being edited ends the edit', async () => {
    await render(<Composer roomId="r" spaceId={null} />);
    await type('my draft');
    await act(async () => startEdit('r', '5'));
    await fireEvent.changeText(input(), 'never mind');
    // Gone from between two loaded messages: deleted, not scrolled away.
    await act(async () => {
      setMessages('byRoom', 'r', [message('r', '4', '1'), message('r', '6', '1', { plaintext: 'hello there' })]);
    });
    expect(composerFor('r').editing).toBeNull();
    expect(input().props.value).toBe('my draft');
  });

  test('a pick recovered after Android restarted the app goes to the room it was picked for', async () => {
    const { attachmentQueueFor } = require('../attachmentQueues') as typeof import('../attachmentQueues');
    const photo = { uri: 'file:///cache/p.jpg', name: 'p.jpg', type: 'image/jpeg', size: 10 };
    mockRecover.mockResolvedValue({ roomId: 'alice', result: { status: 'picked', files: [photo] } });
    await render(<Composer roomId="r" spaceId={null} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(attachmentQueueFor('alice').items().map((i) => i.file.uri)).toEqual([photo.uri]);
    expect(attachmentQueueFor('r').items()).toEqual([]);
  });

  test('a failed send restores the text and reply and says why', async () => {
    jest.spyOn(console, 'warn').mockImplementationOnce(() => undefined);
    sendMessage.mockImplementationOnce(async () => {
      throw new Error('Too many requests');
    });
    await render(<Composer roomId="r" spaceId={null} />);
    await act(async () => startReply('r', '6'));
    await type('hello');
    await fireEvent.press(screen.getByTestId('composer-send'));
    expect(screen.getByTestId('composer-error')).toBeTruthy();
    expect(input().props.value).toBe('hello');
    expect(composerFor('r').replyTo).toBe('6');
    expect(screen.getByText('Retry')).toBeTruthy();
  });

  test('slowmode shows the countdown and holds the send', async () => {
    await render(<Composer roomId="r" spaceId={null} />);
    await act(async () => startSlowmode('r', 30));
    await type('wait for it');
    expect(screen.getByTestId('composer-slowmode')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('composer-send'));
    expect(sendMessage).not.toHaveBeenCalled();
  });

  test("the official account's PM is read-only", async () => {
    await render(<Composer roomId="o" spaceId={null} />);
    expect(screen.getByTestId('composer-locked')).toBeTruthy();
    expect(screen.getByText("You can't reply to official messages.")).toBeTruthy();
    expect(screen.queryByTestId('composer-input')).toBeNull();
  });

  test('a PM whose other account was deleted is read-only', async () => {
    setRooms({ rooms: [pm('gone', user('8', { username: '', display_name: '', avatar: '', deleted: true }))] });
    await render(<Composer roomId="gone" spaceId={null} />);
    expect(screen.getByTestId('composer-locked')).toBeTruthy();
    expect(screen.getByText("This account no longer exists. You can't send messages here.")).toBeTruthy();
    expect(screen.queryByTestId('composer-input')).toBeNull();
  });

  test('an encrypted room closes when the encryption engine has failed', async () => {
    const { cryptoHost } = jest.requireMock<{ cryptoHost: { mockSet(s: string): void } }>('@/platform/crypto/host');
    await render(<Composer roomId="r" spaceId={null} />);
    await act(async () => cryptoHost.mockSet('failed'));
    expect(screen.getByTestId('composer-locked')).toBeTruthy();
    expect(screen.queryByTestId('composer-input')).toBeNull();
    await act(async () => cryptoHost.mockSet('ready'));
    expect(screen.getByTestId('composer-input')).toBeTruthy();
  });

  test('the draft stays with its room', async () => {
    const view = await render(<Composer roomId="r" spaceId={null} />);
    await type('half written');
    await view.rerender(<Composer roomId="o" spaceId={null} />);
    await view.rerender(<Composer roomId="r" spaceId={null} />);
    expect(input().props.value).toBe('half written');
  });

  test('the microphone shows on an empty composer; a denied microphone explains itself', async () => {
    await render(<Composer roomId="r" spaceId={null} />);
    expect(screen.getByTestId('composer-mic')).toBeTruthy();
    await act(async () => {
      fireEvent(screen.getByTestId('composer-mic'), 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
      await Promise.resolve();
    });
    expect(screen.getByText('Microphone access is off. Turn it on in Settings to record voice messages.')).toBeTruthy();
  });

  test('the spellcheck setting drives the keyboard spellcheck and autocorrect', async () => {
    await render(<Composer roomId="r" spaceId={null} />);
    expect(input().props.spellCheck).toBe(true);
    expect(input().props.autoCorrect).toBe(true);
    await act(async () => setSpellcheck(false));
    expect(input().props.spellCheck).toBe(false);
    expect(input().props.autoCorrect).toBe(false);
  });

  test('opening a room never focuses the composer; a reply does', async () => {
    focusSpy.mockClear();
    await render(<Composer roomId="r" spaceId={null} />);
    expect(focusSpy).not.toHaveBeenCalled();
    await act(async () => startReply('r', '6'));
    expect(focusSpy).toHaveBeenCalledTimes(1);
  });

  test("a focus request made while the room is still opening is honoured once it mounts (a push's Reply)", async () => {
    focusSpy.mockClear();
    requestComposerFocus('r');
    const view = await render(<Composer roomId="r" spaceId={null} />);
    expect(focusSpy).toHaveBeenCalledTimes(1);
    // Not replayed when the room is opened again later.
    await view.rerender(<Composer roomId="o" spaceId={null} />);
    await view.rerender(<Composer roomId="r" spaceId={null} />);
    expect(focusSpy).toHaveBeenCalledTimes(1);
  });

  test('a stale focus request does not pop the keyboard on entering the room', async () => {
    focusSpy.mockClear();
    requestComposerFocus('r');
    jest.advanceTimersByTime(FOCUS_REQUEST_TTL_MS + 1);
    jest.setSystemTime(Date.now() + FOCUS_REQUEST_TTL_MS + 1);
    await render(<Composer roomId="r" spaceId={null} />);
    expect(focusSpy).not.toHaveBeenCalled();
  });

  test('a send the store refuses outright says so in words and keeps the text', async () => {
    jest.spyOn(console, 'warn').mockImplementationOnce(() => undefined);
    sendMessage.mockImplementationOnce(async () => null);
    await render(<Composer roomId="r" spaceId={null} />);
    await type('hello');
    await fireEvent.press(screen.getByTestId('composer-send'));
    expect(screen.getByText('Failed to send')).toBeTruthy();
    expect(screen.queryByText('not sent')).toBeNull();
    expect(input().props.value).toBe('hello');
  });

  test('a failed GIF shows why without a Retry that would send the draft instead', async () => {
    jest.spyOn(console, 'warn').mockImplementationOnce(() => undefined);
    sendMessage.mockImplementationOnce(async () => {
      throw new Error('Too many requests');
    });
    await render(<Composer roomId="r" spaceId={null} />);
    await type('unrelated draft');
    await fireEvent.press(screen.getByTestId('composer-emoji'));
    await act(async () => {
      mockPanel!.onPickGif({ id: 'g', url: 'https://media.example/x.gif' });
    });
    expect(sendMessage).toHaveBeenCalledWith('r', 'https://media.example/x.gif');
    expect(screen.getByTestId('composer-error')).toBeTruthy();
    expect(screen.queryByText('Retry')).toBeNull();
    expect(input().props.value).toBe('unrelated draft');
  });

  test('the emoji button swaps for a keyboard button; picks go in at the caret and the panel stays', async () => {
    await render(<Composer roomId="r" spaceId={null} />);
    await type('hi there');
    await fireEvent(input(), 'selectionChange', { nativeEvent: { selection: { start: 2, end: 2 } } });
    await fireEvent.press(screen.getByTestId('composer-emoji'));
    expect(screen.queryByTestId('composer-emoji')).toBeNull();
    expect(screen.getByRole('button', { name: 'mobile.composer.showKeyboard' })).toBeTruthy();
    expect(mockPanel?.gifAllowed).toBe(true);

    await act(async () => mockPanel!.onPickEmoji({ unicode: '👍🏽' }));
    expect(input().props.value).toBe('hi👍🏽 there');
    await act(async () => mockPanel!.onPickEmoji({ custom: { id: 'e1', name: 'blob', url: 'u' } }));
    expect(input().props.value).toBe('hi👍🏽:blob:  there');
    // Still open: the keyboard button is still there.
    expect(screen.getByTestId('composer-keyboard')).toBeTruthy();

    // Backspace takes the space, then (blob isn't a custom emoji here) one character.
    await act(async () => mockPanel!.onBackspace());
    expect(input().props.value).toBe('hi👍🏽:blob: there');
    await act(async () => mockPanel!.onBackspace());
    expect(input().props.value).toBe('hi👍🏽:blob there');
    await fireEvent(input(), 'selectionChange', { nativeEvent: { selection: { start: 6, end: 6 } } });
    await act(async () => mockPanel!.onBackspace());
    expect(input().props.value).toBe('hi:blob there');

    // The keyboard button asks for the keyboard; with none arriving the panel steps aside.
    await fireEvent.press(screen.getByTestId('composer-keyboard'));
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('composer-emoji')).toBeTruthy();
  });

  test('a GIF picked from the panel is sent and closes it', async () => {
    await render(<Composer roomId="r" spaceId={null} />);
    await fireEvent.press(screen.getByTestId('composer-emoji'));
    await act(async () => {
      mockPanel!.onPickGif({ id: 'g', url: 'https://media.example/y.gif' });
    });
    expect(sendMessage).toHaveBeenCalledWith('r', 'https://media.example/y.gif');
    expect(screen.getByTestId('composer-emoji')).toBeTruthy();
  });
});
