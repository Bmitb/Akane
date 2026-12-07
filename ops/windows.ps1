param([string]$Action = 'open')
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$forward = @($args)
function Find-AkaneNode {
    $standard = Get-Command node.exe -CommandType Application -All -ErrorAction SilentlyContinue
    $candidates = @($standard | ForEach-Object Source)
    $candidates += Join-Path $env:ProgramFiles 'nodejs\node.exe'
    $candidates += Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe'
    $candidates += Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
    foreach ($candidate in $candidates) {
        if ((Test-Path -LiteralPath $candidate -PathType Leaf) -and
            ((& $candidate --version) -match '^v(2[2-9]|[3-9][0-9]+|[1-9][0-9]{2,})\.')) {
            return $candidate
        }
    }
}

try {
    if ($Action -eq 'setup' -and $forward -contains '--install-missing') {
        if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) {
            throw 'Install Microsoft App Installer (winget), then run setup.cmd --install-missing.'
        }
        if (-not (Get-Command git.exe -ErrorAction SilentlyContinue) -and
            -not (Test-Path (Join-Path $env:ProgramFiles 'Git\cmd\git.exe'))) {
            & winget.exe install --id Git.Git --exact --source winget --disable-interactivity
            if ($LASTEXITCODE) { throw 'Complete the Git for Windows installation, then rerun setup.cmd.' }
        }
        if (-not (Find-AkaneNode)) {
            & winget.exe install --id OpenJS.NodeJS.LTS --exact --source winget --disable-interactivity
            if ($LASTEXITCODE) { throw 'Complete the Node.js LTS installation, then rerun setup.cmd.' }
        }
        $forward = @($forward | Where-Object { $_ -ne '--install-missing' })
    }
    $gitDirectory = Join-Path $env:ProgramFiles 'Git\cmd'
    if (Test-Path -LiteralPath (Join-Path $gitDirectory 'git.exe')) { $env:Path += ";$gitDirectory" }
    $node = Find-AkaneNode
    if (-not $node) {
        if ($Action -eq 'open' -and $forward -notcontains '--offline') {
            $state = if ($env:AKANE_STATE_DIR) { $env:AKANE_STATE_DIR } else { Join-Path $env:LOCALAPPDATA 'Akane' }
            $machine = Join-Path $state 'machine.json'
            if (Test-Path -LiteralPath $machine) {
                $url = (Get-Content -Raw -Encoding UTF8 -LiteralPath $machine | ConvertFrom-Json).onlineUrl
                if ($url -and $url -match '^https://[a-z0-9.-]+(?::[0-9]+)?$' -and $url -notmatch '^https://(localhost|127\.|0\.)') {
                    $homePage = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 12
                    if ($homePage.BaseResponse.ResponseUri.Authority -eq ([uri]$url).Authority -and
                        $homePage.Content -match '<title>KMA \| Xem|Akane</title>') {
                        if ($forward -notcontains '--no-browser') { Start-Process $url }
                        Write-Output "KMA Viewer HTTPS: $url (Android not yet tested)"
                        exit 0
                    }
                }
            }
        }
        throw 'Run setup.cmd --install-missing to install Node.js 22+.'
    }
    $env:Path = (Split-Path -Parent $node) + ';' + $env:Path

    if ($Action -eq 'setup') {
        if (Get-Command git.exe -ErrorAction SilentlyContinue) {
            & git.exe --version
            & git.exe credential-manager --version
            if ($LASTEXITCODE) { throw 'Update Git for Windows with Git Credential Manager.' }
        } else {
            Write-Output 'Git unavailable; ZIP or verified online viewing is still available.'
        }
        & $node --version
        $shortcutPath = $null
        if ($forward.Count -eq 2 -and $forward[0] -eq '--shortcut') {
            $shortcutPath = [IO.Path]::GetFullPath([string]$forward[1])
            if ([IO.Path]::GetExtension($shortcutPath) -ne '.lnk') { throw 'Shortcut must end with .lnk.' }
        } elseif ($forward.Count -eq 0) {
            $desktop = [Environment]::GetFolderPath('DesktopDirectory')
            if (-not $desktop) { throw 'Windows Desktop directory was not detected.' }
            $shortcutPath = Join-Path $desktop 'Akane.lnk'
        } else { throw 'Use setup.cmd [--install-missing] [--shortcut X:\path\Akane.lnk].' }
        $shell = New-Object -ComObject WScript.Shell
        $target = Join-Path $repo 'start.cmd'
        $shortcut = $shell.CreateShortcut($shortcutPath)
        if ((Test-Path -LiteralPath $shortcutPath) -and $shortcut.TargetPath -ne $target) {
            throw 'A different shortcut already uses this path. Choose --shortcut with a new .lnk name.'
        }
        $shortcut.TargetPath = $target
        $shortcut.WorkingDirectory = $repo
        $shortcut.Description = 'Open the Akane KMA Viewer'
        $shortcut.Save()
        Write-Output "Shortcut: $shortcutPath"
        exit 0
    }
    if ($Action -eq 'password') {
        $secure = Read-Host 'Team password (minimum 16 characters)' -AsSecureString
        $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
        $handle = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($handle) | & $node (Join-Path $PSScriptRoot 'password.mjs') }
        finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($handle); $secure.Dispose() }
        exit $LASTEXITCODE
    }
    if ($Action -in @('check', 'close', 'memory')) {
        & $node (Join-Path $PSScriptRoot ($Action + '.mjs')) @forward
    } else {
        & $node (Join-Path $PSScriptRoot 'akane.mjs') $Action @forward
    }
    exit $LASTEXITCODE
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
