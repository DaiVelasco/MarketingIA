const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { buscarNavegador } = require('../herramientas/exportar.cjs');
const { enlaceMeet } = require('../integraciones/meet/reunion.cjs');
const { instalarAudio } = require('../integraciones/meet/audio.cjs');
const { instrucciones, Voz } = require('../integraciones/meet/voz.cjs');
const { NOMBRE, pedirEntrada, avisoAcceso, esperarAdmision, botonSalir, numeroParticipantes } = require('../integraciones/meet/entrada.cjs');
const { leerPresencia, SalidaPorAusencia, vigilarSalida } = require('../integraciones/meet/salida.cjs');
const { pathToFileURL } = require('node:url');

test('la salida requiere cinco minutos seguidos de ausencia después de identificar al usuario', () => {
  const s = new SalidaPorAusencia();
  assert.equal(s.actualizar('ausente', 0), null);
  assert.equal(s.actualizar('ausente', 360000), null);
  assert.equal(s.actualizar('presente', 370000), 'identificado');
  assert.equal(s.actualizar('ausente', 380000), 'esperando');
  assert.equal(s.actualizar('presente', 679999), 'regreso');
  assert.equal(s.actualizar('ausente', 680000), 'esperando');
  assert.equal(s.actualizar('desconocido', 979999), 'sin_datos');
  assert.equal(s.actualizar('ausente', 1000000), 'esperando');
  assert.equal(s.actualizar('ausente', 1299999), null);
  assert.equal(s.actualizar('ausente', 1300000), 'salir');
});

test('la vigilancia vuelve a consultar al vencer el plazo y cierra el representante una vez', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  let ahora = 0, lectura = 'presente', cierres = 0;
  t.mock.method(performance, 'now', () => ahora);
  const pagina = {
    getByRole: () => ({first: () => ({isVisible: async () => true})}),
    evaluate: async fn => fn.name === 'comprobarLista' ? lectura : 2,
  };
  const finTurno = () => new Promise(resolve => setImmediate(resolve));
  const detener = vigilarSalida(pagina, 'Mi cuenta', () => {}, async () => { cierres++; });
  try {
    await finTurno();
    for (const [instante, valor, esperado] of [[2000,'ausente',0], [302000,'presente',0], [304000,'ausente',0],
                                               [603999,'ausente',0], [604000,'ausente',1], [1000000,'ausente',1]]) {
      const paso = instante - ahora;
      ahora = instante;
      lectura = valor;
      t.mock.timers.tick(paso);
      await finTurno();
      assert.equal(cierres, esperado);
    }
  } finally { detener(); }
});

test('Meet identifica al usuario entre terceros y trata las listas incompletas como desconocidas', async () => {
  const browser = await chromium.launch({headless:true, executablePath:buscarNavegador()});
  try {
    const pagina = await browser.newPage();
    const usuario = 'equipo demo';
    const montar = async (n, lista, extra = '') => pagina.setContent(
      '<button aria-label="Salir de la llamada">Colgar</button><button aria-label="Mostrar a todos" aria-expanded="true">' + n + '</button>' +
      '<div role="list" aria-label="En la llamada">' + lista.map(x => '<div role="listitem">' + x + '</div>').join('') + '</div>' + extra);
    await montar(3, ['Asistente (Tú)', 'EQUIPO DEMO', 'Ana']);
    assert.equal(await leerPresencia(pagina, usuario), 'presente');
    await montar(2, ['Asistente (Tú)', 'equipo demo']);
    assert.equal(await leerPresencia(pagina, usuario), 'presente');
    await montar(2, ['Asistente (Tú)', 'Ana'], '<div role="list" aria-label="Invitados"><div role="listitem">equipo demo</div></div><div role="log">equipo demo</div>');
    assert.equal(await leerPresencia(pagina, usuario), 'ausente');
    await montar(3, ['Asistente (Tú)', 'Ana']);
    assert.equal(await leerPresencia(pagina, usuario), 'desconocido');
    await montar(2, ['Asistente (Tú)', '']);
    assert.equal(await leerPresencia(pagina, usuario), 'desconocido');
    await montar(2, [], '<div data-participant-id="1" data-display-name="Asistente">Asistente (Tú)</div><div data-participant-id="2" data-display-name="Ana">Ana</div>');
    assert.equal(await leerPresencia(pagina, usuario), 'ausente');
    await montar(1, []);
    assert.equal(await leerPresencia(pagina, usuario), 'ausente');
    await montar(24, ['Asistente (Tú)'], '<aside><input aria-label="Buscar personas"><p>Sin resultados</p></aside>');
    assert.equal(await leerPresencia(pagina, usuario), 'desconocido');
    assert.equal(await pagina.locator('input').inputValue(), usuario);
    assert.equal(await leerPresencia(pagina, usuario), 'ausente');
    await pagina.setContent('<button>Volver a unirte</button>');
    assert.equal(await leerPresencia(pagina, usuario), 'terminada');
  } finally { await browser.close(); }
});

test('solo admite salas de Meet y limpia los parámetros del enlace', () => {
  const url = 'https://meet.google.com/abc-defg-hij';
  assert.equal(enlaceMeet('ABC-DEFG-HIJ'), url);
  assert.equal(enlaceMeet(url + '?authuser=1'), url);
  for (const valor of ['https://example.com/abc-defg-hij', url + '/otra', 'https://x@meet.google.com/abc-defg-hij']) {
    assert.throws(() => enlaceMeet(valor));
  }
});

test('deriva la verificación a Google antes de tocar formularios o tras pulsar Unirse', async () => {
  const cuenta = 'https://accounts.google.com/v3/signin/confirmidentifier';
  assert.equal(await esperarAdmision({url: () => cuenta}, false, () => false, () => {}), 'cuenta');
  const browser = await chromium.launch({ headless: true, executablePath: buscarNavegador(), chromiumSandbox: true });
  try {
    const pagina = await browser.newPage();
    await pagina.route('**/*', ruta => ruta.fulfill({contentType:'text/html',
      body: ruta.request().url() === cuenta ? '<h1>Verifica que eres tú</h1>' :
        '<form action="' + cuenta + '"><button>Unirse ahora</button></form>'}));
    await pagina.goto('https://meet.google.com/abc-defg-hij');
    assert.equal(await esperarAdmision(pagina, false, () => false, () => {}), 'cuenta');
    assert.equal(new URL(pagina.url()).origin, 'https://accounts.google.com');
  } finally { await browser.close(); }
});

test('una sola voz representa los perfiles, responde las herramientas y reanuda su contexto', async () => {
  const enviados = [], salida = [];
  class Socket {
    readyState = 1;
    bufferedAmount = 0;
    send(texto) { enviados.push(JSON.parse(texto)); }
    close() {}
  }
  const contexto = instrucciones();
  assert.deepEqual(Array.from(contexto.matchAll(/^(.+?) · portavoz (\w+)\./gm), m => [m[1], m[2]]),
    [['Marketing','Valeria'],['Producción audiovisual','Mario'],['Desarrollo','Mateo'],['Comercial','Diego']]);
  assert.match(contexto, /Bruno.*→ Mario/);
  const ejecutadas = [];
  const voz = new Voz({ clave: 'de-prueba', contexto, Socket, salida: valor => salida.push(valor), estado() {}, fallo: assert.fail,
    ejecutarLocal: async (nombre, args) => { ejecutadas.push([nombre,args]); return { estado:'listo', archivo:'guion.md' }; } });
  try {
    voz.conectar();
    const ws = voz.socket;
    ws.onopen();
    assert.deepEqual(enviados[0].setup.tools[0].functionDeclarations.map(d => d.name).sort(),
      ['buscar_recursos','encargar_equipo','estado_encargo','guardar_guion','leer_recurso','montar_video']);
    voz.escuchar('antes');
    assert.equal(enviados.length, 1);
    const recibir = objeto => ws.onmessage({ data: Buffer.from(JSON.stringify(objeto)) });
    recibir({ setupComplete: {} });
    voz.escuchar('AA==');
    assert.equal(enviados[1].realtimeInput.audio.mimeType, 'audio/pcm;rate=16000');
    const guardar = {id:'2',name:'guardar_guion',args:{titulo:'Alternativa'}};
    recibir({ toolCall: { functionCalls: [{ id:'1',name:'publicar',args:{} },guardar] } });
    await voz.cola;
    assert.equal(enviados.at(-1).toolResponse.functionResponses[0].response.estado, 'error');
    assert.deepEqual(enviados.at(-1).toolResponse.functionResponses[1], {id:'2',name:'guardar_guion',response:{estado:'listo',archivo:'guion.md'}});
    recibir({toolCall:{functionCalls:[guardar,{...guardar,id:'cancelada'}]}});
    recibir({toolCallCancellation:{ids:['cancelada']}});
    await voz.cola;
    assert.equal(ejecutadas.length, 1);
    assert.equal(enviados.at(-1).toolResponse.functionResponses.length, 1);
    recibir({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAA=', mimeType: 'audio/pcm;rate=24000' } }] } } });
    recibir({ serverContent: { interrupted: true } });
    assert.deepEqual(salida, [{ pcm: 'AAA=', frecuencia: 24000 }, { interrumpir: true }]);
    recibir({ sessionResumptionUpdate: { resumable: true, newHandle: 'sesion-anterior' } });
    ws.onclose({ code: 1000 });
    await new Promise(resolve => setTimeout(resolve, 650));
    voz.socket.onopen();
    assert.equal(enviados.at(-1).setup.sessionResumption.handle, 'sesion-anterior');
  } finally { voz.cerrar(); }
  voz.escuchar('despues');
  assert.equal(enviados.length, 5);
});

test('dos pares WebRTC intercambian audio real por el puente y la interrupción vacía la salida', { timeout: 35000 }, async () => {
  const browser = await chromium.launch({ headless: true, executablePath: buscarNavegador(),
    args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--mute-audio'] });
  try {
    const url = 'https://meet.google.com/abc-defg-hij';
    const context = await browser.newContext({ permissions: ['microphone'] });
    await context.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<title>Sala local de prueba</title><iframe srcdoc=""></iframe>' }));
    const pagina = await context.newPage();
    let nivel = 0, bloques = 0;
    await pagina.exposeFunction('enviarAudioMarketing', texto => {
      const pcm = Buffer.from(texto, 'base64');
      let pico = 0;
      for (let i = 0; i < pcm.length; i += 2) pico = Math.max(pico, Math.abs(pcm.readInt16LE(i)));
      nivel = pico;
      bloques++;
    });
    await pagina.addInitScript(instalarAudio, { pagina: url });
    await pagina.goto(url);
    await pagina.evaluate(async () => {
      const bot = new RTCPeerConnection();
      const humano = new window.frames[0].RTCPeerConnection();
      const contexto = new AudioContext();
      await contexto.resume();
      const tono = window.tonoHumano = contexto.createOscillator();
      const vozHumana = contexto.createMediaStreamDestination();
      tono.connect(vozHumana);
      tono.start();
      const recibido = contexto.createAnalyser();
      const audios = [];
      function escuchar(evento) {
        if (evento.track.kind !== 'audio') return;
        const stream = new MediaStream([evento.track]);
        const el = new Audio();
        el.srcObject = stream;
        el.volume = 0.001;
        el.play();
        audios.push(el);
        if (evento.currentTarget === humano) contexto.createMediaStreamSource(stream).connect(recibido);
      }
      humano.ontrack = bot.ontrack = escuchar;
      window.picoHumano = () => {
        const muestras = new Float32Array(recibido.fftSize);
        recibido.getFloatTimeDomainData(muestras);
        return Math.max(...muestras);
      };
      const micro = await navigator.mediaDevices.getUserMedia({ audio: true });
      bot.addTrack(micro.getAudioTracks()[0], micro);
      humano.addTrack(vozHumana.stream.getAudioTracks()[0], vozHumana.stream);
      async function sdp(origen, destino, descripcion) {
        await origen.setLocalDescription(descripcion);
        if (origen.iceGatheringState !== 'complete') await new Promise(resolve => {
          origen.onicegatheringstatechange = () => { if (origen.iceGatheringState === 'complete') resolve(); };
        });
        await destino.setRemoteDescription(origen.localDescription);
      }
      await sdp(humano, bot, await humano.createOffer());
      await sdp(bot, humano, await bot.createAnswer());
      window.paresPrueba = { bot, humano, audios };
    });
    assert.equal(bloques, 0);
    await pagina.evaluate(() => window.audioMarketing.activar());
    async function esperar(condicion) {
      for (let intento = 0; intento < 60; intento++) {
        if (condicion()) return;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      assert.fail('No llegó el nivel de audio esperado desde el otro participante.');
    }
    await esperar(() => nivel > 3000);
    await pagina.evaluate(() => window.tonoHumano.stop());
    await esperar(() => nivel < 100);
    const pcm = Buffer.alloc(24000 * 4 * 2);
    for (let i = 0; i < pcm.length / 2; i++) pcm.writeInt16LE(Math.round(18000 * Math.sin(i * 2 * Math.PI * 900 / 24000)), i * 2);
    await pagina.evaluate(data => window.audioMarketing.reproducir({ pcm: data, frecuencia: 24000 }), pcm.toString('base64'));
    await pagina.waitForFunction(() => window.picoHumano() > 0.1, null, { timeout: 5000 });
    assert.ok(nivel < 100, 'La voz del bot no debe volver a su entrada');
    await pagina.evaluate(() => window.audioMarketing.reproducir({ interrumpir: true }));
    await pagina.waitForFunction(() => window.picoHumano() < 0.01, null, { timeout: 1800 });
    await pagina.evaluate(() => window.audioMarketing.detener());
    assert.equal(await pagina.evaluate(() => window.audioMarketing.estado().activo), false);
  } finally { await browser.close(); }
});

test('el invitado se identifica, apaga la cámara y espera a estar dentro', async () => {
  const browser = await chromium.launch({ headless: true, executablePath: buscarNavegador() });
  try {
    const pagina = await browser.newPage();
    await pagina.setContent('<input aria-label="Tu nombre"><button onclick="this.remove()">Desactivar cámara</button><button onclick="this.textContent=\'Espera\'">Solicitar unirse</button>');
    assert.equal(await pedirEntrada(pagina), true);
    assert.equal(await pagina.getByRole('textbox').inputValue(), NOMBRE);
    assert.equal(await pagina.getByText('Desactivar cámara').count(), 0);
    assert.equal(await botonSalir(pagina).isVisible(), false);
    await pagina.setContent('<h1>No puedes unirte a esta videollamada</h1>');
    assert.equal(await avisoAcceso(pagina), 'No puedes unirte a esta videollamada');
    await pagina.setContent('<button aria-label="Salir de la llamada (Ctrl + Alt + D)">Colgar</button>');
    assert.equal(await botonSalir(pagina).isVisible(), true);
    assert.equal(await numeroParticipantes(pagina), null);
    await pagina.setContent('<button class="JgybGf"><i aria-hidden="true"></i>2</button>');
    assert.equal(await numeroParticipantes(pagina), 2);
    await pagina.setContent('<button aria-label="Mostrar a todos">4</button>');
    assert.equal(await numeroParticipantes(pagina), 4);
  } finally { await browser.close(); }
});

test('escucha la mezcla que Meet reproduce aunque ninguna pista RTP aporte voz', { timeout: 25000 }, async () => {
  const browser = await chromium.launch({ headless: true, executablePath: buscarNavegador(),
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  try {
    const pagina = await browser.newPage();
    const url = 'https://meet.google.com/abc-defg-hij';
    await pagina.route('**/*', r => r.fulfill({ contentType: 'text/html', body: '<title>Audio de la sala</title>' }));
    let pico = 0;
    await pagina.exposeFunction('enviarAudioMarketing', data => {
      const bytes = Buffer.from(data, 'base64');
      for (let i = 0; i < bytes.length; i += 2) pico = Math.max(pico, Math.abs(bytes.readInt16LE(i)));
    });
    await pagina.addInitScript(instalarAudio, { pagina: url });
    await pagina.goto(url);
    const conectado = await pagina.evaluate(async () => {
      await window.audioMarketing.activar();
      const ctx = window.salaPrueba = new AudioContext();
      await ctx.resume();
      const vozHumana = window.vozEnSala = ctx.createOscillator();
      const destino = vozHumana.connect(ctx.destination);
      vozHumana.start();
      return destino === ctx.destination;
    });
    assert.ok(conectado);
    // El envío al proceso de voz es asíncrono respecto al procesamiento de Web Audio.
    for (let i = 0; i < 60 && pico <= 3000; i++) await new Promise(resolve => setTimeout(resolve, 100));
    assert.ok(pico > 3000, 'El proceso de voz debe recibir las muestras de la mezcla de Meet');
    assert.ok((await pagina.evaluate(() => window.audioMarketing.diagnostico())).bloquesDeMezcla > 0);
    await pagina.evaluate(() => window.vozEnSala.disconnect(window.salaPrueba.destination));
    await new Promise(resolve => setTimeout(resolve, 500));
    pico = 0;
    const audioAgente = Buffer.alloc(48000);
    for (let i = 0; i < audioAgente.length / 2; i++) audioAgente.writeInt16LE(Math.round(15000 * Math.sin(i / 8)), i * 2);
    await pagina.evaluate(pcm => window.audioMarketing.reproducir({ pcm, frecuencia: 24000 }), audioAgente.toString('base64'));
    await new Promise(resolve => setTimeout(resolve, 600));
    assert.ok(pico < 100, 'El retorno de MarketingIA debe quedar fuera de la mezcla de entrada');
    await pagina.evaluate(() => window.salaPrueba.close());
    await pagina.waitForFunction(async () => (await window.audioMarketing.diagnostico()).mezclasMeet === 0);
  } finally { await browser.close(); }
});

test('el ensayo abre el micrófono al pulsar y lo libera al terminar', async () => {
  const browser = await chromium.launch({ headless: true, executablePath: buscarNavegador(),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const pagina = await browser.newPage();
    const url = pathToFileURL(require.resolve('../integraciones/meet/ensayo.html')).href;
    let bloques = 0;
    await pagina.exposeFunction('enviarAudioMarketing', () => { bloques++; });
    await pagina.exposeFunction('controlMarketing', accion => pagina.evaluate(accion =>
      accion === 'iniciar' ? window.audioMarketing.activar() : window.audioMarketing.detener(), accion));
    await pagina.addInitScript(instalarAudio, { pagina: url, ensayo: true });
    await pagina.goto(url);
    const boton = pagina.getByRole('button', { name: 'Activar micrófono y voz' });
    await boton.click();
    await pagina.waitForFunction(() => window.audioMarketing.estado().activo);
    await new Promise(resolve => setTimeout(resolve, 600));
    assert.ok(bloques > 0);
    await pagina.getByRole('button', { name: 'Terminar conversación' }).click();
    assert.deepEqual(await pagina.evaluate(() => window.audioMarketing.estado()), { activo: false, entradas: 0 });
  } finally { await browser.close(); }
});
