#include "variant.h"
#include "wiring_constants.h"
#include "wiring_digital.h"

const uint32_t g_ADigitalPinMap[] = {
  0xff, 0xff, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
  14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26,
  27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39,
  40, 41, 42, 43, 44, 45, 46, 47
};

void initVariant()
{
  // The divider stays connected (3 uA): with P0.14 HIGH its lower end is at 3.3 V and P0.31 sees more than 3.6 V.
  pinMode(VBAT_ENABLE, OUTPUT);
  digitalWrite(VBAT_ENABLE, LOW);
  // Charging at 100 mA, as MeshCore.
  pinMode(PIN_CHARGING_CURRENT, OUTPUT);
  digitalWrite(PIN_CHARGING_CURRENT, LOW);
  const uint8_t high[] = {PIN_QSPI_CS, LED_RED, LED_GREEN, LED_BLUE}; // the flash deselected, the LEDs off
  for (uint8_t pin : high) {
    pinMode(pin, OUTPUT);
    digitalWrite(pin, HIGH);
  }
}
