# T16B marsh: export the map through Studio, import it as Tilemaps, check links, run Play Mode tests, build the player.
# -House also exports the Mistfen house and runs the T16C checks in .cache/t16c.
# -Atmosphere uses the T16D draft (backdrop, night, rain, animated water) from scripts/mistfen-atmosphere.ts in .cache/t16d.
# -Actors adds the ferryman, the bog toad and the hand lamp from the newest T16E draft (scripts/mistfen-actors.ts) in .cache/t16e.
# -Interface adds the talk, bag, HUD and items of the newest T16F draft (scripts/mistfen-ui.ts) in .cache/t16f.
# -Effects adds the effects, sounds and cue table of the newest T16G draft (scripts/mistfen-vfx.ts) in .cache/t16g.
# -Areas builds the stage of two areas from the newest T17 draft (scripts/mistfen-areas.ts) in .cache/t17 and runs only its tests.
# -Web builds the browser player into play-web instead of the Windows one. It needs Web Build Support in the Unity Hub.
# All players contain Ranger pixels. Keep them local until the owner releases one.
param(
  [string]$Editor = 'D:/Unity/Unity Hub/6000.3.21f1/Editor/Unity.exe',
  [string]$Filter = '',
  [switch]$House,
  [switch]$Atmosphere,
  [switch]$Actors,
  [switch]$Interface,
  [switch]$Effects,
  [switch]$Areas,
  [switch]$Web,
  [switch]$SkipTests,
  [switch]$SkipBuild
)
$ErrorActionPreference = 'Stop'
if ($Effects) { $Interface = $true } # The same run again, with cues.
if ($Interface) { $Actors = $true } # The interface run is the actor run on a newer draft.
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
Push-Location $repo
try {
  if (-not (Test-Path -LiteralPath $Editor -PathType Leaf)) { throw "UNITY_RUNTIME_NOT_AVAILABLE: Missing Unity Editor at $Editor" }
  if ($Web -and -not (Test-Path -LiteralPath (Join-Path (Split-Path $Editor) 'Data/PlaybackEngines/WebGLSupport'))) { throw 'WEB_SUPPORT_NOT_INSTALLED: add Web Build Support to this Editor in the Unity Hub.' }
  $root = Join-Path $repo $(if ($Areas) { '.cache/t17' } elseif ($Effects) { '.cache/t16g' } elseif ($Interface) { '.cache/t16f' } elseif ($Actors) { '.cache/t16e' } elseif ($Atmosphere) { '.cache/t16d' } elseif ($House) { '.cache/t16c' } else { '.cache/t16b' })
  $project = Join-Path $root 'unity'
  # A filtered run never mixes with the full results that report.py reads.
  $results = Join-Path $root $(if ($Filter) { 'results-partial' } else { 'results' })
  $data = Join-Path $project 'Assets/Resources/T15'
  $inputs = Join-Path $root 'unity-in'
  foreach ($dir in $data, $results, (Join-Path $project 'Packages'), (Join-Path $project 'ProjectSettings')) { [IO.Directory]::CreateDirectory($dir) | Out-Null }

  # The Workbench build hashes every approved sheet and track, then rewrites sources.json from them.
  & node --experimental-strip-types scripts/animation-workbench.ts build | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'An approved T14 source changed.' }
  & node --experimental-strip-types integrations/unity/measure/export-data.ts --out $data $(if ($Actors -or $Areas) { '--night' })
  if ($LASTEXITCODE -ne 0) { throw 'T15 data export failed.' }
  if (-not $Areas) {
    & node --experimental-strip-types --disable-warning=ExperimentalWarning scripts/mistfen-terrain.ts unity $(if ($House -or $Atmosphere -or $Actors) { "house" } else { "marsh" }) | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Marsh export failed.' }
  }

  if ($Areas) {
    & node --experimental-strip-types --disable-warning=ExperimentalWarning scripts/mistfen-areas-check.ts
    if ($LASTEXITCODE -ne 0) { throw 'Area export failed.' }
  } elseif ($Actors) {
    # The draft the owner reviews is only read, never built again, so its asset IDs stay.
    if (-not (Test-Path (Join-Path $root 'draft-*'))) {
      & node --experimental-strip-types $(if ($Effects) { 'scripts/mistfen-vfx.ts' } elseif ($Interface) { 'scripts/mistfen-ui.ts' } else { 'scripts/mistfen-actors.ts' })
      if ($LASTEXITCODE -ne 0) { throw 'Actor draft failed.' }
    }
    & node --experimental-strip-types --disable-warning=ExperimentalWarning scripts/mistfen-actors-check.ts --cache $(if ($Effects) { '.cache/t16g' } elseif ($Interface) { '.cache/t16f' } else { '.cache/t16e' })
    if ($LASTEXITCODE -ne 0) { throw 'Actor export failed.' }
    if ($Effects) {
      & node --experimental-strip-types --disable-warning=ExperimentalWarning scripts/mistfen-vfx-check.ts
      if ($LASTEXITCODE -ne 0) { throw 'Effects export failed.' }
    }
    Copy-Item -Path (Join-Path $repo '.cache/t16c/unity-in/marsh-*'), (Join-Path $repo '.cache/t16d/unity-in/backdrop-expected.json') -Destination $inputs -Force
    if ($Interface) { Copy-Item -Path (Join-Path $repo '.cache/t16f/approved/*.png') -Destination $inputs -Force }
  } elseif ($Atmosphere) {
    # Built on the T16C draft the play test used; its IDs stay. The marsh packages come from the house export above.
    & node --experimental-strip-types scripts/mistfen-atmosphere.ts
    if ($LASTEXITCODE -ne 0) { throw 'Atmosphere export failed.' }
    Copy-Item -Path (Join-Path $repo '.cache/t16c/unity-in/marsh-*') -Destination $inputs -Force
    Copy-Item -LiteralPath (Join-Path $repo 'out/review/t16c/mistfen.png') -Destination $data -Force
  } elseif ($House) {
    & node --experimental-strip-types scripts/mistfen-house.ts
    if ($LASTEXITCODE -ne 0) { throw 'House export failed.' }
    Copy-Item -LiteralPath (Join-Path $repo 'out/review/t16c/mistfen.png') -Destination $data -Force
  }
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
  foreach ($pair in @(@('../Runtime', 'Luma/Runtime'), @('../Editor', 'Luma/Editor'), @('../measure/Runtime', 'Measure/Runtime'), @('../measure/Editor', 'Measure/Editor'), @('.', 'Marsh'))) {
    & robocopy ([IO.Path]::GetFullPath((Join-Path $PSScriptRoot $pair[0]))) (Join-Path $project "Assets/$($pair[1])") *.cs *.asmdef /S /PURGE /XF *.meta /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy failed: $LASTEXITCODE" }
  }
  $global:LASTEXITCODE = 0 # 1 to 7 mean success with copies

  function Invoke-Unity([string]$arguments, [string]$name, [int]$timeoutSec, [string]$marker) {
    $log = Join-Path $results "$name.log"
    $job = Start-Process -FilePath $Editor -WorkingDirectory $project -WindowStyle Hidden -PassThru -ArgumentList "-batchmode -projectPath `"$project`" -logFile `"$log`" $arguments"
    if (-not $job.WaitForExit($timeoutSec * 1000)) {
      Stop-Process -Id $job.Id -Force
      throw "Unity timed out ($timeoutSec s): $log"
    }
    if ($marker -and ($job.ExitCode -ne 0 -or -not (Select-String -LiteralPath $log -Pattern $marker -Quiet))) {
      Select-String -LiteralPath $log -Pattern 'error CS|Exception|LUMA_MARSH' | Select-Object -First 25 | ForEach-Object Line
      throw "Unity failed with exit $($job.ExitCode): $log"
    }
    $script:unityExit = $job.ExitCode
  }

  if (-not $SkipTests -and -not $Filter -and -not $Areas) { # the links of both areas are checked in Setup
    Invoke-Unity "-quit -executeMethod MarshBuild.Links -luma-in `"$inputs`"" 'links' 1500 'LUMA_MARSH_LINKS_PASS'
    Write-Output 'Links PASS'
  }
  Invoke-Unity "-quit -executeMethod MarshBuild.Setup -luma-in `"$inputs`"" 'setup' 1500 'LUMA_MARSH_SETUP_PASS'
  Write-Output 'Setup PASS'

  if (-not $SkipTests) {
    # Old results go only after export and compile passed.
    Get-ChildItem -LiteralPath $results -Exclude '*.log' | Remove-Item -Recurse -Force
    $xml = Join-Path $results 'playmode.xml'
    $env:LUMA_MARSH_OUT = $results
    $env:LUMA_MARSH_IN = $inputs
    $select = if ($Filter) { " -testFilter `"$Filter`"" } elseif ($Areas) { ' -testFilter StageTests' } else { '' }
    Invoke-Unity "-runTests -testPlatform PlayMode -assemblyNames LumaMarsh.PlayMode -testResults `"$xml`"$select" 'playmode' 900 ''
    if (-not (Test-Path -LiteralPath $xml)) {
      Select-String -LiteralPath (Join-Path $results 'playmode.log') -Pattern 'error CS|Exception' | Select-Object -First 25 | ForEach-Object Line
      throw 'Play Mode tests wrote no result file.'
    }
    $run = ([xml](Get-Content -LiteralPath $xml -Raw)).'test-run'
    Write-Output "PlayMode $($run.result) $($run.passed)/$($run.total)"
    Select-Xml -LiteralPath $xml -XPath "//test-case[@result='Failed']" | ForEach-Object { "FAIL $($_.Node.name): $($_.Node.failure.message.InnerText)" }
    # House and Atmosphere tests ignore themselves without their packages, which makes the run 'Skipped:Ignored'.
    if ([int]$run.failed -ne 0 -or [int]$run.inconclusive -ne 0 -or [int]$run.passed -lt 1) { throw 'Play Mode tests did not pass.' }
    if ($unityExit -ne 0) { throw "Unity exited with $unityExit after the tests." }
  }

  if (-not $SkipBuild -and -not $Filter) {
    if ($Web) {
      $site = Join-Path $root 'play-web'
      Invoke-Unity "-quit -buildTarget WebGL -executeMethod MarshBuild.BuildWeb -luma-out `"$site`"" 'build-web' 3000 'LUMA_MARSH_WEB_PASS'
      # Unity names the build files after the folder; the page in the repo expects play-web.
      Remove-Item -LiteralPath (Join-Path $site 'TemplateData') -Recurse -Force -ErrorAction SilentlyContinue
      Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'web/index.html') -Destination $site -Force
      Write-Output "Web build PASS $site"
    } else {
      $exe = Join-Path $root 'play/LumaMarsh.exe'
      Invoke-Unity "-quit -executeMethod MarshBuild.Build -luma-out `"$exe`"" 'build' 900 'LUMA_MARSH_BUILD_PASS'
      Write-Output "Build PASS $exe"
    }
  }
} finally { Pop-Location }
