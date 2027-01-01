// Included by UiHeltec.cpp after UiHelp.inc (MM_TX_TEST on the nodes with the whole-screen pages): the test transmission
// (TxTest.h, docs/en/transmit-test.md). For testing only, so in English in every language. Asked for in the menu of the
// Modules page, then held for 3 s; any press stops it.
namespace txTestUi {
constexpr uint32_t AskMs=30000;
String tuned(){char b[24];snprintf(b,sizeof b,"%.3f MHz",config.frequency);return b;}
void warning(){auto& c=*hardware.canvas;c.fillRect(0,74,128,26,helpUi::Red);helpUi::mid(85,"Use an attenuator,",full::tiny,ColInk);helpUi::mid(96,"never an antenna",full::tiny,ColInk);}
void drawAsk(){
 using namespace helpUi;bar("Test transmit",ColWarn,ColBack);mid(35,"FOR TESTING ONLY",bold,ColWarn);mid(49,tuned(),body,ColInk);
 mid(63,String(config.power)+" dBm for "+String(TxTest::length(0,meshRadio.txTestHot()))+" s",body,ColInk);warning();mid(109,"click: go back",full::tiny,ColDim);foot("hold 3 s: start");}
void drawOn(){
 using namespace helpUi;bar("Transmitting",Red,ColInk);mid(35,"TESTING ONLY",bold,ColWarn);mid(49,tuned()+", "+String(config.power)+" dBm",full::tiny,ColInk);
 mid(65,String(meshRadio.txTest.left(millis()))+" s left",bold,ColInk);warning();foot("press: stop");}
bool draw(){
 if(pairAt||helpAsk||help::active())return false;
 if(!txTestAsk&&!meshRadio.txTest.on())return false;
 {full::Target target;if(meshRadio.txTest.on())drawOn();else drawAsk();}
 full::overlay();return true;}
// True: the key is used up. 0xa5: held for 3 s, after the 0xa3 of the same press.
bool key(int k){
 if(pairAt||helpAsk||help::active())return false;
 if(meshRadio.txTest.on()){if(k==0xa4||k==0xa5)return k==0xa5;meshRadio.stopTxTest();return true;} // 0xa4 (5 s) still asks for help
 if(!txTestAsk)return false;
 if(k==0xa4){txTestAsk=0;return false;}
 if(k==0xa3)txTestArmed=true; // a new press: the one that opened this page never starts it
 else if(k==0xa5){if(!txTestArmed)return true;txTestAsk=0;String why=meshRadio.startTxTest();if(why.length())notice(why);}
 else txTestAsk=0;
 return true;}
void tick(uint32_t now){
 static bool was=false;bool on=meshRadio.txTest.on();
 if(on){txTestAsk=0;menuOpen=false;if(screenOff){screenOff=false;hardware.brightness(config.brightness);}lastInput=now;static uint32_t shown=0;if(now-shown>=250){shown=now;dirty=true;}}
 if(on!=was){was=on;dirty=true;if(!on)notice("Test transmit off");}
 if(txTestAsk&&(help::active()||(now-txTestAsk>=AskMs&&int32_t(now-txTestAsk)>0))){txTestAsk=0;dirty=true;}
}
}
