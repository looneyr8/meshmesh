#pragma once
#include <math.h>
#include <stdint.h>
// When the position is sent by itself (MeshRadio::tick): soon after it is turned on or the first fix, then every ten
// minutes or so, and sooner on the move: 50 m from the place sent last, at most once a minute (about 1% of the airtime
// at SF9/125 kHz). A position that wanders while the node stands still must not count as a move: the fix has to be
// good and to stay that far away for ten seconds. No Arduino here: tests/share_rule_test.cpp runs it on a computer.
struct ShareRule {
  static constexpr uint32_t Still=570000,Spread=60000,Moving=60000,Settle=10000,Retry=5000;
  static constexpr float Far=50,GoodHdop=3;
  uint32_t due=0,sentAt=0,farSince=0;double lat=0,lon=0;bool placed=false;
  static float metres(double aLat,double aLon,double bLat,double bLon){
    const double k=M_PI/180;double x=(bLon-aLon)*k*cos((aLat+bLat)*0.5*k),y=(bLat-aLat)*k;return float(sqrt(x*x+y*y)*6371000.0);}
  void reset(){*this=ShareRule();}
  // Call often. hdop 0: not known. random: any number, it keeps two nodes from sending together each time.
  bool ready(uint32_t now,bool fix,double la,double lo,float hdop,uint32_t random){
    if(!due){due=(now+3000+random%5000)|1;return false;}
    if(!fix){farSince=0;return false;}
    if(int32_t(now-due)>=0)return true;
    if(!placed||hdop<=0||hdop>GoodHdop||metres(lat,lon,la,lo)<Far){farSince=0;return false;}
    if(!farSince)farSince=now|1;
    return now-sentAt>=Moving&&int32_t(now-farSince)>=int32_t(Settle);
  }
  void sent(bool ok,uint32_t now,double la,double lo,uint32_t random){
    farSince=0;if(!ok){due=(now+Retry)|1;return;}
    sentAt=now;lat=la;lon=lo;placed=true;due=(now+Still+random%Spread)|1;
  }
};
