const { describe, expect, it } = require('@jest/globals');
const {
  applyDistribution,
  distributionOf,
  setDistributionProperty,
  setFcmService,
  removeGoogleHooks,
  applyStubsProject,
  STUBBED_MODULES,
  GOOGLE_GROUPS,
} = require('../withStrafePushAndroid');

// The end of the app/build.gradle that `expo prebuild` generates (SDK 57).
const GENERATED = `
android {
    defaultConfig {
        applicationId 'chat.strafe.mobile'
    }
}

dependencies {
    implementation("com.facebook.react:react-android")
}
`;

const manifest = () => ({ manifest: { $: {}, application: [{ $: { 'android:name': '.MainApplication' } }] } });
const app = (m) => m.manifest.application[0];

describe('withStrafePushAndroid distributions', () => {
  it('defaults to play and refuses anything else', () => {
    expect(distributionOf({})).toBe('play');
    expect(distributionOf({ extra: { distribution: 'foss' } })).toBe('foss');
    expect(() => distributionOf({ extra: { distribution: 'gms' } })).toThrow(/play, foss/);
  });

  it('writes strafe.distribution once', () => {
    const base = [{ type: 'property', key: 'hermesEnabled', value: 'true' }];
    const foss = setDistributionProperty(base, 'foss');
    expect(foss).toContainEqual({ type: 'property', key: 'strafe.distribution', value: 'foss' });
    const play = setDistributionProperty(foss, 'play');
    expect(play.filter((p) => p.key === 'strafe.distribution')).toEqual([{ type: 'property', key: 'strafe.distribution', value: 'play' }]);
    expect(play).toContainEqual(base[0]);
  });

  it('keeps every Google library out of every project when the property says foss', () => {
    const out = applyDistribution(GENERATED);
    expect(out).toContain("if (findProperty('strafe.distribution') == 'foss')");
    expect(out).toMatch(/allprojects \{\s*configurations\.configureEach \{/);
    for (const group of GOOGLE_GROUPS) expect(out).toContain(`exclude group: '${group}'`);
    // The two Expo modules written against them compile against the stubs instead.
    for (const m of STUBBED_MODULES) expect(out).toContain(`'${m}'`);
    expect(out).toContain("p.dependencies.add('compileOnly', p.project(':foss-stubs'))");
    expect(applyDistribution(out)).toBe(out);
    expect(out.match(/strafe: foss \{/g)).toHaveLength(1);
  });

  it('includes foss-stubs in the settings of a foss build only', () => {
    const settings = "rootProject.name = 'Strafe'\ninclude ':app'\n";
    const out = applyStubsProject(settings);
    expect(out).toContain("providers.gradleProperty('strafe.distribution').getOrNull() == 'foss'");
    expect(out).toContain("project(':foss-stubs').projectDir = new File(rootDir, '../foss-stubs')");
    expect(out.startsWith(settings.trimEnd())).toBe(true);
    expect(applyStubsProject(out)).toBe(out);
  });

  it('declares the FCM service for play only, and switches cleanly', () => {
    const m = manifest();
    setFcmService(m, true);
    setFcmService(m, true);
    const fcm = (app(m).service || []).filter((s) => s.$['android:name'] === 'chat.strafe.push.StrafeFirebaseMessagingService');
    expect(fcm).toHaveLength(1);
    expect(fcm[0]['intent-filter'][0].action[0].$['android:name']).toBe('com.google.firebase.MESSAGING_EVENT');
    expect(app(m)['meta-data']).toContainEqual({ $: { 'android:name': 'firebase_messaging_auto_init_enabled', 'android:value': 'false' } });

    setFcmService(m, false);
    expect(app(m).service).toEqual([]);
    expect(app(m)['meta-data'] || []).toEqual([]);
  });

  it('foss leaves out manifest entries that name Google services, and play puts them back', () => {
    const m = manifest();
    removeGoogleHooks(m, true);
    removeGoogleHooks(m, true);
    expect(app(m).service).toEqual([{ $: { 'android:name': 'com.google.android.gms.metadata.ModuleDependencies', 'tools:node': 'remove' } }]);
    const meta = app(m)['meta-data'];
    expect(meta).toHaveLength(1);
    expect(meta[0].$).toMatchObject({ 'android:name': 'com.google.firebase.messaging.default_notification_color', 'tools:node': 'remove' });

    removeGoogleHooks(m, false);
    expect(app(m).service).toEqual([]);
    expect(app(m)['meta-data']).toEqual([]);
  });
});
