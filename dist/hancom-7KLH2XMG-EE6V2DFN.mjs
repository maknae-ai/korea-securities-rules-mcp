import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);
import{a as c,b as u,c as a}from"./chunk-KNOH4VXN.mjs";import{c as e}from"./chunk-4XFYIBLD.mjs";import{a as r}from"./chunk-DABTJKRS.mjs";import{execFileSync as h}from"child_process";import{mkdtempSync as d,readFileSync as O,rmSync as f,writeFileSync as y}from"fs";import{platform as C,tmpdir as P}from"os";import{join as s}from"path";function D(){if(!a())return!1;try{return h(c(),["-NoProfile","-NonInteractive","-Command","if ([type]::GetTypeFromProgID('HWPFrame.HwpObject')) { 'yes' } else { 'no' }"],{encoding:"utf-8",timeout:3e4,windowsHide:!0}).trim().endsWith("yes")}catch{return!1}}r(D,"hancomAvailable");function F(t,n){return{args:["-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-Command",`
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
$src = $env:KORDOC_COM_SRC
$out = $env:KORDOC_COM_OUT
$tmpDir = Join-Path $env:TEMP ('hwp-com-' + [guid]::NewGuid().ToString('N'))
try {
  [void](New-Item -ItemType Directory -Path $tmpDir -Force)
  $tmpFile = Join-Path $tmpDir ('src' + [System.IO.Path]::GetExtension($src))
  $tmpOut = Join-Path $tmpDir 'out.hwpx'
  Copy-Item -LiteralPath $src -Destination $tmpFile -Force
  $hwp = New-Object -ComObject HWPFrame.HwpObject
  $hwp.RegisterModule('FilePathCheckDLL', 'FilePathCheckerModuleExample') | Out-Null
  try { $hwp.XHwpWindows.Item(0).Visible = $false } catch { }
  $hwp.SetMessageBoxMode(0x2FFF1) | Out-Null
  $opened = $hwp.Open($tmpFile, '', 'suspendpassword:TRUE;forceopen:TRUE;versionwarning:FALSE')
  if (-not $opened) { throw 'OPEN' }
  $saved = $hwp.SaveAs($tmpOut, 'HWPX', '')
  $hwp.Clear(1) | Out-Null
  try { $hwp.Quit() | Out-Null } catch { }
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($hwp) | Out-Null
  if (-not $saved -or -not (Test-Path -LiteralPath $tmpOut)) { throw 'SAVE' }
  Copy-Item -LiteralPath $tmpOut -Destination $out -Force
  'OK'
} catch {
  'ERR ' + $_.Exception.Message
} finally {
  try { Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue } catch { }
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}
`],env:{...process.env,KORDOC_COM_SRC:t,KORDOC_COM_OUT:n}}}r(F,"hancomSaveInvocation");function x(t,n){if(C()!=="win32")throw new e('\uD55C/\uAE00 \uC800\uC7A5 \uBCC0\uD658\uC740 Windows + \uD55C/\uAE00 \uC124\uCE58 \uD658\uACBD\uC5D0\uC11C\uB9CC \uC501\uB2C8\uB2E4 \u2014 engine \uC744 "kordoc" \uC774\uB098 "auto" \uB85C \uC8FC\uC138\uC694');if(!a())throw new e(`${u}=1 \uC124\uC815\uC73C\uB85C \uD55C/\uAE00 \uC790\uB3D9\uD654\uAC00 \uAEBC\uC838 \uC788\uC2B5\uB2C8\uB2E4. engine\uC744 "kordoc"\uC774\uB098 "auto"\uB85C \uC120\uD0DD\uD558\uC138\uC694`);let o=d(s(P(),"kordoc-hancom-"));try{let p=s(o,`in.${n}`),m=s(o,"out.hwpx");y(p,t);let{args:w,env:$}=F(p,m),l=h(c(),w,{encoding:"utf-8",env:$,timeout:3e5,windowsHide:!0}).trim(),i=l.split(/\r?\n/).pop()??"";if(i!=="OK")throw i==="ERR OPEN"?new e('\uD55C/\uAE00\uC774 \uBB38\uC11C\uB97C \uC5F4\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4 \u2014 \uC5F4\uAE30 \uC554\uD638\uAC00 \uAC78\uB9B0 \uBB38\uC11C\uB294 engine "kordoc" \uACFC password \uB85C \uBC14\uAFB8\uC138\uC694'):new e(`\uD55C/\uAE00 \uC800\uC7A5 \uBCC0\uD658 \uC2E4\uD328: ${i.replace(/^ERR\s*/,"")||l.slice(0,200)}`);return new Uint8Array(O(m))}finally{f(o,{recursive:!0,force:!0})}}r(x,"hwpToHwpxViaHancom");export{D as hancomAvailable,F as hancomSaveInvocation,x as hwpToHwpxViaHancom};
