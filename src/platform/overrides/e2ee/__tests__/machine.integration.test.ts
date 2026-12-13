/**
 * @jest-environment node
 */
/**
 * The mobile machine.ts against the real engine in the crypto host: provisioning, the
 * store/device-id coupling, the web's mismatch recovery (which parses the engine's error
 * text - so this proves it crosses the bridge verbatim), and reopening after the host's
 * WebView dies.
 */
import 'fake-indexeddb/auto';
import { cryptoHost } from '../../../crypto/host';
import { CryptoHostCrashedError, CryptoHostRestartedError } from '../../../crypto/errors';
import { bootEngine, locateEngine, type Channel } from '../../../crypto/__tests__/harness';

jest.mock('../../../storage', () => {
  const memory = () => {
    const m = new Map<string, unknown>();
    return { set: (k: string, v: unknown) => m.set(k, v), getBoolean: (k: string) => m.get(k), remove: (k: string) => m.delete(k) };
  };
  return { appStorage: memory(), webStorage: memory() };
});

const mockSecure = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
  getItemAsync: async (k: string) => {
    if (!/^[A-Za-z0-9._-]+$/.test(k)) throw new Error(`invalid SecureStore key ${k}`);
    return mockSecure.get(k) ?? null;
  },
  setItemAsync: async (k: string, v: string) => {
    if (!/^[A-Za-z0-9._-]+$/.test(k)) throw new Error(`invalid SecureStore key ${k}`);
    mockSecure.set(k, v);
  },
  deleteItemAsync: async (k: string) => {
    mockSecure.delete(k);
  },
}));

/** failCreate: how many of the next device requests fail the way a dropped connection does. */
const mockDevices = { next: 3001, registered: new Set<string>(), revoked: [] as string[], created: 0, failCreate: 0 };
jest.mock('@web/api/devices', () => ({
  createDevice: async () => {
    if (mockDevices.failCreate > 0) {
      mockDevices.failCreate--;
      throw new TypeError('Network request failed');
    }
    const id = String(mockDevices.next++);
    mockDevices.created++;
    mockDevices.registered.add(id);
    return { device_id: id };
  },
  listOwnDevices: async () => [...mockDevices.registered].map((device_id) => ({ device_id, has_keys: true })),
  revokeDevice: async (id: string) => {
    mockDevices.revoked.push(id);
    mockDevices.registered.delete(id);
  },
}));

jest.mock('@web/stores/instance', () => ({
  // An instance that has answered GET / (and does not federate), unless a test says otherwise.
  instance: { loaded: true, federationEnabled: false, domain: '' },
  loadInstanceInfo: async () => undefined,
}));
const mockedInstance = (jest.requireMock('@web/stores/instance') as { instance: { loaded: boolean } }).instance;

const mockRetry = jest.fn(async () => undefined);
jest.mock('@web/stores/messages', () => ({ retryPendingDecrypts: mockRetry }));

// The app has localStorage (MMKV) installed by the shims; give the module the same.
const mockLocal = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => mockLocal.get(k) ?? null,
    setItem: (k: string, v: string) => void mockLocal.set(k, String(v)),
    removeItem: (k: string) => void mockLocal.delete(k),
    key: (i: number) => [...mockLocal.keys()][i] ?? null,
    get length() {
      return mockLocal.size;
    },
  },
});
// Object.keys(localStorage) in forgetLocalDeviceIdentities reads own keys; not exercised here.

// eslint-disable-next-line import/first
import { E2eeStoreUnusableError, forgetLocalDeviceIdentities, getCurrentDeviceId, getMachine, importRoomKeys, resetLocalE2eeStore } from '../machine';
// eslint-disable-next-line import/first
import { keyBackupActivity } from '../backupActivity';
// eslint-disable-next-line import/first
import { registerUserIdentity } from '@web/stores/federationIds';

jest.setTimeout(60_000);

const USER = '300';
const pkg = locateEngine();
let channel: Channel;

/** The WebView died and a new one came up: what CryptoHost.tsx does on a termination. */
async function restartHost(): Promise<void> {
  expect(cryptoHost.crashed('test')).toBe(true);
  channel.startPage(pkg);
  await cryptoHost.whenReady();
}

beforeAll(async () => {
  channel = await bootEngine(pkg);
});

afterAll(() => cryptoHost.resetForTests());

// First, while nothing is open yet: the device identity is named after the instance's answer,
// so an instance that has not answered (a signed-out failure leaves the defaults in place) gets
// no device at all, and the refusal is not cached - the next open, once it has, goes ahead.
test('no device is provisioned or opened before the instance has answered', async () => {
  mockedInstance.loaded = false;
  try {
    await expect(getMachine(USER)).rejects.toMatchObject({ name: 'InstanceInfoUnavailableError' });
    await expect(resetLocalE2eeStore(USER)).rejects.toMatchObject({ name: 'InstanceInfoUnavailableError' });
    expect(mockDevices.created).toBe(0);
    expect(mockLocal.get(`strafe_e2ee_device_id:${USER}`)).toBeUndefined();
  } finally {
    mockedInstance.loaded = true;
  }
});

test('provisions a device, opens its store and records both halves of the coupling', async () => {
  const machine = await getMachine(USER);
  expect(getCurrentDeviceId()).toBe('3001');
  expect(machine.deviceId.toString()).toBe('3001');
  expect(await getMachine(USER)).toBe(machine);
  expect(mockLocal.get(`strafe_e2ee_device_id:${USER}`)).toBe('3001');
  expect(mockLocal.get(`strafe_e2ee_store_device:${USER}`)).toBe('3001');
  expect([...mockSecure.keys()]).toEqual([`strafe_e2ee_passphrase_${USER}`]);
  const store = await cryptoHost.call('store.inspect', { storeName: `strafe-e2ee-${USER}` });
  expect(store).toMatchObject({ exists: true, marker: { deviceId: '3001' } });
});

test('a host crash fails calls in flight, kills old handles, and the store reopens as the same device', async () => {
  const before = await getMachine(USER);
  const identity = before.identityKeys.ed25519.toBase64();
  channel.hold();
  const inFlight = before.outgoingRequests();
  expect(cryptoHost.crashed('content process terminated')).toBe(true);
  await expect(inFlight).rejects.toBeInstanceOf(CryptoHostCrashedError);
  await expect(before.outgoingRequests()).rejects.toBeInstanceOf(CryptoHostRestartedError);
  channel.release();
  channel.startPage(pkg);
  const after = await getMachine(USER);
  expect(after).not.toBe(before);
  expect(after.identityKeys.ed25519.toBase64()).toBe(identity);
  expect(getCurrentDeviceId()).toBe('3001');
  await new Promise((r) => setTimeout(r, 10));
  expect(mockRetry).toHaveBeenCalled();
  expect(mockDevices.created).toBe(1);
});

test('device id lost, store kept: the store marker brings the device back without an orphan', async () => {
  mockLocal.delete(`strafe_e2ee_device_id:${USER}`);
  await restartHost();
  const machine = await getMachine(USER);
  expect(machine.deviceId.toString()).toBe('3001');
  expect(mockDevices.created).toBe(1);
  expect(mockLocal.get(`strafe_e2ee_device_id:${USER}`)).toBe('3001');
});

test('device id points elsewhere: the engine mismatch error crosses verbatim and the stored device is kept', async () => {
  mockLocal.set(`strafe_e2ee_device_id:${USER}`, '3999');
  await restartHost();
  const machine = await getMachine(USER);
  expect(machine.deviceId.toString()).toBe('3001');
  expect(getCurrentDeviceId()).toBe('3001');
  expect(mockDevices.revoked).toContain('3999');
  expect(mockLocal.get(`strafe_e2ee_device_id:${USER}`)).toBe('3001');
});

test('the WebView storage vanished under an established device: reset path, never a new account under the old id', async () => {
  await cryptoHost.call('store.delete', { storeName: `strafe-e2ee-${USER}` });
  await restartHost();
  const err = await getMachine(USER).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(E2eeStoreUnusableError);
  expect((err as E2eeStoreUnusableError).detail).toMatch(/^E2eeStoreMissingError: .*3001/);

  await resetLocalE2eeStore(USER);
  expect(mockDevices.revoked).toContain('3001');
  const fresh = await getMachine(USER);
  expect(fresh.deviceId.toString()).toBe('3002');
  expect(mockLocal.get(`strafe_e2ee_store_device:${USER}`)).toBe('3002');
});

test('a store whose passphrase is gone is unusable, not silently replaced', async () => {
  mockSecure.clear();
  // A fresh app start (the crash-loop guard has counted this file's restarts).
  cryptoHost.resetForTests();
  channel = await bootEngine(pkg);
  const err = await getMachine(USER).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(E2eeStoreUnusableError);
  expect((err as E2eeStoreUnusableError).detail).toMatch(/passphrase/);
  // It sticks, unlike a failure that can pass: every caller gets the same error, not a new
  // open, until the person resets the store.
  await expect(getMachine(USER)).rejects.toBe(err);
});

test('an open overtaken by a host crash hands its caller the reopen, not the crash', async () => {
  // The device bootstrap is the first caller of a session and runs once: a WebView that died
  // while the store was opening used to fail it, and the backup flow never ran.
  const OTHER = '301';
  channel.hold();
  const opening = getMachine(OTHER);
  await new Promise((r) => setTimeout(r, 20));
  expect(cryptoHost.crashed('renderer killed by the system')).toBe(true);
  channel.release();
  channel.startPage(pkg);
  const machine = await opening;
  expect(machine.userId.toString()).toBe(`@${OTHER}:strafe.internal`);
  expect(await getMachine(OTHER)).toBe(machine);
});

test('a device request that did not go through is retried by the next call, not cached for the session', async () => {
  // The first open after sign-in, on a flaky connection.
  const FRESH = '302';
  const created = mockDevices.created;
  mockDevices.failCreate = 1;
  await expect(getMachine(FRESH)).rejects.toThrow('Network request failed');
  expect(mockLocal.get(`strafe_e2ee_device_id:${FRESH}`)).toBeUndefined();

  const machine = await getMachine(FRESH);
  expect(machine.userId.toString()).toBe(`@${FRESH}:strafe.internal`);
  expect(mockDevices.created).toBe(created + 1);
  expect(mockLocal.get(`strafe_e2ee_device_id:${FRESH}`)).toBe(machine.deviceId.toString());
  expect(await getMachine(FRESH)).toBe(machine);
});

test('renamed identity: a failed device request leaves the old store for the retry, which starts the fresh device', async () => {
  const RENAMED = '303';
  const oldId = (await getMachine(RENAMED)).deviceId.toString();
  // The same identity scope, now named @303:renamed.example: the store's account no longer matches.
  registerUserIdentity({ id: RENAMED, origin_id: RENAMED, home_domain: 'renamed.example' });
  await getMachine('302'); // switching users closes 303's machine, so the next call reopens it
  mockDevices.failCreate = 1;
  await expect(getMachine(RENAMED)).rejects.toThrow('Network request failed');
  expect(mockLocal.get(`strafe_e2ee_device_id:${RENAMED}`)).toBe(oldId);
  expect(mockDevices.revoked).not.toContain(oldId);
  expect(await cryptoHost.call('store.inspect', { storeName: `strafe-e2ee-${RENAMED}` })).toMatchObject({ exists: true, marker: { deviceId: oldId } });

  const machine = await getMachine(RENAMED);
  const newId = machine.deviceId.toString();
  expect(machine.userId.toString()).toBe(`@${RENAMED}:renamed.example`);
  expect(newId).not.toBe(oldId);
  expect(mockDevices.revoked).toContain(oldId);
  expect(mockLocal.get(`strafe_e2ee_device_id:${RENAMED}`)).toBe(newId);
  expect(mockLocal.get(`strafe_e2ee_store_device:${RENAMED}`)).toBe(newId);
});

test('a store discarded on purpose no longer counts as established when the open is retried', async () => {
  // Device id lost, store kept, but the store's device was revoked meanwhile: the store goes,
  // and then the device request fails. The retry must provision, not report the store missing.
  const LOST = '304';
  const oldId = (await getMachine(LOST)).deviceId.toString();
  mockLocal.delete(`strafe_e2ee_device_id:${LOST}`);
  mockDevices.registered.delete(oldId);
  await getMachine('302');
  mockDevices.failCreate = 1;
  await expect(getMachine(LOST)).rejects.toThrow('Network request failed');

  const machine = await getMachine(LOST);
  expect(machine.deviceId.toString()).not.toBe(oldId);
  expect(mockLocal.get(`strafe_e2ee_store_device:${LOST}`)).toBe(machine.deviceId.toString());
});

test('a legacy key import reports its start and end for the PIN sheet', async () => {
  const machine = await getMachine('301');
  const settled = keyBackupActivity.settled;
  const failing = importRoomKeys(machine, 'not a key export');
  expect(keyBackupActivity.running).toBe('legacyImport');
  await expect(failing).rejects.toBeTruthy();
  expect(keyBackupActivity).toMatchObject({ running: null, settled: settled + 1, lastOutcome: 'failed' });
  expect(await importRoomKeys(machine, '[]')).toBe(0);
  expect(keyBackupActivity).toMatchObject({ running: null, settled: settled + 2, lastOutcome: 'succeeded' });
});

test('forgetting device identities finds the ids in a storage whose keys are not own properties', async () => {
  // The app's localStorage (MMKV) enumerates through key(i) only, like this test's.
  expect(Object.keys(localStorage)).not.toContain('strafe_e2ee_device_id:301');
  expect(mockLocal.get('strafe_e2ee_device_id:301')).toBeDefined();
  mockLocal.set('unrelated', 'kept');
  await forgetLocalDeviceIdentities('301');
  expect([...mockLocal.keys()].filter((k) => k.startsWith('strafe_e2ee_'))).toEqual([]);
  expect(mockLocal.get('unrelated')).toBe('kept');
});
