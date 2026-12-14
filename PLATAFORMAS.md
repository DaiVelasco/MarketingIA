# Usar MarketingIA desde tu plataforma de agentes

Abre la carpeta completa del proyecto. En Windows ejecuta **Instalar MarketingIA.cmd**. Para otros sistemas usa la [instalación manual](README.md#instalación-manual-y-configuración-de-campaña). El puente necesita Node.js 22 o posterior y Python 3.11 o posterior. Para procesar vídeo también hacen falta FFmpeg y FFprobe.

## 1. Conecta a Dirección

El agente que te atiende en tu plataforma dirige el equipo. Usa sus propios modelos y permisos para leer los 13 perfiles, conversar, buscar fuentes, ver planos, preparar una entrega y dar instrucciones al taller. Abre [AGENTS.md](AGENTS.md) como guía común. Claude Code y los clientes que leen `GEMINI.md` tienen accesos a esa misma guía. El director puede usar las herramientas directas sin una segunda suscripción de IA.

### Clientes con MCP local

En la raíz, ejecuta `node marketingia.cjs conexion`. Obtendrás un bloque `mcpServers` con las rutas absolutas de esta instalación. Añade solo la entrada `marketingia` a los servidores del cliente, mantén las demás entradas y vuelve a abrir el proyecto. Repite el registro al mover la carpeta. El servidor habla MCP por entrada y salida estándar (`stdio`). No abre un puerto.

Si prefieres registrar el servidor con la terminal de tu plataforma, ejecuta **solo la línea que corresponda** en PowerShell desde la raíz.

```powershell
codex mcp add marketingia -- node "$PWD\marketingia.cjs" mcp
claude mcp add --transport stdio marketingia -- node "$PWD\marketingia.cjs" mcp
agy mcp add marketingia node "$PWD\marketingia.cjs" mcp
```

En macOS o Linux usa `"$PWD/marketingia.cjs"`. Los clientes gráficos deben poder encontrar Python o el entorno `.venv` del proyecto. Si el registro es global, el servidor seguirá apuntando a esta carpeta y a su cuenta activa desde otros proyectos. Habilítalo únicamente en espacios de confianza.

Referencia de registro en [Codex](https://developers.openai.com/codex/mcp/), [Claude Code](https://code.claude.com/docs/en/mcp) y [Antigravity](https://antigravity.google/docs/cli/mcp/).

### Clientes que ejecutan comandos

La misma interfaz funciona desde la terminal con argumentos JSON por entrada estándar. Estos ejemplos son de PowerShell.

```powershell
node marketingia.cjs listar
node marketingia.cjs ejecutar diagnostico '{}'
'{"rol":"contenidos"}' | node marketingia.cjs ejecutar perfiles
'{"tipo":"video","pagina":1}' | node marketingia.cjs ejecutar buscar_recursos
```

Cada llamada devuelve JSON. En sistemas con una interfaz de chat cerrada, sin acceso a comandos locales ni a MCP por stdio, hace falta un conector que pueda ejecutar el puente en la PC. No expongas el directorio de campañas en un servidor público.

## 2. Elige cómo trabajan los especialistas

**Desde el chat** puedes pedirle a Dirección que utilice subagentes nativos o aplique los perfiles con sus herramientas directas. En un cliente sin subagentes, `consultar_especialista` solicita una opinión independiente al motor configurado. El director sigue a cargo de ejecutar y comprobar las acciones.

**En segundo plano** el bibliotecario, los dictámenes y `encargar_equipo` necesitan un modelo accesible desde el proceso local. Esta elección también se usa cuando Mario recibe un pedido creativo en Meet. Al cambiar de plataforma puedes conservar exactamente el mismo motor, identificador de modelo, materiales y criterios. Así reduces las diferencias entre clientes.

Elige una opción desde la raíz. Sustituye los identificadores de ejemplo por los de tu cuenta o servidor. Las opciones CLI necesitan el programa correspondiente instalado y su sesión iniciada.

| Opción | Comando | Uso |
|---|---|---|
| Modelo del propio chat | `python agentes.py configurar anfitrion` | Usa `perfiles`, `ver_planos`, `guardar_guion` y `montar_video` directamente. Desactiva la delegación automática general. |
| Codex CLI | `python agentes.py configurar codex` | Motor predeterminado para conservar las instalaciones anteriores. |
| Claude Code | `python agentes.py configurar claude` | Usa texto e imágenes con un modelo compatible. |
| Antigravity CLI | `python agentes.py configurar antigravity` | Usa `agy` para texto. Configura visión por separado. |
| Gemini API | `python agentes.py configurar gemini --modelo ID_MODELO` | Usa `MARKETINGIA_GEMINI_KEY` y el [servicio compatible de Gemini](https://ai.google.dev/gemini-api/docs/openai). |
| API compatible | `python agentes.py configurar compatible --modelo ID_MODELO --url https://tu-servidor.example/v1` | Usa `MARKETINGIA_API_KEY` y el contrato [Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create). |
| Servidor en tu PC | `python agentes.py configurar compatible --modelo ID_MODELO --url http://127.0.0.1:1234/v1` | Ajusta el puerto y el modelo cargado. La clave es opcional en localhost. |

Los clientes de terminal aceptan `--modelo ID_MODELO`. Sin esa opción utilizan su selección predeterminada. Si el ejecutable está fuera del PATH, indica su ruta completa con `MARKETINGIA_CODEX`, `MARKETINGIA_CLAUDE` o `MARKETINGIA_AGY`.

### Texto y visión por separado

Conviene elegir un modelo que siga instrucciones largas en español, produzca JSON y mantenga los datos del brief, la marca y las fuentes sin inventar hechos. La revisión visual requiere un modelo que acepte imágenes. El taller puede adjuntar hasta seis planchas al preparar el montaje. La [entrada estructurada de agy](https://antigravity.google/docs/cli/headless/) admite bloques de texto. Por ejemplo, combina Antigravity para el guion con un motor visual de Gemini.

```powershell
python agentes.py configurar antigravity
python agentes.py configurar gemini --modelo ID_MULTIMODAL --vision
python agentes.py diagnostico
```

`--vision` se usa cuando hay imágenes adjuntas. Un encargo basado solo en fichas usa el motor general. La selección de visión se conserva incluso al cambiar el general. Usa `python agentes.py configurar heredar --vision` para volver al mismo motor en ambos canales. Para trabajar exclusivamente con tu chat, elige `anfitrion` y restablece esa herencia. Si el motor elegido falla, MarketingIA informa del error sin cambiar de proveedor.

Las preferencias se guardan en `.local/modelos.json` y se vuelven a configurar en otra PC. Las claves se proporcionan por el entorno del proceso que inicia el cliente, el monitor o Meet. Si usas una URL compatible diferente para visión, define `MARKETINGIA_VISION_KEY` para ese servicio. Usa la URL base sin `chat/completions`, sin claves y sin parámetros. Guarda las credenciales en el gestor de secretos de tu plataforma o sistema operativo. Tras cambiar variables, reinicia los procesos que deban recibirlas.

## 3. Verifica antes de usar campañas

`python agentes.py diagnostico` comprueba perfiles, configuración, ejecutables y presencia de claves sin consumir cuota. Para verificar el acceso real, estas dos pruebas opcionales envían una pregunta corta y una imagen sintética al motor elegido. Pueden consumir cuota. Úsalas con un motor automático configurado.

```powershell
python agentes.py probar
python agentes.py probar --vision
```

En la plataforma, prueba primero este pedido.

> Lee la dirección y lista los perfiles de MarketingIA. Dime qué cuenta está activa y en qué modo trabaja. Identifica quién redacta, quién edita y quién revisa. No crees archivos ni publiques.

Con un vídeo de prueba disponible, comprueba la cadena completa.

> Busca el clip de prueba, muestra los tiempos de sus planos y prepara un corte vertical de un segundo sin sonido. Guarda el guion como versión nueva. Consulta el estado hasta que termine y devuelve las rutas del guion y del MP4. No publiques.

Repite con el mismo clip y las mismas instrucciones en el segundo cliente. Compara la cuenta, las fuentes, el cumplimiento del guion, los tiempos, las dimensiones, el audio y los archivos reales. Para evaluar criterio editorial, usa el mismo brief y el mismo revisor. Un modelo diferente puede cambiar la selección creativa y la calidad.

## Qué comparte el equipo

| Herramientas | Alcance |
|---|---|
| `direccion`, `perfiles`, `diagnostico` | Reglas, cuenta, perfiles por rol y estado de los motores. |
| `iniciar_jornada`, `historial_guiones` | Apertura de campaña, recuperación del brief y revisión de títulos y primeras escenas. |
| `buscar_recursos`, `leer_recurso`, `ver_planos` | Fuentes de la cuenta activa, guiones, fichas, tiempos y muestras JPEG. |
| `validar_entrega` | Aplica los controles de `campana.py` a `voz-reel`, `montaje-reel` o `carrusel`. Con `contenido` JSON guarda una revisión nueva si pasa la validación. Sin contenido revisa la existente. |
| `consultar_especialista` | Dictamen del rol solicitado a partir del pedido y hasta 12 textos o fichas. |
| `guardar_guion`, `montar_video` | Crea versiones de trabajo y exporta MP4 con FFmpeg, sin delegación adicional. |
| `encargar_equipo`, `estado_encargo` | Delega el guion y el montaje, devuelve un identificador y permite consultar progreso o errores. |

Al repetir una petición de escritura, conserva la misma `fecha`, `solicitud` y argumentos para recuperar el encargo. Para una versión distinta, cambia `solicitud`. Los borradores de Meet y del taller quedan en `guion/reuniones` y `revision/reuniones`. Un montaje de prueba requiere revisión editorial antes de su uso público.

### Límites y datos

- Los 13 perfiles se mantienen una sola vez en `.codex/agents/*.toml` por compatibilidad. El lector común funciona sin tener Codex instalado. En el repositorio están las reglas, los controles y las herramientas. [Traslada los materiales de trabajo por un medio privado](README.md#recuperar-tus-proyectos-en-otra-pc).
- Los datos que consultes llegan al cliente conectado. Una delegación puede transmitir al proveedor el pedido, la marca, la memoria, los textos, las observaciones de audio y muestras de los planos. Elige un proveedor autorizado para ese material.
- [Meet](integraciones/meet/README.md) sigue usando una sola voz de Gemini Live para Valeria, Mario, Mateo y Diego. `GEMINI_API_KEY` se destina a la voz. Cambiar de agente o modelo para guiones no cambia el servicio de audio ni su facturación.
- Los conectores de Instagram, ElevenLabs, Higgsfield, Canva y otras herramientas externas dependen de los permisos y cuentas disponibles. El puente no expone publicación, mensajería ni comandos de sistema. Para la operación completa, usa el proyecto con acceso local y configura esos servicios y horarios en la plataforma elegida. Mantén una sola automatización activa por cuenta.
- Los motores locales de Converzzo se usan desde `herramientas/converzzo.py` y las guías del proyecto. La activación del catálogo en Codex es opcional. Para utilidades de sonido instaladas aparte, `MARKETINGIA_SKILLS` indica la carpeta que contiene sus directorios.
