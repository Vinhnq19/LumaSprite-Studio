# Imports a package into a real Unity project, then walks the character in 8 directions.
# With the package of scripts/topdown8-yard.ts it also tests walls, props and drawing order; with one of topdown8-studio.ts those are skipped.
# -Play builds that yard as a Windows game instead (WASD) and runs no tests.
param(
  [Parameter(Mandatory)][string]$Zip,
  [string]$Out = '.cache/t25',
  [switch]$Play,
  [string]$Editor = 'D:/Unity/Unity Hub/6000.3.21f1/Editor/Unity.exe'
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Push-Location $repo
try {
  if (-not (Test-Path -LiteralPath $Editor -PathType Leaf)) { throw "UNITY_RUNTIME_NOT_AVAILABLE: Missing Unity Editor at $Editor" }
  if (Get-Process Unity -ErrorAction SilentlyContinue) { throw 'A Unity Editor is already open. This PC runs one at a time.' }
  $package = (Resolve-Path -LiteralPath $Zip).Path
  $results = Join-Path $repo $Out
  $project = Join-Path $results 'unity-project'
  $assets = Join-Path $project 'Assets'
  foreach ($dir in $assets, "$project/Packages", "$project/ProjectSettings") { [IO.Directory]::CreateDirectory($dir) | Out-Null }
  [IO.File]::WriteAllText("$project/ProjectSettings/ProjectVersion.txt", "m_EditorVersion: 6000.3.21f1`nm_EditorVersionWithRevision: 6000.3.21f1 (c02631ffc030)`n")
  $packages = [ordered]@{
    'com.unity.2d.sprite' = '1.0.0'; 'com.unity.2d.tilemap' = '1.0.0'; 'com.unity.render-pipelines.universal' = '17.3.0'
    'com.unity.test-framework' = '1.6.0'
  }
  foreach ($module in 'audio', 'imageconversion', 'jsonserialize', 'tilemap', 'physics2d', 'imgui', 'screencapture') { $packages["com.unity.modules.$module"] = '1.0.0' }
  [IO.File]::WriteAllText("$project/Packages/manifest.json", (@{ dependencies = $packages } | ConvertTo-Json))
  foreach ($folder in 'Runtime', 'Editor') { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $folder) -Destination $assets -Recurse -Force }
  # Only the top-down tests: the other tests need their own packages.
  foreach ($file in 'EditMode/E8EditMode.asmdef', 'EditMode/LumaTopdownImportTests.cs', 'PlayMode/E8PlayMode.asmdef', 'PlayMode/LumaTopdownPlayModeTests.cs', 'PlayMode/LumaTopdownYardTests.cs') {
    $dest = Join-Path $assets "Tests/$file"
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest)) | Out-Null
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "Tests/$file") -Destination $dest -Force
  }

  if ($Play) {
    foreach ($part in 'Runtime', 'Editor') {
      [IO.Directory]::CreateDirectory("$assets/Topdown$part") | Out-Null # copying onto a folder that exists would nest it
      Copy-Item -Path (Join-Path $PSScriptRoot "topdown/$part/*") -Destination "$assets/Topdown$part" -Force
    }
    $log = Join-Path $results 'build.log'
    $exe = Join-Path $results 'play/LumaTopdown.exe'
    [IO.Directory]::CreateDirectory((Split-Path $exe)) | Out-Null
    $job = Start-Process -FilePath $Editor -WorkingDirectory $project -WindowStyle Hidden -PassThru -ArgumentList "-batchmode -nographics -quit -projectPath `"$project`" -executeMethod TopdownBuild.Build -luma-zip `"$package`" -luma-out `"$exe`" -logFile `"$log`""
    if (-not $job.WaitForExit(1500000)) { Stop-Process -Id $job.Id -Force; throw "Unity timed out: $log" }
    if ($job.ExitCode -ne 0 -or -not (Select-String -LiteralPath $log -Pattern 'LUMA_TOPDOWN_BUILD_PASS' -Quiet)) {
      Select-String -LiteralPath $log -Pattern 'error CS|Exception' | Select-Object -First 20 | ForEach-Object Line
      throw "Build failed (exit $($job.ExitCode)): $log"
    }
    Write-Output "BUILD PASS $exe"
    return
  }

  $env:LUMA_TOPDOWN_ZIP = $package
  $env:LUMA_TOPDOWN_SHOT = Join-Path $results 'unity-shot.png'
  foreach ($mode in 'EditMode', 'PlayMode') {
    $log = Join-Path $results "$mode.log"
    $xml = Join-Path $results "$mode.xml"
    if (Test-Path -LiteralPath $xml) { Remove-Item -LiteralPath $xml }
    $job = Start-Process -FilePath $Editor -WorkingDirectory $project -WindowStyle Hidden -PassThru -ArgumentList "-batchmode -projectPath `"$project`" -runTests -testPlatform $mode -testCategory LumaTopdown -testResults `"$xml`" -logFile `"$log`""
    if (-not $job.WaitForExit(900000)) { Stop-Process -Id $job.Id -Force; throw "Unity timed out: $log" }
    if (-not (Test-Path -LiteralPath $xml)) {
      Select-String -LiteralPath $log -Pattern 'error CS|Exception' | Select-Object -First 20 | ForEach-Object Line
      throw "Unity made no results (exit $($job.ExitCode)): $log"
    }
    $run = ([xml](Get-Content -LiteralPath $xml -Raw)).'test-run'
    foreach ($case in $run.SelectNodes('//test-case')) {
      Write-Output "$($case.result) $($case.name)"
      if ($case.failure) { Write-Output $case.failure.message.InnerText }
    }
    if ([int]$run.failed -gt 0 -or [int]$run.passed -eq 0) { throw "$mode $($run.result) $($run.passed)/$($run.total): $log" }
    Write-Output "$mode PASS $($run.passed)/$($run.total)"
  }
} finally { $env:LUMA_TOPDOWN_ZIP = $null; $env:LUMA_TOPDOWN_SHOT = $null; Pop-Location }
