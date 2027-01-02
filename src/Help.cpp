#include "Help.h"
#if MM_HELP
#include "BlobStore.h"
#include "Config.h"
#include "Hardware.h"
#include "NetFind.h"
#include "Notifications.h"
#include "Regions.h"
#if defined(MM_UI_PREVIEW)
static uint32_t esp_random(){return 0x5a7c1;}
#else
#include <esp_system.h>
#endif
#include <time.h>
namespace help {
namespace {
enum State:uint8_t {Idle,Calling,Clearing};
// Kept in flash, so a call goes on after a restart or a change of the battery.
struct Saved {uint8_t state=Idle,practice=0,gpsWasOff=0,clears=0;char id[IdSize]={};uint8_t publicSent=0,placeSent=0,spare=0;
 uint32_t sent=0,elapsed=0,last=0,publicAt=0,placeAt=0,pad0=0;double lat=0,lon=0;uint8_t hadFix=0,pad[7]={};} call;
struct Settings {uint32_t publicMinutes=60;uint8_t joined=0,pad[3]={};} settings;
struct Place {double lat=0,lon=0;uint32_t unixTime=0,pad=0;} place; // the last known position
constexpr uint32_t CallMagic=0x4d4d4831,SettingsMagic=0x4d4d4832,PlaceMagic=0x4d4d4833;
constexpr uint32_t ResumeWait=60000,AlertLife=7200000;
uint32_t since=0,base=0;     // elapsed = base + the seconds since `since`
uint32_t resumeAt=0,retryAt=0,checkAt=0,lastIds[4]={};unsigned nextId=0;
uint32_t placeAt=0,placeSaved=0;bool placeKnown=false,placeNow=false,placeStored=false;double storedLat=0,storedLon=0; // placeNow: placeAt counts, the fix is of this run
bool wake=false,joinTried=false;Reply answered;Alert list[MaxAlerts];
void save(){blob::save("/meshmesh/help",CallMagic,call);}
uint32_t elapsed(){return base+(millis()-since)/1000;}
// Practice has a channel of its own, which other apps do not open: a trial never shows on #emergency or Public.
const char* const EmergencyTag="#emergency";const char* const PracticeTag="#manymesh-practice";
uint64_t joined(const char* tag){uint8_t key[16];channels::hashtagSecret(tag,key);uint64_t id=channels::idOf(key);return meshRadio.channel(id)?id:0;}
uint64_t emergency(){return joined(EmergencyTag);}
// Shared by everyone, whatever their region.
void join(const char* tag){uint64_t id=0;if(meshRadio.joinHashtag(tag,&id)==MeshRadio::ChannelAdded)meshRadio.setChannelRegion(id,regions::Unscoped);}
uint64_t target(){if(call.practice)return joined(PracticeTag);uint64_t id=emergency();return id?id:meshmesh::Broadcast;}
Position current(){Position p;if(!placeKnown)return p;p.known=true;p.lat=place.lat;p.lon=place.lon;uint32_t now=time(nullptr);
 if(placeNow)p.age=(millis()-placeAt)/1000;else if(MeshRadio::clockSet()&&place.unixTime&&now>=place.unixTime)p.age=now-place.unixTime;return p;}
void follow(){
 if(!hardware.gpsFix())return;
 place.lat=hardware.gps.location.lat();place.lon=hardware.gps.location.lng();place.unixTime=MeshRadio::clockSet()?uint32_t(time(nullptr)):0;placeAt=millis();placeKnown=placeNow=true;
 // Flash wears: a new place every ten minutes at most.
 if(placeStored&&(millis()-placeSaved<600000||metres(storedLat,storedLon,place.lat,place.lon)<100))return;
 placeStored=true;placeSaved=millis();storedLat=place.lat;storedLon=place.lon;blob::save("/meshmesh/lastplace",PlaceMagic,place);
}
bool reached(){ // a repeater passed on one of the last messages
 for(unsigned i=0;i<meshRadio.historyCount;i++){const auto& m=meshRadio.history[i];if(!m.outgoing||!m.heard)continue;for(uint32_t id:lastIds)if(id&&m.id==id&&m.session==config.bootCounter)return true;}return false;}
void sent(uint32_t id){lastIds[nextId]=id;nextId=(nextId+1)%4;}
void idle(){bool off=call.gpsWasOff;call=Saved();save();if(off&&!config.gps)hardware.setGps(false);}
// Every second message carries the node's region, if it has one: repeaters may drop messages without a region, or not know ours.
bool send(const char* text,uint64_t to,bool local){uint32_t id=meshRadio.sendHelp(text,to,local,!((call.state==Calling?call.sent:call.clears)&1));if(id)sent(id);return id;}
void callNow(){
 bool fix=hardware.gpsFix();char text[TextSize];callText(text,call.id,call.sent+1,call.practice,current());uint32_t at=elapsed();
 uint64_t channel=target();bool everyone=!call.practice&&publicDue(at,call.publicAt,call.publicSent,settings.publicMinutes);
 if(!send(text,channel,call.practice)){retryAt=millis()+5000;return;}
 if(everyone){
  if(channel==meshmesh::Broadcast||send(text,meshmesh::Broadcast,false)){call.publicSent=1;call.publicAt=at;}}
 // The node's own signed position, for the maps of other apps: with the first fix, then hourly.
 if(fix&&!call.practice&&(!call.placeSent||at-call.placeAt>=3600)&&meshRadio.sendHello()){call.placeSent=1;call.placeAt=at;}
 call.sent++;call.last=at;call.elapsed=at;call.hadFix=fix;if(fix){call.lat=place.lat;call.lon=place.lon;}
 save();meshRadio.dirty=true;
}
void clearNow(){
 char text[TextSize];clearText(text,call.id,call.practice);uint64_t channel=target();
 if(!send(text,channel,call.practice)){retryAt=millis()+5000;return;}
 if(channel!=meshmesh::Broadcast&&!call.practice)send(text,meshmesh::Broadcast,false);
 call.clears++;call.elapsed=elapsed();if(call.practice||call.clears>=Clears)idle();else save();
}
}
void begin(){
 if(!blob::load("/meshmesh/helpset",SettingsMagic,settings)||(settings.publicMinutes&&settings.publicMinutes!=60))settings=Settings();
 if(blob::load("/meshmesh/lastplace",PlaceMagic,place)&&fabs(place.lat)<=90&&fabs(place.lon)<=180){placeKnown=placeStored=true;storedLat=place.lat;storedLon=place.lon;}
 if(!blob::load("/meshmesh/help",CallMagic,call)||call.state>Clearing||call.id[4])call=Saved();
 since=millis();base=call.elapsed;
 if(call.state==Calling&&call.practice)call=Saved();
 if(call.state!=Idle){resumeAt=millis()+ResumeWait;if(!config.gps)hardware.setGps(true);wake=true;} // time to stop it, when it is long over
}
void tick(){
 uint32_t now=millis();if(now-checkAt<250)return;checkAt=now;
 if(config.role!=RoleNormal)return;
 follow();
 for(auto& a:list)if(a.name[0]&&now-a.at>AlertLife)a=Alert();
 if(!meshRadio.ready)return;
 // Once: the owner may leave the channel afterwards.
 if(!settings.joined&&!joinTried&&now>5000){joinTried=true;join(EmergencyTag);join(PracticeTag);if(emergency()){settings.joined=1;blob::save("/meshmesh/helpset",SettingsMagic,settings);}}
 if(call.state==Idle||netfind::running())return;
 if(resumeAt){if(int32_t(now-resumeAt)<0)return;resumeAt=0;if(call.state==Calling){callNow();return;}}
 if(retryAt){if(int32_t(now-retryAt)<0)return;retryAt=0;}
 uint32_t at=elapsed();
 if(call.state==Clearing){if(at>=clearAt(call.clears))clearNow();return;}
 if(call.practice&&at>=PracticeSeconds){stop();return;}
 if(!call.sent){callNow();return;}
 Due d;d.elapsed=at;d.last=call.last;d.reached=reached();d.practice=call.practice;d.fix=hardware.gpsFix();d.hadFix=call.hadFix;d.moved=d.fix&&call.hadFix?metres(call.lat,call.lon,place.lat,place.lon):0;
 if(callDue(d))callNow();
}
bool start(bool practice){
 if(config.role!=RoleNormal||!meshRadio.ready||call.state==Calling)return false;
 bool off=call.gpsWasOff||!config.gps;netfind::stop();if(practice){if(!joined(PracticeTag))join(PracticeTag);if(!joined(PracticeTag))return false;}else if(!emergency())join(EmergencyTag);
 call=Saved();call.state=Calling;call.practice=practice;call.gpsWasOff=off;if(!config.gps)hardware.setGps(true);
 static const char set[]="0123456789ABCDEFGHJKLMNPQRSTUVWX";uint32_t r=esp_random();for(int i=0;i<4;i++){call.id[i]=set[r&31];r>>=5;}
 since=millis();base=0;resumeAt=retryAt=0;memset(lastIds,0,sizeof lastIds);answered=Reply();save();checkAt=millis()-250;tick();return true;
}
void stop(){if(call.state!=Calling)return;
 if(!call.sent){idle();return;} // nobody has heard of it
 call.state=Clearing;call.clears=0;call.elapsed=0;since=millis();base=0;resumeAt=retryAt=0;save();checkAt=millis()-250;tick();}
bool active(){return call.state==Calling;}
bool practising(){return call.state==Calling&&call.practice;}
View view(){View v;v.sent=call.sent;v.waiting=resumeAt!=0;v.fix=hardware.gpsFix();v.position=current();v.reached=reached();
 uint32_t at=elapsed(),next=gap(call.last,v.reached,call.practice);v.lastAgo=at-call.last;v.nextIn=v.waiting?uint32_t(max(int32_t(0),int32_t(resumeAt-millis())))/1000:next>v.lastAgo?next-v.lastAgo:0;return v;}
const Reply* reply(){return answered.name[0]?&answered:nullptr;}
Alert* alerts(){return list;}
Alert* newest(){Alert* best=nullptr;for(auto& a:list)if(a.name[0]&&!a.over&&(!best||int32_t(a.at-best->at)>0))best=&a;return best;}
Alert* pendingAlert(){for(auto& a:list)if(a.name[0]&&!a.shown)return &a;return nullptr;}
uint32_t positionAge(const Alert& a){return !a.position.known||a.position.age==NoAge?NoAge:a.position.age+(millis()-a.at)/1000;}
bool answer(Alert& a){char text[TextSize];answerText(text,a.id,a.name);return meshRadio.sendMessage(text,meshRadio.channel(a.channel)?a.channel:meshmesh::Broadcast);}
bool take(){bool v=wake;wake=false;return v;}
void incoming(const ChatMessage& m){
 if(m.outgoing)return;Message got;bool tagged=parse(m.text,got),ours=tagged&&call.state!=Idle&&!strcmp(got.id,call.id);
 if(call.state==Calling){
  bool can=ours&&got.kind==Answer;
  if(can||(!tagged&&(m.destination==meshRadio.nodeId||notifications::mentioned(m.text,config.name,"")))){
   strlcpy(answered.name,m.name,sizeof answered.name);strlcpy(answered.text,m.text,sizeof answered.text);answered.at=millis();answered.canHelp=can;wake=true;return;}}
 if(!tagged||ours||got.kind==Answer||!channels::isChannel(m.destination)||!m.name[0])return;
 Alert* a=nullptr;for(auto& x:list)if(x.name[0]&&!strcmp(x.name,m.name)&&!strcmp(x.id,got.id))a=&x;
 if(got.kind==Clear){if(a&&!a->over){a->over=true;a->shown=false;a->at=millis();wake=true;}return;} // an all clear of a call not heard is no news
 bool fresh=!a;
 if(!a){for(auto& x:list)if(!x.name[0]){a=&x;break;}
  if(!a){a=&list[0];for(auto& x:list)if(x.over!=a->over?x.over:int32_t(a->at-x.at)>0)a=&x;}
  *a=Alert();strlcpy(a->name,m.name,sizeof a->name);strcpy(a->id,got.id);}
 if(a->over)return; // a late copy
 if(got.position.known||fresh)a->position=got.position;
 a->practice=got.kind==Practice;a->at=millis();if(m.destination!=meshmesh::Broadcast||!a->channel)a->channel=m.destination;
 Peer& p=a->peer;strlcpy(p.name,a->name,sizeof p.name);p.type=1;p.position=a->position.known;p.latitude=a->position.lat;p.longitude=a->position.lon;p.heard=true;p.seen=a->at;
 p.positionAt=a->at|1;p.id=0;for(const char* c=a->id;*c;c++)p.id=p.id<<8|uint8_t(*c);p.id|=0xFE00000000000000ULL;
 if(fresh)wake=true;
}
unsigned publicMinutes(){return settings.publicMinutes;}
bool setPublicMinutes(unsigned minutes){if(minutes&&minutes!=60)return false;Settings old=settings;settings.publicMinutes=minutes;if(blob::save("/meshmesh/helpset",SettingsMagic,settings))return true;settings=old;return false;}
String command(const String& line){
 String a=line.substring(8);a.trim();
 if(a=="start"||a=="practice")return start(a=="practice")?"OK help call started":active()?"ERR help call already running":"ERR help call: the normal mode and a working radio";
 if(a=="stop"){if(!active())return "ERR no help call";stop();return "OK all clear";}
 if(a=="public 0"||a=="public 60")return setPublicMinutes(a.substring(7).toInt())?"OK saved":"ERR settings storage";
 if(a.length())return "ERR needhelp start|practice|stop|public 0|60";
 DynamicJsonDocument d(2048);d["active"]=active();d["practice"]=practising();d["clearing"]=call.state==Clearing;d["public_minutes"]=settings.publicMinutes;d["emergency"]=emergency()!=0;
 if(active()){View v=view();d["sent"]=v.sent;d["last_ago"]=v.lastAgo;d["next_in"]=v.nextIn;d["reached"]=v.reached;d["fix"]=v.fix;}
 Position p=current();if(p.known&&p.age!=NoAge)d["position_age"]=p.age;d["position"]=p.known;
 if(const Reply* r=reply()){JsonObject j=d.createNestedObject("reply");j["name"]=r->name;j["text"]=r->text;j["can_help"]=r->canHelp;j["age"]=(millis()-r->at)/1000;}
 JsonArray others=d.createNestedArray("alerts");
 for(auto& x:list)if(x.name[0]){JsonObject j=others.createNestedObject();j["name"]=x.name;j["id"]=x.id;j["practice"]=x.practice;j["over"]=x.over;j["age"]=(millis()-x.at)/1000;if(x.position.known){j["latitude"]=x.position.lat;j["longitude"]=x.position.lon;uint32_t n=positionAge(x);if(n!=NoAge)j["position_age"]=n;}}
 String s;serializeJson(d,s);return s;
}
}
#endif
