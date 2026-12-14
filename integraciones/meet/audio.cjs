// Playwright instala esta función antes de que la página de la reunión inicialice WebRTC.
function instalarAudio({ pagina, ensayo = false }) {
  if (window !== window.top || location.href.split(/[?#]/)[0] !== pagina) return;
  const dispositivos = navigator.mediaDevices;
  if (!dispositivos) return;
  const obtener = dispositivos.getUserMedia.bind(dispositivos);
  const entrada = new AudioContext({ sampleRate: 16000 });
  const salida = new AudioContext();
  const microfono = salida.createMediaStreamDestination();
  const canales = entrada.createChannelMerger(2);
  const lector = entrada.createScriptProcessor(2048, 2, 1);
  canales.connect(lector);
  const silencio = entrada.createGain();
  silencio.gain.value = 0;
  lector.connect(silencio).connect(entrada.destination);
  const fuentes = new Map();
  const reproductores = new Map();
  const sonidos = new Set();
  const conexiones = new Set();
  let bloquesEntrada = 0, picoEntrada = 0, muestrasSalida = 0, solicitudesMicro = 0;
  let mezclasMeet = 0, bloquesDeMezcla = 0;
  let activo = false;
  let pendiente = false;
  let hasta = 0;
  let microEnsayo;
  let monitor;

  lector.onaudioprocess = ({ inputBuffer }) => {
    if (!activo || pendiente || (!fuentes.size && !mezclasMeet)) return;
    let muestras = inputBuffer.getChannelData(0);
    if (mezclasMeet) {
      const mezcla = inputBuffer.getChannelData(1);
      if (mezcla.some(x => Math.abs(x) > 0.001)) { muestras = mezcla; bloquesDeMezcla++; }
    }
    const pcm = Int16Array.from(muestras, x => Math.max(-1, Math.min(1, x)) * 32767);
    bloquesEntrada++;
    for (const v of pcm) picoEntrada = Math.max(picoEntrada, Math.abs(v));
    pendiente = true;
    window.enviarAudioMarketing(btoa(String.fromCharCode(...new Uint8Array(pcm.buffer))))
      .catch(() => {}).finally(() => { pendiente = false; });
  };

  function incorporar(pista, remota = false) {
    if (pista.kind !== 'audio' || fuentes.has(pista) || pista.readyState === 'ended') return;
    const stream = new MediaStream([pista]);
    const fuente = entrada.createMediaStreamSource(stream);
    fuente.connect(canales, 0, 0);
    fuentes.set(pista, fuente);
    // Un receptor WebRTC puede necesitar un elemento en reproducción para que
    // Chromium decodifique la pista. Meet no siempre crea uno en el documento.
    if (remota) {
      const player = new Audio();
      player.srcObject = stream;
      player.volume = 0.001;
      reproductores.set(pista, player);
      player.play().catch(() => {});
    }
    pista.addEventListener('ended', () => quitar(pista), { once: true });
  }

  function quitar(pista) {
    fuentes.get(pista)?.disconnect();
    fuentes.delete(pista);
    const player = reproductores.get(pista);
    if (player) { player.pause(); player.srcObject = null; reproductores.delete(pista); }
  }

  function interrumpir() {
    for (const sonido of sonidos) sonido.stop();
    sonidos.clear();
    hasta = 0;
  }

  function reproducir({ pcm, frecuencia, interrumpir: corte }) {
    if (corte) return interrumpir();
    if (!activo || !pcm) return;
    const bytes = Uint8Array.from(atob(pcm), c => c.charCodeAt(0));
    const valores = new Int16Array(bytes.buffer);
    muestrasSalida += valores.length;
    const buffer = salida.createBuffer(1, valores.length, frecuencia);
    buffer.copyToChannel(Float32Array.from(valores, x => x / 32768), 0);
    const sonido = salida.createBufferSource();
    sonido.buffer = buffer;
    sonido.connect(microfono);
    sonidos.add(sonido);
    sonido.onended = () => { sonido.disconnect(); sonidos.delete(sonido); };
    hasta = Math.max(salida.currentTime, hasta);
    sonido.start(hasta);
    hasta += buffer.duration;
  }

  async function activar() {
    if (activo) return;
    await Promise.all([entrada.resume(), salida.resume()]);
    if (ensayo) {
      microEnsayo = await obtener({ audio: { echoCancellation: true }, video: false });
      incorporar(microEnsayo.getAudioTracks()[0]);
      monitor = new Audio();
      monitor.srcObject = microfono.stream;
      await monitor.play();
    }
    activo = true;
  }

  function detener() {
    activo = false;
    interrumpir();
    for (const pista of microEnsayo?.getTracks() || []) { quitar(pista); pista.stop(); }
    if (monitor) { monitor.pause(); monitor.srcObject = null; }
  }

  if (!ensayo) {
    // Algunas versiones de Meet reproducen el audio decodificado con Web Audio.
    // Se conserva la salida original de cada contexto de la página y se toma
    // su mezcla en un canal independiente del micrófono virtual del agente.
    const mezcladores = new WeakMap();
    const conectar = AudioNode.prototype.connect;
    const desconectar = AudioNode.prototype.disconnect;
    AudioNode.prototype.connect = function(destino, ...opciones) {
      const ctx = this.context;
      if (destino !== ctx.destination || ctx === entrada || ctx === salida || !(ctx instanceof AudioContext)) {
        return conectar.call(this, destino, ...opciones);
      }
      let bus = mezcladores.get(ctx);
      if (!bus) {
        bus = ctx.createGain();
        const copia = ctx.createMediaStreamDestination();
        conectar.call(bus, destino);
        conectar.call(bus, copia);
        const fuente = entrada.createMediaStreamSource(copia.stream);
        conectar.call(fuente, canales, 0, 1);
        mezcladores.set(ctx, bus);
        mezclasMeet++;
        ctx.addEventListener('statechange', function limpiar() {
          if (ctx.state !== 'closed') return;
          fuente.disconnect();
          copia.stream.getTracks().forEach(t => t.stop());
          mezclasMeet--;
          ctx.removeEventListener('statechange', limpiar);
        });
      }
      conectar.call(this, bus, ...opciones);
      return destino;
    };
    AudioNode.prototype.disconnect = function(...args) {
      if (args[0] === this.context.destination && mezcladores.has(this.context)) args[0] = mezcladores.get(this.context);
      return desconectar.apply(this, args);
    };
    const Base = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Base {
      constructor(...args) {
        super(...args);
        conexiones.add(this);
        const recibidas = new Set();
        this.addEventListener('track', ({ track }) => {
          if (track.kind === 'audio') { incorporar(track, true); recibidas.add(track); }
        });
        const actualizar = () => {
          if (['closed', 'failed'].includes(this.connectionState)) {
            conexiones.delete(this);
            for (const pista of recibidas) quitar(pista);
          }
        };
        this.addEventListener('connectionstatechange', actualizar);
        // close() local no siempre emite connectionstatechange.
        this.close = () => { super.close(); actualizar(); };
      }
    };
    if (window.webkitRTCPeerConnection === Base) window.webkitRTCPeerConnection = window.RTCPeerConnection;

    dispositivos.getUserMedia = async peticion => {
      // El navegador de Meet tiene dispositivos sintéticos. Se conserva el flujo normal
      // de selección de dispositivos y se sustituye su audio antes de entregarlo a Meet.
      const stream = await obtener(peticion);
      if (peticion.audio) {
        solicitudesMicro++;
        for (const pista of stream.getAudioTracks()) { stream.removeTrack(pista); pista.stop(); }
        stream.addTrack(microfono.stream.getAudioTracks()[0].clone());
      }
      return stream;
    };
  }

  // Los contadores no contienen muestras de voz, nombres ni identificadores de participantes.
  async function diagnostico() {
    const medios = [...document.querySelectorAll('audio, video')].flatMap(el =>
      el.srcObject?.getAudioTracks?.().map(t => ({ tipo: el.localName, estado: t.readyState, mute: t.muted })) || []);
    const red = [];
    for (const pc of conexiones) {
      const info = { estado: pc.connectionState, receptores: pc.getReceivers().filter(r => r.track?.kind === 'audio').length, origenes: [] };
      for (const s of (await pc.getStats()).values()) {
        if (s.kind !== 'audio' || !['inbound-rtp','outbound-rtp','media-source'].includes(s.type)) continue;
        info.origenes.push({ tipo: s.type, paquetes: s.packetsReceived ?? s.packetsSent, energia: s.totalAudioEnergy, nivel: s.audioLevel });
      }
      red.push(info);
    }
    return { activo, entradas: fuentes.size, bloquesEntrada, picoEntrada, muestrasSalida, solicitudesMicro,
      mezclasMeet, bloquesDeMezcla, pistas: [...fuentes.keys()].map(t => ({ habilitada: t.enabled, mute: t.muted })),
      entrada: entrada.state, salida: salida.state, medios, red };
  }
  window.audioMarketing = { activar, detener, reproducir, diagnostico, estado: () => ({ activo, entradas: fuentes.size }) };
}

module.exports = { instalarAudio };
