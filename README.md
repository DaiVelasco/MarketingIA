# MarketingIA

## Usar MarketingIA desde otra plataforma

[Conectar Codex, Claude Code, Antigravity u otro cliente](PLATAFORMAS.md) · [Guía del director](AGENTS.md)

El proyecto comparte 13 perfiles, 14 herramientas y las mismas validaciones. Tras instalarlo, ejecuta `node marketingia.cjs conexion` para ver la configuración MCP de esta PC. Para trabajar por terminal usa `node marketingia.cjs listar`. El modelo de los encargos automáticos se elige por separado de la voz de Meet.

[Ver los videos terminados en orden de creación](videos/README.md)

Equipo de agentes para convertir una hipótesis editorial en un reel y un carrusel de Instagram. Dirección elige el objetivo, Guion especifica cada toma y lámina, Video y Diseño trabajan en paralelo, y Revisión comprueba las exportaciones antes de que Publicación use el adaptador de Meta. El bibliotecario localiza planos y la memoria por cuenta conserva instrucciones, decisiones y resultados para la campaña siguiente.

La edición incluye los plugins de Efectos y Tipografía de Converzzo, con 88 skills y preparación local de los modelos de seguimiento y profundidad. El equipo selecciona cada recurso por escena y entrega el plan y su revisión. [Instalación, catálogo y traspasos](integraciones/converzzo/README.md)

## Empezar en Windows

1. [Descarga el ZIP de MarketingIA](https://github.com/DaiVelasco/MarketingIA/archive/refs/heads/main.zip), extrae **toda la carpeta** en una ruta corta como `C:\Proyectos\MarketingIA` y abre **Instalar MarketingIA.cmd**. También puedes usar una copia de Git. El instalador comprueba Python, Node.js, FFmpeg, FFprobe y el navegador. Si falta un programa, ofrece instalarlo con WinGet. Prepara las dependencias dentro del proyecto y comprueba el acceso al taller.
2. Para reuniones, abre **Verificar cuenta de Meet.cmd**, elige la cuenta de Google del representante y cierra esa ventana al ver Meet. Usa tu navegador habitual para asistir como anfitrión.
3. Abre **Reunion MarketingIA.cmd**. La primera vez te pedirá tu [clave de Gemini](https://aistudio.google.com/api-keys) si falta `GEMINI_API_KEY`. Puedes guardarla cifrada para tu usuario de Windows. Pulsa Intro sin enlace para probar el micrófono o pega la URL de una sala cuyos asistentes sepan que Gemini Live procesará el audio.
4. Para activar la salida automática, escribe `seguir Nombre Apellido` durante la llamada, usando el nombre que muestra Meet para tu cuenta humana. Para guardarlo, completa `usuario` en `[reuniones]` de `operacion.toml`. Una vez que el agente te identifica, espera cinco minutos desde que sales. Si regresas, cancela la cuenta atrás.

Una sola voz representa a Valeria (Marketing), Mario (Producción audiovisual), Mateo (Desarrollo) y Diego (Comercial). Prueba «Mateo, ¿qué mejorarías en una página de reservas?» o «Mario, busca el guion más reciente». Puedes crear y modificar guiones y hacer cortes locales con FFmpeg. Para delegar un montaje creativo a Contenidos y Edición, [elige un modelo con visión](PLATAFORMAS.md). [Uso de la voz, permisos y diagnóstico](integraciones/meet/README.md)

### Recuperar tus proyectos en otra PC

La descarga empieza en modo ensayo con `cuenta.demo`. Para llevar tu trabajo, detén primero las escrituras del monitor y las campañas en el equipo de origen. Transfiere por un medio privado las carpetas `campanas/`, `biblioteca/`, `memoria/`, `referencias/marca/` y, para conservar el registro de publicaciones, `estado/`. Conserva la estructura de carpetas y las bases SQLite. Copia la ficha `MARCA.md` y revisa en `operacion.toml` la cuenta, la zona y el nombre visible en Meet. Conserva el modo ensayo hasta verificar los servicios en la nueva PC.

En el equipo de destino, vuelve a configurar las credenciales de los proveedores que uses. Los perfiles del navegador, las claves, los entornos de Python y las dependencias de Node se preparan en cada PC. Configura las automatizaciones en tu plataforma de destino. Mantén el ciclo de publicación activo en una sola máquina por cuenta.

## Instalación manual y configuración de campaña

1. Instala Git, Python 3.11 o posterior, Node.js 22 o posterior y FFmpeg con FFprobe, libx264 y libass. Para delegar y clasificar imágenes, [elige un modelo con visión](PLATAFORMAS.md). Los trece perfiles están en `.codex/agents/`.
2. Clona el repositorio y prepara las dependencias desde su raíz. Estas instrucciones usan PowerShell en Windows. En macOS y Linux activa el entorno con `source .venv/bin/activate`.

   ```powershell
   git clone https://github.com/DaiVelasco/MarketingIA.git
   cd MarketingIA
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   npm ci
   npm run diagnostico
   ```

3. El exportador gráfico usa Chrome, Edge o Chromium instalado. Si hace falta el navegador, ejecuta `npx playwright-core install chromium`. El montaje profesional tiene sus propias dependencias de vídeo y comandos de instalación. [Plantilla de edición](herramientas/plantilla_reel/)
4. En `operacion.toml`, sustituye la cuenta de demostración, verifica la zona horaria, los formatos, las cuentas de referencia y el presupuesto aprobado. Completa la ficha de marca con sus fuentes. Coloca logos y materiales autorizados en el almacenamiento privado del equipo. [Ficha de marca](MARCA.md)
5. Configura por cuenta los servicios que se vayan a usar. Para voz se utiliza ElevenLabs, para editable de vídeo invideo y para diseño Canva. La edición local dispone de Whisper, Remotion y HyperFrames. Registra el acceso de los operadores a gbro-collage-broll y ClaudeAnimationBase para los efectos asignados por Guion. Las instrucciones del proyecto indican qué resultado debe dejar cada herramienta. Para el reconocimiento de voz opcional con Whisper de Python, instala `python -m pip install -r requirements-audio.txt`. [Edición y diseño](OPERACION.md)
6. Para lecturas o envíos con Meta, configura los valores en el gestor de credenciales del equipo y comprueba la identidad con `python instagram.py cuenta`. La distribución comienza en ensayo. El responsable de la cuenta decide el cambio a producción y las acciones habilitadas. [Conexión y publicación](INSTAGRAM.md)

## Primera prueba local

Desde la raíz del proyecto, activa el entorno de Python o ejecuta los comandos con `.\.venv\Scripts\python.exe`. Las pruebas de Meet usan una sala simulada y un vídeo de prueba que se crea en una carpeta temporal.

```powershell
npm test
python -B -m unittest discover -s pruebas
python radar.py demo
python campana.py iniciar --cuenta cuenta.demo --fecha 2030-01-15
python aprendizaje.py --cuenta cuenta.demo resumen
python biblioteca.py estado
```

La carpeta de jornada se crea en `campanas/cuenta.demo/2030-01-15/`. Guarda el brief, guion, carrusel y dictamen allí. La carpeta de video tiene tres destinos con nombres fijos.

```text
Videos del proyecto - Reel de Instagram/
  01 - Videos crudos/
  02 - Referencias/
  03 - Videos terminados/
```

Para probar un montaje desde cero, copia la escaleta de colores de `ejemplos/reel/` y llama al montador. Escribe un borrador con un título, un cambio de plano y un fundido en la carpeta privada de revisión.

```powershell
$jornada = "campanas/cuenta.demo/2030-01-15"
Copy-Item ejemplos/reel/escaleta.json "$jornada/guion/escaleta.json"
Copy-Item ejemplos/reel/pie-de-foto.txt "$jornada/guion/pie-de-foto.txt"
python campana.py producir $jornada --formato reel --borrador
```

El ejemplo de Remotion incluye tres trazos que siguen detalles del carro y pasan al marcador. Puedes editar sus formas y tiempos o exportar la capa con transparencia. [Composición Tres pistas](ejemplos/reel/tres-pistas/)

En esa misma jornada puedes probar la validación del guion y la exportación de cuatro láminas y dos historias. El ejemplo genera figuras geométricas y texto de muestra en la carpeta privada de la jornada.

```powershell
python ejemplos/carrusel/preparar_demo.py $jornada
python campana.py validar-orden-carrusel $jornada --revision 1
node herramientas/exportar.cjs "$jornada/carrusel"
node herramientas/exportar.cjs "$jornada/carrusel" --verificar
```

## Operación autónoma

Abre la carpeta raíz como proyecto en tu plataforma de agentes. Para una primera jornada pide al director que ejecute el ciclo de `AGENTS.md` y `OPERACION.md`. Dirección recupera el brief si la jornada ya existe y entrega a cada especialista su ruta de salida. Para pasar de la prueba a la operación recurrente, crea en tu instalación dos automatizaciones con esta carpeta como directorio de trabajo. Ajusta sus horarios al huso de la cuenta y mantén disponible un equipo con sus conectores.

| Frecuencia de ejemplo | Instrucción para la automatización |
|---|---|
| Diaria a las 09:00 locales | Ejecuta el ciclo de Dirección según AGENTS.md y OPERACION.md. Lee la memoria y el catálogo local, prepara ambos formatos, revisa la pieza y usa el modo de operacion.toml. Registra el estado y el siguiente responsable. |
| Cada hora | Ejecútate como Comunidad. Consulta comentarios de medios propios y el FAQ vigente, comprueba el modo y los permisos antes de responder. Registra los casos que requieren atención personal. |

El monitor de la biblioteca puede arrancar al iniciar sesión en Windows mediante `herramientas/instalar-bibliotecario.ps1`. También puede ejecutarse en primer plano con `python biblioteca.py vigilar`. Revisa sus requisitos y estados antes de activarlo en la nueva PC. [Biblioteca audiovisual](BIBLIOTECA.md)

## Guías y contratos

| Etapa | Documento |
|---|---|
| Investigación, decisiones, edición y control de calidad | [Operación diaria](OPERACION.md) y [perfiles y acuerdos del equipo](AGENTS.md) |
| Logo, voz, recursos y datos comerciales | [Ficha editable de la marca](MARCA.md) |
| Edición con voz y subtítulos | [Motor de producción del reel](herramientas/plantilla_reel/) |
| Orden del diseñador, imágenes y exportación de las láminas | [Carruseles e historias](herramientas/DISENO.md) |
| Clasificación de originales y referencias | [Manual de la biblioteca](BIBLIOTECA.md) |
| Revisión del administrador y propuestas por ronda | [Intercambio con el portal](herramientas/INTERCAMBIO.md) |
| Preferencias y resultados por cuenta | [Memoria editorial](APRENDIZAJE.md) y [reglas de la skill](skills/memoria-editorial/SKILL.md) |
| Credenciales y adaptador de Meta | [Instagram](INSTAGRAM.md) |

Las trece skills de Instagram se distribuyen con su licencia MIT original. El equipo puede leerlas directamente desde el proyecto. [Código de referencia](https://github.com/Jakeschincariol/instagram-agent-skill) · [Licencia](referencias/instagram-agent/LICENSE)

## Guion y sonido de los reels

Dirección consulta el historial del calendario y valida la hoja de rodaje con voz, cámara, acciones y cortes por escena antes de editar. La mezcla usa voces limpias, música autorizada y efectos puntuales. El motor acepta música y efectos por separado y mantiene las pausas del guion. [Hoja de rodaje](herramientas/GUION.md) · [Diseño de sonido](integraciones/sonido/README.md)
