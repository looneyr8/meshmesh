// What macOS gives only to a program itself: Wi-Fi networks (CoreWLAN) and the position (Core Location). It runs inside
// Manymesh, so that macOS asks for, and remembers, the permissions of Manymesh. Used by lib/mac.js.
#import <AppKit/AppKit.h>
#import <CoreLocation/CoreLocation.h>
#import <CoreWLAN/CoreWLAN.h>
#include <node_api.h>
#include <string>

@interface Place : NSObject <CLLocationManagerDelegate>
@property(strong) CLLocationManager *manager;
@property(strong) CLLocation *last;
@end
@implementation Place
- (void)locationManager:(CLLocationManager *)m didUpdateLocations:(NSArray<CLLocation *> *)all { self.last = all.lastObject; }
- (void)locationManager:(CLLocationManager *)m didFailWithError:(NSError *)e {}
@end
static Place *place = nil;

static napi_value text(napi_env env, NSString *s) {
  napi_value v;
  if (s) napi_create_string_utf8(env, s.UTF8String, NAPI_AUTO_LENGTH, &v); else napi_get_null(env, &v);
  return v;
}
static NSString *json(id o) { return [[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:o options:0 error:nil] encoding:NSUTF8StringEncoding]; }

/** 'yes', 'denied', 'off' (for the whole Mac) or 'ask' while the person has not answered. The first call asks. */
static napi_value allowed(napi_env env, napi_callback_info) { @autoreleasepool {
  if (!place) { place = [Place new]; place.manager = [CLLocationManager new]; place.manager.delegate = place; place.manager.desiredAccuracy = kCLLocationAccuracyBest; [place.manager requestWhenInUseAuthorization]; }
  if (![CLLocationManager locationServicesEnabled]) return text(env, @"off");
  switch (place.manager.authorizationStatus) {
    case kCLAuthorizationStatusNotDetermined: return text(env, @"ask");
    case kCLAuthorizationStatusAuthorizedAlways: return text(env, @"yes");
    default: return text(env, @"denied");
  }
} }
static napi_value locate(napi_env env, napi_callback_info info) { @autoreleasepool {
  size_t n = 1; napi_value a[1]; bool on = false; napi_get_cb_info(env, info, &n, a, nullptr, nullptr); napi_get_value_bool(env, a[0], &on);
  if (on) [place.manager startUpdatingLocation]; else { [place.manager stopUpdatingLocation]; place.last = nil; }
  return nullptr;
} }
/** The newest position as JSON, or null. */
static napi_value position(napi_env env, napi_callback_info) { @autoreleasepool {
  CLLocation *l = place.last; if (!l || l.horizontalAccuracy < 0) return text(env, nil);
  return text(env, json(@{ @"lat": @(l.coordinate.latitude), @"lon": @(l.coordinate.longitude), @"accuracy": @(l.horizontalAccuracy), @"at": @(floor(l.timestamp.timeIntervalSince1970 * 1000)) }));
} }

/** {name, power, ssid}: the Wi-Fi of this Mac, or null. The SSID needs the permission for the position. */
static napi_value wifi(napi_env env, napi_callback_info) { @autoreleasepool {
  CWInterface *i = CWWiFiClient.sharedWiFiClient.interface; if (!i.interfaceName) return text(env, nil);
  return text(env, json(@{ @"name": i.interfaceName, @"power": @(i.powerOn), @"ssid": i.ssid ?: NSNull.null }));
} }

// scan(), join(ssid, password) and power(on) wait for the radio, so they run off the main thread and answer a promise.
struct Job { napi_async_work work; napi_deferred done; int kind; bool on; std::string ssid, password, out, error; };
static void run(napi_env, void *p) { @autoreleasepool {
  Job *j = (Job *)p; NSError *e = nil; CWInterface *i = CWWiFiClient.sharedWiFiClient.interface;
  if (!i.interfaceName) { j->error = "no Wi-Fi"; return; }
  if (j->kind == 2) { [i setPower:j->on error:&e]; }
  else {
    NSString *name = j->kind ? [NSString stringWithUTF8String:j->ssid.c_str()] : nil;
    NSSet<CWNetwork *> *found = [i scanForNetworksWithName:name error:&e];
    if (j->kind == 0 && !e) {
      NSMutableArray *list = [NSMutableArray new];
      for (CWNetwork *n in found) [list addObject:@{ @"id": n.ssid ?: NSNull.null, @"rssi": @(n.rssiValue) }];
      j->out = json(list).UTF8String;
    }
    if (j->kind == 1 && !e) {
      CWNetwork *best = nil; for (CWNetwork *n in found) if (!best || n.rssiValue > best.rssiValue) best = n;
      if (!best) { j->error = "not found"; return; }
      [i associateToNetwork:best password:[NSString stringWithUTF8String:j->password.c_str()] error:&e];
    }
  }
  if (e) j->error = [NSString stringWithFormat:@"%@ %ld", e.domain, (long)e.code].UTF8String;
} }
static void finish(napi_env env, napi_status, void *p) {
  Job *j = (Job *)p; napi_value v;
  if (j->error.empty()) { napi_create_string_utf8(env, j->out.c_str(), j->out.size(), &v); napi_resolve_deferred(env, j->done, v); }
  else { napi_value m; napi_create_string_utf8(env, j->error.c_str(), j->error.size(), &m); napi_create_error(env, nullptr, m, &v); napi_reject_deferred(env, j->done, v); }
  napi_delete_async_work(env, j->work); delete j;
}
static std::string utf8(napi_env env, napi_value v) {
  size_t n = 0; if (napi_get_value_string_utf8(env, v, nullptr, 0, &n) != napi_ok) return "";
  std::string s(n + 1, 0); napi_get_value_string_utf8(env, v, &s[0], n + 1, &n); s.resize(n); return s;
}
template <int KIND> static napi_value start(napi_env env, napi_callback_info info) {
  size_t n = 2; napi_value a[2], promise, name; napi_get_cb_info(env, info, &n, a, nullptr, nullptr);
  Job *j = new Job(); j->kind = KIND; j->on = false;
  if (KIND == 1) { j->ssid = utf8(env, a[0]); j->password = utf8(env, a[1]); }
  if (KIND == 2) napi_get_value_bool(env, a[0], &j->on);
  napi_create_promise(env, &j->done, &promise);
  napi_create_string_utf8(env, "manymesh-wifi", NAPI_AUTO_LENGTH, &name);
  napi_create_async_work(env, nullptr, name, run, finish, j, &j->work); napi_queue_async_work(env, j->work);
  return promise;
}

static napi_value init(napi_env env, napi_value exports) {
  const struct { const char *name; napi_callback call; } all[] = { { "allowed", allowed }, { "locate", locate }, { "position", position }, { "wifi", wifi },
    { "scan", start<0> }, { "join", start<1> }, { "power", start<2> } };
  for (auto &f : all) { napi_value v; napi_create_function(env, f.name, NAPI_AUTO_LENGTH, f.call, nullptr, &v); napi_set_named_property(env, exports, f.name, v); }
  return exports;
}
NAPI_MODULE(mac, init)
