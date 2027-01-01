 // The test transmission (TxTest.h, UiTxTest.inc): the real screens and rule, no transceiver.
 {auto step=[&](unsigned s){for(unsigned i=0;i<s;i++){fakeMillis+=1000;meshRadio.tick();uiTick();}};auto& t=meshRadio.txTest;
 auto ask=[&]{step(11);uiKey(13);uiKey(0x86);for(int i=0;i<40&&!on("\"page\":\"modules\"");i++)key(13);key(0xa3);key(13);key(0xa3);};
 config.frequency=916.575f;config.power=10;config.dimAfter=15;
 ask();shot("xc4392-txtest-ask");expect("test transmit asks first",previewTxAsk()&&!t.on());
 key(0xa5);expect("the press that chose it does not start it",previewTxAsk()&&!t.on());key(0xa3);expect("a short hold does nothing",!t.on());key(13);expect("a click goes back",!previewTxAsk()&&!t.on());
 ask();step(31);expect("not answered: gone",!previewTxAsk()&&!t.on());
 uiKey(13);ask();key(0xa3);key(0xa5);expect("held again for 3 s: on",t.on());step(5);shot("xc4392-txtest-on");step(20);expect("the screen stays lit",t.on()&&!uiScreenOff());step(6);expect("ends by itself",!t.on());
 ask();key(0xa3);key(0xa5);step(2);key(13);expect("a click stops it",!t.on());
 ask();key(0xa3);key(0xa5);uiKey(0xa3);expect("a hold stops it",!t.on());key(0xa5);key(0xa4);expect("held for 5 s it asks for help",previewHelpAsk());key(13);
 config.power=20;ask();shot("xc4392-txtest-full");key(0xa3);key(0xa5);expect("full power is short",t.on()&&t.left(millis())<=5);step(6);expect("full power ended",!t.on());
 ask();key(0xa3);key(0xa5);expect("full power rests",!t.on());step(510);uiKey(13);ask();key(0xa3);key(0xa5);expect("then it may again",t.on());key(13);config.power=10;config.dimAfter=0;uiKey(0x86);}
