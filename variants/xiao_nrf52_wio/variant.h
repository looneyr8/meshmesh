/*
 * Seeed XIAO nRF52840 with the Wio-SX1262 on its pin headers, from MeshCore's variants/xiao_nrf52/variant.h. MeshMesh
 * uses nRF52840 GPIO numbers as Arduino pin numbers (identity map in variant.cpp), so the pins are written here as
 * GPIO numbers (P1.xx = 32+xx).
 */

#pragma once

#include "WVariant.h"

////////////////////////////////////////////////////////////////////////////////
// Low frequency clock source

#define VARIANT_MCK       (64000000ul)

#define USE_LFXO    // the board has a 32.768 kHz crystal

////////////////////////////////////////////////////////////////////////////////
// Power

#define VBAT_ENABLE          (14)   // P0.14: LOW connects the battery divider; never HIGH, see variant.cpp
#define PIN_CHARGING_CURRENT (13)   // P0.13: LOW = 100 mA, not driven = 50 mA
#define BATTERY_PIN          (31)   // P0.31 (AIN7)
#define ADC_RESOLUTION       12

////////////////////////////////////////////////////////////////////////////////
// Number of pins

#define PINS_COUNT           (48)
#define NUM_DIGITAL_PINS     (48)
#define NUM_ANALOG_INPUTS    (8)
#define NUM_ANALOG_OUTPUTS   (0)

////////////////////////////////////////////////////////////////////////////////
// UART pin definition (D7, D6): not used, the same pins carry the optional OLED

#define PIN_SERIAL1_RX       (44)   // P1.12
#define PIN_SERIAL1_TX       (43)   // P1.11

////////////////////////////////////////////////////////////////////////////////
// I2C pin definition (the optional OLED on D7, D6: the usual D4 and D5 belong to the SX1262)

#define WIRE_INTERFACES_COUNT 1

#define PIN_WIRE_SDA         (44)   // P1.12, D7
#define PIN_WIRE_SCL         (43)   // P1.11, D6

////////////////////////////////////////////////////////////////////////////////
// SPI pin definition (the SX1262)

#define SPI_INTERFACES_COUNT 1

#define PIN_SPI_SCK          (45)   // P1.13, D8
#define PIN_SPI_MISO         (46)   // P1.14, D9
#define PIN_SPI_MOSI         (47)   // P1.15, D10
#define PIN_SPI_NSS          (4)    // P0.04, D4

////////////////////////////////////////////////////////////////////////////////
// On-board flash: not used, kept deselected

#define PIN_QSPI_CS          (25)   // P0.25

////////////////////////////////////////////////////////////////////////////////
// Builtin LEDs

#define LED_RED              (26)   // P0.26
#define LED_GREEN            (30)   // P0.30
#define LED_BLUE             (6)    // P0.06
#define PIN_LED              LED_BLUE
#define LED_BUILTIN          PIN_LED
#define LED_STATE_ON         0

////////////////////////////////////////////////////////////////////////////////
// Builtin buttons

#define PIN_BUTTON1          (2)    // P0.02, D0: an optional button to GND
