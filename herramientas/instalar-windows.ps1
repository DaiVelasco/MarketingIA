param([switch]$SinInteraccion)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)

function Instalar-Requisito([string]$Paquete, [string]$Nombre) {
    if ($SinInteraccion -or !(Get-Command winget.exe -ErrorAction SilentlyContinue)) {
        throw "Falta $Nombre. Instalalo y vuelve a abrir Instalar MarketingIA.cmd."
    }
    if ((Read-Host "Falta $Nombre. Instalar $Paquete con WinGet? [S/N]") -notmatch '^[sS]') {
        throw "Instala $Nombre y vuelve a ejecutar el instalador."
    }
    & winget.exe install --exact --id $Paquete --source winget
    if ($LASTEXITCODE -ne 0) { throw "WinGet no pudo instalar $Paquete. Revisa su mensaje e intentalo de nuevo." }
    $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' +
                [Environment]::GetEnvironmentVariable('Path','User') + ';' + $env:Path
}

function Buscar-Python {
    foreach ($nombre in @('py.exe', 'python.exe')) {
        $comando = Get-Command $nombre -ErrorAction SilentlyContinue
        if (!$comando) { continue }
        $argumentos = @()
        if ($nombre -eq 'py.exe') { $argumentos += '-3' }
        $ruta = & $comando.Source @argumentos -c 'import sys; print(sys.executable) if sys.version_info >= (3,11) else sys.exit(1)'
        if ($LASTEXITCODE -eq 0 -and $ruta) { return $ruta }
    }
}

function Test-NodeMeet {
    if (!(Get-Command node.exe -ErrorAction SilentlyContinue) -or
        !(Get-Command npm.cmd -ErrorAction SilentlyContinue)) { return $false }
    & node.exe -e "process.exit(parseInt(process.versions.node) >= 22 && typeof WebSocket === 'function' ? 0 : 1)"
    return $LASTEXITCODE -eq 0
}

try {
    Write-Host 'Comprobando Python, Node.js y el motor de video...'
    $interprete = Buscar-Python
    if (!$interprete) {
        Instalar-Requisito 'Python.Python.3.12' 'Python 3.11 o posterior'
        $interprete = Buscar-Python
        if (!$interprete) { throw 'Vuelve a abrir el instalador para detectar Python en el PATH.' }
    }
    if (!(Test-NodeMeet)) {
        Instalar-Requisito 'OpenJS.NodeJS.LTS' 'Node.js 22 o posterior con npm'
        if (!(Test-NodeMeet)) { throw 'Revisa node --version y vuelve a abrir el instalador.' }
    }
    $ffmpeg = $env:MARKETINGIA_FFMPEG
    $ffprobe = $env:MARKETINGIA_FFPROBE
    if (!$ffmpeg -and (Test-Path -LiteralPath '.local\ffmpeg.exe')) { $ffmpeg = '.\.local\ffmpeg.exe' }
    if (!$ffprobe -and (Test-Path -LiteralPath '.local\ffprobe.exe')) { $ffprobe = '.\.local\ffprobe.exe' }
    if (!$ffmpeg) { $ffmpeg = 'ffmpeg.exe' }
    if (!$ffprobe) { $ffprobe = 'ffprobe.exe' }
    if (!(Get-Command $ffmpeg -ErrorAction SilentlyContinue) -or
        !(Get-Command $ffprobe -ErrorAction SilentlyContinue)) {
        Instalar-Requisito 'Gyan.FFmpeg' 'FFmpeg con FFprobe'
    }
    $versionProbe = & $ffprobe -version
    if ($LASTEXITCODE -ne 0) { throw 'FFprobe no funciona. Revisa MARKETINGIA_FFPROBE.' }
    Write-Host $versionProbe[0]
    $filtros = & $ffmpeg -hide_banner -filters
    $codificadores = & $ffmpeg -hide_banner -encoders
    if (!($filtros -match '\bsubtitles\b') -or !($codificadores -match '\blibx264\b')) {
        throw 'Instala FFmpeg con los componentes libass y libx264.'
    }

    Write-Host 'Preparando el entorno local y las dependencias...'
    $pythonLocal = '.\.venv\Scripts\python.exe'
    if (!(Test-Path -LiteralPath $pythonLocal)) {
        & $interprete -m venv .venv
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear el entorno Python en esta carpeta.' }
    }
    & $pythonLocal -c 'import tomllib, sys; print(sys.version)'
    if ($LASTEXITCODE -ne 0) { throw 'El entorno .venv no funciona. Renombra esa carpeta y repite la instalacion.' }
    & $pythonLocal -m pip install --disable-pip-version-check -r requirements.txt
    if ($LASTEXITCODE -ne 0) { throw 'Revisa el acceso a PyPI y vuelve a ejecutar el instalador.' }
    & npm.cmd ci --ignore-scripts --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron instalar las dependencias del package-lock.json.' }
    & node.exe -e "try { require('./herramientas/exportar.cjs').buscarNavegador() } catch { process.exit(1) }"
    if ($LASTEXITCODE -ne 0) {
        if ($env:MARKETING_BROWSER) { throw 'Revisa la ruta de MARKETING_BROWSER.' }
        Instalar-Requisito 'Google.Chrome' 'Chrome o Edge'
    }
    & node.exe integraciones/meet/reunion.cjs --diagnostico
    if ($LASTEXITCODE -ne 0) { throw 'Revisa el diagnostico anterior.' }
    $comprobarCodex = @'
import biblioteca
try:
    biblioteca.cliente_codex()
except RuntimeError:
    raise SystemExit(1)
'@
    & $pythonLocal -c $comprobarCodex
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'Para delegar nuevos montajes creativos, instala Codex CLI y ejecuta codex login.'
    }
    Write-Host 'Instalacion lista. Abre Verificar cuenta de Meet.cmd y despues Reunion MarketingIA.cmd.'
    Write-Host 'Para ensayar con el microfono, abre Reunion MarketingIA.cmd y pulsa Intro sin enlace.'
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
