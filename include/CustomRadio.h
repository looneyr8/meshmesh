#pragma once
// The radio of a custom board: an SX1262 or an SX1276 on the chosen pins, with the calls MeshRadio makes of a RadioLib
// class. Without a chosen radio nothing is sent or received and every call says so.
#include <RadioLib.h>
#include "PinSetup.h"
class CustomRadio {
  SX1262* sx1262=nullptr;SX1276* sx1276=nullptr;PhysicalLayer* chip=nullptr;
 public:
  uint32_t irqTxDone=0,irqPreamble=0,irqRxDone=0;
  bool fitted() const {return pinSetup::layout.radio!=pinrules::RadioNone;}
  int16_t begin(float frequency,float bandwidth,uint8_t sf,uint8_t cr,int8_t power,uint16_t preamble) {
    if(!fitted())return RADIOLIB_ERR_CHIP_NOT_FOUND;
    if(!chip){
      Module* module=new Module(pins::radioCs,pins::radioIrq,pins::radioReset,pins::radioBusy,SPI);
      if(pinSetup::layout.radio==pinrules::RadioSx1262){
        chip=sx1262=new SX1262(module);
        irqTxDone=RADIOLIB_SX126X_IRQ_TX_DONE;irqPreamble=RADIOLIB_SX126X_IRQ_PREAMBLE_DETECTED;irqRxDone=RADIOLIB_SX126X_IRQ_RX_DONE;
      }else{ // no preamble flag in LoRa mode; a valid header marks a packet being received
        chip=sx1276=new SX1276(module);
        irqTxDone=RADIOLIB_SX127X_CLEAR_IRQ_FLAG_TX_DONE;irqPreamble=RADIOLIB_SX127X_CLEAR_IRQ_FLAG_VALID_HEADER;irqRxDone=RADIOLIB_SX127X_CLEAR_IRQ_FLAG_RX_DONE;
      }
    }
    int16_t error;
    if(sx1262){
      error=sx1262->begin(frequency,bandwidth,sf,cr,RADIOLIB_SX126X_SYNC_WORD_PRIVATE,power,preamble,pins::radioTcxo);if(error)return error;
      sx1262->setCurrentLimit(140);if(pins::radioRxEn>=0)sx1262->setRfSwitchPins(pins::radioRxEn,RADIOLIB_NC);
      sx1262->setRxBoostedGainMode(true);
    }else{
      error=sx1276->begin(frequency,bandwidth,sf,cr,RADIOLIB_SX127X_SYNC_WORD,power,preamble,0);if(error)return error;
      sx1276->setCurrentLimit(120);sx1276->setCRC(true);
    }
    return 0;
  }
  int16_t listen() {
    if(!chip)return RADIOLIB_ERR_CHIP_NOT_FOUND;
    if(sx1276)return sx1276->startReceive(); // fixed DIO pins: only RX done (DIO0) is used, CRC is checked by readData
    constexpr uint32_t mask=(1UL<<RADIOLIB_IRQ_RX_DONE)|(1UL<<RADIOLIB_IRQ_CRC_ERR)|(1UL<<RADIOLIB_IRQ_HEADER_ERR)|(1UL<<RADIOLIB_IRQ_TIMEOUT);
    return sx1262->startReceive(UINT32_MAX,RADIOLIB_IRQ_RX_DEFAULT_FLAGS,mask);
  }
  // Listens for a signal for a few milliseconds and then raises the packet signal: the wiring check, nothing is sent.
  int16_t scan() {return chip?chip->startChannelScan():RADIOLIB_ERR_CHIP_NOT_FOUND;}
  int16_t standby() {return chip?chip->standby():RADIOLIB_ERR_CHIP_NOT_FOUND;}
  int16_t sleep() {return chip?chip->sleep():RADIOLIB_ERR_CHIP_NOT_FOUND;}
  int16_t setOutputPower(int8_t dbm) {return chip?chip->setOutputPower(dbm):RADIOLIB_ERR_CHIP_NOT_FOUND;}
  int16_t startTransmit(const uint8_t* data,size_t size) {return chip?chip->startTransmit(data,size):RADIOLIB_ERR_CHIP_NOT_FOUND;}
  int16_t finishTransmit() {return chip?chip->finishTransmit():RADIOLIB_ERR_CHIP_NOT_FOUND;}
  int16_t readData(uint8_t* data,size_t size) {return chip?chip->readData(data,size):RADIOLIB_ERR_CHIP_NOT_FOUND;}
  size_t getPacketLength() {return chip?chip->getPacketLength():0;}
  uint32_t getIrqFlags() {return chip?chip->getIrqFlags():0;}
  float getRSSI() {return chip?chip->getRSSI():0;}
  float getSNR() {return chip?chip->getSNR():0;}
  uint32_t getTimeOnAir(size_t size) {return chip?chip->getTimeOnAir(size):0;}
  void setPacketReceivedAction(void (*action)()) {if(chip)chip->setPacketReceivedAction(action);}
};
