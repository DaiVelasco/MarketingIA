const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { pathToFileURL } = require('node:url');
const { createInterface } = require('node:readline/promises');
const { chromium } = require('playwright-core');
const { buscarNavegador } = require('../../herramientas/exportar.cjs');
const { instalarAudio } = require('./audio.cjs');
const { Voz, instrucciones, leerEquipo, MODELO } = require('./voz.cjs');
const { vigilarSalida } = require('./salida.cjs');
const { NOMBRE, esperarAdmision, activarMicrofono, apagarCamara, numeroParticipantes } = require('./entrada.cjs');
const { ejecutar, python } = require('./herramientas.cjs');

function enlaceMeet(valor) {
  const codigo = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i;
  const texto = valor.trim();
  if (codigo.test(texto)) return 'https://meet.google.com/' + texto.toLowerCase();
  let url;
  try { url = new URL(texto); } catch { /* Se muestra el mismo mensaje para todo enlace inválido. */ }
  if (url?.origin !== 'https://meet.google.com' || url.username || url.password || !codigo.test(url.pathname.slice(1))) {
    throw Error('Usa el enlace de la reunión de meet.google.com o su código de diez letras.');
  }
  return url.origin + url.pathname.toLowerCase();
}

const ensayoUrl = pathToFileURL(path.join(__dirname, 'ensayo.html')).href;
const mismaPagina = (url, destino) => url.split(/[?#]/)[0] === destino;
const perfil = path.join(process.env.LOCALAPPDATA || os.homedir(), 'MarketingIA', 'Chrome-Reuniones');

async function prepararCuenta(destino = 'https://meet.google.com/') {
  fs.mkdirSync(perfil, { recursive: true });
  const acceso = new URL('https://accounts.google.com/AccountChooser');
  acceso.searchParams.set('continue', destino);
  const proceso = spawn(buscarNavegador(), ['--user-data-dir=' + perfil, '--no-first-run', '--new-window', acceso.href],
    { detached: true, stdio: 'ignore' });
  await once(proceso, 'spawn');
  proceso.unref();
  console.log('Selecciona la cuenta del representante y completa la verificación en el navegador. Cuando aparezca Meet, cierra esa ventana y vuelve a abrir Reunion MarketingIA.cmd con el enlace de la sala.');
}

async function main(argumento) {
  const clave = process.env.GEMINI_API_KEY?.trim();
  delete process.env.GEMINI_API_KEY;
  if (argumento === '--preparar-cuenta') {
    return prepararCuenta();
  }
  if (argumento === '--diagnostico') {
    const equipo = leerEquipo();
    console.log('Navegador:', buscarNavegador(), '\nPython:', python,
      '\nEquipos:', equipo.equipos.map(e => e.area).join(', '),
      '\nSalida automática:', equipo.usuarioMeet || 'indica el nombre con seguir durante la reunión',
      '\nModelo:', process.env.MARKETING_MEET_MODELO || MODELO,
      '\nGEMINI_API_KEY:', clave ? 'presente' : 'pendiente para usar la voz');
    const prueba = await ejecutar('buscar_recursos', {tipo: 'documento', consulta: 'MARCA.md'}, 'diagnostico');
    if (prueba.estado === 'error') throw Error(prueba.motivo);
    console.log('Taller local disponible para @' + prueba.cuenta + '.');
    return;
  }
  if (!clave) throw Error('Configura GEMINI_API_KEY o abre Reunion MarketingIA.cmd para introducir la clave.');
  const trabajo = !process.argv.includes('--solo-voz');
  if (argumento === '--solo-voz') argumento = undefined;
  const equipo = leerEquipo();
  const contexto = instrucciones(trabajo, equipo);
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  let browser, pagina, voz, detenerVigilancia;
  let cerrando = false;
  const cerrar = async () => {
    if (cerrando) return;
    cerrando = true;
    detenerVigilancia?.();
    voz?.cerrar();
    voz = null;
    terminal.close();
    await browser?.close().catch(() => {});
  };
  process.once('SIGINT', cerrar);
  terminal.on('SIGINT', cerrar);
  try {
    if (!argumento) argumento = (await terminal.question('Pega el enlace de Meet o pulsa Intro para ensayar con tu micrófono: ')).trim();
    const ensayo = !argumento || argumento === '--ensayo';
    let equipoEnGrupo = false;
    const destino = ensayo ? ensayoUrl : enlaceMeet(argumento);
    const opciones = ['--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding'];
    if (!ensayo) opciones.push('--mute-audio', '--use-fake-device-for-media-stream');
    const lanzamiento = { executablePath: buscarNavegador(), headless: false, chromiumSandbox: true, args: opciones };
    let sesion;
    if (!ensayo && fs.existsSync(perfil)) {
      sesion = await chromium.launchPersistentContext(perfil, { ...lanzamiento, locale: 'es' });
      browser = sesion.browser();
      console.log('Usando el perfil de Google dedicado a las reuniones de MarketingIA.');
    } else {
      browser = await chromium.launch(lanzamiento);
      sesion = await browser.newContext({ locale: 'es' });
    }
    browser.on('disconnected', cerrar);
    if (!ensayo) await sesion.grantPermissions(['microphone', 'camera'], { origin: 'https://meet.google.com' });
    pagina = sesion.pages()[0] || await sesion.newPage();
    const permitido = ({ frame }) => frame === pagina.mainFrame() && mismaPagina(frame.url(), destino);
    const avisar = (mensaje, final = false) => {
      console.log(mensaje);
      if (ensayo) pagina.evaluate(([m, f]) => window.estadoMarketing?.(m, f), [mensaje, final]).catch(() => {});
    };
    const parar = async () => {
      voz?.cerrar();
      voz = null;
      await pagina.evaluate(() => window.audioMarketing?.detener()).catch(() => {});
    };
    const iniciar = async () => {
      if (voz) return;
      if (!mismaPagina(pagina.url(), destino)) throw Error('Abre la sala indicada antes de activar la voz.');
      await pagina.evaluate(async () => {
        if (!window.audioMarketing) throw Error('No se pudo preparar el audio de esta página.');
        await window.audioMarketing.activar();
      });
      let primeraRespuesta = true;
      const actual = new Voz({
        clave, contexto, trabajo, modelo: process.env.MARKETING_MEET_MODELO || MODELO,
        ejecutarLocal: async (nombre, args, id) => {
          if (!ensayo && !equipoEnGrupo && await numeroParticipantes(pagina) !== 2) {
            return {estado:'error', motivo:'El acceso a materiales en esta sala requiere que el operador local escriba equipo en sala en la terminal. Puedes seguir conversando.'};
          }
          return ejecutar(nombre, args, id);
        },
        estado: avisar,
        salida: audio => {
          if (voz !== actual) return;
          pagina.evaluate(dato => window.audioMarketing?.reproducir(dato), audio).then(() => {
            if (primeraRespuesta && audio.pcm) { primeraRespuesta = false; console.log('Primera respuesta de voz enviada al puente de audio.'); }
          }).catch(() => {});
        },
        fallo: mensaje => {
          if (voz !== actual) return;
          void parar().then(() => { avisar(mensaje, true); if (!ensayo) return cerrar(); });
        }
      });
      voz = actual;
      actual.conectar();
    };
    await pagina.exposeBinding('enviarAudioMarketing', (origen, pcm) => {
      if (voz && permitido(origen) && typeof pcm === 'string' && pcm.length <= 8192) voz.escuchar(pcm);
    });
    if (ensayo) await pagina.exposeBinding('controlMarketing', async (origen, accion) => {
      if (!permitido(origen)) return;
      if (accion === 'iniciar') {
        try { await iniciar(); } catch (error) { await parar(); throw error; }
      }
      if (accion === 'parar') { await parar(); avisar('Conversación terminada. Micrófono apagado.', true); }
    });
    await pagina.addInitScript(instalarAudio, { pagina: destino, ensayo });
    pagina.on('close', cerrar);
    pagina.on('framenavigated', frame => {
      if (voz && frame === pagina.mainFrame() && !mismaPagina(frame.url(), destino)) void cerrar();
    });
    console.log(trabajo ? 'Modo de trabajo. En una llamada de dos personas, el interlocutor puede consultar la campaña y crear versiones. Para habilitar un grupo de confianza escribe equipo en sala.' : 'Modo de conversación sin acceso al proyecto.');
    await pagina.goto(destino, { waitUntil: 'domcontentloaded', timeout: 60000 });
    if (ensayo) {
      console.log('Activa la voz en la ventana de ensayo. Cierra esa ventana para salir.');
      await pagina.waitForEvent('close', { timeout: 0 }).catch(() => {});
    } else {
      console.log(`Abriendo Meet como «${NOMBRE}». Cuando se admita al participante, Gemini procesará el audio de la sala.`);
      const acceso = await esperarAdmision(pagina, process.argv.includes('--recuperar'), () => cerrando, avisar);
      if (cerrando || acceso === 'cerrada') return;
      if (acceso === 'cuenta') {
        await cerrar();
        await prepararCuenta(destino);
        return;
      }
      console.log('Meet muestra el control de colgar. MarketingIA está dentro.');
      await apagarCamara(pagina);
      await activarMicrofono(pagina);
      await iniciar();
      const seguir = nombre => {
        detenerVigilancia?.();
        console.log(`Esperando identificar a «${nombre}» para la salida automática.`);
        detenerVigilancia = vigilarSalida(pagina, nombre, avisar, cerrar);
      };
      if (equipo.usuarioMeet) seguir(equipo.usuarioMeet);
      else console.log('Para que el agente salga cinco minutos después de ti, escribe seguir y tu nombre visible en Meet.');
      console.log('Escribe estado para comprobar el audio o prueba para oír un saludo. Pulsa Intro en blanco para salir.');
      for await (const linea of terminal) {
        const orden = linea.trim().toLowerCase();
        if (!orden) break;
        if (/^seguir\s+\S/i.test(orden)) seguir(linea.trim().replace(/^seguir\s+/i, ''));
        if (orden === 'prueba') console.log(voz?.probarAltavoz() ? 'Solicitado el saludo.' : 'Espera a que conecte la voz.');
        if (trabajo && orden === 'equipo en sala') { equipoEnGrupo = true; console.log('Acceso editorial habilitado para las voces de esta sala.'); }
        if (orden === 'equipo privado') { equipoEnGrupo = false; console.log('Acceso editorial limitado a la conversación de dos.'); }
        if (orden === 'estado') {
          const datos = await pagina.evaluate(() => window.audioMarketing?.diagnostico());
          console.log(JSON.stringify(datos));
          const personas = await numeroParticipantes(pagina);
          console.log('Participantes según Meet:', personas);
          if (personas === null) {
            const controles = await pagina.evaluate(() => Array.from(document.querySelectorAll('button,[role="button"]'))
              .filter(e => /^\d{1,3}$/.test(e.innerText?.trim() || '') || e.querySelector('i')?.textContent === 'people')
              .map(e => ({ contador:e.innerText?.trim().match(/^\d{1,3}$/)?.[0], clase:e.className, etiqueta:e.getAttribute('aria-label') })));
            console.log('Controles de recuento:', controles);
          }
          console.log('Controles:', await pagina.getByRole('button', {name:/micr[oó]fono|c[aá]mara|microphone|camera/i}).evaluateAll(els => els.map(el=>el.getAttribute('aria-label') || el.title || el.textContent).filter(Boolean)));
        }
      }
    }
  } finally {
    await cerrar();
    process.removeListener('SIGINT', cerrar);
  }
}

if (require.main === module) main(process.argv[2]).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
module.exports = { enlaceMeet };
