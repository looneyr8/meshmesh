#pragma once
// The transmit powers the transceiver has, in dBm. The SX1276 has 0..17 and 20, nothing between (RadioLib refuses 18 and
// 19); the others every step up to the board's maximum. Without Arduino, for tests/tx_power_test.cpp.
namespace txPower {
constexpr bool gap(int dbm,bool sx1276){return sx1276&&(dbm==18||dbm==19);}
constexpr bool fits(int dbm,int top,bool sx1276){return dbm>=0&&dbm<=top&&!gap(dbm,sx1276);}
constexpr int fit(int dbm,bool sx1276){return gap(dbm,sx1276)?17:dbm;} // a saved one: never more than was asked
// The next one up (dir 1) or down (-1), round from the top to 0.
inline int step(int dbm,int dir,int top,bool sx1276){do dbm=(dbm+dir+top+1)%(top+1);while(gap(dbm,sx1276));return dbm;}
}
