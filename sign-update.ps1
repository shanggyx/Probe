#Requires -Version 7.2
param([switch]$Initialize,[string]$Output,[string]$Version)
$ErrorActionPreference='Stop'
$public=Join-Path $PSScriptRoot 'publisher.pem'
if(!$Output){$Output=Join-Path $PSScriptRoot 'dist'}
$base=(Get-Item -LiteralPath $Output).FullName
if((Get-Item -LiteralPath $base).LinkType){$base=(Get-Item -LiteralPath $base).ResolvedTarget}
$homeDir=$env:PROBE_SIGN_DIR
if(!$homeDir -and (Split-Path -Leaf $base) -eq 'Builds'){$homeDir=Join-Path (Split-Path -Parent $base) 'Publisher'}
if(!$homeDir -or ![IO.Path]::IsPathFullyQualified($homeDir)){throw 'Set PROBE_SIGN_DIR outside the source and build folders.'}
$key=Join-Path $homeDir 'publisher.dpapi'
$ec=[Security.Cryptography.ECDsa]::Create([Security.Cryptography.ECCurve+NamedCurves]::nistP256)
$scope=[Security.Cryptography.DataProtectionScope]::CurrentUser
try{
  if($Initialize){
    if((Test-Path -LiteralPath $public) -or (Test-Path -LiteralPath $key)){throw 'Publisher already exists'}
    [IO.Directory]::CreateDirectory($homeDir)|Out-Null
    $cipher=[Security.Cryptography.ProtectedData]::Protect($ec.ExportPkcs8PrivateKey(),$null,$scope)
    $stream=[IO.File]::Open($key,[IO.FileMode]::CreateNew)
    try{$stream.Write($cipher)}finally{$stream.Dispose()}
    $pem='-----BEGIN PUBLIC KEY-----'+"`n"
    $pem+=[Convert]::ToBase64String($ec.ExportSubjectPublicKeyInfo(),[Base64FormattingOptions]::InsertLineBreaks)+"`n-----END PUBLIC KEY-----`n"
    [IO.File]::WriteAllText($public,$pem)
    return
  }
  if($Version -notmatch '^\d+\.\d+\.\d+$'){throw 'Invalid version'}
  $bytes=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($key),$null,$scope)
  $count=0
  $ec.ImportPkcs8PrivateKey($bytes,[ref]$count)
  [Array]::Clear($bytes)
  if(!([IO.File]::ReadAllText($public) -replace '-----[A-Z ]+-----|\s','').Equals([Convert]::ToBase64String($ec.ExportSubjectPublicKeyInfo()))){throw 'Public key mismatch'}
  $packages=@{}
  foreach($type in @('Update','Setup')){
    $file=Get-Item -LiteralPath (Join-Path $base "Probe-$type-$Version-x64.exe")
    $packages[$type]=@{size=$file.Length;sha256=(Get-FileHash -LiteralPath $file.FullName).Hash.ToLowerInvariant()}
  }
  $payload=[Text.Encoding]::UTF8.GetBytes((@{product='Probe';version=$Version;packages=$packages} | ConvertTo-Json -Depth 5 -Compress))
  $sig=$ec.SignData($payload,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.DSASignatureFormat]::IeeeP1363FixedFieldConcatenation)
  $json=@{payload=[Convert]::ToBase64String($payload);signature=[Convert]::ToBase64String($sig)}|ConvertTo-Json -Compress
  $manifest=Join-Path $base 'probe-update.json'
  $temp=$manifest+'.'+[Guid]::NewGuid().ToString()+'.tmp'
  [IO.File]::WriteAllText($temp,$json)
  [IO.File]::Move($temp,$manifest,$true)
}finally{$ec.Dispose()}
