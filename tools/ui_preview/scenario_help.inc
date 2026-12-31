 // The call for help (Help.h, UiHelp.inc): the real code with a radio that keeps what it is given.
 {using namespace help;hardware.fsOk=true;config.bootCounter=1;config.dimAfter=0;meshRadio.ready=true;config.role=RoleNormal;strcpy(config.name,"Manymesh-Node-2");
 for(unsigned i=0;i<meshRadio.peerCount;i++){auto& p=meshRadio.peers[i];p.position=false;}meshRadio.historyCount=0;
 auto step=[&](unsigned s){for(unsigned i=0;i<s;i++){fakeMillis+=1000;help::tick();uiTick();}};
 auto isAt=[&](const char* p){return on((std::string("\"page\":\"")+p+"\"").c_str());};
 auto starts=[](const HelpSent& m,const char* s){return m.text.rfind(s,0)==0;};
 auto heardFrom=[&](const char* name,const char* text,uint64_t to){ChatMessage m;m.source=77;m.destination=to;strcpy(m.name,name);strcpy(m.text,text);m.timestamp=time(nullptr);m.id=++nextId;meshRadio.history[meshRadio.historyCount++]=m;notifications::incoming(m);help::incoming(m);};
 uint8_t secret[16];channels::hashtagSecret("#emergency",secret);uint64_t emergency=channels::idOf(secret);channels::hashtagSecret("#manymesh-practice",secret);uint64_t practice=channels::idOf(secret);
 while(meshRadio.channelCount>1)meshRadio.removeChannel(meshRadio.channelList[meshRadio.channelCount-1].id);
 sky.location.valid=true;sky.location.la=-37.81234;sky.location.lo=144.96234;config.gps=true;
 help::begin();step(3);expect("#emergency joined by itself, without a region",meshRadio.channel(emergency)&&!strcmp(meshRadio.channel(emergency)->region,"*")&&meshRadio.channel(practice));
 // A squashed button: one long press only asks.
 uiKey(0x86);while(!isAt("nodes"))key(13);key(0xa3);key(0xa5);expect("3 s alone does nothing",!previewHelpAsk()&&!active());key(0xa4);shot("xc4392-help-ask");expect("asked, nothing sent",previewHelpAsk()&&!active()&&helpSent.empty()&&!on("\"menu\":true"));
 step(25);expect("not answered: gone",!previewHelpAsk()&&!active()&&helpSent.empty());
 key(0xa4);key(13);expect("a click goes back",!previewHelpAsk()&&helpSent.empty());
 key(0xa4);key(0xa3);expect("a short hold does nothing",previewHelpAsk()&&!active());
 key(0xa3);key(0xa5);expect("sent on both channels",active()&&helpSent.size()==2&&helpSent[0].to==emergency&&helpSent[1].to==meshmesh::Broadcast&&helpSent[0].plain&&!helpSent[0].local&&starts(helpSent[0],"NEED HELP! My position: -37.81234,144.96234 (GPS now)"));
 expect("the signed position too",hellos==1);key(0xa4);expect("the same press held on does nothing",active()&&!previewHelpStop());
 shot("xc4392-help-first");while(!uiScreenOff())step(1);expect("dark to save power",active());key(13);expect("a press wakes it",!uiScreenOff()&&active());
 step(300);expect("not reached: every 2 minutes, with the region in turn",helpSent.size()>=4&&!helpSent[2].plain&&helpSent[3].plain&&helpSent[2].to==emergency);
 for(unsigned i=0;i<meshRadio.historyCount;i++)if(meshRadio.history[i].outgoing)meshRadio.history[i].heard=1;
 step(200);size_t before=helpSent.size();step(400);expect("reached: 10 minutes",helpSent.size()==before);key(13);shot("xc4392-help-running");
 step(3600);unsigned everyone=0;for(auto& m:helpSent)if(m.to==meshmesh::Broadcast)everyone++;expect("Public once an hour",everyone==2);expect("the position once an hour",hellos==2);
 // Answers.
 heardFrom("Alex",("@[Manymesh-Node-2] I can help. "+helpSent[0].text.substr(helpSent[0].text.find("#MH"),7)+"-ok").c_str(),emergency);step(1);expect("the screen wakes for an answer",!uiScreenOff()&&reply()&&reply()->canHelp);shot("xc4392-help-answered");
 heardFrom("Kim","Hello all, nice weather",meshmesh::Broadcast);expect("other chat is no answer",!strcmp(reply()->name,"Alex"));
 heardFrom("Sam","@[Manymesh-Node-2] Stay where you are, we are coming up the track from the car park.",meshmesh::Broadcast);step(1);expect("a written answer",!strcmp(reply()->name,"Sam"));key(13);shot("xc4392-help-reply");key(13);
 // No fix: the last place with its age. Then a restart.
 sky.location.valid=false;before=helpSent.size();step(1500);shot("xc4392-help-nofix");expect("the last place, with its age",helpSent.size()>before&&helpSent.back().text.find("-37.81234,144.96234 (GPS ")!=std::string::npos&&helpSent.back().text.find("min ago")!=std::string::npos);
 std::string id=helpSent[0].text.substr(helpSent[0].text.find("#MH"),7);helpRefuse=true;before=helpSent.size();step(700);helpRefuse=false;step(6);expect("a full queue: tried again",helpSent.size()>before);
 before=helpSent.size();help::begin();step(30);expect("after a restart: time to stop it",active()&&view().waiting&&helpSent.size()==before);uiKey(13);uiKey(13);shot("xc4392-help-restarted");step(35);expect("then it goes on, the same call",helpSent.size()>before&&helpSent[before].text.find(id)!=std::string::npos);
 // The all clear.
 key(13);key(0xa5);shot("xc4392-help-stop");expect("asks first",active()&&previewHelpStop());key(13);expect("a click keeps calling",active()&&!previewHelpStop());key(0xa5);step(25);expect("not answered: keeps calling",active()&&!previewHelpStop());
 key(0xa5);before=helpSent.size();key(0xa5);expect("all clear on both",!active()&&helpSent.size()==before+2&&starts(helpSent[before],"ALL CLEAR."));step(1000);expect("three times, then quiet",helpSent.size()==before+6);
 // Practice: its own channel, no repeaters, over by itself.
 sky.location.valid=true;before=helpSent.size();unsigned hello=hellos;uiKey(0x86);key(0xa3);shot("xc4392-help-menu");key(13);key(13);key(0xa3);shot("xc4392-help-practice-ask");expect("practice asks",previewHelpAsk()&&previewHelpPractice());
 key(0xa5);expect("the press that chose it does not send",previewHelpAsk()&&!active()&&helpSent.size()==before);key(0xa3);key(0xa5);shot("xc4392-help-practice");step(400);bool own=helpSent.size()>before;for(size_t i=before;i<helpSent.size();i++)if(helpSent[i].to!=practice||!helpSent[i].local||helpSent[i].text.find("NEED HELP")!=std::string::npos)own=false;
 expect("practice stays on its own channel, in direct range, and ends",own&&!active()&&helpSent.size()==before+6&&hellos==hello&&starts(helpSent.back(),"TEST over."));
 {auto was=helpSent.size();meshRadio.removeChannel(practice);while(meshRadio.channelCount<channels::Max)meshRadio.createChannel(("x"+std::to_string(meshRadio.channelCount)).c_str()),meshRadio.channelList[meshRadio.channelCount-1].id+=meshRadio.channelCount;
  expect("no room: practice refuses rather than use another channel",!start(true)&&helpSent.size()==was);meshRadio.removeChannel(emergency);while(meshRadio.channelCount<channels::Max){meshRadio.channelList[meshRadio.channelCount]=meshRadio.channelList[1];meshRadio.channelList[meshRadio.channelCount].id+=99;meshRadio.channelCount++;}
  expect("no room: a call still goes to Public",start(false)&&helpSent.size()==was+1&&helpSent.back().to==meshmesh::Broadcast);help::stop();step(1000);while(meshRadio.channelCount>1)meshRadio.channelCount--;meshRadio.joinHashtag("#emergency");}
 // Another node calls.
 uiKey(0x86);step(2);heardFrom("Manymesh-Node-3","NEED HELP! My position: -37.80343,144.97357 (GPS 3 min ago). Please reply. #MHQ8R4-1",emergency);step(1);shot("xc4392-help-alert");expect("the alert",previewHelpShown()&&!previewHelpShown()->practice);
 heardFrom("Manymesh-Node-3","NEED HELP! My position: -37.80343,144.97357 (GPS 3 min ago). Please reply. #MHQ8R4-1",meshmesh::Broadcast);unsigned known=0;for(unsigned i=0;i<MaxAlerts;i++)known+=alerts()[i].name[0]!=0;expect("both channels: one alert",known==1);
 key(0xa3);shot("xc4392-help-alert-menu");expect("its menu",on("\"menu\":true"));unsigned was=meshRadio.historyCount;key(0xa3);expect("I can help",meshRadio.historyCount==was+1&&strstr(meshRadio.history[was].text,"@[Manymesh-Node-3] I can help. #MHQ8R4-ok")&&meshRadio.history[was].destination==emergency);step(5);
 key(0xa3);key(13);key(0xa3);expect("on the Nearby page",isAt("nearby")&&!previewHelpShown());step(8);look("xc4392-help-nearby");expect("it stays selected",on("\"nearby_at\":0"));
 uiKey(0x86);step(1);shot("xc4392-help-home");heardFrom("Manymesh-Node-3","NEED HELP! My position: -37.80400,144.97357 (GPS now). Please reply. #MHQ8R4-2",emergency);step(1);expect("a repeat does not open it again",!previewHelpShown()&&fabs(newest()->position.lat+37.804)<1e-6);
 heardFrom("Manymesh-Node-3","ALL CLEAR. I am OK, no help needed now. #MHQ8R4-end",emergency);step(1);shot("xc4392-help-clear");expect("all clear",previewHelpShown()&&previewHelpShown()->over&&!newest());key(13);expect("closed",!previewHelpShown());
 heardFrom("Manymesh-Node-3","NEED HELP! Position unknown. Please reply. #MHQ8R4-3",emergency);step(1);expect("a late copy is not a new call",!previewHelpShown());
 heardFrom("Kim","NEED HELP! Position unknown. Please reply. #MHAAAA-1",emergency);step(1);shot("xc4392-help-alert-nopos");key(13);
 for(int i=0;i<4;i++){char b[90];snprintf(b,sizeof b,"NEED HELP! Position unknown. Please reply. #MHBBB%d-1",i);heardFrom("Someone",b,meshmesh::Broadcast);step(1);key(13);}step(7300);expect("two hours without a call: gone",!newest());
 heardFrom("Manymesh-Node-3","TEST, no help needed. My position: -37.80343,144.97357 (GPS now). #MHCCCC-1",practice);step(1);shot("xc4392-help-alert-practice");expect("practice is marked",previewHelpShown()&&previewHelpShown()->practice);key(13);
 while(!isAt("nodes"))key(13);key(0xa3);key(0xa5);key(0x86);}
