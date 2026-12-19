# Checks that Unity links survive a rename, a new version, a draft, inserted frames and renamed tags. Needs the ZIPs made by scripts/t16a-acceptance.ts.
param(
  [string]$LinkDir = '.cache/t16a/unity-links',
  [string]$Editor = 'D:/Unity/Unity Hub/6000.3.21f1/Editor/Unity.exe'
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
Push-Location $repo
try {
  if (-not (Test-Path -LiteralPath $Editor -PathType Leaf)) {
    throw "UNITY_RUNTIME_NOT_AVAILABLE: Missing Unity Editor at $Editor"
  }

  $links = [IO.Path]::GetFullPath([IO.Path]::Combine($repo, $LinkDir))
  foreach ($name in '1-first.zip', '2-renamed.zip', '3-replaced.zip', '4-draft.zip', '5-frames.zip', '6-deleted.zip', 'expect.json') {
    if (-not (Test-Path -LiteralPath (Join-Path $links $name) -PathType Leaf)) { throw "Missing $name in $links. Run scripts/t16a-acceptance.ts first." }
  }
  $project = Join-Path $repo '.cache/t16a/unity-project'
  $assets = Join-Path $project 'Assets'
  $packages = Join-Path $project 'Packages'
  $settings = Join-Path $project 'ProjectSettings'
  $out = Join-Path $repo '.cache/t16a/unity-results'
  foreach ($dir in @($assets, $packages, $settings, $out)) { [IO.Directory]::CreateDirectory($dir) | Out-Null }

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

  $env:LUMA_LINK_DIR = $links
  foreach ($stage in 'Stage1ImportsAndLinksAPrefab', 'Stage2KeepsLinksAfterRename', 'Stage3KeepsLinksAfterNewVersion', 'Stage4DraftLeavesTheApprovedFolderAlone', 'Stage5KeepsPicturesAfterInsertedFramesAndRenamedTags', 'Stage6DeletedFrameGoesMissingInsteadOfShowingAnother') {
    $log = Join-Path $out "$stage.log"
    $xml = Join-Path $out "$stage.xml"
    if (Test-Path -LiteralPath $xml) { Remove-Item -LiteralPath $xml }
    Invoke-Unity ('-batchmode -nographics -projectPath "' + $project + '" -runTests -testPlatform EditMode -testFilter "LumaCollectionLinkTests.' + $stage + '" -testResults "' + $xml + '" -logFile "' + $log + '"') $log 400 ''
    $run = ([xml](Get-Content -LiteralPath $xml -Raw)).'test-run'
    if ($run.result -ne 'Passed' -or [int]$run.passed -ne 1 -or [int]$run.total -ne 1) { throw "$stage failed ($($run.result) $($run.passed)/$($run.total)). See $log" }
    Write-Output "$stage PASS"
  }
} finally { $env:LUMA_LINK_DIR = $null; Pop-Location }
