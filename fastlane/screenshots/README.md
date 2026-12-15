# Store screenshots

The six phone screenshots and the feature graphic in
`../metadata/android/en-US/images/` (Google Play reads them through fastlane, F-Droid reads the
same folder) are composed from real captures of the app. `raw/` holds those captures, and
`items.json` holds each one's headline and subline.

## Recompose (copy or layout changes)

Needs Node and Chromium (`/usr/bin/chromium`):

```sh
cd fastlane/screenshots
npm i --no-save playwright-core@1.49.1
node compose.mjs raw out items.json ../../assets/images/icon.png \
  ../../web/node_modules/@fontsource/outfit/files   # the web client's brand font, Outfit
cp out/phone/*.png ../metadata/android/en-US/images/phoneScreenshots/
cp out/featureGraphic.png ../metadata/android/en-US/images/
```

The output is 1080×1920 phone screenshots and a 1024×500 feature graphic. If `web/node_modules`
is missing, point the last argument at any copy of `@fontsource/outfit/files`.

## Recapture (after a redesign)

The captures show demo people on a **local** instance (never production):

1. Start a local stack with the captcha off (`CAPTCHA=false`), and the app on the emulator
   pointed at it.
2. `node assets.mjs assets` renders the space icons and the pixel-art image, and
   `node avatars.mjs assets` renders the avatars.
3. `python3 seed.py .` registers seven demo accounts (`demo-<name>@example.com`) and builds
   the Pixel Forge space: sections, rooms, roles, conversation, reactions, three more spaces,
   and friendships. Upload each `assets/avatar-<name>.png` as that account's avatar.
4. `node online.mjs seed.json` keeps the others online with statuses while you capture.
5. On the emulator, sign in as `demo-alex@example.com` and turn on demo mode (clock 11:30,
   full Wi-Fi, no notifications). Then capture with `adb exec-out screencap -p`:
   - `chat.png`: #general, scrolled to the bottom.
   - `rooms.png`: the room list. Put three people in the Lounge first with
     `POST /rooms/<lounge>/voice/join`; the server drops them after about 45 seconds.
   - `members.png`: the member drawer.
   - `pm.png`: the PM with Leo. It is end-to-end encrypted, so Leo has to write from a real
     client (the web client), not the API.
   - `themes.png`: Appearance, with Dusk selected.
   - `welcome.png`: the sign-in screen, connected to app.strafe.chat.

Avoid one-line messages that end in an emoji: the app currently clips the bottom of that
line on Android.
