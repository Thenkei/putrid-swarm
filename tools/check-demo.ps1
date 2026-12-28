[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$Executable)
$ErrorActionPreference = 'Stop'
$id = [guid]::NewGuid().ToString('N')
$profile = Join-Path ([IO.Path]::GetTempPath()) "PutridSwarm-Test-$id"
Write-Output "Test profile $profile"
foreach ($mode in @('start', 'resume')) {
    $process = Start-Process -FilePath $Executable -ArgumentList @("--$mode-test", $id) -WindowStyle Hidden -PassThru
    if (!$process.WaitForExit(125000)) {
        $process.Kill()
        throw "$mode timeout"
    }
    if ($process.ExitCode -ne 0) {
        if (Test-Path -LiteralPath "$profile\failure.txt") { Get-Content -LiteralPath "$profile\failure.txt" }
        throw "Demo $mode failed with code $($process.ExitCode)"
    }
    $seed = Get-Content -LiteralPath "$profile\$mode.txt" -Raw
    if ($mode -eq 'start') {
        $first = $seed
        Start-Sleep -Seconds 2
    } elseif ($first -ne $seed) { throw 'Resume returned a different campaign' }
    Write-Output "Demo $mode OK $seed"
}
