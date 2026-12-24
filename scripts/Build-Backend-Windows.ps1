# UE compilation and cook only. No license credentials, provisioning, network upload or paid compute here.
[CmdletBinding()]
param(
 [Parameter(Mandatory=$true)][string]$UnrealRoot,
 [ValidateSet("Development","Shipping")][string]$Configuration="Development",
 [Parameter(Mandatory=$true)][string]$OutputDirectory
)
$ErrorActionPreference="Stop"
if($env:OS -ne "Windows_NT"){throw "Requires a Windows runner with licensed UE5 and C++ toolchain."}
$Repo=(Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$Engine=(Resolve-Path $UnrealRoot).Path
$UAT=Join-Path $Engine "Engine\Build\BatchFiles\RunUAT.bat"
$VersionPath=Join-Path $Engine "Engine\Build\Build.version"
if(!(Test-Path $UAT -PathType Leaf) -or !(Test-Path $VersionPath -PathType Leaf)){throw "UE_ROOT must point to a real Unreal Engine installation."}
$Ver=Get-Content $VersionPath -Raw | ConvertFrom-Json
if($Ver.MajorVersion -ne 5 -or $Ver.MinorVersion -lt 8){throw "Expected UE 5.8+; do not silently downgrade the target."}
$Project=Join-Path $Repo "Unreal\LumaStageUE.uproject"
$Output=[IO.Path]::GetFullPath($OutputDirectory)
if(Test-Path $Output){throw "Use a new output directory; an existing build cannot pass as a new build."}
New-Item -ItemType Directory $Output | Out-Null
$Archive=Join-Path $Output "archived"
$Log=Join-Path $Output "uat.log"
$Start=[DateTime]::UtcNow
$Revision=if($env:GITHUB_SHA){$env:GITHUB_SHA}else{if(Get-Command git -ErrorAction SilentlyContinue){$v=& git -C $Repo rev-parse HEAD 2>$null;if($LASTEXITCODE -eq 0){$v}else{"unversioned-source"}}else{"unversioned-source"}}
$ArgsUAT=@("BuildCookRun","-project=$Project","-platform=Win64","-clientconfig=$Configuration","-archivedirectory=$Archive","-noP4","-build","-cook","-stage","-pak","-iostore","-prereqs","-archive","-unattended","-utf8output","-buildmachine")
Write-Host "Unreal $($Ver.MajorVersion).$($Ver.MinorVersion).$($Ver.PatchVersion) | $Configuration | $Revision"
# Avoid swallowing native failures in the Tee-Object pipeline.
& $UAT @ArgsUAT 2>&1 | Tee-Object -FilePath $Log
$Code=$LASTEXITCODE
if($Code -ne 0){throw "BuildCookRun exited $Code; see uat.log. No successful artifact will be published."}
$Roots=@(Get-ChildItem $Archive -Recurse -File -Filter LumaStageUE.exe | Where-Object { Test-Path (Join-Path $_.Directory.FullName "LumaStageUE\Binaries\Win64") -PathType Container })
if($Roots.Count -ne 1){throw "Expected one archived Win64 launcher with a matching game binaries directory, found $($Roots.Count)"}
$Backend=$Roots[0].Directory.FullName
$Version="$($Ver.MajorVersion).$($Ver.MinorVersion).$($Ver.PatchVersion)"
$Receipt=[ordered]@{schema=1;status="uat_success";engine_version=$Version;configuration=$Configuration;target="Win64";revision=$Revision;start_utc=$Start.ToString("o");end_utc=[DateTime]::UtcNow.ToString("o");runtime_dxr_verified=$false}
$Receipt | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $Output "backend-build.json")
# A marker to let the separate assembler find exactly the verified directory.
$Backend | Set-Content -Encoding utf8 (Join-Path $Output "backend-path.txt")
Write-Host "UAT success. Backend directory: $Backend. GPU runtime acceptance still pending."
