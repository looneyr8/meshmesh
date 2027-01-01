#pragma once
#include <stdint.h>
// The rule for the test transmission (docs/en/transmit-test.md): a steady carrier to measure, for testing only.
// It always ends by itself. Without Arduino, so that tests/tx_test.cpp checks it.
struct TxTest {
 static constexpr unsigned DefaultSeconds=30,MaxSeconds=60;
 // SX1276 at +20 dBm: its datasheet allows transmitting 1 % of the time, so a short run and then a long rest.
 static constexpr unsigned HotSeconds=5,HotRest=100; // rest: times the seconds it was on
 // The seconds a run takes, 0: not a valid length. asked 0: the default.
 static unsigned length(unsigned asked,bool hot){
  if(asked>MaxSeconds)return 0;
  unsigned n=asked?asked:DefaultSeconds;return hot&&n>HotSeconds?HotSeconds:n;
 }
 bool on() const{return running;}
 unsigned left(uint32_t now) const{return running&&now-at<ms?(ms-(now-at)+999)/1000:0;} // seconds, rounded up
 bool due(uint32_t now) const{return running&&now-at>=ms;}
 unsigned rest(uint32_t now) const{return resting&&now-restAt<restMs?(restMs-(now-restAt)+999)/1000:0;} // seconds before a hot run
 void start(uint32_t now,unsigned seconds,bool high){running=true;hot=high;at=now;ms=uint32_t(seconds)*1000;}
 void stop(uint32_t now){if(!running)return;running=false;if(hot){resting=true;restAt=now;restMs=(now-at)*HotRest;}}
 void tick(uint32_t now){if(resting&&now-restAt>=restMs)resting=false;} // before millis() comes round
 private:
 bool running=false,hot=false,resting=false;uint32_t at=0,ms=0,restAt=0,restMs=0;
};
