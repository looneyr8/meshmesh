# Your own ESP32-S3 board

PlatformIO target `esp32s3_custom`. One image for boards people wire or design themselves: which parts are fitted and
which pins they use are settings in the node, chosen on a page in the Windows and Mac apps. Nothing has to be compiled.
Since firmware 0.40.0 and app 1.2.0.

**Checked on a computer only:** the firmware in an ESP32-S3 emulator, and the app's page against it. Not yet run on a
real board, so nobody has confirmed the radio, screen, GPS or battery reading with it.

## What it supports

- **Chip:** an ESP32-S3 with at least 8 MB of flash, with or without PSRAM. Other ESP32 chips have other pins and need
  another image.
- **Connection for the setup:** the ESP32-S3's own USB port (GPIO19 and 20). A socket that goes through a USB-serial chip can
  install the firmware, but the pins are set over the chip's own port.
- **LoRa radio:** SX1262 (Ebyte E22-900M22S, Wio-SX1262 and similar, 22 dBm at most) or SX1276 (RFM95W, XC4392, 20 dBm at
  most). Modules with a power amplifier of their own are not supported: the firmware does not know their limits.
- **Screen:** SSD1306 or SH1106 128×64 on I2C, or SSD1351 128×128 on SPI, or none.
- **GPS:** a serial module that sends NMEA at 9600, 38400 or 115200 baud.
- **Button, battery voltage through a divider, a light.** Each is optional.

A part that is not in the list needs a driver in the firmware first.

## Steps

1. In the app, on the connection page, choose **Set up a custom ESP32-S3 board**.
2. Choose the board on USB and install the firmware. This erases what was on the board.
3. Choose where you will use it and the parts on it. The region sets the band the node accepts: 915-928 MHz in
   Australia, 863-870 MHz in Europe. The radio module and antenna must be made for that band.
4. Choose the pins. The page refuses pins that the chip needs for itself, names pins that two signals share, and **Fill
   the gaps** picks free ones.
5. **Try** restarts the board with the new pins and shows what answered. During the trial the node does not join the
   mesh and nothing is saved.
6. **Connect the antenna**, then save. The layout can also be kept as a file and opened for the next board.

## Pins the page refuses or warns about

| GPIO | Why |
|---|---|
| 19, 20 | the USB port |
| 26-32 | the flash memory |
| 33-37 | octal PSRAM, on modules with 8 MB of PSRAM or more (names ending in R8 or R16) |
| 45, 46 | read by the chip at start: flash voltage and start mode |
| 0 | the BOOT button; usable for the button only |
| 22-25 | do not exist |

The battery voltage needs GPIO1 to GPIO10: the other measuring inputs stop while Wi-Fi is on.

## When the pins are wrong

- During a trial, RESET brings the previous pins back. So do 15 minutes without an answer.
- If the board fails to run for 10 seconds three starts in a row, it starts with every part switched off. USB still works,
  so the pins can be corrected. Three quick presses of RESET do the same on purpose.
- The pins can be changed over USB only, never over Wi-Fi, Bluetooth or the mesh.

## USB commands

The page uses these; a serial terminal can too. `LAYOUT` is the contents of a layout file on one line.

| Command | |
|---|---|
| `pins` | the board, its state (`unset`, `trial`, `running`, `safe`) and its layout |
| `pins try LAYOUT` | restart and try a layout |
| `pins check`, `pins radio` | during a trial: what answered; test the radio again |
| `pins keep`, `pins drop` | save the trial, or go back |
| `pins save LAYOUT` | save without a trial |
| `pins again` | use the saved pins again after the safe start |
| `pins back` | the layout before this one |

## For developers

The rules are in `include/PinRules.h` (`tests/pin_rules_test.cpp`) and repeated for the page in `windows/page/pins-rules.js`
(`windows/test/pins.test.js`); change both together. Settings, trial and recovery are in `src/PinSetup.cpp`, the radio wrapper
in `include/CustomRadio.h`, the screens in `src/CustomPanel.cpp`.

```
pio run -e esp32s3_custom
python tools/package.py esp32s3_custom
```

An app build can carry its own copy of the firmware: put the published files of the board (`manifest.json` and the four
`.bin` files) in `windows/firmware/esp32s3_custom/` before building the app. It is then used instead of the published one.
