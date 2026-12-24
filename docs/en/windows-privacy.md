# Manymesh for Windows: privacy policy

Last updated: 24 December 2026

Manymesh connects your computer to your own MeshCore radio board. It has no accounts, no advertising and no analytics, and
its publisher runs no server: nothing you do in the app is sent to the publisher, unless you send an email yourself, for example to
report a message. The policy for all the Manymesh apps: [privacy.md](privacy.md).

## What stays on your computer

- Settings, such as the last board, the Wi-Fi passwords of boards you connected to, your language, and the people and words you blocked. The passwords are
  stored as plain text in your Windows user folder.
- Your message history and the maps you downloaded.
- A log of connection steps for solving problems. It holds no messages, passwords or PINs, but a network's or computer's
  name may be in it. It leaves your computer only if you send it to somebody.

Uninstalling the app from the Microsoft Store removes these files.

## What goes to your board and over the radio

Messages, your node's name and, when you choose it, your position are passed to your board, which sends them by radio. Anyone in range can
receive radio signals. Private messages are encrypted by MeshCore; public channels, your node's name and a position you
announce can be read by others.

## What the app uses on your computer

- **Bluetooth, Wi-Fi and USB:** to find your board and talk to it.
- **Location:** only when you use this computer's position in the app, for example on the map. It is not sent to the publisher.
- **Camera:** only while you scan a channel's QR code. The picture is not saved or sent.

## Internet services

The app contacts these services, which see your internet address, as with any website:

- **GitHub** (`raw.githubusercontent.com`, `ikrasnodymov.github.io`): looks for board firmware when you connect to a board and
  twice a day while connected, downloads firmware you install, and updates the list of local networks when you ask for it.
- **OpenStreetMap, Overpass servers** (`overpass-api.de`, `overpass.private.coffee`, `maps.mail.ru`) **and Terrain Tiles on
  Amazon Web Services:** when you download a map. They receive the area you chose.

## Contact

Questions about privacy or the app: [manymesh@cooney-email.com](mailto:manymesh@cooney-email.com). Changes to this policy are published on this page.
