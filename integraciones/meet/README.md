# Reuniones de MarketingIA

En Google Meet una sola voz representa cuatro equipos. Dile «Equipo de desarrollo, ¿cómo medirías una reserva en la web?» y después «Equipo de marketing, ¿cómo sabríamos qué campaña trajo esa reserva?». Puedes llamar a cada equipo por su área o por el nombre de su portavoz.

En un equipo nuevo, ejecuta primero [Instalar MarketingIA](../../Instalar%20MarketingIA.cmd). Revisa los pasos para [trasladar tus proyectos](../../README.md#recuperar-tus-proyectos-en-otra-pc).

## Abrir una reunión

1. Abre tu sala de Meet en tu navegador habitual y entra como anfitrión. Comunica a los asistentes que el representante usa Gemini Live para escuchar y responder.
2. Haz doble clic en [Reunión MarketingIA](../../Reunion%20MarketingIA.cmd) y pega el enlace. Se abre otra ventana de Chrome o Edge con dispositivos virtuales, separada de tu cámara y tu micrófono.
3. El lanzador intenta entrar como **MarketingIA · Equipo de IA**. Si Meet muestra una pantalla previa que requiere interacción, completa la entrada en esa ventana. Deja el micrófono del representante encendido y su cámara apagada. Admite su solicitud desde tu propia ventana si Meet lo pide.
4. Cuando la terminal indique «Voz conectada», habla desde tu propia cuenta. Por ejemplo, «Equipo, ¿qué tendríamos que medir para saber si un reel trae reservas?». Puedes interrumpir y continuar con otro perfil.
5. Para sacar al representante y desconectar la voz, pulsa Intro en la terminal o cierra la ventana del representante.

### Salida automática al salir tú

Indica el nombre visible de tu cuenta humana en Meet. Cuando el representante te reconoce, lo indica en la terminal. Si después sales, MarketingIA espera cinco minutos y cierra su propia llamada y la conexión de voz. Funciona también cuando quedan otras personas. Si regresas durante la espera con el mismo nombre, se cancela la cuenta atrás. Si Meet deja de mostrar datos suficientes, el plazo se reinicia al poder confirmar tu ausencia.

Escribe `seguir Nombre Apellido` en la terminal del representante para esa reunión. Para usarlo en futuras reuniones, cambia `usuario` en la sección `[reuniones]` de [operacion.toml](../../operacion.toml). La descarga trae ese campo vacío.

Durante la llamada puedes escribir `prueba` en la terminal para escuchar un saludo. La orden `estado` muestra el nivel de audio que ha entrado desde Meet y cuántas muestras de respuesta ha producido el representante. Los valores son contadores y niveles numéricos. Si vuelves a conectar al mismo representante y Meet muestra **Cambiar aquí**, el lanzador acepta esa opción al ejecutarse con el enlace de la sala seguido de `--recuperar`.

### Si Google pide «Verifica que eres tú»

El lanzador cierra su ventana de reunión y abre el perfil del representante en Chrome o Edge normal. Elige la cuenta invitada y completa la verificación de Google. Cuando veas Meet, cierra esa ventana y vuelve a abrir [Reunión MarketingIA](../../Reunion%20MarketingIA.cmd) con el mismo enlace.

Si tienes abierta una ventana de una versión anterior con el aviso `--no-sandbox`, cierra la ventana del representante y abre [Verificar cuenta de Meet](../../Verificar%20cuenta%20de%20Meet.cmd). Puedes dejar abierta tu reunión como anfitrión durante la verificación.

### Si Google restringe la entrada de invitados

El organizador puede invitar una cuenta de Google dedicada a MarketingIA. Para prepararla en esta PC, ejecuta una vez desde la raíz del proyecto:

```powershell
node integraciones/meet/reunion.cjs --preparar-cuenta
```

Inicia sesión personalmente con esa cuenta en la ventana que se abre y ciérrala. Vuelve a abrir el lanzador. Usará el perfil dedicado, almacenado en `%LOCALAPPDATA%\MarketingIA\Chrome-Reuniones`. Meet mostrará el nombre de esa cuenta. Tu perfil habitual queda disponible para hablar como humano. Si el organizador prefiere una sala de prueba que admita invitados, también puede facilitar ese enlace. La política de Workspace y la configuración del anfitrión determinan la admisión. [Acceso a reuniones en Google Meet](https://support.google.com/meet/answer/9303069?hl=es)

## Ensayar con tu micrófono

Abre el mismo lanzador y pulsa Intro sin pegar un enlace. En la ventana **Ensayo de reunión**, pulsa **Activar micrófono y voz**, permite el micrófono y espera el aviso de conexión. Habla, espera la respuesta y haz una repregunta. Puedes usar auriculares. **Terminar conversación** apaga el micrófono y cierra la conexión con Gemini. Esta modalidad usa tu micrófono y tus altavoces en una conversación individual.

## Qué puedes pedir en voz alta

- «Pregúntale a Mateo cómo haría más rápida la página de reservas en el móvil». El representante toma el papel de Mateo y da su recomendación en ese turno.
- «Equipo de producción, busca el guion del reel sobre PPF del 27 de noviembre y léeme su apertura». Puede buscar por tema o fecha entre campañas, metraje, guiones, fichas, pistas, materiales de marca y versiones de revisión de la cuenta activa.
- «Cambia esa primera frase por “¿Dónde termina la pintura?” y guarda otra versión». El taller conserva el original y guarda el guion nuevo en `guion/reuniones` dentro de la campaña.
- «Mario, crea una versión de ocho segundos del reel 03 de esa fecha. Empieza en el segundo dos y conserva el audio». El taller exporta un MP4 vertical y comprueba los fotogramas.
- «Valeria, crea un video vertical de quince segundos sobre PPF con los planos del catálogo. Que se entienda dónde acaba la protección». Contenidos escribe el guion, Edición elige los cortes y el equipo exporta la versión para revisión usando el material seleccionado. Los planos nuevos generados, una locución nueva, la aprobación y la publicación corresponden al ciclo editorial de la campaña.
- «¿Ya está listo el video?» El encargo tiene un identificador y un estado. Al terminar, el representante puede avisarte y la terminal muestra la ruta. Si sales antes, puedes encontrar el MP4, la escaleta y `estado.json` en `revision/reuniones` dentro de la campaña.

Una reunión de trabajo escucha la mezcla de todos los participantes. Cuando Meet cuenta dos personas, puedes pedir trabajo directamente. Para dar acceso a un grupo de confianza, o si Meet oculta el contador, el operador escribe `equipo en sala` en la terminal. `equipo privado` vuelve al modo de dos. La voz no distingue permisos individuales. Al consultar una fuente, Gemini recibe el resultado de esa consulta. En los encargos creativos los modelos configurados reciben el brief, las fuentes seleccionadas y el contexto de marca. Edición también puede ver muestras visuales de los planos. El montaje se exporta en la PC. Para usar solamente los personajes y la voz, abre el lanzador con `node integraciones/meet/reunion.cjs CODIGO-DE-MEET --solo-voz`.

## A quién puedes llamar

| Equipo | Portavoz | Qué puedes pedirle |
| --- | --- | --- |
| Marketing | Valeria | Definir una campaña, investigar la audiencia, interpretar métricas y planificar anuncios, publicaciones o respuestas a la comunidad. |
| Producción audiovisual | Mario | Buscar planos, escribir o cambiar guiones, diseñar piezas y crear, editar o revisar videos. |
| Desarrollo | Mateo | Consultar sobre código, páginas web, formularios, integraciones y experiencia de usuario. |
| Comercial | Diego | Analizar ventas, consultas, reservas, conversión y seguimiento de clientes. |

Los nombres anteriores sirven como alias. Por ejemplo, si llamas a Bruno para buscar un plano, te atiende Mario desde Producción audiovisual. Para producir un video, los perfiles de Contenidos y Edición trabajan con el [motor elegido para el proyecto](../../PLATAFORMAS.md). La voz usa la cuota y tarifa del proyecto de Google. [Gemini Live](https://ai.google.dev/gemini-api/docs/live) · [Tarifas de Gemini](https://ai.google.dev/gemini-api/docs/pricing)

## Requisitos y diagnóstico

Usa Node.js 22 o posterior, Python 3.11 o posterior, Chrome o Edge, acceso a Internet y una [clave de Gemini Live](https://aistudio.google.com/api-keys). El lanzador de Windows lee `GEMINI_API_KEY` o pide la clave con entrada oculta. Si decides guardarla, Windows la cifra para tu usuario en `%LOCALAPPDATA%\MarketingIA\gemini.dpapi`. Para cambiarla, retira ese archivo y vuelve a abrir el lanzador. Si usas la terminal con Node directamente, configura `GEMINI_API_KEY` en esa sesión. Puedes indicar un navegador compatible con `MARKETING_BROWSER` o elegir un modelo con `MARKETING_MEET_MODELO`. El modelo predeterminado es `gemini-3.8-live`.

El instalador prepara Playwright y el entorno de Python en la carpeta del proyecto. El diagnóstico local funciona sin clave y comprueba los cuatro equipos, la ruta del navegador y la comunicación con el taller. Para ubicar los ejecutables fuera del PATH, configura `MARKETINGIA_FFMPEG`, `MARKETINGIA_FFPROBE` y `MARKETINGIA_CODEX` con sus rutas completas. Para comprobar la configuración, ejecuta `python agentes.py diagnostico`.

```powershell
node integraciones/meet/reunion.cjs --diagnostico
node integraciones/meet/reunion.cjs --ensayo
node --test pruebas/reunion-meet.test.cjs
python -X utf8 pruebas/test_taller_meet.py -v
```

Las pruebas locales comprueban audio entre dos participantes WebRTC, interrupciones, llamadas a herramientas y exportación de MP4 con sonido. El taller utiliza FFmpeg y FFprobe del proyecto. Para encargos creativos se necesita un motor de texto y uno con visión, que pueden ser el mismo. Con `MARKETINGIA_PRUEBA_EQUIPO=1`, la prueba de Python también encarga un video sintético a Contenidos y Edición. Si la voz está conectada pero no se oye en Meet, comprueba que hablas desde tu cuenta humana y que el anfitrión permite usar el micrófono del representante.
