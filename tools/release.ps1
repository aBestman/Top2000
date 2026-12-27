# Friends2000 release helper. Run from anywhere:
#   powershell -File tools\release.ps1           -> a whole version, v45: only if tools\gate.py passed with exactly these files
#   powershell -File tools\release.ps1 -Quick    -> a small one, v45.1: tools\gate.py --quick is enough. Only when the owner asks for a quick fix
#   ... -Seen                                    -> the screens that look different were looked at, one by one, and they're meant to
#   powershell -File tools\release.ps1 -Check    -> only the quick checks (a few seconds), changes nothing
#   powershell -File tools\release.ps1 -Back     -> something is badly wrong online: puts the files of the version before this one back here (then the
#                                                  quick gate and -Quick: phones only take a version with a new number)
# Checks: every local script/stylesheet the HTML pages load exists, is in the service worker's FILES list and
# carries the current ?v=; every FILES entry exists; no text file starts with a byte-order mark.
# Afterwards: commit, push, and tools\live.py says when it's live, whether it's all there and whether it works.
param([switch]$Check, [switch]$Quick, [switch]$Back, [switch]$Seen)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$utf8 = New-Object Text.UTF8Encoding $false
$problems = @()

$sw = [IO.File]::ReadAllText("$root\sw.js")
if ($sw -notmatch 'const VERSION = "top2000-v(\d+(?:\.\d+)?)"') { throw "sw.js: VERSION not found" }
$version = $Matches[1]
$files = [regex]::Matches(($sw -split 'const FILES = \[')[1].Split(']')[0], '"([^"]+)"') | ForEach-Object { $_.Groups[1].Value }

foreach ($f in $files) { if ($f -ne "./" -and -not (Test-Path "$root\$f")) { $problems += "sw.js FILES lists a missing file: $f" } }

$pages = Get-ChildItem "$root\*.html"
foreach ($p in $pages) {
  $html = [IO.File]::ReadAllText($p.FullName)
  foreach ($m in [regex]::Matches($html, '(?:src|href)="((?:js|css)?[^"#:]*?\.(?:js|css))(?:\?v=([\d.]+))?"')) {
    $file = $m.Groups[1].Value; $v = $m.Groups[2].Value
    if (-not (Test-Path "$root\$file")) { $problems += "$($p.Name) loads a missing file: $file" }
    if ($files -notcontains $file) { $problems += "$($p.Name) loads $file, but sw.js FILES doesn't list it (it won't work offline)" }
    if ($v -eq "") { $problems += "$($p.Name) loads $file without ?v= (phones may keep an old copy)" }
    elseif ($v -ne $version) { $problems += "$($p.Name) loads $file?v=${v}, but the version is $version" }
  }
}
foreach ($t in Get-ChildItem $root -Recurse -Include *.js, *.css, *.html, *.json, *.webmanifest, *.md -File | Where-Object { $_.FullName -notmatch '\\\.git\\' }) {
  $b = [IO.File]::ReadAllBytes($t.FullName)
  if ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF) { $problems += "$($t.Name) starts with a byte-order mark" }
}

if ($problems.Count) { $problems | ForEach-Object { Write-Host "PROBLEM: $_" -ForegroundColor Red }; exit 1 }
Write-Host "Checks OK (version $version, $($files.Count) cached files, $($pages.Count) pages)" -ForegroundColor Green
if ($Check) { exit 0 }

if ($Back) {
  if (git status --porcelain --untracked-files=no) { Write-Host "Commit or put away what you were working on first." -ForegroundColor Red; exit 1 }
  $was = @(git log --format="%h %s" | Where-Object { $_ -match "Friends2000 v" })[1]
  git checkout ($was -split " ")[0] -- index.html glass.css js sw.js data manifest.webmanifest
  [IO.File]::WriteAllText("$root\sw.js", ([IO.File]::ReadAllText("$root\sw.js") -replace 'top2000-v[\d.]+"', "top2000-v$version"""), $utf8)
  foreach ($p in $pages) { [IO.File]::WriteAllText($p.FullName, ([IO.File]::ReadAllText($p.FullName) -replace '\?v=[\d.]+"', "?v=$version"""), $utf8) }
  Write-Host "The files of '$was' are back. Now tools\gate.py --quick, and release.ps1 -Quick." -ForegroundColor Green
  exit 0
}

# The gate: passed, with these very files, and the big one for a whole version
$stamp = "$root\" + (git rev-parse --git-path gate.json)
if (-not (Test-Path $stamp)) { Write-Host "Not released: run tools\gate.py first." -ForegroundColor Red; exit 1 }
$gate = [IO.File]::ReadAllText($stamp) | ConvertFrom-Json
if (-not $gate.ok) { Write-Host "Not released: tools\gate.py didn't pass." -ForegroundColor Red; exit 1 }
if ($gate.files -ne (& py -I -X utf8 "$root\tools\gate.py" --fingerprint)) { Write-Host "Not released: something changed since tools\gate.py ran ($($gate.at))." -ForegroundColor Red; exit 1 }
if (-not $Quick -and $gate.mode -ne "full") { Write-Host "Not released: a whole version needs the whole gate (tools\gate.py without --quick)." -ForegroundColor Red; exit 1 }

if ($gate.looks -and -not $Seen) { Write-Host "Not released: $($gate.looks) screens look different from the last version. Look at them (.git\gate-pictures), then add -Seen." -ForegroundColor Red; exit 1 }

$main, $small = "$version.0".Split(".")[0, 1]
$next = if ($Quick) { "$main.$([int]$small + 1)" } else { "$([int]$main + 1)" }
[IO.File]::WriteAllText("$root\sw.js", $sw.Replace("""top2000-v$version""", """top2000-v$next"""), $utf8)
foreach ($p in $pages) {
  $html = [IO.File]::ReadAllText($p.FullName)
  [IO.File]::WriteAllText($p.FullName, ($html -replace '\?v=[\d.]+"', "?v=$next"""), $utf8)
}
Write-Host "Version $version -> $next. Now commit and push." -ForegroundColor Green
