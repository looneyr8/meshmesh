# Manymesh: privacy policy

Last updated: 24 December 2026

This policy covers the Manymesh apps for iPhone, iPad, Android, Mac and Windows. They connect your phone or computer to your own MeshCore radio board.
The apps have no accounts, no advertising, no tracking and no analytics, and the developer runs no server. **The developer collects no data from
the apps.** The only thing that reaches the developer is an email you decide to send.

## What stays on your phone or computer

- Settings, such as the last board, the Wi-Fi passwords of boards you connected to, your language, and the people and words you
  blocked. Passwords are kept as plain text in the app's own storage.
- Your message history and the maps you downloaded.
- A log of connection steps for solving problems. It holds no messages, passwords or PINs, but the name of a board or
  network may be in it. It leaves your device only if you send it to somebody.

A backup of your phone or computer may include these files.

## What goes to your board and over the radio

Messages, your node's name and, when you choose it, your position are passed to your board, which sends them by radio. Anyone in range can
receive radio signals. Private messages are encrypted by MeshCore; public channels, your node's name and a position you
announce can be read by others. A message that was sent by radio cannot be recalled: copies stay on the boards that received it.

## Permissions

- **Bluetooth, Wi-Fi, local network and USB:** to find your board and talk to it.
- **Location:** only when you use your position in the app, for example on the map. On a Mac it is also asked for when the app
  looks for your board's Wi-Fi, because macOS shows network names only to apps with this permission. It is not sent to the developer.
- **Camera:** only while you scan a QR code. The picture is not saved or sent.
- **Notifications:** made on your device. No push service is used.

You can take back a permission at any time in your system's settings. The rest of the app keeps working.

## Reports and email

When you report a message or a person, the app prepares an email for you with the sender's name and ID, the message, its time, and the channel's name. Nothing is
sent until you send it yourself. The developer uses such emails, and your address, only to look into the report and answer you, and shares them with nobody unless
the law requires it. Write to the address below to have your emails deleted.

## Internet services

The apps contact these services, which see your internet address, as with any website, and have their own privacy policies:

- **GitHub** (`raw.githubusercontent.com`, `ikrasnodymov.github.io`): looks for board firmware when you connect to a board and
  twice a day while connected, downloads firmware you install, and updates the list of local networks when you ask for it.
- **OpenStreetMap, Overpass servers** (`overpass-api.de`, `overpass.private.coffee`, `maps.mail.ru`) **and Terrain Tiles on
  Amazon Web Services:** when you download a map. They receive the area you chose.

## Deleting your data

Delete the app, and its settings, messages, maps and log go with it. On Windows, the version from the Microsoft Store does this; for the
other versions also delete the `Manymesh` folder in `%APPDATA%`, and on a Mac the one in `~/Library/Application Support`. Messages on your board are deleted on the board.

## Contact

Questions about privacy or the apps: [support@manymesh.net](mailto:support@manymesh.net). Changes to this policy are published on this page.
