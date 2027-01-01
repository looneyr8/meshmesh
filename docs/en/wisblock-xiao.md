# RAK4631 WisBlock, XIAO nRF52840 and XIAO ESP32S3 kits

Three small ready-made boards with an SX1262, one firmware image each. **None of them has run on a real board yet**: the
pins come from MeshCore's and Meshtastic's board files, and only the builds are checked.

| Kit | PlatformIO target | Screen | Wi-Fi | Button |
|---|---|---|---|---|
| RAK4631 on a RAK19007 base with the RAK1921 OLED (WisBlock Meshtastic Starter Kit) | `rak4631` | yes | no | none on the base; one can be added |
| Seeed XIAO nRF52840 & Wio-SX1262 Kit | `xiao_nrf52_wio` | can be added | no | none; one can be added |
| Seeed XIAO ESP32S3 & Wio-SX1262 Kit | `xiao_s3_wio` | no | yes | on the Wio board |

The images are not interchangeable. In particular the two nRF52840 boards start their programs at different addresses
(RAK4631 0x26000, XIAO 0x27000): **the RAK4631 file copied to a XIAO overwrites part of its Bluetooth stack.** Check the
file name before copying.

All three start on **Australia (Mid)**: 915.075 MHz, 125 kHz, SF9, CR 4/5, 10 dBm, as the `esp32s3_xc4392` boards do, so
they hear each other from the first start. They also accept 863-870 MHz; use only the band your country and antenna allow.

## Before powering up

Fit the LoRa antenna first. Transmitting without one can damage the radio, and the firmware that the kits come with may
transmit as soon as it has power. On the RAK4631 use the connector marked LoRa, not the one marked BLE.

## Install: RAK4631 and XIAO nRF52840

1. Plug the board into USB and press RESET twice quickly. A drive appears: `RAK4631`, or a name that starts with `XIAO`.
2. Copy `CURRENT.UF2` from it to the computer: it is a copy of the firmware the board came with.
3. Open `INFO_UF2.TXT`. The RAK4631 must say `S140 6.1.1`, the XIAO `S140 7.3.0`. If it says something else, stop.
4. Copy `firmware.uf2` of the right board to the drive. The board restarts by itself; an error about the drive going away
   at the end is normal.

The storage is created at the first start if the area is empty or holds only program code. If data of another firmware is
left there, the modules page and `status` show a storage error: the USB command `fsformat` erases that data and creates it.

## Install: XIAO ESP32S3

Hold BOOT (on the XIAO), press RESET, release BOOT. Then write the factory image, which erases everything on the board:

```sh
python -m esptool --chip esp32s3 --port PORT write-flash 0x0 meshmesh-xiao-s3-wio-VERSION-factory.bin
```

## Connecting

- **RAK4631:** Bluetooth. When a phone or computer asks to pair, the screen wakes and shows the PIN.
- **XIAO boards without a screen:** the PIN comes over USB, from `python tools/device.py --port PORT connections` or from
  the app connected with the cable.
- **XIAO ESP32S3:** also the board's own Wi-Fi, as on the other ESP32 boards.

USB needs an app that knows the board. The XIAO nRF52840 has Seeed's USB ID (2886:8044), which the Windows, Mac and Android
apps up to 1.1.1 do not know: with those use Bluetooth. The RAK4631 and the XIAO ESP32S3 work with them.

## Pins

nRF52840 numbers are GPIO numbers (P1.xx = 32+xx). They are in `include/BoardPins.h`.

| Signal | RAK4631 | XIAO nRF52840 | XIAO ESP32S3 |
|---|---|---|---|
| LoRa SCK / MISO / MOSI | 43 / 45 / 44 | 45 / 46 / 47 (D8, D9, D10) | 7 / 8 / 9 |
| LoRa CS / DIO1 / RESET / BUSY | 42 / 47 / 38 / 46 | 4 / 3 / 28 / 29 (D4, D1, D2, D3) | 41 / 39 / 42 / 40 |
| Antenna receive switch | DIO2 | 5 (D5) | 38 |
| Radio supply | 37 | always on | always on |
| Screen SDA / SCL | 13 / 14 | 44 / 43 (D7, D6), optional SSD1306 | none |
| Button to GND | 31 (AIN1), or 9 (WB_IO5) | 2 (D0) | 21 |
| Battery | 5 | 31, divider switched by 14 | not measured |
| LED | 35 (green) | 6 (blue) | 48 |

- **A button for the RAK19007:** its only button is RESET. A push button between **AIN1** (header J11, pin 1) and **GND** (header J10,
  pin 2) steps through the screens. Without one the board is used from the app.
- **GPS on the RAK4631:** a serial WisBlock GPS in slot A (receive on 15, transmit on 16) at 9600 baud. It is off until turned on in the
  settings, which also switches the supply of the module slots (WB_IO2).
- **The XIAO nRF52840 charges its battery at 100 mA**: do not connect a cell whose data sheet asks for less.
- D6 and D7 of the XIAO nRF52840 carry the optional screen, so the L76K GPS board is not supported there.

## What to check first

`python tools/device.py --port PORT status`: `"radio":true` and `"radio_error":0`. Then the screen (RAK4631), pairing over
Bluetooth, a message to another node and back with its delivery mark, and the battery voltage against a voltmeter.

Checked on 28 December 2026: all three targets build; every language image of the two nRF52840 boards fits its 1 MB of
flash; the images start at the addresses above and ask for the right SoftDevice. Nothing has run on a board or in an emulator.

To measure the transmitter, for testing only: [transmit-test.md](transmit-test.md).
