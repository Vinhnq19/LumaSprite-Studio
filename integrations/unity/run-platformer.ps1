param(
  [string]$Editor = 'D:/Unity/Unity Hub/6000.3.21f1/Editor/Unity.exe',
  [string]$ScreenshotDir = ''
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Push-Location $repo
try {
  if (-not (Test-Path -LiteralPath $Editor -PathType Leaf)) {
    throw "UNITY_RUNTIME_NOT_AVAILABLE: Missing Unity Editor at $Editor"
  }

  $zipPath = [IO.Path]::GetFullPath('.cache/unity-platformer-slice/lumasprite-platformer.zip')
  $project = [IO.Path]::GetFullPath('.cache/unity-platformer-project')
  $assets = Join-Path $project 'Assets'
  $packages = Join-Path $project 'Packages'
  $settings = Join-Path $project 'ProjectSettings'
  $out = [IO.Path]::GetFullPath('.cache/unity-platformer-slice/results')
  foreach ($dir in @($assets, $packages, $settings, $out)) { [IO.Directory]::CreateDirectory($dir) | Out-Null }

  & node --experimental-strip-types scripts/export-unity-platformer.ts --out $zipPath
  if ($LASTEXITCODE -ne 0) { throw 'Platformer Unity ZIP export failed.' }

  [IO.File]::WriteAllText((Join-Path $settings 'ProjectVersion.txt'), "m_EditorVersion: 6000.3.21f1`nm_EditorVersionWithRevision: 6000.3.21f1 (c02631ffc030)`n")
  $manifestJson = @'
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
'@
  [IO.File]::WriteAllText((Join-Path $packages 'manifest.json'), $manifestJson)

  foreach ($folder in 'Runtime', 'Editor', 'Tests') {
    $from = Join-Path $PSScriptRoot $folder
    foreach ($file in Get-ChildItem -LiteralPath $from -Recurse -File) {
      $rel = $file.FullName.Substring($PSScriptRoot.TrimEnd('\', '/').Length + 1)
      $dest = Join-Path $assets $rel
      [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest)) | Out-Null
      if (-not (Test-Path -LiteralPath $dest) -or ((Get-FileHash $file.FullName).Hash -ne (Get-FileHash $dest).Hash)) {
        Copy-Item -LiteralPath $file.FullName -Destination $dest -Force
      }
    }
  }

  function Invoke-Unity([string]$arguments, [string]$logPath, [int]$timeoutSec, [string]$marker) {
    $job = Start-Process -FilePath $Editor -WorkingDirectory $project -ArgumentList $arguments -WindowStyle Hidden -PassThru
    if (-not $job.WaitForExit($timeoutSec * 1000)) {
      Stop-Process -Id $job.Id -Force
      if (Test-Path -LiteralPath $logPath) { Get-Content -LiteralPath $logPath -Tail 50 }
      throw "Unity timed out ($timeoutSec s): $logPath"
    }
    if ($job.ExitCode -ne 0 -or ($marker -and -not (Select-String -LiteralPath $logPath -Pattern $marker -Quiet))) {
      if (Test-Path -LiteralPath $logPath) { Get-Content -LiteralPath $logPath -Tail 80 }
      throw "Unity failed with exit $($job.ExitCode): $logPath"
    }
  }

  $importLog = Join-Path $out 'platformer-import.log'
  Invoke-Unity ('-batchmode -nographics -quit -projectPath "' + $project + '" -executeMethod LumaSpriteUnityImporter.BatchImportPlatformer -luma-zip "' + $zipPath + '" -luma-dest "Assets/Resources/LumaPlatformer" -logFile "' + $importLog + '"') $importLog 300 'LUMA_PLATFORMER_IMPORT_PASS'
  Write-Output 'Unity Platformer BatchImport PASS'

  if ($ScreenshotDir) {
    [IO.Directory]::CreateDirectory($ScreenshotDir) | Out-Null
    $env:LUMA_PLATFORMER_SCREENSHOT_DIR = $ScreenshotDir
  }

  $editLog = Join-Path $out 'platformer-EditMode.log'
  $editXml = Join-Path $out 'platformer-EditMode.xml'
  Invoke-Unity ('-batchmode -nographics -projectPath "' + $project + '" -runTests -testPlatform EditMode -testFilter LumaPlatformer -testResults "' + $editXml + '" -logFile "' + $editLog + '"') $editLog 240 ''
  $eTests = [xml](Get-Content -LiteralPath $editXml -Raw)
  if ($eTests.'test-run'.result -ne 'Passed' -or [int]$eTests.'test-run'.passed -lt 1 -or [int]$eTests.'test-run'.passed -ne [int]$eTests.'test-run'.total) {
    throw "Unity Platformer EditMode failed ($($eTests.'test-run'.result) $($eTests.'test-run'.passed)/$($eTests.'test-run'.total)). See $editLog"
  }
  Write-Output "EditMode PASS $($eTests.'test-run'.passed)/$($eTests.'test-run'.total)"

  # Run PlayMode with real graphics device enabled when capturing screenshots
  $gfxFlag = if ($ScreenshotDir) { '' } else { '-nographics ' }
  $playLog = Join-Path $out 'platformer-PlayMode.log'
  $playXml = Join-Path $out 'platformer-PlayMode.xml'
  Invoke-Unity ('-batchmode ' + $gfxFlag + '-projectPath "' + $project + '" -runTests -testPlatform PlayMode -testFilter LumaPlatformer -testResults "' + $playXml + '" -logFile "' + $playLog + '"') $playLog 240 ''
  $pTests = [xml](Get-Content -LiteralPath $playXml -Raw)
  if ($pTests.'test-run'.result -ne 'Passed' -or [int]$pTests.'test-run'.passed -lt 1 -or [int]$pTests.'test-run'.passed -ne [int]$pTests.'test-run'.total) {
    throw "Unity Platformer PlayMode failed ($($pTests.'test-run'.result) $($pTests.'test-run'.passed)/$($pTests.'test-run'.total)). See $playLog"
  }
  Write-Output "PlayMode PASS $($pTests.'test-run'.passed)/$($pTests.'test-run'.total)"
} finally {
  if ($ScreenshotDir) { Remove-Item Env:LUMA_PLATFORMER_SCREENSHOT_DIR -ErrorAction SilentlyContinue }
  Pop-Location
}
