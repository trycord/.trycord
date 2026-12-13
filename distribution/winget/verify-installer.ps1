param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [Parameter(Mandatory = $true)][string]$Version,
  [Parameter(Mandatory = $true)][string]$Product,
  [Parameter(Mandatory = $true)][string]$SignerThumbprint
)

$ErrorActionPreference = 'Stop'
$Signature = Get-AuthenticodeSignature -LiteralPath $Installer
if ($Signature.Status -ne 'Valid' -or
    $Signature.SignatureType -ne 'Authenticode' -or
    $null -eq $Signature.SignerCertificate -or
    $Signature.SignerCertificate.Thumbprint -ine $SignerThumbprint) {
  throw "Expected a trusted embedded Authenticode signature from the pinned certificate; observed status $($Signature.Status)."
}
$Info = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($Installer)
if ($Info.ProductName -cne $Product -or $Info.ProductVersion -cne $Version -or $Info.FileVersion -cne $Version) {
  throw "Installer PE product, product version, or file version does not match Trycord $Version."
}
