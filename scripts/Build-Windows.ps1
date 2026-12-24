# One-command native Windows build; same stages as CI.
[CmdletBinding()]
param(
 [Parameter(Mandatory=$true)][string]$UnrealRoot,
 [ValidateSet("Development","Shipping")][string]$Configuration="Development",
 [string]$OutputDirectory=""
)
$ErrorActionPreference="Stop"
if($env:OS -ne "Windows_NT"){throw "A Windows machine with licensed UE5 and MSVC/SDK is required."}
$Root=(Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$Output=if($OutputDirectory){[IO.Path]::GetFullPath($OutputDirectory)}else{Join-Path $Root "release"}
$Stamp=(Get-Date).ToString("yyyyMMdd-HHmmss")
$Work=Join-Path $Output "build-$Stamp"
& (Join-Path $PSScriptRoot "Test-UE-Runner.ps1") -UnrealRoot $UnrealRoot
foreach($Tool in @("npm.cmd","node","python")){if(!(Get-Command $Tool -ErrorAction SilentlyContinue)){throw "Missing $Tool"}}
& (Join-Path $PSScriptRoot "Build-Backend-Windows.ps1") -UnrealRoot $UnrealRoot -Configuration $Configuration -OutputDirectory $Work
Push-Location (Join-Path $Root "frontend")
try{& npm.cmd ci;if($LASTEXITCODE){throw "npm ci failed"};& npm.cmd run build;if($LASTEXITCODE){throw "Frontend build failed"}}finally{Pop-Location}
$Runtime=Join-Path $Work "electron-win-x64.zip"
Invoke-WebRequest -Uri 'https://github.com/electron/electron/releases/download/v45.8.2/electron-v45.8.2-win32-x64.zip' -OutFile $Runtime
$Backend=(Get-Content (Join-Path $Work backend-path.txt) -Raw).Trim()
$Artifact=Join-Path $Work "LumaStage-UE5-Windows-$Configuration.zip"
& python (Join-Path $PSScriptRoot "assemble-windows.py") --backend $Backend --electron $Runtime --frontend (Join-Path $Root frontend) --receipt (Join-Path $Work backend-build.json) --out $Artifact
if($LASTEXITCODE){throw "Assembly/verification failed"}
Write-Host "Built artifact: $Artifact. Still requires Windows DXR runtime acceptance."
