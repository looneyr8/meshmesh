// The transmit powers of the transceivers (include/TxPower.h):
//   g++ -std=c++17 -Wall -Wextra -Iinclude tests/tx_power_test.cpp -o /tmp/tx_power && /tmp/tx_power
#include "TxPower.h"
#include <cstdio>
static int failed=0;
static void expect(const char* what,bool ok){printf("%s %s\n",ok?"ok  ":"FAIL",what);if(!ok)failed++;}
int main(){
 using namespace txPower;
 bool all=true;for(int i=-2;i<=23;i++)all=all&&fits(i,20,true)==((i>=0&&i<=17)||i==20)&&fits(i,22,false)==(i>=0&&i<=22);expect("which powers there are",all);
 expect("a saved 18 or 19 becomes 17, others stay",fit(18,true)==17&&fit(19,true)==17&&fit(17,true)==17&&fit(20,true)==20&&fit(18,false)==18&&fit(10,true)==10);
 expect("the menu steps over the gap",step(17,1,20,true)==20&&step(20,-1,20,true)==17&&step(20,1,20,true)==0&&step(0,-1,20,true)==20&&step(10,1,20,true)==11);
 expect("the other radios keep every step",step(17,1,22,false)==18&&step(22,1,22,false)==0&&step(0,-1,22,false)==22);
 printf(failed?"%d FAILED\n":"all passed\n",failed);return failed?1:0;
}
