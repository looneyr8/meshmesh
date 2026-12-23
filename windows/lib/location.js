'use strict';
// This computer's position from Windows Location Services, through .NET's GeoCoordinateWatcher (android MainActivity.findLocation).
const { spawn } = require('child_process');
const { parse } = require('./util');
const SCRIPT = `$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Device
$w = New-Object System.Device.Location.GeoCoordinateWatcher([System.Device.Location.GeoPositionAccuracy]::High)
$w.Start()
$parent = Get-Process -Id PARENT
$last = $null
while (-not $parent.HasExited) {
  if ($w.Permission -eq 'Denied') { [Console]::Out.WriteLine('{"error":"denied"}'); break }
  if ($w.Status -eq 'Disabled') { [Console]::Out.WriteLine('{"error":"off"}'); break }
  $p = $w.Position
  if (-not $p.Location.IsUnknown -and $p.Timestamp -ne $last) {
    $last = $p.Timestamp
    $age = [Math]::Max(0, [int64]([DateTimeOffset]::Now - $p.Timestamp).TotalSeconds)
    [Console]::Out.WriteLine((@{lat=$p.Location.Latitude; lon=$p.Location.Longitude; accuracy=$p.Location.HorizontalAccuracy; age=$age} | ConvertTo-Json -Compress))
  }
  Start-Sleep -Milliseconds 1000
}`;
/** Calls onFix({lat,lon,accuracy,age}) or onFix({error}) until the returned function is called. */
function watch(onFix) {
  let stopped = false, rest = '', answered = false;
  const give = o => { answered = true; if (!stopped) onFix(o); };
  const code = Buffer.from(SCRIPT.replace('PARENT', String(process.pid)), 'utf16le').toString('base64');
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', code], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => { rest += d; const lines = rest.split(/\r?\n/); rest = lines.pop(); for (const l of lines) { const o = parse(l, null); if (o) give(o); } });
  p.on('error', () => give({ error: 'none' }));
  p.on('exit', () => { if (!answered) give({ error: 'none' }); });
  return () => { stopped = true; p.kill(); };
}
module.exports = { watch, SCRIPT };
