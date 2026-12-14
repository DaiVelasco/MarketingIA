$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..\..')
try {
    if (!(Test-Path -LiteralPath '.venv\Scripts\python.exe') -or
        !(Test-Path -LiteralPath 'node_modules\playwright-core\package.json') -or
        !(Get-Command node.exe -ErrorAction SilentlyContinue)) {
        throw 'Abre Instalar MarketingIA.cmd antes de la primera reunion.'
    }
    if (!$env:GEMINI_API_KEY) {
        $carpeta = Join-Path $env:LOCALAPPDATA 'MarketingIA'
        $archivo = Join-Path $carpeta 'gemini.dpapi'
        if (Test-Path -LiteralPath $archivo) {
            $clave = Get-Content -LiteralPath $archivo -Raw | ConvertTo-SecureString
        } else {
            Write-Host 'Crea o consulta tu clave en https://aistudio.google.com/api-keys'
            $clave = Read-Host 'Pega la clave de Gemini (entrada oculta)' -AsSecureString
            if (!$clave.Length) { throw 'Hace falta una clave para iniciar la voz.' }
            if ((Read-Host 'Guardar la clave cifrada para tu usuario de Windows en esta PC? [S/N]') -match '^[sS]') {
                [System.IO.Directory]::CreateDirectory($carpeta) | Out-Null
                $clave | ConvertFrom-SecureString | Set-Content -LiteralPath $archivo -NoNewline -Encoding Ascii
            }
        }
        $env:GEMINI_API_KEY = [System.Net.NetworkCredential]::new('', $clave).Password
    }
    & node.exe integraciones/meet/reunion.cjs
    exit $LASTEXITCODE
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
