import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);
import{a as t}from"./chunk-DABTJKRS.mjs";import{execFile as C}from"child_process";import{platform as m}from"os";import{win32 as w}from"path";import{promisify as $}from"util";var d=$(C);function f(){return w.join(process.env.SystemRoot||process.env.windir||"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe")}t(f,"powershellPath");var g="KORDOC_NO_HANCOM";function O(e){return m()==="win32"&&e?.hancomFallback!==!1&&process.env[g]!=="1"}t(O,"hancomAllowed");function N(e){return O(e)}t(N,"isComFallbackAvailable");function x(e){return e.includes("encryption-data")}t(x,"isEncryptedHwpx");async function E(e){if(m()!=="win32")throw new Error("COM fallback\uC740 Windows\uC5D0\uC11C\uB9CC \uC0AC\uC6A9 \uAC00\uB2A5\uD569\uB2C8\uB2E4");let{args:a,env:s}=y(e),{stdout:c}=await d(f(),a,{encoding:"utf-8",env:s,timeout:12e4,windowsHide:!0,maxBuffer:50*1024*1024}),n=c.trim(),p=n.indexOf("{");if(p<0)throw new Error(`COM \uCD9C\uB825\uC5D0 JSON\uC774 \uC5C6\uC2B5\uB2C8\uB2E4: ${n.slice(0,200)}`);let o=JSON.parse(n.slice(p));if(o.error)throw new Error(`COM \uD14D\uC2A4\uD2B8 \uCD94\uCD9C \uC2E4\uD328: ${o.error}`);let r=[],i=Array.isArray(o.pages)?o.pages:[],l=o.pageCount??i.length;return i.length===0&&r.push({message:"COM\uC73C\uB85C \uD14D\uC2A4\uD2B8\uB97C \uCD94\uCD9C\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4",code:"COM_EMPTY"}),{pages:i,pageCount:l,warnings:r}}t(E,"extractTextViaCom");function y(e){return{args:["-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-Command",`
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'

$src = $env:KORDOC_COM_SRC
$tmpDir = Join-Path $env:TEMP ('hwp-com-' + [guid]::NewGuid().ToString('N'))

try {
  # \uD3F4\uB354 \uB9CC\uB4E4\uAE30\xB7\uBCF5\uC0AC\uB3C4 try \uC548 \u2014 \uBCF5\uC0AC\uAC00 \uC2E4\uD328\uD574\uB3C4 finally \uAC00 \uC784\uC2DC \uD3F4\uB354\uB97C \uC9C0\uC6B4\uB2E4 (#177)
  [void](New-Item -ItemType Directory -Path $tmpDir -Force)
  $tmpFile = Join-Path $tmpDir (Split-Path $src -Leaf)
  Copy-Item -LiteralPath $src -Destination $tmpFile -Force
  $hwp = New-Object -ComObject HWPFrame.HwpObject
  $hwp.RegisterModule('FilePathCheckDLL', 'FilePathCheckerModuleExample') | Out-Null
  # suspendpassword: \uC5F4\uAE30 \uC554\uD638\uAC00 \uAC78\uB9B0 \uBB38\uC11C\uB294 \uC554\uD638 \uC785\uB825 \uCC3D\uC744 \uB744\uC6B0\uC9C0 \uC54A\uACE0 \uBC14\uB85C \uC2E4\uD328 \u2014 \uC228\uC740 \uCC3D\uC774 \uC785\uB825\uC744 \uAE30\uB2E4\uB9AC\uBA70 \uBA48\uCD94\uB358 \uAC83 (#93)
  $opened = $hwp.Open($tmpFile, '', 'suspendpassword:TRUE;forceopen:TRUE;versionwarning:FALSE')
  if (-not $opened) { throw 'Open \uC2E4\uD328 (\uC5F4\uAE30 \uC554\uD638\uAC00 \uAC78\uB9B0 \uBB38\uC11C\uC77C \uC218 \uC788\uC74C)' }
  $pc = $hwp.PageCount
  $result = @{ pageCount = $pc; pages = @() }
  for ($p = 1; $p -le $pc; $p++) {
    $t = $hwp.GetPageText($p, 0)
    $result.pages += @($t)
  }
  $hwp.Clear(1) | Out-Null
  try { $hwp.Quit() | Out-Null } catch { }
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($hwp) | Out-Null
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
  $result | ConvertTo-Json -Depth 3 -Compress
} catch {
  @{ error = $_.Exception.Message } | ConvertTo-Json -Compress
} finally {
  # \uC784\uC2DC \uD30C\uC77C \uC815\uB9AC + \uC880\uBE44 Hwp.exe \uBC29\uC9C0\uC6A9 garbage collect
  try { Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue } catch { }
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
`],env:{...process.env,KORDOC_COM_SRC:e}}}t(y,"comPowerShellInvocation");function R(e,a,s){let c=[],n=[];for(let r=0;r<e.length;r++){let i=(e[r]??"").trim();if(!i)continue;let l=i.split(/\n/);for(let h of l){let u=h.trim();u&&(c.push({type:"paragraph",text:u,pageNumber:r+1}),n.push(u))}}let p=n.join(`

`),o={pageCount:a,pageMode:"layout"};return s.push({message:"DRM \uBB38\uC11C: \uD55C\uCEF4 COM API\uB85C \uD14D\uC2A4\uD2B8 \uCD94\uCD9C (\uC11C\uC2DD/\uD45C \uC815\uBCF4 \uC81C\uD55C\uC801)",code:"DRM_COM_FALLBACK"}),{markdown:p,blocks:c,metadata:o,warnings:s.length>0?s:void 0}}t(R,"comResultToParseResult");export{f as a,g as b,O as c,N as d,x as e,E as f,R as g};
