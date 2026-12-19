param(
  [string]$Editor = 'D:/Unity/Unity Hub/6000.3.21f1/Editor/Unity.exe'
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Push-Location $repo
try {
  if (-not (Test-Path -LiteralPath $Editor -PathType Leaf)) {
    throw "UNITY_RUNTIME_NOT_AVAILABLE: Missing Unity Editor at $Editor"
  }

  $zipPath = [IO.Path]::GetFullPath('.cache/phase6-courtyard/knight-courtyard-unity.zip')
  $project = [IO.Path]::GetFullPath('.cache/phase6-courtyard-unity')
  $assets = Join-Path $project 'Assets'
  $packages = Join-Path $project 'Packages'
  $settings = Join-Path $project 'ProjectSettings'
  $out = [IO.Path]::GetFullPath('.cache/phase6-courtyard/results')
  foreach ($dir in @($assets, $packages, $settings, $out)) { [IO.Directory]::CreateDirectory($dir) | Out-Null }

  & node --experimental-strip-types scripts/export-unity-courtyard.ts --out $zipPath
  if ($LASTEXITCODE -ne 0) { throw 'Courtyard Unity ZIP export failed.' }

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

  $importLog = Join-Path $out 'courtyard-import.log'
  Invoke-Unity ('-batchmode -nographics -quit -projectPath "' + $project + '" -executeMethod LumaSpriteUnityImporter.BatchImportCourtyard -luma-zip "' + $zipPath + '" -luma-dest "Assets/Resources/LumaCourtyard" -logFile "' + $importLog + '"') $importLog 300 'LUMA_COURTYARD_IMPORT_PASS'
  Write-Output 'Unity Courtyard BatchImport PASS'

  foreach ($mode in 'EditMode', 'PlayMode') {
    $log = Join-Path $out ("courtyard-" + $mode + ".log")
    $xml = Join-Path $out ("courtyard-" + $mode + ".xml")
    Invoke-Unity ('-batchmode -nographics -projectPath "' + $project + '" -runTests -testPlatform ' + $mode + ' -testFilter "LumaUnityPhase6Tests;LumaCourtyardPlayModeTests" -testResults "' + $xml + '" -logFile "' + $log + '"') $log 240 ''
    $tests = [xml](Get-Content -LiteralPath $xml -Raw)
    $result = $tests.'test-run'.result
    $passed = [int]$tests.'test-run'.passed
    $total = [int]$tests.'test-run'.total
    if ($result -ne 'Passed' -or $passed -lt 1 -or $passed -ne $total) {
      throw "Unity Courtyard $mode failed ($result $passed/$total). See $log"
    }
    Write-Output "$mode PASS $passed/$total"
  }
} finally { Pop-Location }
