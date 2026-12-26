# Manymesh for iPhone

The app is called Manymesh from 1.0.0. From 1.1.0 its ID is `org.manymesh.ios` (`org.meshmesh.ios` before): iOS takes it for
another app, so 1.1.0 installs next to an older one with fresh settings and message history; what is on the board stays there.
Its name is put into the shared page and texts by the build (`windows/lib/brand.js`,
`brand` in `android/app/build.gradle.kts`); the credit to MeshMesh and its author IKrasnodymov is on the start screen and in
the settings (`aboutCard` in `host.js`). The boards' firmware is called Manymesh from 0.35.0. Icons: `tools/app_icon.py`.

The Android app's screens and functions on an iPhone or iPad with iOS 16 or newer, folder `ios/`. It shows the device's
own page (`web/index.html`) with the Android app's connection screen (`host.js`). The logic behind it is the Windows
app's (`windows/lib`), so all the apps change together.

**Tested on a real iPhone** (iPhone 13 Pro Max, December 2026): 0.1.1 and 1.0.0, both over Bluetooth to a board, and 1.1.0. The TestFlight build of 1.1.0 also
pairs over Bluetooth from an iPad Pro (4th generation). 1.0.0 was
installed over 0.1.1 and kept everything. Also checked: the shared logic by tests with simulated boards, and the app in
Apple's simulator over HTTP and the TCP bridge. Not yet confirmed one by one on a phone: joining the board's Wi-Fi, the
camera and notifications in the background.

## Install from a Windows computer

`Manymesh-VERSION-unsigned.ipa` has no Apple signature. [Sideloadly](https://sideloadly.io) signs it with your own Apple
account and puts it on the phone. A free account is enough.

1. Install Apple's iTunes and iCloud from Apple's site, not from the Microsoft Store (Sideloadly's site links to them),
   then Sideloadly.
2. Connect the iPhone by cable, unlock it and tap **Trust**.
3. Drag the `.ipa` into Sideloadly, type your Apple account and press **Start**. It asks for the password: use it only if
   you accept giving it to Sideloadly. A second Apple account made for this keeps your own out of it.
4. On the iPhone: **Settings → General → VPN & Device Management**, choose the account, **Trust**. Then
   **Settings → Privacy & Security → Developer Mode**, turn it on and let the phone restart.

With a free account the app stops opening after 7 days until it is installed again the same way, over the old one;
settings and messages stay (from 1.0.0 to 1.1.0 they do not, see above). Sideloadly can renew it by itself while the computer sees the phone. A free account runs at
most 3 such apps. With a paid Apple Developer account a signature lasts up to a year.

## Connect

- **Bluetooth** is the simplest. Turn it on at the board, **Search for devices**, choose `MeshCore-<name> XXXX`, and type
  the PIN from the board when iPhone asks. After the board is erased, choose **Forget This Device** for it in
  Settings → Bluetooth before pairing again.
- **Wi-Fi**: turn the access point on at the board. In the iPhone's Settings → Wi-Fi join `MM-…` with the board's password;
  if iPhone says there is no internet, stay on it. Back in the app enter the same password and press **Connect**. Allow
  access to the local network when asked. **Other address** reaches a board on the network the phone is already on.
- **Bridge**: a board on a computer's USB port, through `tools/usb_tcp_bridge.py`.

## Differences from Android

| Android | iPhone |
|---|---|
| USB cable to the board | none: iOS gives apps no serial port. The bridge on a computer |
| Firmware update over USB | the app says when one is out; install it from a computer or an Android phone |
| The app lists and joins `MM-…` networks | you join in Settings. The app can join by itself only when signed with a paid account and the Hotspot entitlement |
| Notifications while the app is in the background | over Bluetooth while iOS keeps the app running; over Wi-Fi iOS stops the app after about half a minute. None after the app is swiped away |
| BACK | a swipe from the left edge |
| Maps in the phone or on its SD card | maps in the phone |

## Safety

The same in all the apps from 1.1.0 (`host.js`, "Safety"): the **⋯** button on a message, and **Report or block** on a node's page,
block its sender or prepare an email to the developer. Offensive words are shown as asterisks and are not sent; **Settings →
Safety** turns this off, adds words, and lists the blocked people. The community rules are accepted at the first start.
It works in the app: there is no server, and the board's own screen still shows everything. In channels people are told apart by name only,
so a blocked name is hidden there, whoever uses it.

## If something fails

The Files app shows `meshmesh.log` in **On My iPhone → Manymesh**: the steps of each connection, no PINs, passwords or
messages. Nothing is sent anywhere.

## Build

On a Mac with Xcode: `cd ios && npm ci && npm run build && xcodegen generate`, then open `MeshMesh.xcodeproj` and choose
your team. `npm test` runs the logic's tests on any computer. `.github/workflows/ios.yml` does all of it and keeps the
`.ipa` as an artifact.

`.github/workflows/ios-store.yml` signs the app and sends it to App Store Connect, once these repository secrets exist:

- `APPLE_TEAM_ID`: Apple Developer, Membership details.
- `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`: App Store Connect, Users and Access, Integrations, a team key with the Admin role (Apple signs in
  the cloud with it). The `.p8` file can be downloaded once.

`.github/workflows/ios-shots.yml` makes the App Store's screenshots in Apple's simulators.

The app ID `org.manymesh.ios` needs the Hotspot Configuration capability. Signing and uploading work: 1.1.0 (build 6) reached TestFlight on 26 December 2026.
