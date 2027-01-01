#pragma once
// The custom board's parts and pins (docs/en/custom-board.md): kept in the settings, changed only over USB by the
// "pins" commands, tried for one start before they are saved, and left unused when the board cannot start with them.
#include <Arduino.h>
#include "BoardPins.h"
#include "PinRules.h"
namespace pinSetup {
enum State:uint8_t {
  Unset,   // nothing chosen yet: no part is used
  Running, // the saved layout
  Safe,    // three starts in a row ended early: no part is used until the pins are saved again
  Trial    // a layout on trial for this start: only the parts are checked, the mesh is not started
};
extern State state;extern pinrules::Layout layout; // in use now
const char* stateName();
void begin(); // before anything that uses a pin
void tick();
String command(const String& line); // "pins ..." over USB
inline bool trial() {return state==Trial;}
void trialBegin();void trialLoop();
}
