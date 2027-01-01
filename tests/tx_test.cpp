// The rule for the test transmission (include/TxTest.h):
//   g++ -std=c++17 -Wall -Wextra -Iinclude tests/tx_test.cpp -o /tmp/tx_test && /tmp/tx_test
#include "TxTest.h"
#include <cstdio>
#include <initializer_list>
static int failed=0;
static void expect(const char* what,bool ok){printf("%s %s\n",ok?"ok  ":"FAIL",what);if(!ok)failed++;}
int main(){
 expect("default length",TxTest::length(0,false)==30);expect("asked length",TxTest::length(10,false)==10&&TxTest::length(60,false)==60);
 expect("too long is refused",!TxTest::length(61,false)&&!TxTest::length(4000000000u,true));
 expect("full power is short",TxTest::length(0,true)==5&&TxTest::length(60,true)==5&&TxTest::length(3,true)==3);
 for(uint32_t t0:{uint32_t(1000),uint32_t(0)-10000}){ // also across the wrap of millis()
  TxTest t;expect("off at first",!t.on()&&!t.due(t0)&&!t.left(t0)&&!t.rest(t0));
  t.start(t0,30,false);expect("on",t.on()&&t.left(t0)==30&&!t.due(t0+29999)&&t.left(t0+29999)==1);
  expect("ends",t.due(t0+30000)&&!t.left(t0+30000));t.stop(t0+30000);expect("no rest at a lower power",!t.on()&&!t.due(t0+90000)&&!t.rest(t0+30000));
  t.start(t0,5,true);t.stop(t0+5000);expect("rest after full power",t.rest(t0+5000)==500&&t.rest(t0+504999)==1);t.tick(t0+505000);expect("rest over",!t.rest(t0+505000));
  t.start(t0,5,true);t.stop(t0+1000);expect("stopped early: a shorter rest",t.rest(t0+1000)==100);
  t.stop(t0+50000);expect("a second stop changes nothing",t.rest(t0+51000)==50);
 }
 printf(failed?"%d FAILED\n":"all passed\n",failed);return failed?1:0;
}
