# XIAO nRF52840 + Wio-SX1262 variant

Derived from MeshCore's `variants/xiao_nrf52` (main branch, December 2026; compared with Meshtastic's
`seeed_xiao_nrf52840_kit`). MeshCore numbers the pins D0-D10 and on through its own 33-entry map; here the Arduino pin
numbers are the nRF52840 GPIO numbers (the identity map of `variants/faketec`, LGPL-2.1 from the Adafruit nRF52 core), so
`variant.h` lists the same pins translated to GPIO numbers. `boards/meshmesh_xiao_nrf52_wio.json` points here.

The factory bootloader carries SoftDevice S140 7.3.0: the application starts at 0x27000, not at 0x26000 as on the other
nRF52 boards (`boards/nrf52840_s140_v7_meshmesh.ld`).
