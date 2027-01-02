#pragma once
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
// The call for help (Help.h): its messages and when they go. The messages are plain channel text, so any MeshCore app
// shows them; the tag at the end (#MH, the call's four characters, "-" and a number, "end" or "ok") joins the repeats of a
// call. English on the air whatever the screen's language: other nodes read them.
// No Arduino here: tests/help_rule_test.cpp runs it on a computer.
namespace help {
constexpr unsigned IdSize=5;
constexpr uint32_t NoAge=0xffffffffu; // the age of a position is not known
struct Position {bool known=false;double lat=0,lon=0;uint32_t age=NoAge;}; // age in seconds
inline float metres(double aLat,double aLon,double bLat,double bLon){
  const double k=M_PI/180;double x=(bLon-aLon)*k*cos((aLat+bLat)*0.5*k),y=(bLat-aLat)*k;return float(sqrt(x*x+y*y)*6371000.0);}
constexpr unsigned TextSize=128; // the longest text fits a channel message beside a 24-byte name
inline void callText(char out[TextSize],const char* id,unsigned number,bool practice,const Position& p){
  char where[64]="Position unknown",age[24]="";
  if(p.known){
    if(p.age==NoAge)strcpy(age,"GPS age unknown");else if(p.age<60)strcpy(age,"GPS now");
    else if(p.age<5400)snprintf(age,sizeof age,"GPS %u min ago",unsigned(p.age/60));
    else snprintf(age,sizeof age,"GPS %u h ago",unsigned(p.age/3600>9999?9999:p.age/3600));
    snprintf(where,sizeof where,"My position: %.5f,%.5f (%s)",p.lat,p.lon,age);}
  snprintf(out,TextSize,"%s %s. %s#MH%s-%u",practice?"TEST, no help needed.":"NEED HELP!",where,practice?"":"Please reply. ",id,number);
}
inline void clearText(char out[TextSize],const char* id,bool practice){
  snprintf(out,TextSize,"%s #MH%s-end",practice?"TEST over.":"ALL CLEAR. I am OK, no help needed now.",id);}
inline void answerText(char out[TextSize],const char* id,const char* name){snprintf(out,TextSize,"@[%s] I can help. #MH%s-ok",name,id);}
enum Kind:uint8_t {NoHelp,Call,Practice,Clear,Answer};
struct Message {Kind kind=NoHelp;char id[IdSize]={};unsigned number=0;Position position;};
inline bool parse(const char* text,Message& out){
  out=Message();const char* tag=nullptr;for(const char* at=text;(at=strstr(at,"#MH"));at+=3)tag=at;
  if(!tag||strlen(tag)<9||tag[7]!='-')return false;
  for(int i=0;i<4;i++){char c=tag[3+i];if(!((c>='0'&&c<='9')||(c>='A'&&c<='Z')))return false;out.id[i]=c;}
  const char* end=tag+8;auto starts=[&](const char* with){return !strncmp(text,with,strlen(with));};
  if(!strcmp(end,"ok")){if(!starts("@["))return false;out.kind=Answer;return true;}
  if(!strcmp(end,"end")){if(!starts("ALL CLEAR.")&&!starts("TEST over."))return false;out.kind=Clear;return true;}
  if(strlen(end)>5)return false;
  for(const char* c=end;*c;c++)if(*c<'0'||*c>'9')return false;
  Kind kind=starts("NEED HELP!")?Call:starts("TEST, no help needed.")?Practice:NoHelp;if(kind==NoHelp)return false;
  out.number=unsigned(atoi(end));
  if(const char* at=strstr(text,"My position: ")){char* rest;double lat=strtod(at+13,&rest);
    if(rest!=at+13&&*rest==','){char* last;double lon=strtod(rest+1,&last);
      if(last!=rest+1&&fabs(lat)<=90&&fabs(lon)<=180){Position& p=out.position;p.known=true;p.lat=lat;p.lon=lon;unsigned n=0;
        if(!strncmp(last," (GPS now)",10))p.age=0;else if(sscanf(last," (GPS %u min ago)",&n)==1&&strstr(last,"min ago"))p.age=n*60;
        else if(sscanf(last," (GPS %u h ago)",&n)==1&&strstr(last,"h ago"))p.age=n*3600;}}}
  out.kind=kind;return true;
}
// Seconds between two calls. elapsed: since the call began. reached: a repeater was heard passing the last one on.
inline uint32_t gap(uint32_t elapsed,bool reached,bool practice){
  if(practice)return 60;
  if(elapsed<120)return 120;
  if(!reached&&elapsed<1800)return 120;
  if(elapsed<300)return 180;
  return elapsed<21600?600:1800;
}
struct Due {uint32_t elapsed=0,last=0;bool reached=false,practice=false,fix=false,hadFix=false;float moved=0;}; // last: elapsed at the last call
inline bool callDue(const Due& d){
  uint32_t since=d.elapsed-d.last;
  if(since>=gap(d.last,d.reached,d.practice))return true;
  if(d.practice)return false;
  if(d.fix&&!d.hadFix)return since>=60; // the first fix after a call without one
  return d.fix&&d.moved>=100&&since>=300;
}
// Public: with the first call, then every publicMinutes (0: with every call).
inline bool publicDue(uint32_t elapsed,uint32_t last,bool sent,unsigned publicMinutes){return !sent||elapsed-last>=publicMinutes*60;}
constexpr uint32_t PracticeSeconds=300,Clears=3;
inline uint32_t clearAt(unsigned n){return n==0?0:n==1?60:300;} // seconds after the stop
}
