[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$UnrealRoot,[int]$MinimumFreeGiB=35)
$ErrorActionPreference="Stop"
if($env:OS -ne "Windows_NT"){throw "This build must run on Windows x64."}
$Root=(Resolve-Path $UnrealRoot).Path
$VersionFile=Join-Path $Root "Engine\Build\Build.version"
$UAT=Join-Path $Root "Engine\Build\BatchFiles\RunUAT.bat"
$Editor=Join-Path $Root "Engine\Binaries\Win64\UnrealEditor-Cmd.exe"
foreach($File in @($VersionFile,$UAT,$Editor)){if(!(Test-Path $File -PathType Leaf)){throw "Incomplete UE installation: $File"}}
$Ver=Get-Content $VersionFile -Raw | ConvertFrom-Json
if($Ver.MajorVersion -ne 5 -or $Ver.MinorVersion -lt 8){throw "UE5.8+ required"}
$Drive=[IO.Path]::GetPathRoot((Get-Location).Path).Substring(0,1)
$Free=(Get-PSDrive $Drive).Free/1GB
if($Free -lt $MinimumFreeGiB){throw "Workspace free space $([math]::Round($Free,1)) GiB < $MinimumFreeGiB GiB. Use a prepared larger runner."}
$VSWhere=Join-Path "${env:ProgramFiles(x86)}" "Microsoft Visual Studio\Installer\vswhere.exe"
if(!(Test-Path $VSWhere)){throw "Visual Studio Installer vswhere not found"}
$VS=& $VSWhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if(!$VS){throw "MSVC x64 C++ workload is missing"}
Write-Host "UE $($Ver.MajorVersion).$($Ver.MinorVersion).$($Ver.PatchVersion), free $([math]::Round($Free,1)) GiB, MSVC present."
Write-Host "No GPU required for UAT compile/cook. A separate DXR workstation is required for render acceptance."
