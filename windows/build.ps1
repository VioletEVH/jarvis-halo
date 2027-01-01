param([Parameter(Mandatory=$true)][string]$Sdk,[Parameter(Mandatory=$true)][string]$Destination,[switch]$Check)
$ErrorActionPreference='Stop'
$root = Split-Path $PSScriptRoot -Parent
$voice = Join-Path (Split-Path (Split-Path $root -Parent) -Parent) 'jarvis-local-voice'
if(!(Test-Path (Join-Path $voice '.venv\Scripts\python.exe'))){ throw "Missing voice environment" }
$source = (Get-Content (Join-Path $PSScriptRoot 'JarvisHalo.cs') -Raw -Encoding utf8).Replace('__PROJECT__',$root).Replace('__VOICE__',$voice)
Set-Content -LiteralPath (Join-Path $Sdk 'Main.cs') -Encoding utf8 -Value $source
$opts=@('/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001',"/out:$Destination","/win32icon:$PSScriptRoot\halo.ico",'/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:System.Core.dll')
if ($Check) { $opts+='/define:CHECK' }
foreach($file in @('Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll','LICENSE.txt')){
  $path=Join-Path $Sdk $file
  if($file.StartsWith('Microsoft.')){$opts+="/r:$path"}
  $opts+="/resource:$path,$file"
}
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" @opts (Join-Path $Sdk 'Main.cs')
if($LASTEXITCODE -ne 0){throw 'Build failed'}
