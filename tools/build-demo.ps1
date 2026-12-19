# Windows x64. Keep the desktop demo separate from any active Vite previews.
[CmdletBinding()]
param([switch]$Smoke)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $version = (Get-Content package.json -Raw | ConvertFrom-Json).version
    $name = 'PutridSwarm-Demo-' + $version + '-win-x64'
    $release = Join-Path (Get-Location) ('release\' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
    $out = Join-Path $release $name
    $exe = Join-Path $out 'PutridSwarmDemo.exe'
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    if (!(Test-Path -LiteralPath $compiler)) { throw 'Missing .NET Framework x64 compiler' }
    $sdk = '1.0.2903.40'
    $file = "node_modules\webview2-$sdk.zip"
    if (!(Test-Path -LiteralPath $file)) {
        Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$sdk/microsoft.web.webview2.$sdk.nupkg" -UseBasicParsing -OutFile $file
    }
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74') {
        throw 'WebView2 package failed checksum verification'
    }
    New-Item -ItemType Directory -Path $out | Out-Null
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $unpack = Join-Path $release 'sdk'
    [IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path -LiteralPath $file).Path, $unpack)
    $managed = Join-Path $unpack 'lib\net462'
    $core = Join-Path $managed 'Microsoft.Web.WebView2.Core.dll'
    $forms = Join-Path $managed 'Microsoft.Web.WebView2.WinForms.dll'
    foreach ($item in @($core, $forms, "$unpack\runtimes\win-x64\native\WebView2Loader.dll", "$unpack\LICENSE.txt", "$unpack\NOTICE.txt", 'demo\README.txt')) {
        Copy-Item -LiteralPath $item -Destination $out
    }
    & $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$exe" /r:System.Windows.Forms.dll /r:System.Drawing.dll "/r:$core" "/r:$forms" demo\Launcher.cs
    if ($LASTEXITCODE) { throw 'Launcher compilation failed' }
    node node_modules/typescript/bin/tsc --noEmit
    if ($LASTEXITCODE) { throw 'Type check failed' }
    node node_modules/vite/bin/vite.js build --mode demo --outDir "$out\game" --logLevel warn
    if ($LASTEXITCODE) { throw 'Demo build failed' }
    if ($Smoke) {
        & "$PSScriptRoot\check-demo.ps1" -Executable $exe
    }
    $zip = "$out.zip"
    [IO.Compression.ZipFile]::CreateFromDirectory($out, $zip, [IO.Compression.CompressionLevel]::Optimal, $true)
    Write-Output $zip
    Write-Output (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
} finally {
    Pop-Location
}
