// The call for help (include/HelpRule.h): its texts and timing.
//   g++ -std=c++17 -Wall -Wextra -Iinclude tests/help_rule_test.cpp -o /tmp/help_rule && /tmp/help_rule
#include "HelpRule.h"
#include <functional>
#include <vector>
using namespace help;
static int failed=0;
static void expect(const char* what,bool ok){printf("%s %s\n",ok?"ok  ":"FAIL",what);if(!ok)failed++;}
static std::vector<uint32_t> run(uint32_t seconds,std::function<Due(uint32_t)> at){
 std::vector<uint32_t> out={0};uint32_t last=0;bool had=at(0).fix;
 for(uint32_t s=1;s<=seconds;s++){Due d=at(s);d.elapsed=s;d.last=last;d.hadFix=had;if(callDue(d)){out.push_back(s);last=s;had=d.fix;}}
 return out;}
static Due with(bool reached,bool fix=true,float moved=0,bool practice=false){Due d;d.reached=reached;d.fix=fix;d.moved=moved;d.practice=practice;return d;}
int main(){
 char text[TextSize];Message m;Position p;p.known=true;p.lat=-33.71234;p.lon=150.31234;p.age=185;
 callText(text,"H7K2",4,false,p);puts(text);
 expect("the text of the design",!strcmp(text,"NEED HELP! My position: -33.71234,150.31234 (GPS 3 min ago). Please reply. #MHH7K2-4"));
 expect("read back",parse(text,m)&&m.kind==Call&&!strcmp(m.id,"H7K2")&&m.number==4&&m.position.known&&fabs(m.position.lat+33.71234)<1e-6&&fabs(m.position.lon-150.31234)<1e-6&&m.position.age==180);
 p.age=5;callText(text,"H7K2",1,false,p);expect("a fix now",parse(text,m)&&m.position.age==0);
 p.age=3*3600;callText(text,"H7K2",1,false,p);expect("hours old",parse(text,m)&&m.position.age==3*3600);
 p.age=NoAge;callText(text,"H7K2",1,false,p);expect("age not known",parse(text,m)&&m.position.known&&m.position.age==NoAge);
 callText(text,"H7K2",1,false,Position());expect("no position",parse(text,m)&&m.kind==Call&&!m.position.known);
 callText(text,"H7K2",1,true,p);expect("practice is not a call",parse(text,m)&&m.kind==Practice&&!strstr(text,"NEED HELP"));
 clearText(text,"H7K2",false);expect("all clear",parse(text,m)&&m.kind==Clear);clearText(text,"H7K2",true);expect("practice over",parse(text,m)&&m.kind==Clear);
 answerText(text,"H7K2","A name of 24 bytes, full");expect("an answer",strlen(text)<TextSize-1&&parse(text,m)&&m.kind==Answer);
 p.lat=-89.99999;p.lon=-179.99999;p.age=0xfffffff0u;callText(text,"H7K2",99999,true,p);size_t a=strlen(text);callText(text,"H7K2",99999,false,p);
 expect("the longest fits beside a 24-byte name",a<=134&&strlen(text)<=134&&strlen(text)<TextSize-1&&parse(text,m)&&m.number==99999);
 for(const char* bad:{"","hello","#MH","#MHH7K2","#MHH7K2-","NEED HELP! #MHh7k2-1","NEED HELP! #MHH7K2-1x","> NEED HELP! Position unknown. Please reply. #MHH7K2-1","did you see NEED HELP! #MHH7K2-1","NEED HELP! #MHH7K2-123456789","I am ok #MHH7K2-end","NEED HELP! Please reply."})expect(bad[0]?bad:"(empty)",!parse(bad,m));
 for(const char* odd:{"NEED HELP! My position: 95.0,10.0 (GPS now). #MHH7K2-1","NEED HELP! My position: x,y. #MHH7K2-1","NEED HELP! My position: 1.0. #MHH7K2-1","NEED HELP! My position: nan,nan (GPS now). #MHH7K2-1"})expect(odd,parse(odd,m)&&!m.position.known);
 auto r=run(7*3600,[](uint32_t){return with(true);});
 expect("0, 2, 5, 15, 25 minutes",r.size()>5&&r[1]==120&&r[2]==300&&r[3]==900&&r[4]==1500);
 expect("every 30 minutes after 6 hours",r.back()-r[r.size()-2]==1800);printf("     %zu calls in 7 hours\n",r.size());
 r=run(3600,[](uint32_t){return with(false);});expect("not reached: every 2 minutes for half an hour, then 10",r[1]==120&&r[14]==1680&&r[15]==1800&&r[16]==2400);
 r=run(3600,[](uint32_t s){return with(true,true,s>=310?150.f:0.f);});expect("moved: 5 minutes after the last",r[2]==300&&r[3]==600);
 r=run(1000,[](uint32_t s){return with(true,s>=400);});expect("the first fix at once",r[2]==300&&r[3]==400&&r[4]==1000);
 r=run(1000,[](uint32_t s){return with(true,s>=130);});expect("but a minute apart",r[1]==120&&r[2]==180);
 r=run(299,[](uint32_t){return with(false,true,500,true);});expect("practice each minute",r.size()==5);
 expect("Public first, then hourly",publicDue(0,0,false,60)&&!publicDue(3599,0,true,60)&&publicDue(3600,0,true,60)&&publicDue(120,120,true,0));
 return failed?1:0;
}
