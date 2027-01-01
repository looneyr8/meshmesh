# Manymesh for Windows

The Android app's screens and functions in a Windows program (Windows 10 and 11, 64-bit), folder `windows/`.
It shows the device's own page (`web/index.html`) with the Android app's connection screen (`host.js`), so both
apps change together. It works with every MeshMesh board.

**Tried with a real board:** connecting over USB, Wi-Fi and Bluetooth, and a firmware update over USB (ESP32-S3 with an XC4392). Not yet: location
and messages over the air. The rest is checked by unit tests and simulated boards.

## Name

The program is called Manymesh from 1.0.0 (MeshMesh before). The firmware of this fork's board is called Manymesh from
0.35.0; its `status` answer still begins with `MeshMesh`, so earlier apps can compare versions. On its first start Manymesh copies the settings, message history and maps of the earlier program.

## Install

**From the Microsoft Store (easiest):** [Manymesh](https://apps.microsoft.com/detail/9MVB4G9FLV5T). It is free, Microsoft signs
it, so Windows shows no warning, and the Store keeps it up to date. An update reaches the Store only after Microsoft's
review, so it can be behind the files below: on 29 December 2026 the Store had 1.0.0, without the blocking, reporting and
word filter added in 1.1.0.

**From a file:** run `Manymesh-Setup-VERSION.exe`, or `Manymesh-VERSION-portable.exe` without installing. These programs are
not signed, so Windows SmartScreen warns the first time: **More info**, then **Run anyway**.

## Connect

- **USB** is the surest. Use a cable that carries data and the port marked USB on an ESP32-S3-DevKitC-1. The board
  appears as a COM port. A board plugged in while the app is open and not connected is connected by itself. Close other
  programs that use the port (a serial monitor, esptool).
- **Bluetooth**: **Search for devices**, choose `MeshCore-<name> XXXX`, type the PIN from the board's Bluetooth page. After
  the board is erased, remove it in Windows' Bluetooth settings before pairing again.
- **Wi-Fi**: turn the access point on at the board, choose `MM-…` and type the password from the board. A computer has one
  Wi-Fi link, so it leaves its own network (and usually the internet) until you disconnect. Windows 11 lists networks only
  when Location is on in its privacy settings. **Other address** reaches a board on the network the computer is already on.

Closing the window while a board is connected keeps the app near the clock, with notifications. **Quit** is in the icon's
menu. Alt+Left or the mouse's back button goes back.

## Differences from Android

| Android | Windows |
|---|---|
| Scanning a QR code with the camera | the camera, or a picture of the code |
| Share a contact | the link goes to the clipboard |
| Phone's GPS for wardriving and nearest networks | Windows location; the log takes only fixes of 50 m or better, so a laptop without GPS rarely qualifies |
| Signal strength in the Bluetooth list | not shown |
| Maps in the phone or on its SD card | maps on this computer |
| Updates of the app from the site | the Store version through the Store; otherwise install a newer version over the old one |
| 15 languages | the same; a few texts still speak of Android or are in English in languages other than English |

The app looks for newer board firmware each time it connects and twice a day after that, over any link, and says so once.
**Connectivity → Board firmware** shows both versions; **Update firmware** there writes it over a USB cable and keeps the
settings. Firmware for `esp32s3_xc4392` comes from this repository's branch `firmware` ([how it is
published](esp32s3-xc4392.md#updates)), for other boards from the original project's site.

**Set up a custom ESP32-S3 board**, on the connection page, chooses the parts and pins of a board you made yourself:
[custom-board.md](custom-board.md). It is in English only.

Settings, message history and maps are in `%APPDATA%\Manymesh`. The board's Wi-Fi password is stored there as plain text.

## Build

```sh
cd windows
npm ci
npm test
npm start          # run from the sources
npm run dist       # dist/: installer and portable program; on Linux this needs wine
```

The Store listing points to the [privacy policy](windows-privacy.md).

`collect.js` copies the page, `host.js` and the dictionaries into `windows/web/`. `lib/` holds ports of the Android classes
named at the top of each file: a change in `android/.../link`, `api`, `flash` or `MeshService.kt` belongs there too.
Windows texts are in `windows/i18n/en.json`, over `i18n/web`. The version is in `windows/package.json`.
`.github/workflows/windows.yml` builds and starts the program on Windows.

**Microsoft Store package.** `npm run store` on Windows writes `dist/Manymesh-VERSION-store.appx`, unsigned: the Store signs it. The build
installs it with a throwaway certificate and starts it. `build.appx` in
`package.json` holds the values of Partner Center's Product identity page. The version must be 1.0.0 or higher, as the Store refuses
0.x. An installed package keeps its settings and `meshmesh.log` in
`%LOCALAPPDATA%\Packages\<package>\LocalCache\Roaming\Manymesh`.

## If something fails

`%APPDATA%\Manymesh\meshmesh.log` lists the steps of each connection (no PINs, passwords or messages; a network's or
computer's name may be in it). If the program closes by itself, the last lines show where. Nothing is sent anywhere.

**The Bluetooth link drops right after it connects:** the app tries four times. If it still fails, remove the board in
Windows' Bluetooth settings, disconnect any phone from it and connect again. Windows may hold a pairing that the board
no longer has, as after its flash was erased.
