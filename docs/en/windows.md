# MeshMesh for Windows

The Android app's screens and functions in a Windows program (Windows 10 and 11, 64-bit), folder `windows/`.
It shows the device's own page (`web/index.html`) with the Android app's connection screen (`host.js`), so both
apps change together. It works with every MeshMesh board.

**Tried with a real board: USB.** Checked otherwise: it builds and starts on Windows; the unit tests, the screens
against a simulated board over Wi-Fi's HTTP API, the command protocol over a TCP bridge and a simulated serial port, and
a Bluetooth connection to a simulated board on Linux. Windows' Bluetooth pairing, joining the access point, location and
writing firmware are still to be tried with a board.

## Install

Run `MeshMesh-Setup-VERSION.exe`, or `MeshMesh-VERSION-portable.exe` without installing. The programs are not signed,
so Windows SmartScreen warns the first time: **More info**, then **Run anyway**.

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
| Updates of the app from the site | none: install a newer version over the old one |
| 15 languages | the same; a few texts still speak of Android or are in English in languages other than English |

Firmware over USB comes from the original project's site, as on Android. The site has no build for
`esp32s3_xc4392`: write that board with esptool ([its guide](esp32s3-xc4392.md)).

Settings, message history and maps are in `%APPDATA%\MeshMesh`. The board's Wi-Fi password is stored there as plain text.

## Build

```sh
cd windows
npm ci
npm test
npm start          # run from the sources
npm run dist       # dist/: installer and portable program; on Linux this needs wine
```

`collect.js` copies the page, `host.js` and the dictionaries into `windows/web/`. `lib/` holds ports of the Android classes
named at the top of each file: a change in `android/.../link`, `api`, `flash` or `MeshService.kt` belongs there too.
Windows texts are in `windows/i18n/en.json`, over `i18n/web`. The version is in `windows/package.json`.
`.github/workflows/windows.yml` builds and starts the program on Windows.

## If something fails

`%APPDATA%\MeshMesh\meshmesh.log` lists the steps of each connection (no PINs, passwords or messages; a network's or
computer's name may be in it). If the program closes by itself, the last lines show where. Nothing is sent anywhere.

**The Bluetooth link drops right after it connects:** the app tries four times. If it still fails, remove the board in
Windows' Bluetooth settings, disconnect any phone from it and connect again. Windows may hold a pairing that the board
no longer has, as after its flash was erased.
