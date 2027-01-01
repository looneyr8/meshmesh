#pragma once
#include <Adafruit_GFX.h>
// The custom board's screen (src/CustomPanel.cpp): the one chosen in the pin setup, on its pins.
namespace customPanel {
Adafruit_GFX* begin();               // nullptr: none chosen, or an I2C one that does not answer
bool large();                        // the 128x128 colour screen, with its own home page (UiFull.inc)
void brightness(uint8_t level);      // 0: off
void show(const uint16_t* px,int top,int rows); // 128 wide, palette entries or RGB565 as on the XC3726
void clearEdges();                   // what the 128x64 interface leaves of the large screen
}
