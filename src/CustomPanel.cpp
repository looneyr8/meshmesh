#include "Board.h"
#if defined(MM_BOARD_CUSTOM)
#include "CustomPanel.h"
#include "BoardPins.h"
#include "OledLevel.h"
#include "Palette.h"
#include "PinSetup.h"
#include <Adafruit_SH110X.h>
#include <Adafruit_SSD1306.h>
#include <Adafruit_SSD1351.h>
#include <SPI.h>
#include <Wire.h>
namespace customPanel {
namespace {
Adafruit_SSD1306* ssd1306=nullptr;Adafruit_SH1106G* sh1106=nullptr;Adafruit_SSD1351* ssd1351=nullptr;
bool answers(uint8_t address) {Wire.beginTransmission(address);return Wire.endTransmission()==0;}
}
Adafruit_GFX* begin() {
  if(pinSetup::layout.screen==pinrules::ScreenSsd1351) {
    // Its own SPI bus, not the radio's. Write-only: a missing screen cannot be told from a fitted one.
    static SPIClass bus(HSPI);bus.begin(pins::tftClock,-1,pins::tftData,pins::tftCs);
    ssd1351=new Adafruit_SSD1351(128,128,&bus,pins::tftCs,pins::tftDc,pins::tftReset);ssd1351->begin(16000000);ssd1351->fillScreen(0);return ssd1351;
  }
  if(pinSetup::layout.screen==pinrules::ScreenNone)return nullptr;
  if(pins::oledReset>=0){pinMode(pins::oledReset,OUTPUT);digitalWrite(pins::oledReset,HIGH);delay(1);digitalWrite(pins::oledReset,LOW);delay(10);digitalWrite(pins::oledReset,HIGH);delay(10);}
  const uint8_t address=answers(0x3c)?0x3c:answers(0x3d)?0x3d:0;if(!address)return nullptr;
  if(pinSetup::layout.screen==pinrules::ScreenSsd1306) {
    ssd1306=new Adafruit_SSD1306(128,64,&Wire,pins::oledReset);
    if(!ssd1306->begin(SSD1306_SWITCHCAPVCC,address,true,false)){delete ssd1306;ssd1306=nullptr;return nullptr;}
    ssd1306->clearDisplay();ssd1306->display();return ssd1306;
  }
  sh1106=new Adafruit_SH1106G(128,64,&Wire,pins::oledReset);
  if(!sh1106->begin(address,true)){delete sh1106;sh1106=nullptr;return nullptr;}
  sh1106->clearDisplay();sh1106->display();return sh1106;
}
bool large() {return ssd1351!=nullptr;}
void brightness(uint8_t level) {
  if(ssd1306){if(!level){ssd1306->ssd1306_command(SSD1306_DISPLAYOFF);return;}ssd1306->ssd1306_command(SSD1306_DISPLAYON);oledLevel(level,false,[](uint8_t c){ssd1306->ssd1306_command(c);});}
  else if(sh1106){if(!level){sh1106->oled_command(SH110X_DISPLAYOFF);return;}sh1106->oled_command(SH110X_DISPLAYON);oledLevel(level,true,[](uint8_t c){sh1106->oled_command(c);});}
  else if(ssd1351){ssd1351->enableDisplay(level>0);if(!level)return;uint8_t current=level>>4;ssd1351->sendCommand(SSD1351_CMD_CONTRASTMASTER,&current,1);} // 16 steps of the segment current
}
void show(const uint16_t* px,int top,int rows) {
  if(ssd1351) {
    static uint16_t row[128];ssd1351->startWrite();ssd1351->setAddrWindow(0,top,128,rows);
    for(int y=0;y<rows;y++,px+=128){for(int x=0;x<128;x++)row[x]=px[x]<ColCount?palette565[px[x]]:px[x];ssd1351->writePixels(row,128);}
    ssd1351->endWrite();return;
  }
  auto mono=[&](auto* oled){oled->clearDisplay();for(int y=0;y<rows;y++)for(int x=0;x<128;x++)if(px[y*128+x])oled->drawPixel(x,y,1);oled->display();};
  if(ssd1306)mono(ssd1306);else if(sh1106)mono(sh1106);
}
void clearEdges() {if(ssd1351){ssd1351->fillRect(0,0,128,32,0);ssd1351->fillRect(0,96,128,32,0);}}
}
#endif
