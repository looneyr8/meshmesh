#!/bin/sh
# mac/native.node for both kinds of Mac. The Node-API headers are those of the Node that runs here: the API does not change.
set -e
cd "$(dirname "$0")"
include="$(node -p "require('path').join(process.execPath, '../../include/node')")"
xcrun clang++ -std=c++17 -fobjc-arc -O2 -Wall -arch arm64 -arch x86_64 -mmacosx-version-min=12.0 -bundle -undefined dynamic_lookup \
  -I"$include" native.mm -framework AppKit -framework CoreLocation -framework CoreWLAN -o native.node
