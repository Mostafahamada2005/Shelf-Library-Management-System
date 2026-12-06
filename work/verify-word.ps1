$ErrorActionPreference = 'Stop'
$word = $null
$document = $null
try {
    Write-Output 'Starting hidden Word verification...'
    $word = New-Object -ComObject Word.Application
    $word.Visible = $false
    $word.DisplayAlerts = 0
    $reportPath = Join-Path (Get-Location) 'submission\Library_Security_Report.docx'
    Write-Output 'Opening DOCX...'
    $document = $word.Documents.Open($reportPath, $false, $true)
    Write-Output 'DOCX opened. Checking pagination...'
    $document.Repaginate()
    $pageCount = $document.ComputeStatistics(2)
    $bodyText = $document.Content.Text
    foreach ($required in @('T01', 'T12', 'SR01', 'SR12', 'OWASP Top 10', 'Group name', 'FR05b', 'References')) {
        if ($bodyText.IndexOf($required, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
            throw "Required text missing in Word: $required"
        }
    }
    Write-Output "DOCX pages: $pageCount. Opening and pagination verified."
    $result = [ordered]@{ openedSuccessfully = $true; pages = $pageCount; characters = $bodyText.Length; sha256 = (Get-FileHash -LiteralPath $reportPath -Algorithm SHA256).Hash.ToLowerInvariant() }
    $result | ConvertTo-Json | Set-Content -LiteralPath 'work\word-verification.json' -Encoding UTF8
    $result | ConvertTo-Json
} finally {
    if ($null -ne $document) { $document.Close(0) }
    if ($null -ne $word) { $word.Quit() }
}
