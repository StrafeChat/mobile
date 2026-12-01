/**
 * Expo config plugin: the Android half of push notifications (modules/strafe-push).
 *
 * The distribution (`extra.distribution`, STRAFE_DISTRIBUTION in app.config.js) decides the
 * rest, chosen once at prebuild:
 *
 * - `play`: Firebase Cloud Messaging (when the build has `extra.fcm`) and UnifiedPush;
 * - `foss`: UnifiedPush only, with no Firebase or any other Google library in the app.
 *
 * It goes into gradle.properties as `strafe.distribution`, which modules/strafe-push reads to
 * build its real FCM code (src/play) or a stub (src/foss) and to ask for firebase-messaging or
 * not. The module's manifest declares its UnifiedPush and action receivers; this does what only
 * the app's manifest and build file can:
 *
 * - play only: declares StrafeFirebaseMessagingService, the only `MESSAGING_EVENT` receiver,
 *   with Firebase's auto-init off (FCM must not fetch a token, which talks to Google, until the
 *   person's transport is actually FCM: getFcmToken() turns it on);
 * - removes the other `com.google.firebase.MESSAGING_EVENT` receivers - expo-notifications'
 *   ExpoFirebaseMessagingService and firebase-messaging's base FirebaseMessagingService (we
 *   don't use Expo's remote push: every push is a Web Push encrypted to this device, decrypted
 *   and drawn natively);
 * - removes the UnifiedPush connector's own MessagingReceiverImpl. It already stands down
 *   for our StrafeUnifiedPushReceiver, but it would decrypt with the connector's default key
 *   manager; with it gone, only our slot keys can ever be used;
 * - play only: writes the build's Firebase config (`extra.fcm`, from STRAFE_FCM_* in
 *   app.config.js) as the `chat.strafe.push.fcm` meta-data, a JSON string the module
 *   initialises Firebase from when a push wakes the process (no google-services.json, no
 *   Google Gradle plugin). Without `extra.fcm` the meta-data is left out and the build has no
 *   FCM - UnifiedPush only. One JSON string rather than one meta-data per value: aapt turns
 *   numeric-looking values (the sender id) into integers, which Bundle.getString() then can't
 *   read;
 * - foss only (build.gradle, settings.gradle): keeps every non-free Google library out of the
 *   build, at compile time as well - firebase, play-services and the datatransport they use,
 *   and the Play Install Referrer - so it builds from source with free software only (as
 *   F-Droid does). The module doesn't ask for any of them. expo-notifications asks for
 *   firebase-messaging (for remote push through Expo, which Android never uses here) and
 *   expo-application for the install referrer (the app only reads its version constants);
 *   nothing else does. Those two compile against foss-stubs instead (`compileOnly`, never
 *   packaged; see foss-stubs/README.md), and their code that names these is never reached;
 *   proguard-foss.pro in the module keeps a minified build quiet about it;
 * - foss only (manifest): leaves out what names Google services without their code -
 *   expo-image-picker's Play-services photo-picker backport hook (Android's own picker is used)
 *   and the Firebase notification-colour meta-data expo-notifications writes.
 *
 * The debug-only DEBUG_PUSH receiver lives in the module's src/debug manifest, so release
 * builds never contain it.
 *
 * Usage in app.json: "plugins": ["./plugins/withStrafePushAndroid"]
 */
const {
  AndroidConfig,
  withAndroidManifest,
  withAppBuildGradle,
  withGradleProperties,
  withProjectBuildGradle,
  withSettingsGradle,
} = require('expo/config-plugins');

const FCM_META_DATA = 'chat.strafe.push.fcm';
const FCM_SERVICE = 'chat.strafe.push.StrafeFirebaseMessagingService';
const FCM_AUTO_INIT = 'firebase_messaging_auto_init_enabled';
const REMOVED_SERVICES = [
  'expo.modules.notifications.service.ExpoFirebaseMessagingService',
  'com.google.firebase.messaging.FirebaseMessagingService',
];
const REMOVED_RECEIVERS = ['org.unifiedpush.android.connector.internal.MessagingReceiverImpl'];

/** `extra.fcm` as the module reads it, or null when the build has no (complete) Firebase config. */
function fcmMetaDataValue(config) {
  const fcm = config.extra && config.extra.fcm;
  if (!fcm) return null;
  const { projectId, applicationId, apiKey, senderId } = fcm;
  if (![projectId, applicationId, apiKey, senderId].every((v) => typeof v === 'string' && v.length > 0)) {
    throw new Error('withStrafePushAndroid: extra.fcm needs projectId, applicationId, apiKey and senderId');
  }
  return JSON.stringify({ projectId, applicationId, apiKey, senderId });
}

/** Mark the other push receivers for removal in the merged manifest (idempotent). */
function removeOtherPushReceivers(manifest) {
  AndroidConfig.Manifest.ensureToolsAvailable(manifest);
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  for (const [kind, names] of [['service', REMOVED_SERVICES], ['receiver', REMOVED_RECEIVERS]]) {
    app[kind] = (app[kind] || []).filter((e) => !(e.$ && names.includes(e.$['android:name'])));
    for (const name of names) {
      app[kind].push({ $: { 'android:name': name, 'tools:node': 'remove' } });
    }
  }
  return manifest;
}

/** Set or clear the FCM config meta-data (idempotent). */
function setFcmMetaData(manifest, value) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  if (value) {
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, FCM_META_DATA, value);
  } else {
    AndroidConfig.Manifest.removeMetaDataItemFromMainApplication(app, FCM_META_DATA);
  }
  return manifest;
}

/** Declare (play) or leave out (foss) our FCM service and Firebase's auto-init switch (idempotent). */
function setFcmService(manifest, on) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  app.service = (app.service || []).filter((e) => !(e.$ && e.$['android:name'] === FCM_SERVICE));
  if (on) {
    app.service.push({
      $: { 'android:name': FCM_SERVICE, 'android:exported': 'false' },
      'intent-filter': [{ action: [{ $: { 'android:name': 'com.google.firebase.MESSAGING_EVENT' } }] }],
    });
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, FCM_AUTO_INIT, 'false');
  } else {
    AndroidConfig.Manifest.removeMetaDataItemFromMainApplication(app, FCM_AUTO_INIT);
  }
  return manifest;
}

const DISTRIBUTIONS = ['play', 'foss'];
const DISTRIBUTION_PROPERTY = 'strafe.distribution';
const GOOGLE_GROUPS = [
  'com.google.firebase',
  'com.google.android.gms',
  'com.google.android.datatransport',
  'com.android.installreferrer',
];
const FOSS_REMOVED_SERVICES = ['com.google.android.gms.metadata.ModuleDependencies'];
const FOSS_REMOVED_META_DATA = ['com.google.firebase.messaging.default_notification_color'];

/** In a foss build, drop the manifest entries that name Google services (idempotent). */
function removeGoogleHooks(manifest, foss) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  app.service = (app.service || []).filter((e) => !(e.$ && FOSS_REMOVED_SERVICES.includes(e.$['android:name'])));
  app['meta-data'] = (app['meta-data'] || []).filter((e) => !(e.$ && e.$['tools:node'] === 'remove' && FOSS_REMOVED_META_DATA.includes(e.$['android:name'])));
  if (!foss) return manifest;
  for (const name of FOSS_REMOVED_SERVICES) app.service.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
  // expo-notifications writes its meta-data after this runs, updating an entry that exists in
  // place: marked for removal here, it stays marked, and the manifest merger leaves it out.
  for (const name of FOSS_REMOVED_META_DATA) {
    AndroidConfig.Manifest.removeMetaDataItemFromMainApplication(app, name);
    app['meta-data'] = [...(app['meta-data'] || []), { $: { 'android:name': name, 'tools:node': 'remove' } }];
  }
  return manifest;
}

/** `extra.distribution`, defaulting to play. */
function distributionOf(config) {
  const value = (config.extra && config.extra.distribution) || 'play';
  if (!DISTRIBUTIONS.includes(value)) {
    throw new Error(`withStrafePushAndroid: extra.distribution must be one of ${DISTRIBUTIONS.join(', ')}`);
  }
  return value;
}

/** gradle.properties with `strafe.distribution` set (idempotent). */
function setDistributionProperty(properties, distribution) {
  const rest = properties.filter((p) => !(p.type === 'property' && p.key === DISTRIBUTION_PROPERTY));
  return [...rest, { type: 'property', key: DISTRIBUTION_PROPERTY, value: distribution }];
}

const FOSS_BLOCK = /\n*\/\/ strafe: foss \{[\s\S]*?\/\/ strafe: foss \}\n?/;
/** The Expo modules that compile against foss-stubs in a foss build. */
const STUBBED_MODULES = ['expo-notifications', 'expo-application'];

/** `contents` with `block` as its (only) foss block at the end (idempotent). */
function withFossBlock(contents, block) {
  const clean = contents.replace(FOSS_BLOCK, '\n').replace(/\n*$/, '');
  return block ? `${clean}\n\n// strafe: foss {\n${block}\n// strafe: foss }\n` : `${clean}\n`;
}

/** The root build.gradle: the foss exclusions, everywhere, and the stubs for the two modules. */
function applyDistribution(gradle) {
  const excludes = GOOGLE_GROUPS.map((g) => `            exclude group: '${g}'`).join('\n');
  const modules = STUBBED_MODULES.map((m) => `'${m}'`).join(', ');
  return withFossBlock(
    gradle,
    `// No non-free Google library in the foss distribution, at compile time either
// (plugins/withStrafePushAndroid.js, foss-stubs/README.md).
if (findProperty('${DISTRIBUTION_PROPERTY}') == 'foss') {
    allprojects {
        configurations.configureEach {
${excludes}
        }
    }
    subprojects { p ->
        if (p.name in [${modules}]) {
            p.plugins.withId('com.android.library') {
                p.dependencies.add('compileOnly', p.project(':foss-stubs'))
            }
        }
    }
}`,
  );
}

/** settings.gradle: include foss-stubs in a foss build (idempotent). */
function applyStubsProject(settings) {
  return withFossBlock(
    settings,
    `if (providers.gradleProperty('${DISTRIBUTION_PROPERTY}').getOrNull() == 'foss') {
    include ':foss-stubs'
    project(':foss-stubs').projectDir = new File(rootDir, '../foss-stubs')
}`,
  );
}

const withStrafePushAndroid = (config) => {
  const distribution = distributionOf(config);
  const play = distribution === 'play';
  config = withGradleProperties(config, (cfg) => {
    cfg.modResults = setDistributionProperty(cfg.modResults, distribution);
    return cfg;
  });
  config = withAndroidManifest(config, (cfg) => {
    AndroidConfig.Manifest.ensureToolsAvailable(cfg.modResults);
    setFcmService(cfg.modResults, play);
    removeOtherPushReceivers(cfg.modResults);
    setFcmMetaData(cfg.modResults, play ? fcmMetaDataValue(cfg) : null);
    removeGoogleHooks(cfg.modResults, !play);
    return cfg;
  });
  config = withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') throw new Error('withStrafePushAndroid: expected a Groovy build.gradle');
    cfg.modResults.contents = applyDistribution(cfg.modResults.contents);
    return cfg;
  });
  config = withSettingsGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') throw new Error('withStrafePushAndroid: expected a Groovy settings.gradle');
    cfg.modResults.contents = applyStubsProject(cfg.modResults.contents);
    return cfg;
  });
  // Earlier versions of this plugin put the exclusions in app/build.gradle.
  return withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = withFossBlock(cfg.modResults.contents, null);
    return cfg;
  });
};

module.exports = withStrafePushAndroid;
module.exports.fcmMetaDataValue = fcmMetaDataValue;
module.exports.removeOtherPushReceivers = removeOtherPushReceivers;
module.exports.setFcmMetaData = setFcmMetaData;
module.exports.setFcmService = setFcmService;
module.exports.removeGoogleHooks = removeGoogleHooks;
module.exports.setDistributionProperty = setDistributionProperty;
module.exports.applyDistribution = applyDistribution;
module.exports.applyStubsProject = applyStubsProject;
module.exports.STUBBED_MODULES = STUBBED_MODULES;
module.exports.distributionOf = distributionOf;
module.exports.GOOGLE_GROUPS = GOOGLE_GROUPS;
module.exports.REMOVED_SERVICES = REMOVED_SERVICES;
module.exports.REMOVED_RECEIVERS = REMOVED_RECEIVERS;
