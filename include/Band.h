#pragma once
// The LoRa frequencies a board may be set to. Boards take the 863-870 MHz band and the Australian 915-928 MHz one;
// a board whose radio module is matched to one of them only (MM_BAND_915 in Board.h) takes just that.
// The device page and the app read the list from the status ("bands"); tools/networks.py fits() repeats it.
#include "Board.h"
#include <Arduino.h>
struct Band {uint16_t low,high;}; // MHz, the edges of the band
#if defined(MM_BOARD_CUSTOM)
extern Band bands[2];extern int bandCount; // the chosen region's band (src/PinSetup.cpp)
#else
#if defined(MM_BAND_915)
constexpr Band bands[]={{915,928}};
#else
constexpr Band bands[]={{863,870},{915,928}};
#endif
constexpr int bandCount=sizeof bands/sizeof bands[0];
#endif
// "863-870 or 915-928"
inline String bandNames(){String s;for(int i=0;i<bandCount;i++){if(i)s+=" or ";s+=String(bands[i].low)+"-"+String(bands[i].high);}return s;}
// The whole signal stays inside the band, not only its centre: half the bandwidth is kept free at each end, and
// BandGuard for the error of the radio's crystal (10 ppm is 9 kHz at 928 MHz). At 125 kHz the Australian band
// runs 915.073-927.927 MHz, so the usual 915.075 MHz fits. The page (bandEdges) and tools/networks.py repeat it.
constexpr long BandGuard=10; // kHz
inline long bandLow(int i,float bw){return long(ceilf(bands[i].low*1000.f+bw/2+BandGuard));} // kHz, included
inline long bandHigh(int i,float bw){return long(floorf(bands[i].high*1000.f-bw/2-BandGuard));}
// The band of a frequency (kHz) at a bandwidth (kHz), -1: outside every band of this board.
inline int bandOf(long khz,float bw){for(int i=0;i<bandCount;i++)if(khz>=bandLow(i,bw)&&khz<=bandHigh(i,bw))return i;return -1;}
inline bool bandFits(float mhz,float bw){return isfinite(mhz)&&mhz>0&&mhz<4000&&bandOf(lroundf(mhz*1000),bw)>=0;}
// The nearest frequency (kHz) the board takes at this bandwidth.
inline long bandNearest(long khz,float bw){
  long best=0;for(int i=0;i<bandCount;i++){const long k=constrain(khz,bandLow(i,bw),bandHigh(i,bw));if(!i||labs(k-khz)<labs(best-khz))best=k;}
  return best;
}
// "915.073-927.927 MHz at BW 125", for the answers that refuse a frequency.
inline String bandText(float bw){
  String s;for(int i=0;i<bandCount;i++){if(i)s+=" or ";s+=String(bandLow(i,bw)/1000.,3)+"-"+String(bandHigh(i,bw)/1000.,3);}
  return s+" MHz at BW "+String(bw,bw==62.5f?1:0);
}
// Frequency editors: `from` (kHz) moved by `step`. A step off the end of a band goes on in the next one, and round
// from the last to the first when wrap is set; a whole-megahertz step keeps the kilohertz. A frequency that does
// not fit (the bandwidth was changed after it) goes to the nearest one that does.
inline long bandStep(long from,long step,bool wrap,float bw){
  int n=bandOf(from,bw);if(n<0)return bandNearest(from,bw);
  if(bandOf(from+step,bw)>=0)return from+step;
  n+=step>0?1:-1;
  if(n<0||n>=bandCount){if(!wrap)return from;n=(n+bandCount)%bandCount;}
  const long low=bandLow(n,bw),high=bandHigh(n,bw);if(step%1000)return step>0?low:high;
  const long part=from%1000;
  return step>0?low+(part-low%1000+1000)%1000:high-(high%1000-part+1000)%1000;
}
