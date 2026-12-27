# Manymesh for Mac

The [Windows app](windows.md) built for macOS, folder `windows/`: the same screens, functions and version. What differs is
in `windows/mac/` and `windows/lib/mac.js`.

**Not tried on a Mac with a real board yet.** GitHub's Macs build it, start the download and connect it to a
simulated board over HTTP and the TCP bridge. USB, Bluetooth pairing, joining the board's Wi-Fi, the position and
writing firmware wait for a real Mac.

## Install

Two downloads: `Manymesh-VERSION-mac-arm64.zip` for a Mac with an Apple chip (M1 and newer), `-x64.zip` for an Intel one. Apple menu →
**About This Mac** says which it is. Open the zip and move Manymesh to Applications before starting it.

The app is not signed by a registered developer yet, so macOS refuses it the first time. Close the warning, open **System Settings →
Privacy & Security**, find Manymesh at the bottom and choose **Open Anyway**.

## Connect

macOS asks for each permission once: Bluetooth, location and devices on the local network. Allow them. Change an answer in
**System Settings → Privacy & Security**.

- **USB** is the surest. Use a cable that carries data. A Mac laptop may ask whether to allow the accessory: allow it. The
  board appears as `/dev/cu.usbmodem…` or `/dev/cu.wchusbserial…`.
- **Bluetooth**: **Search for devices**, choose `MeshCore-<name> XXXX`. macOS itself asks for the PIN from the board's
  Bluetooth page. After the board is erased, remove it in **System Settings → Bluetooth** before pairing again.
- **Wi-Fi**: turn the access point on at the board, choose `MM-…` and type its password. macOS shows the names of networks only to
  a program that may use the location. The Mac leaves its own network until you disconnect; Wi-Fi is then turned off and
  on, and macOS joins a network it knows.

Closing the window while a board is connected keeps the app in the menu bar, with notifications. **Quit** (Command+Q) ends it.
Command+[ goes back.

## Build

On a Mac with Xcode's command line tools:

```sh
cd windows
npm ci
npm test
npm run dist:mac   # dist/: two zip files
```

`mac/build.sh` compiles `mac/native.mm`, the part that talks to CoreWLAN and Core Location. `mac/builder.json` holds the packaging and the texts of
the permission questions. `.github/workflows/mac.yml` does all of it on GitHub; the zip files are at the bottom of
each run's page, under Artifacts.

## If something fails

`~/Library/Application Support/Manymesh/meshmesh.log` lists the steps of each connection (no PINs, passwords or messages; a
network's or computer's name may be in it). In Finder: **Go → Go to Folder**. Settings, messages and maps are in the same folder.
