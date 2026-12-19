# T15 measuring scene: export data, refresh the sandbox project, run Play Mode tests, build the player, probe its FPS.
# The sandbox, captures and the player stay in .cache/t15 because they contain Ranger pixels.
param(
  [string]$Editor = 'D:/Unity/Unity Hub/6000.3.21f1/Editor/Unity.exe',
  [string]$Filter = '',
  [switch]$SkipTests,
  [switch]$SkipBuild
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
Push-Location $repo
try {
  if (-not (Test-Path -LiteralPath $Editor -PathType Leaf)) { throw "UNITY_RUNTIME_NOT_AVAILABLE: Missing Unity Editor at $Editor" }
  $root = Join-Path $repo '.cache/t15'
  $project = Join-Path $root 'unity'
  # A filtered run never mixes with the full results that report.py reads.
  $results = Join-Path $root $(if ($Filter) { 'results-partial' } else { 'results' })
  $data = Join-Path $project 'Assets/Resources/T15'
  $code = Join-Path $project 'Assets/Measure'
  foreach ($dir in $data, $results, (Join-Path $project 'Packages'), (Join-Path $project 'ProjectSettings')) { [IO.Directory]::CreateDirectory($dir) | Out-Null }

  # The Workbench build hashes every approved sheet and track, then rewrites sources.json from them.
  & node --experimental-strip-types scripts/animation-workbench.ts build | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'An approved T14 source changed.' }
  & node --experimental-strip-types integrations/unity/measure/export-data.ts --out $data
  if ($LASTEXITCODE -ne 0) { throw 'T15 data export failed.' }

  [IO.File]::WriteAllText((Join-Path $project 'ProjectSettings/ProjectVersion.txt'), "m_EditorVersion: 6000.3.21f1`nm_EditorVersionWithRevision: 6000.3.21f1 (c02631ffc030)`n")
  # Same package list as run-platformer.ps1, so both sandboxes resolve to the same versions.
  [IO.File]::WriteAllText((Join-Path $project 'Packages/manifest.json'), @'
{
  "dependencies": {
    "com.unity.2d.sprite": "1.0.0",
    "com.unity.2d.tilemap": "1.0.0",
    "com.unity.render-pipelines.universal": "17.3.0",
    "com.unity.modules.audio": "1.0.0",
    "com.unity.modules.imageconversion": "1.0.0",
    "com.unity.modules.jsonserialize": "1.0.0",
    "com.unity.modules.tilemap": "1.0.0",
    "com.unity.modules.physics2d": "1.0.0",
    "com.unity.modules.imgui": "1.0.0",
    "com.unity.modules.screencapture": "1.0.0",
    "com.unity.test-framework": "1.6.0"
  }
}
'@)

  # Mirror the code so a file removed from the repo also leaves the sandbox. Unchanged files keep their timestamps.
  & robocopy $PSScriptRoot $code *.cs *.asmdef /S /PURGE /XF *.meta /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed: $LASTEXITCODE" }
  $global:LASTEXITCODE = 0 # 1 to 7 mean success with copies

  function Invoke-Unity([string]$arguments, [string]$name, [int]$timeoutSec, [string]$marker) {
    $log = Join-Path $results "$name.log"
    $job = Start-Process -FilePath $Editor -WorkingDirectory $project -WindowStyle Hidden -PassThru -ArgumentList "-batchmode -projectPath `"$project`" -logFile `"$log`" $arguments"
    if (-not $job.WaitForExit($timeoutSec * 1000)) {
      Stop-Process -Id $job.Id -Force
      throw "Unity timed out ($timeoutSec s): $log"
    }
    if ($marker -and ($job.ExitCode -ne 0 -or -not (Select-String -LiteralPath $log -Pattern $marker -Quiet))) {
      Select-String -LiteralPath $log -Pattern 'error CS|Exception|LUMA_MEASURE' | Select-Object -First 25 | ForEach-Object Line
      throw "Unity failed with exit $($job.ExitCode): $log"
    }
    $script:unityExit = $job.ExitCode
  }

  Invoke-Unity '-quit -executeMethod LumaMeasure.MeasureBuild.Setup' 'setup' 900 'LUMA_MEASURE_SETUP_PASS'
  Write-Output 'Setup PASS'

  if (-not $SkipTests) {
    # Old results go only after export and compile passed.
    Get-ChildItem -LiteralPath $results -Exclude '*.log' | Remove-Item -Recurse -Force
    $xml = Join-Path $results 'playmode.xml'
    $env:LUMA_MEASURE_OUT = $results
    $select = if ($Filter) { " -testFilter `"$Filter`"" } else { '' }
    Invoke-Unity "-runTests -testPlatform PlayMode -testResults `"$xml`"$select" 'playmode' 900 ''
    if (-not (Test-Path -LiteralPath $xml)) {
      Select-String -LiteralPath (Join-Path $results 'playmode.log') -Pattern 'error CS|Exception' | Select-Object -First 25 | ForEach-Object Line
      throw 'Play Mode tests wrote no result file.'
    }
    $run = ([xml](Get-Content -LiteralPath $xml -Raw)).'test-run'
    Write-Output "PlayMode $($run.result) $($run.passed)/$($run.total)"
    Select-Xml -LiteralPath $xml -XPath "//test-case[@result='Failed']" | ForEach-Object { "FAIL $($_.Node.name): $($_.Node.failure.message.InnerText)" }
    if ($run.result -ne 'Passed' -or [int]$run.passed -lt 1) { throw 'Play Mode tests did not pass.' }
    if ($unityExit -ne 0) { throw "Unity exited with $unityExit after the tests." }
  }

  if (-not $SkipBuild -and -not $Filter) {
    $exe = Join-Path $root 'play/LumaMeasure.exe'
    Invoke-Unity "-quit -executeMethod LumaMeasure.MeasureBuild.Build -luma-out `"$exe`"" 'build' 900 'LUMA_MEASURE_BUILD_PASS'
    Write-Output "Build PASS $exe"

    # Opens a visible window for about three minutes. Frame rates are only valid with the real display.
    $probe = Join-Path $root 'probe'
    if (Test-Path -LiteralPath $probe) { Remove-Item -LiteralPath $probe -Recurse -Force }
    [IO.Directory]::CreateDirectory($probe) | Out-Null
    $player = Start-Process -FilePath $exe -PassThru -ArgumentList "-luma-probe `"$probe`" -logFile `"$probe\player.log`""
    if (-not $player.WaitForExit(420000)) { Stop-Process -Id $player.Id -Force; throw 'FPS probe timed out.' }
    if ($player.ExitCode -ne 0 -or -not (Test-Path -LiteralPath (Join-Path $probe 'probe.json'))) { throw "FPS probe failed with exit $($player.ExitCode)." }
    Write-Output 'FPS probe finished'
  }
} finally { Pop-Location }
