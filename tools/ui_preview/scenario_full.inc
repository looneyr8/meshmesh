static void scenario(){
 // The PCB nodes with the XC3726: the logo for two seconds, then the full-screen home page; no boot choice.
 auto expect=[](const char* what,bool ok){if(!ok){printf("FAIL %s: %s\n",what,uiStatus().c_str());exit(1);}};
 auto on=[](const char* part){return uiStatus().indexOf(part)>=0;};
 auto top=[]{for(int i=0;i<32*128;i++)if(panel[i])return true;return false;}; // something above the 128x64 canvas
 meshRadio.historyCount=0;strcpy(config.name,"Manymesh-Node-1");config.frequency=915.075f;
 uiLogo();uiBegin();uiTick();save(outDir+"/xc4392-logo.ppm");uint16_t logoPixel=panel[64*128+64];expect("the logo in colour",logoPixel>0xf000);
 fakeMillis+=1500;uiTick();expect("the logo stays",panel[64*128+64]==logoPixel&&!on("\"page\":\"role\""));
 fakeMillis+=600;uiTick();expect("then the home page",panel[64*128+64]!=logoPixel&&on("\"page\":\"home\""));shot("xc4392-empty");
 uiLogo();uiBegin();uiKey(13);uiTick();fakeMillis+=1000;uiTick();expect("a press skips the logo and nothing else",panel[64*128+64]!=logoPixel&&on("\"page\":\"home\""));
 auto incoming=[](const char* name,const char* text,uint64_t to){ChatMessage m;m.source=peerId(0);m.destination=to;strcpy(m.name,name);strcpy(m.text,text);m.timestamp=time(nullptr);m.id=++nextId;meshRadio.history[meshRadio.historyCount++]=m;notifications::incoming(m);};
 incoming("Alex","Can you hear me on channel 2? Signal is good up here.",meshRadio.nodeId);shot("xc4392-unread");expect("unread, no popup over it",on("\"unread\":1")&&top());
 incoming("Someone with a long name","A longer message \xf0\x9f\x98\x80 that needs more than three rows, so that the screen turns to its next page after four seconds.",meshmesh::Broadcast);shot("xc4392-long");
 for(int i=0;i<4;i++)tick();shot("xc4392-long-2");
 key(0xa3);if(on("\"menu\":true")){shot("xc4392-menu");key(0x86);}else shot("xc4392-notice");
 for(int i=0;i<12;i++)tick();
 while(!on("\"page\":\"messages\""))key(13);shot("xc4392-messages");expect("messages over the whole screen",top());
 key(0x86);for(int i=0;i<2;i++)tick();shot("xc4392-read");expect("read",on("\"unread\":0")&&top());
 meshRadio.ready=false;meshRadio.radioError=-2;meshRadio.dirty=true;shot("xc4392-fault");meshRadio.ready=true;
 config.role=RoleRepeater;meshRadio.dirty=true;shot("xc4392-repeater");expect("a repeater's home is centred",!top());config.role=RoleNormal;
 meshRadio.dirty=true;tick();
 // Pairing: the PIN by itself, over a message that has just come and with the screen off; the page before it afterwards.
 config.dimAfter=30;for(int i=0;i<40;i++)tick();expect("the screen is off",uiScreenOff());
 while(!on("\"page\":\"nodes\""))key(13);for(int i=0;i<40;i++)tick();expect("off on Nodes",uiScreenOff());
 incoming("Alex","Hello",meshRadio.nodeId);pinAsked=true;shot("xc4392-pin");expect("the PIN on the lit screen",on("\"page\":\"ble\"")&&!uiScreenOff()&&top());
 incoming("Alex","Over it?",meshRadio.nodeId);for(int i=0;i<3;i++)tick();shot("xc4392-pin-2");expect("nothing covers it",top());
 for(int i=0;i<40;i++)tick();expect("it stays lit",on("\"page\":\"ble\"")&&!uiScreenOff());
 pairDone=true;tick();expect("paired: back",on("\"page\":\"nodes\""));
 pinAsked=true;tick();for(int i=0;i<62;i++)tick();expect("not paired within a minute: back",on("\"page\":\"nodes\""));
 pinAsked=true;tick();key(13);expect("a press closes it",on("\"page\":\"nodes\""));
 // Nearby: nodes by direction and distance, only with a GPS lock; the selected one advances by itself or stays.
 auto look=[](const char* name){meshRadio.dirty=true;shot(name);};
 config.dimAfter=0;auto& sky=hardware.gps;sky.location.valid=false;sky.sentences=0;config.gps=true;
 for(unsigned i=0;i<meshRadio.peerCount;i++){auto& p=meshRadio.peers[i];p.position=false;p.positionAt=0;}
 for(int i=0;i<10;i++)tick();
 while(!on("\"page\":\"nearby\""))key(13);
 look("xc4392-nearby-nogps");expect("nothing without a lock",on("\"nearby\":0")&&top());
 sky.sentences=120;sky.satellites.v=5;look("xc4392-nearby-wait");
 sky.location.valid=true;sky.location.la=-33.87;sky.location.lo=151.21;look("xc4392-nearby-empty");
 auto place=[](int i,const char* name,int type,float metres,float deg,uint32_t age){auto& p=meshRadio.peers[i];strcpy(p.name,name);p.type=type;p.position=true;p.positionAt=age?fakeMillis-age:0;
  p.latitude=-33.87f+metres*cosf(deg*M_PI/180)/111195;p.longitude=151.21f+metres*sinf(deg*M_PI/180)/(111195*cosf(33.87f*M_PI/180));};
 place(0,"Manymesh-Node-3",1,420,48,120000);look("xc4392-nearby-one");expect("one node",on("\"nearby\":1")&&on("\"nearby_at\":0"));place(1,"Alex",1,480,205,60000);look("xc4392-nearby");
 place(2,"Hill Repeater",2,12400,292,360000);place(3,"Repeater B",2,16500,20,400000);place(4,"Repeater D",2,18000,115,0);
 uiKey(13);tick();while(!on("\"page\":\"nearby\""))key(13);expect("the nearest first",on("\"nearby_at\":0"));
 for(int i=0;i<30&&!on("\"nearby_at\":2");i++)tick();expect("the next by itself",on("\"nearby_at\":2"));look("xc4392-nearby-far");
 place(5,"Right here",1,4,10,1000);look("xc4392-nearby-close");uiKey(13);tick();while(!on("\"page\":\"nearby\""))key(13);look("xc4392-nearby-close");
 key(0xa3);expect("a menu",on("\"menu\":true"));look("xc4392-nearby-menu");
 key(13);key(0xa3);expect("sharing on",config.sharePosition);look("xc4392-nearby-shared");
 key(0xa3);key(13);key(13);key(0xa3);for(int i=0;i<20;i++)tick();expect("stays on the node",on("\"nearby_at\":0"));
 key(0xa3);key(13);key(0xa3);expect("sharing off",!config.sharePosition);for(int i=0;i<20;i++)tick();
 while(!on("\"page\":\"gps\""))key(13);look("xc4392-gps");expect("GPS over the whole screen",top());
 // The everyday pages, each state; the games and tools are still centred.
 auto go=[&](const char* name){std::string want=std::string("\"page\":\"")+name+"\"";for(int i=0;i<40&&!on(want.c_str());i++)key(13);expect(name,on(want.c_str()));for(int i=0;i<5;i++)tick();};
 auto whole=[&](const char* name){look(name);expect(name,top());};
 sky.location.valid=false;look("xc4392-gps-wait");sky.sentences=0;look("xc4392-gps-nodata");config.gps=false;look("xc4392-gps-off");config.gps=true;sky.sentences=120;sky.location.valid=true;
 go("nodes");for(unsigned i=0;i<meshRadio.peerCount;i++){whole(("xc4392-node-"+std::to_string(i)).c_str());key(0xa3);if(!i)whole("xc4392-node-menu");key(0xa3);if(!i)whole("xc4392-node-menu-next");for(int k=0;k<12;k++)tick();expect("menu closed",on("\"menu\":false"));} // the first action: the next node
 {unsigned had=meshRadio.peerCount;meshRadio.peerCount=0;whole("xc4392-nodes-none");meshRadio.peerCount=had;}
 {auto& m=meshRadio.history[meshRadio.historyCount++];m=ChatMessage();m.outgoing=true;m.source=meshRadio.nodeId;m.destination=peerId(0);m.status=ChatMessage::Delivered;strcpy(m.name,"Manymesh-Node-1");strcpy(m.text,"Loud and clear. On my way up now.");m.timestamp=time(nullptr);m.id=++nextId;}
 go("messages");whole("xc4392-message-sent");meshRadio.history[meshRadio.historyCount-1].status=ChatMessage::Failed;whole("xc4392-message-failed");
 key(0xa3);whole("xc4392-messages-menu");for(int i=0;i<5;i++)key(13);whole("xc4392-messages-menu-2");for(int i=0;i<12;i++)tick();
 go("nodes");config.notifyPopup=1;incoming("Alex","Can you hear me on channel 2? Signal is good up here.",meshRadio.nodeId);whole("xc4392-popup");expect("the popup",on("\"popup\":true"));for(int i=0;i<9;i++)tick();whole("xc4392-node-mail");
 go("quick");whole("xc4392-quick-closed");key(0xa3);whole("xc4392-quick-to");key(0xa3);whole("xc4392-quick-targets");key(13);whole("xc4392-quick-targets-2");key(0xa3);key(13);whole("xc4392-quick-first");for(int i=0;i<3;i++)key(13);whole("xc4392-quick-later");
 while(!on(("\"quick_row\":"+std::to_string(quickSend::Count+1)).c_str()))key(13);whole("xc4392-quick-exit");key(0xa3);expect("out of quick send",on("\"app_open\":false"));
 bleOn=false;go("ble");whole("xc4392-ble-off");bleOn=true;whole("xc4392-ble");wifiOn=false;go("wifi");whole("xc4392-wifi-off");wifiOn=true;whole("xc4392-wifi");wifiOn=false;
 go("modules");whole("xc4392-modules");go("settings");whole("xc4392-settings");key(0xa3);whole("xc4392-settings-menu");
 key(0xa3);expect("the radio editor",on("\"page\":\"radio\""));whole("xc4392-radio");key(0xa3);key(13);whole("xc4392-radio-freq");key(0xa3);key(0xa3);key(0xa3);key(0xa3);expect("digits done",on("\"radio_editing\":false"));
 key(13);key(13);key(0xa3);key(13);whole("xc4392-radio-sf");key(0xa3);while(!on("\"radio_row\":13"))key(13);whole("xc4392-radio-end");key(0xa3);expect("left without saving",on("\"page\":\"settings\""));
#include "scenario_help.inc"
#include "scenario_txtest.inc"
}
