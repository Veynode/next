# Installs Veynode on Windows where there is no npm, in PowerShell:
#
#   irm https://veynode.com/next/install.ps1 | iex
#
# It is the same program as `npm install -g @veynode/cli`, taken from npm's registry and checked against what npm says of
# @veynode/cli, and against the SHA-256 that this names for what it runs on. It goes to ~\.veynode\program\<version>. The folder `current` beside that leads to it,
# and is put into the person's own PATH, as is `bin`, for a session over SSH, which may not follow `current`. Nobody has
# to be an administrator. Then it starts Veynode, which from then on starts by itself when you log in; over SSH it goes
# on with `vn login`, whose page opens on any device. Run it again to update.
#
# With $env:VEYNODE_LOGIN_CODE='…' before it, it goes on with `vn login`, which starts Veynode and puts this computer
# into the account that the code is of. The web app shows this line, with a code, where you add a computer.
#
# $env:VEYNODE_NO_START=1: only install it.
# $env:VEYNODE_VERSION: another version than the latest. $env:VEYNODE_REGISTRY: a mirror of npm's registry.

# In a function of its own, so that a download that breaks off does nothing and the person's terminal stays as it is.
function Install-Veynode {
  $ErrorActionPreference = 'Stop'
  # Its bar makes a download in Windows PowerShell many times slower.
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

  $registry = if ($env:VEYNODE_REGISTRY) { $env:VEYNODE_REGISTRY.TrimEnd('/') } else { 'https://registry.npmjs.org' }
  $root = if ($env:VEYNODE_HOME) { $env:VEYNODE_HOME } else { Join-Path $env:USERPROFILE '.veynode' }
  $programs = Join-Path $root 'program'
  $current = Join-Path $programs 'current'
  $bin = Join-Path $programs 'bin'

  # Of the computer, also in a PowerShell that runs emulated.
  $processor = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Environment').PROCESSOR_ARCHITECTURE
  $kind = switch ($processor) {
    'AMD64' { 'win32-x64' }
    'ARM64' { 'win32-arm64' }
    default { throw "Veynode was not installed: there is none for a processor like $processor" }
  }

  $wanted = if ($env:VEYNODE_VERSION) { $env:VEYNODE_VERSION } else { 'latest' }
  $said = Invoke-RestMethod -UseBasicParsing "$registry/@veynode/cli/$wanted"
  $about = $said.vn
  $version = $about.version
  # From 0.2.2 on what it runs on is a package of its own, which stays the same over versions. Before, all was in one.
  $runtime = $about."runtime-$kind"
  $sum = if ($runtime) { $about."sum-$kind" } else { $about.$kind }
  if (-not $version) { throw "Veynode was not installed: $registry names no version" }
  if (-not $sum) { throw "Veynode was not installed: there is none for $kind yet" }

  $folder = Join-Path $programs $version
  $coming = Join-Path $programs "coming-$PID"
  if (Test-Path (Join-Path $folder 'vn.exe')) {
    Write-Host "Veynode $version is there already"
  } else {
    Write-Host "Getting Veynode $version for $kind"
    New-Item -ItemType Directory -Force $coming | Out-Null
    try {
      $archive = Join-Path $coming 'program.tgz'
      # Not Get-FileHash: a Windows PowerShell that a program in PowerShell 7 has started does not find it.
      function Get-Hash($algorithm) {
        $file = [IO.File]::OpenRead($archive)
        try { return , $algorithm.ComputeHash($file) } finally { $file.Dispose() }
      }
      # That of Windows: Git brings another one, which takes C: for the name of a computer.
      function Expand-Package($only) {
        & "$env:SystemRoot\System32\tar.exe" -xzf $archive -C $coming --strip-components 1 @only
        if ($LASTEXITCODE -ne 0) { throw 'it could not be unpacked' }
        Remove-Item $archive
      }
      $its = if ($runtime) { $runtime } else { $version }
      Invoke-WebRequest -UseBasicParsing "$registry/@veynode/cli-$kind/-/cli-$kind-$its.tgz" -OutFile $archive
      $hash = [BitConverter]::ToString((Get-Hash ([Security.Cryptography.SHA256]::Create()))) -replace '-'
      if ($hash -ne $sum) { throw 'what came is not what was published' }
      Expand-Package @()
      if ($runtime) {
        Invoke-WebRequest -UseBasicParsing "$registry/@veynode/cli/-/cli-$version.tgz" -OutFile $archive
        $hash = [Convert]::ToBase64String((Get-Hash ([Security.Cryptography.SHA512]::Create())))
        if ("sha512-$hash" -cne $said.dist.integrity) { throw 'what came is not what was published' }
        Expand-Package @('package/code')
      }
      # The command has this name, and the program looks for its parts beside itself.
      New-Item -ItemType HardLink -Path (Join-Path $coming 'vn.exe') -Target (Join-Path $coming 'veynode.exe') | Out-Null
      & (Join-Path $coming 'vn.exe') version | Out-Null
      if ($LASTEXITCODE -ne 0) { throw 'it does not run on this computer' }
      if (Test-Path $folder) { Remove-Item -Recurse -Force $folder }
      Move-Item $coming $folder
    } catch {
      throw "Veynode was not installed: $_"
    } finally {
      if (Test-Path $coming) { Remove-Item -Recurse -Force $coming }
    }
  }

  # A junction takes no right that only an administrator has. Only it is removed, and not where it leads.
  if (Test-Path $current) { [IO.Directory]::Delete($current) }
  New-Item -ItemType Junction -Path $current -Target $folder | Out-Null
  # In one line, as a file that runs is read on line by line: this may be an update that Veynode itself has started.
  New-Item -ItemType Directory -Force $bin | Out-Null
  Set-Content -Encoding Ascii (Join-Path $bin 'vn.cmd') "@""%~dp0..\$version\vn.exe"" %* & exit /b"
  Write-Host "Installed Veynode $version"

  # As it is written there: read in another way, what is `%…%` in it would be lost.
  $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
  $path = [string]$key.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
  $new = @($current, $bin) | Where-Object { ($path -split ';') -notcontains $_ }
  if ($new) {
    $key.SetValue('Path', (@($path.TrimEnd(';')) + $new | Where-Object { $_ }) -join ';', 'ExpandString')
    # Tells the programs that run, so that a new terminal knows it.
    [Environment]::SetEnvironmentVariable('VEYNODE_INSTALLING', '1', 'User')
    [Environment]::SetEnvironmentVariable('VEYNODE_INSTALLING', $null, 'User')
  }
  $key.Close()
  foreach ($one in $current, $bin) { if (($env:Path -split ';') -notcontains $one) { $env:Path = "$env:Path;$one" } }

  # What still runs cannot be deleted, and goes the next time.
  Get-ChildItem -Directory $programs | Where-Object { $_.Name -notin 'current', 'bin', $version } |
    ForEach-Object { Remove-Item -Recurse -Force $_.FullName -ErrorAction SilentlyContinue }

  $vn = Join-Path $folder 'vn.exe'
  & $vn status *> $null
  $isRunning = $LASTEXITCODE -eq 0
  if ($isRunning) { Write-Host 'Veynode is running. This version starts with: vn restart' }
  if ($env:VEYNODE_LOGIN_CODE) {
    & $vn login
    $code = $LASTEXITCODE
    # It is good for one computer, and is not for what else is started here.
    $env:VEYNODE_LOGIN_CODE = $null
    if ($code -ne 0) { throw 'Veynode is installed. To try again to sign in, paste the line once more' }
  } elseif ($isRunning) {
    return
  } elseif ($env:VEYNODE_NO_START) {
    Write-Host 'Start it with: vn'
  } elseif ($env:SSH_CONNECTION -and -not [Console]::IsInputRedirected -and -not [Console]::IsOutputRedirected) {
    Write-Host 'Next, put this computer into your account, to use it from your other devices'
    & $vn login
    if ($LASTEXITCODE -ne 0) { throw 'Veynode is installed. To put this computer into your account: vn login' }
  } else {
    & $vn start
    if ($LASTEXITCODE -ne 0) { throw 'Veynode is installed, but did not start. To try again: vn' }
  }
}

Install-Veynode
