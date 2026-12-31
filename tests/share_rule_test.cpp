// The rule for sending the position by itself (include/ShareRule.h), second by second:
//   g++ -std=c++17 -Wall -Wextra -Iinclude tests/share_rule_test.cpp -o /tmp/share_rule && /tmp/share_rule
#include "ShareRule.h"
#include <cstdio>
#include <cstdlib>
#include <functional>
static int failed=0;
static void expect(const char* what,bool ok,int value){printf("%s %s: %d\n",ok?"ok  ":"FAIL",what,value);if(!ok)failed++;}
struct At {double metres;float hdop=1.2f;bool fix=true;}; // metres north of the start
struct Run {int sends=0,shortest=1<<30;};
static Run run(int seconds,uint32_t start,std::function<At(int)> where,bool ok=true){
 ShareRule r;Run out;int last=-1;
 for(int s=0;s<seconds;s++){uint32_t now=start+uint32_t(s)*1000;At a=where(s);double lat=-33.87+a.metres/111195;
  if(r.ready(now,a.fix,lat,151.21,a.hdop,rand())){r.sent(ok,now,lat,151.21,rand());out.sends++;if(last>=0&&s-last<out.shortest)out.shortest=s-last;last=s;}}
 return out;}
int main(){
 const int hour=3600;Run r=run(hour,1000,[](int){return At{0};});expect("still for an hour",r.sends>=6&&r.sends<=7&&r.shortest>=570,r.sends);
 r=run(hour,1000,[](int s){return At{s*1.4};});expect("walking for an hour",r.sends>=55&&r.sends<=60,r.sends);expect("walking, seconds apart",r.shortest>=60,r.shortest);
 r=run(hour,1000,[](int s){return At{s*0.5};});expect("a slow stroll",r.sends>=28&&r.sends<=36,r.sends);
 r=run(hour,1000,[](int s){return At{s*25.0};});expect("driving stays at once a minute",r.sends<=60&&r.shortest>=60,r.sends);
 r=run(hour,1000,[](int s){return At{20*sin(s/40.0)};});expect("drift of 20 m either way, still",r.sends<=7,r.sends);
 r=run(hour,1000,[](int s){return At{35*sin(s/40.0)};});expect("a wide drift of 35 m: more, not each minute",r.sends<=30,r.sends);
 r=run(hour,1000,[](int s){return At{s>60&&s%30<8?200.0:0.0};});expect("jumps of 8 s",r.sends<=7,r.sends);
 r=run(hour,1000,[](int s){return At{s*1.4,6};});expect("a poor fix",r.sends<=7,r.sends);
 r=run(hour,1000,[](int s){return At{s*1.4,0};});expect("accuracy not known",r.sends<=7,r.sends);
 r=run(hour,1000,[](int s){return At{s*1.4,1.2f,false};});expect("no fix",r.sends==0,r.sends);
 r=run(hour,1000,[](int s){return At{0,1.2f,s>=1800};});expect("a fix after half an hour",r.sends>=3&&r.sends<=4,r.sends);
 r=run(hour,0xffffffffu-1800000u,[](int s){return At{s*1.4};});expect("the clock wraps while walking",r.sends>=55&&r.sends<=60&&r.shortest>=60,r.sends);
 r=run(60,1000,[](int){return At{0};},false);expect("a failed send is tried again",r.sends>=8&&r.shortest>=5,r.sends);
 return failed?1:0;
}
