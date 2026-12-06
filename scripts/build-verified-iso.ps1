param (
    [Parameter(Mandatory)][string] $SourceZip,
    [Parameter(Mandatory)][string] $OutputIso
)
$ErrorActionPreference = 'Stop'
$archive = (Get-Item -LiteralPath $SourceZip).FullName
$outputPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputIso)
if ([IO.Path]::GetExtension($outputPath) -ne '.iso') { throw 'Use an .iso output filename.' }
if (Test-Path -LiteralPath $outputPath) { throw "Output already exists: $outputPath" }
$parent = (Get-Item -LiteralPath (Split-Path -Parent $outputPath)).FullName
$scratchName = '.minesim-media-' + [guid]::NewGuid().ToString('N')
$scratch = Join-Path $parent $scratchName
$stage = Join-Path $scratch 'contents'
$pending = Join-Path $scratch 'pending.iso'

Add-Type -AssemblyName System.IO.Compression.FileSystem
if (-not ('MineSimMediaStream' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

public static class MineSimMediaStream {
    public static void Save(object image, long size, string path) {
        IStream stream = (IStream)image;
        byte[] buffer = new byte[131072];
        IntPtr count = Marshal.AllocHGlobal(sizeof(int));
        try {
            using (FileStream destination = new FileStream(path, FileMode.CreateNew)) {
                while (size > 0) {
                    int requested = (int)Math.Min(size, buffer.Length);
                    stream.Read(buffer, requested, count);
                    int actual = Marshal.ReadInt32(count);
                    if (actual <= 0 || actual > requested) throw new EndOfStreamException();
                    destination.Write(buffer, 0, actual);
                    size -= actual;
                }
            }
        } finally {
            Marshal.FreeHGlobal(count);
        }
    }
}
'@
}
[IO.Directory]::CreateDirectory($stage) | Out-Null
try {
    [IO.Compression.ZipFile]::ExtractToDirectory($archive, $stage)
    $builder = New-Object -ComObject IMAPI2FS.MsftFileSystemImage
    try {
        $builder.FileSystemsToCreate = 3  # ISO 9660 and Joliet
        $builder.ISO9660InterchangeLevel = 2
        $builder.VolumeName = 'MINESIM_MS01'
        $builder.Root.AddTree($stage, $false)
        $result = $builder.CreateResultImage()
        $stream = $result.ImageStream
        [MineSimMediaStream]::Save($stream, [long]$result.BlockSize * $result.TotalBlocks, $pending)
    } finally {
        foreach ($item in @($stream, $result, $builder)) {
            if ($null -ne $item -and [Runtime.InteropServices.Marshal]::IsComObject($item)) {
                [void][Runtime.InteropServices.Marshal]::ReleaseComObject($item)
            }
        }
        $stream = $null
        $result = $null
        $builder = $null
        [GC]::Collect()
        [GC]::WaitForPendingFinalizers()
    }
    & python (Join-Path $PSScriptRoot 'verify_joliet.py') $archive $pending
    if ($LASTEXITCODE -ne 0) { throw 'Joliet read-back did not match the release ZIP.' }
    [IO.File]::Move($pending, $outputPath)
    Get-FileHash -LiteralPath $outputPath -Algorithm SHA256
} finally {
    $temporary = Get-Item -LiteralPath $scratch -Force
    if ($temporary.Parent.FullName -ne $parent -or $temporary.Name -cne $scratchName -or
        ($temporary.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Unexpected temporary path: $scratch" }
    Remove-Item -LiteralPath $temporary.FullName -Recurse -Force
}
