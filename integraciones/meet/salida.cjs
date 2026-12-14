const { botonSalir, numeroParticipantes } = require('./entrada.cjs');

const ESPERA = 5 * 60 * 1000;
const INTERVALO = 2000;

// Se lee únicamente la interfaz de la ventana del representante. A Node solo vuelve
// el estado de la persona configurada. El nombre y el padrón no se envían a Gemini.
function comprobarLista({ nombre, total }) {
  const limpiar = texto => (texto || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('es');
  const buscado = limpiar(nombre);
  const visible = el => el.getClientRects().length > 0 && !el.closest('[hidden],[aria-hidden="true"]');
  const etiqueta = el => {
    const ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    return limpiar(el.getAttribute('aria-label') || ids.map(id => document.getElementById(id)?.textContent || '').join(' ') || el.getAttribute('data-tooltip'));
  };
  const grupos = Array.from(document.querySelectorAll('[role="list"],[role="group"]')).filter(el =>
    visible(el) && /^(?:en (?:la|esta) (?:llamada|reuni[oó]n)|participantes|in (?:the |this )?(?:call|meeting)|participants|contributors|colaboradores)(?:$|[ (·,:\d])/.test(etiqueta(el)) &&
    !/invit|waiting|espera|not (?:joined|in the)|sin unir|no est[aá]n|no se han unido/.test(etiqueta(el)));
  const filas = grupo => Array.from(grupo.querySelectorAll('[role="listitem"],[data-participant-id]'))
    .filter(el => {
      const contenedor = el.parentElement.closest('[role="listitem"],[data-participant-id]');
      return visible(el) && (!contenedor || !grupo.contains(contenedor));
    });
  function coincide(el) {
    if (el.matches('[data-is-self="true"]') || /\((?:tú|tu|you)\)/i.test(el.innerText)) return false;
    const valores = [el.getAttribute('data-display-name'), el.getAttribute('aria-label'), ...el.innerText.split('\n')];
    for (const hijo of el.querySelectorAll('[data-display-name],[data-self-name],.zWGUib')) {
      valores.push(hijo.getAttribute('data-display-name'), hijo.getAttribute('data-self-name'), hijo.textContent);
    }
    return valores.some(v => limpiar(v).replace(/\s*\((?:organizador[a]?|anfitri[oó]n[a]?|meeting host|host)(?: de la reuni[oó]n)?\)$/, '') === buscado);
  }
  const enSala = grupos.map(filas);
  if (enSala.some(lista => lista.some(coincide))) return 'presente';
  // Una tarjeta en el escenario demuestra presencia incluso con el panel cerrado.
  const tarjetas = Array.from(document.querySelectorAll('[data-requested-participant-id],[data-participant-id]'))
    .filter(el => visible(el) && !el.closest('[role="list"],[role="group"],[role="listitem"],[role="dialog"]'));
  if (tarjetas.some(coincide)) return 'presente';
  if (total === 1) return 'ausente';
  // En una sala grande la lista puede estar virtualizada. Las filas que faltan
  // o la lista de invitados de Calendar nunca prueban que alguien haya salido.
  if (total > 1 && enSala.some(lista => lista.length === total && lista.every(el =>
    el.innerText.trim() || el.getAttribute('data-display-name') || etiqueta(el)))) return 'ausente';
  // En algunas distribuciones la cuadrícula expone la identidad y el nombre de
  // cada tarjeta aun cuando el panel de personas no está disponible.
  const identificadas = new Set();
  for (const el of tarjetas) {
    if (el.closest('[data-is-presentation="true"]')) continue;
    if (!el.hasAttribute('data-display-name') && !el.querySelector('[data-display-name],[data-self-name],.zWGUib')) continue;
    const id = el.getAttribute('data-participant-id') || el.getAttribute('data-requested-participant-id');
    if (id) identificadas.add(id);
  }
  if (total > 1 && identificadas.size === total) return 'ausente';
  const busqueda = Array.from(document.querySelectorAll('input')).find(el => visible(el) &&
    /buscar (?:personas|participantes)|search (?:for )?(?:people|participants)/.test(etiqueta(el) + ' ' + limpiar(el.placeholder)));
  if (busqueda && limpiar(busqueda.value) === buscado) {
    const panel = busqueda.closest('[role="complementary"],[role="dialog"],[role="region"],aside,[aria-label="Personas"],[aria-label="People"],[aria-label="Participantes"],[aria-label="Participants"]');
    if (panel?.innerText.split('\n').some(t => /^(?:sin resultados|no (?:hay|se (?:han encontrado|encontraron)) (?:resultados|personas|coincidencias)|no se ha encontrado a nadie|no (?:results|matches|people) found|no results)(?:[.!]?| (?:para|for) .+)$/i.test(t.trim()))) return 'ausente';
  }
  return 'desconocido';
}

async function leerPresencia(pagina, nombre) {
  if (!await botonSalir(pagina).isVisible()) {
    const regreso = pagina.getByRole('button', {name: /^(volver a (?:unir|participar)|rejoin|return to home screen|volver a la pantalla (?:principal|de inicio))/i}).first();
    return await regreso.isVisible() ? 'terminada' : 'desconocido';
  }
  const total = await numeroParticipantes(pagina);
  const lectura = await pagina.evaluate(comprobarLista, { nombre, total });
  if (lectura !== 'desconocido') return lectura;
  const buscar = pagina.locator('input[placeholder*="buscar personas" i],input[aria-label*="buscar personas" i],input[placeholder*="search for people" i],input[aria-label*="search for people" i],input[placeholder*="participantes" i],input[aria-label*="participantes" i]').filter({visible:true}).first();
  if (await buscar.isVisible()) {
    if (await buscar.inputValue() !== nombre) await buscar.fill(nombre, {timeout:1000});
    return 'desconocido';
  }
  const boton = pagina.getByRole('button', {name:/mostrar a todos|ver a todos|show everyone|^personas$|^people$/i})
    .or(pagina.locator('button.JgybGf,[role="button"].JgybGf')).filter({visible:true}).first();
  if (await boton.isVisible() && await boton.getAttribute('aria-expanded') !== 'true' && await boton.getAttribute('aria-pressed') !== 'true') {
    // Ante una lista parcial ya visible se mantiene abierto el panel.
    if (!await pagina.locator('[role="list"] [role="listitem"]:visible').count()) await boton.click({timeout:1000});
  }
  return 'desconocido';
}

class SalidaPorAusencia {
  constructor() {
    this.visto = false;
    this.desde = null;
  }
  actualizar(lectura, ahora) {
    if (lectura === 'presente') {
      const evento = this.desde !== null ? 'regreso' : !this.visto ? 'identificado' : null;
      this.visto = true;
      this.desde = null;
      return evento;
    }
    if (lectura !== 'ausente' || !this.visto) {
      const pendiente = this.desde !== null;
      this.desde = null;
      return pendiente ? 'sin_datos' : null;
    }
    if (this.desde === null) {
      this.desde = ahora;
      return 'esperando';
    }
    return ahora - this.desde >= ESPERA ? 'salir' : null;
  }
}

function vigilarSalida(pagina, nombre, avisar, cerrar) {
  let detenido = false, reloj;
  const seguimiento = new SalidaPorAusencia();
  async function revisar() {
    const lectura = await leerPresencia(pagina, nombre).catch(() => 'desconocido');
    if (detenido) return;
    const evento = seguimiento.actualizar(lectura, performance.now());
    if (evento === 'identificado') avisar(`Salida automática activa para «${nombre}».`);
    if (evento === 'esperando') avisar(`«${nombre}» salió. MarketingIA esperará cinco minutos.`);
    if (evento === 'regreso') avisar(`«${nombre}» volvió. Cuenta atrás cancelada.`);
    if (evento === 'sin_datos') avisar('Meet dejó de confirmar la ausencia. Se reiniciará el plazo cuando vuelva a confirmarla.');
    if (lectura === 'terminada' || evento === 'salir') {
      avisar(evento === 'salir' ? 'Cinco minutos de ausencia. MarketingIA sale de la reunión.' : 'La reunión terminó.');
      await cerrar();
      return;
    }
    const restante = seguimiento.desde === null ? INTERVALO : ESPERA - (performance.now() - seguimiento.desde);
    reloj = setTimeout(revisar, Math.max(1, Math.min(INTERVALO, restante)));
  }
  void revisar();
  return () => { detenido = true; clearTimeout(reloj); };
}

module.exports = { comprobarLista, leerPresencia, SalidaPorAusencia, vigilarSalida };
