'use strict';
// The apps are called Manymesh. The page, host.js and the texts are shared with the firmware and the original project,
// where the name is MeshMesh, so it is put in when an app is built (collect.js, ios/bundle.js, android/app/build.gradle.kts)
// and in the texts of the program. Names of variables and the board's own "MeshMesh 0.34.1" (a pattern) stay.
const NAME = 'Manymesh';
const text = s => s.replace(/MeshMesh(?!WebDict|Lang|\\s)/g, NAME).replaceAll('MESHMESH', NAME.toUpperCase())
  .replace(/([`'])meshmesh-(?=wigle|wardrive|area|private|maps|backup-\$|\$\{g)/g, '$1manymesh-'); // saved files; the format 'meshmesh-backup' inside them stays
module.exports = { NAME, text };
