// electron-builder afterSign hook: on Linux, electron-builder cannot sign macOS apps, so the
// bundle is signed ad hoc with rcodesign (no certificate). Without a bundle signature, macOS
// reports downloaded apps as "damaged"; ad hoc signed they can be opened via System Settings ›
// Privacy & Security › Open Anyway. On a Mac electron-builder signs itself and this does nothing.
'use strict';

const { execFileSync } = require('node:child_process');
const path = require('node:path');

exports.default = async function signMac(context) {
  if (context.electronPlatformName !== 'darwin' || process.platform === 'darwin') return;
  const rcodesign = process.env.RCODESIGN;
  if (!rcodesign) throw new Error('RCODESIGN is not set: macOS builds on Linux need rcodesign (see build.sh).');
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync(rcodesign, ['sign', app], { stdio: 'inherit' });
};
