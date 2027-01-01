# Test transmit

**For testing only. Use an attenuator, never an antenna.**

A steady, unmodulated signal on the node's set frequency and power, so that a spectrum analyser can measure the power, the
frequency and stray signals. LoRa's own short bursts are hard to read. Firmware 0.39.0 and newer, on the boards of this
fork: ESP32-S3 with the XC4392, RAK4631 and both XIAO kits.

With an antenna it would block everyone else on the frequency while it runs. With nothing connected, it can damage the
transmitter.

## Connect it

Node's antenna socket, then a 30 dB attenuator (2 W or more, good for 915 MHz), then the analyser. Add 30 to the reading,
and the loss of the cable. At 10 dBm the analyser should show about -20 dBm.

Set the frequency and the power in the settings first. The XC4392 nodes have 0 to 17 dBm and 20 dBm, but no 18 or 19. They cannot be changed while the test runs.

## Measure with a tinySA Ultra

Written from published descriptions of the analyser, not yet tried with one. Menu names may differ a little.

1. Turn the node off. Take its antenna off. Join socket, 30 dB attenuator, cable and the analyser's **RF** input. Check
   that the connectors really match: an SMA and an RP-SMA one screw together without the middle pin touching.
2. Put the analyser into Ultra mode (CONFIG menu, once; it asks for a code, given on the maker's wiki, tinysa.org). Without
   it, it reads only up to 800 MHz.
3. FREQUENCY: **CENTER** to the node's frequency (916.575 MHz for the Victorian settings), **SPAN** 1 MHz.
4. TRACE: turn on **MAX HOLD**, so that the highest reading stays. Leave the input attenuation on automatic.
5. Turn the node on, set it to **10 dBm** and start the test. One narrow peak appears. Put the marker on it.
6. Power in dBm = reading + 30 + loss of the cable (a few tenths of a dB). The marker's frequency should be within about
   20 kHz of the one set.
7. Clear the max hold, then repeat at 14, 17 and 20 dBm.

| Set power | Expected on the analyser | At the node's socket |
|---|---|---|
| 10 dBm | about -20 dBm | 10 mW |
| 14 dBm | about -16 dBm | 25 mW |
| 17 dBm | about -13 dBm | 50 mW |
| 20 dBm | about -10 dBm | 100 mW |

A difference of 2 or 3 dB is no fault: the analyser, the attenuator and the radio module each have a tolerance. For
harmonics, set CENTER to 1833.15 and then 2749.725 MHz with the same span and compare with the main peak; a strong signal can
also make false ones inside the analyser, so check any you find with more attenuation. To estimate the radiated power, add the
antenna's gain in dBi.

This shows the power and the frequency. It does not show the width of a LoRa signal, because the test signal is a bare carrier.

## Start and stop

- **On the node's screen** (XC3726): Modules page, hold BOOT, **Test transmit...**. Check the frequency and power shown, let
  go, then hold BOOT for 3 seconds. Any press stops it.
- **On the node's own Wi-Fi page**: Settings, Modules, **Start test transmit**, and press it again to confirm. The apps get the
  same button with their next release; until then the RAK4631 and the XIAO nRF52840, which have no Wi-Fi, use USB.
- **Over USB**: `python tools/device.py --port PORT "txtest start 30"`, `"txtest stop"`, and `txtest` for the state as JSON.

It stops by itself after 30 seconds (60 at most, over USB). The node sends and receives nothing meanwhile, and
waiting messages go out afterwards. A call for help ends the test at once.

**At 20 dBm the XC4392 nodes send for 5 seconds only**, then refuse another test at 20 dBm for up to 8 minutes. The SX1276's
datasheet (section 5.4.3) allows that power for 1 % of the time. Set the analyser to hold its maximum, or measure at 17 dBm
or less, where the full 30 seconds are allowed.

Do not install firmware during a test: the radio keeps sending until the node has started again.

Checked by building and in the screen simulator. Not yet confirmed on a board or with an analyser.
It is not a compliance measurement.
