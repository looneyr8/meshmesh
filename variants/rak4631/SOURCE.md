# RAK4631 variant

`variant.h` and `variant.cpp` are taken unchanged from MeshCore (`variants/rak4631`, main branch, December 2026), which
derives them from the Adafruit nRF52 Arduino core (LGPL-2.1, headers kept). The Adafruit core fork MeshCore pins has no
RAK4631 variant, so the board file `boards/meshmesh_rak4631.json` points here. The pins the firmware uses are in
`include/BoardPins.h`.
