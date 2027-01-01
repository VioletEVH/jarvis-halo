<#
.SYNOPSIS
Build a Windows source release from a committed revision. No checkout or network access.
.EXAMPLE
.\tools\package-release.ps1 -Version v0.7.0 -OutputDir ..\releases
.EXAMPLE
.\tools\package-release.ps1 -Version v0.7.0-rc.1 -Ref HEAD -OutputDir ..\preview
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^v?\d+\.\d+\.\d+(-[0-9A-Za-z][0-9A-Za-z.-]*)?$')]
    [string]$Version,
    [Parameter(Mandatory)][string]$OutputDir,
    [ValidatePattern('^[0-9a-zA-Z][0-9a-zA-Z_./-]*$')][string]$Ref
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$tag = 'v' + $Version.TrimStart('v')
if (!$Ref) { $Ref = "refs/tags/$tag" }
$name = "Jarvis-Halo-$tag-win-source"
$dir = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDir)
$zip = Join-Path $dir "$name.zip"
if ([IO.File]::Exists($zip) -or [IO.File]::Exists("$zip.sha256")) {
    throw "Release already exists: $zip. Choose a new version or output directory."
}

function Read-GitText {
    & git -C $repo -c core.quotepath=false @args
    if ($LASTEXITCODE -ne 0) { throw "Cannot read $Ref from Git: $args" }
}

# Git writes UTF-8 paths. Windows PowerShell otherwise decodes them using the OEM code page.
$previousEncoding = [Console]::OutputEncoding
$temporary = Join-Path $dir ([IO.Path]::GetRandomFileName())
try {
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    $commit = Read-GitText rev-parse --verify "$Ref^{commit}"
    $regular = @(Read-GitText ls-tree -r $commit | ForEach-Object {
        if ($_ -cmatch '^100(?:644|755) blob [0-9a-f]+\t(.+)$') { $Matches[1] }
    })

    # No recursive worktree copy. Only the browser runtime, its entry-point assets
    # and documentation belong here; profiles, desktop builds and test data do not.
    $files = @(
        'README.md', '使用说明.md', '启动 Jarvis.cmd', '用 Edge 打开.cmd', '启用 PDF.cmd',
        'server.py', 'brain.py', 'communications.py', 'connectors.py', 'desktop.py',
        'documents.py', 'environment.py', 'icons.py', 'live.py', 'narrator.py',
        'pictures.py', 'select_unread.ps1', 'weather.py', 'workspace.py',
        'ui/index.html', 'ui/app.js', 'ui/style.css', 'ui/brief.json'
    )
    foreach ($module in @('server', 'narrator')) {
        foreach ($line in (Read-GitText show "${commit}:$module.py")) {
            if ($line -match '^\s*import (offline_voice|speech_translation)\b') {
                $files += $Matches[1] + '.py'
            }
        }
    }
    $html = (Read-GitText show "${commit}:ui/index.html") -join "`n"
    foreach ($m in [regex]::Matches($html, '(?:src|href)=["''](?:\./)?([\w.-]+\.(?:js|css|svg|png|webp))["'']')) {
        $files += 'ui/' + $m.Groups[1].Value
    }
    foreach ($doc in @('README.md', '使用说明.md')) {
        $body = (Read-GitText show "${commit}:$doc") -join "`n"
        foreach ($m in [regex]::Matches($body, '(?:\]\(|src=["''])(?:\./)?(docs/[\w.-]+\.(?:png|jpe?g|webp|svg|md))')) {
            $files += $m.Groups[1].Value
        }
    }
    if ($regular -ccontains 'LICENSE') { $files += 'LICENSE' }
    $files = @($files | Sort-Object -Unique)
    $missing = @($files | Where-Object { $regular -cnotcontains $_ })
    if ($missing.Count) { throw "Missing regular release files in $Ref : $($missing -join ', ')" }

    [void][IO.Directory]::CreateDirectory($dir)
    & git -C $repo -c core.autocrlf=true archive --format=zip "--prefix=$name/" "--output=$temporary" $commit -- @files
    if ($LASTEXITCODE -ne 0) { throw "git archive failed for $commit" }

    # export-ignore attributes can silently remove files; verify the final ZIP.
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::OpenRead($temporary)
    try {
        $actual = @($archive.Entries | Where-Object Name | ForEach-Object { $_.FullName })
        $expected = @($files | ForEach-Object { "$name/$_" })
        if (Compare-Object -ReferenceObject $expected -DifferenceObject $actual -CaseSensitive) {
            throw 'ZIP contents do not match the release manifest.'
        }
    } finally { $archive.Dispose() }

    $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $temporary).Hash.ToLowerInvariant()
    [IO.File]::Move($temporary, $zip)
    [IO.File]::WriteAllText("$zip.sha256", "$hash  $name.zip`n", [Text.Encoding]::ASCII)
    [pscustomobject]@{ Commit = $commit; Files = $files.Count; Archive = $zip; SHA256 = $hash }
} finally {
    [Console]::OutputEncoding = $previousEncoding
    if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) }
}
