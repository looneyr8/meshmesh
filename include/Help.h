#pragma once
#include "Board.h"
#include "HelpRule.h"
#include "MeshRadio.h"
// "Need help": a call with the position on #emergency and Public, repeated until the all clear (docs/en/need-help.md).
// The timing and texts are in HelpRule.h, the screens in src/UiHelp.inc.
#if MM_HELP
namespace help {
void begin();void tick();
bool start(bool practice);void stop(); // stop: the all clear, three times
bool active();bool practising();       // a call is running (not its all clear)
struct View {unsigned sent=0;uint32_t lastAgo=0,nextIn=0;bool reached=false,fix=false,waiting=false;Position position;}; // seconds; waiting: resumed after a restart
View view();
// What others answered: "I can help", or a message to this node or naming it while the call runs.
struct Reply {char name[25]={},text[161]={};uint32_t at=0;bool canHelp=false;}; // at: millis()
const Reply* reply();
// Calls of others.
struct Alert {char name[25]={},id[IdSize]={};Position position;uint32_t at=0;uint64_t channel=0;bool practice=false,over=false,shown=false;Peer peer;}; // peer: for the Nearby page
constexpr unsigned MaxAlerts=3;
Alert* alerts();          // MaxAlerts of them, an empty name: free
Alert* newest();          // the last one heard that is not over, or nullptr
Alert* pendingAlert();    // one the screen has not shown yet
uint32_t positionAge(const Alert& a); // seconds now, or NoAge
bool answer(Alert& a);    // "I can help"
bool take();              // something for the screen to wake for (told once)
void incoming(const ChatMessage& m);
unsigned publicMinutes();bool setPublicMinutes(unsigned minutes); // 60, or 0: with every call
String command(const String& line); // "needhelp", "needhelp start|practice|stop|public 0|60"
}
#endif
