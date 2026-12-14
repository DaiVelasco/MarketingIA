const NOMBRE = 'MarketingIA · Equipo de IA';

function botonSalir(pagina) {
  return pagina.getByRole('button', { name: /(?:salir de la llamada|abandonar (?:la )?(?:llamada|reunión)|colgar|leave call|end call)/i }).first();
}

async function activarMicrofono(pagina) {
  const activar = pagina.getByRole('button', { name: /^(?:activar|encender) (?:el |tu )?micrófono|^turn (?:on (?:your )?microphone|(?:your )?microphone on)|^unmute microphone/i }).first();
  if (await activar.isVisible() && await activar.isEnabled()) await activar.click();
}

async function apagarCamara(pagina) {
  const apagar = pagina.getByRole('button', { name: /^(?:(?:desactivar|apagar) (?:la |tu )?c[aá]mara|turn (?:off (?:your )?camera|(?:your )?camera off))/i }).first();
  if (await apagar.isVisible() && await apagar.isEnabled()) await apagar.click();
}

async function pedirEntrada(pagina, recuperar = false) {
  const nombre = pagina.getByRole('textbox', { name: /tu nombre|your name|nombre del invitado/i }).first();
  const camara = pagina.getByRole('button', { name: /(?:desactivar|apagar) (?:la |tu )?cámara|turn (?:off (?:your )?camera|(?:your )?camera off)/i }).first();
  const acceso = pagina.getByRole('button', { name: /^(?:solicitar (?:unirse|acceso)|pedir (?:unirse|acceso)|ask to join|unirse ahora|unirme ahora|join now)(?:\s|$)/i });
  const cambiar = pagina.getByRole('button', { name: /^(?:cambiar aquí|switch here)$/i });
  const entrar = (recuperar ? acceso.or(cambiar) : acceso).first();
  // Las cuentas con admisión restringida pueden requerir acceso manual en esta ventana.
  if (!await nombre.isVisible() && !await entrar.isVisible()) {
    await Promise.race([nombre.waitFor({ timeout: 14000 }), entrar.waitFor({ timeout: 14000 })]).catch(() => {});
  }
  if (await nombre.isVisible()) await nombre.fill(NOMBRE);
  if (await camara.isVisible()) await camara.click();
  if (await entrar.isVisible() && await entrar.isEnabled()) {
    await entrar.click();
    return true;
  }
  return false;
}

async function avisoAcceso(pagina) {
  const alerta = pagina.getByText(/no puedes unirte|no puedes participar|no se puede participar|no puedes acceder|no se encontr[oó] la reuni[oó]n|c[oó]digo (?:de reuni[oó]n )?no v[aá]lido|you can.t join|you can.t participate|meeting code isn.t valid|meeting not found|has denegado|solicitud .*rechazada|request .*denied/i).first();
  if (await alerta.isVisible()) return (await alerta.innerText()).trim().slice(0, 220);
  return '';
}

async function esperarAdmision(pagina, recuperar, cerrando, avisar) {
  const requiereCuenta = () => new URL(pagina.url()).origin === 'https://accounts.google.com';
  if (requiereCuenta()) return 'cuenta';
  const solicitada = await pedirEntrada(pagina, recuperar);
  if (!cerrando() && !requiereCuenta()) {
    avisar(solicitada ? 'Entrada solicitada. Esperando admisión en Meet.' :
      'Completa el acceso en la ventana de Meet. Deja su micrófono encendido y apaga la cámara.');
  }
  while (!cerrando()) {
    if (requiereCuenta()) return 'cuenta';
    if (await botonSalir(pagina).isVisible()) return 'dentro';
    const restriccion = await avisoAcceso(pagina);
    if (restriccion) throw Error(`Meet indica «${restriccion}». Comprueba la invitación o abre Verificar cuenta de Meet.cmd.`);
    await new Promise(resolve => setTimeout(resolve, 750));
  }
  return 'cerrada';
}

async function numeroParticipantes(pagina) {
  return pagina.evaluate(() => {
    // La barra compacta muestra únicamente las fotos de los asistentes y una cifra.
    const fueraDeLaBarra = '[role="list"],[role="listitem"],[role="complementary"],aside,[role="dialog"]';
    for (const el of document.querySelectorAll('button.JgybGf,[role="button"].JgybGf,[data-participant-count],.uGOf1d,.rua5Nb')) {
      const cifra = (el.getAttribute('data-participant-count') || el.innerText || '').trim();
      if (!el.closest(fueraDeLaBarra) && el.getClientRects().length && /^[1-9]\d*$/.test(cifra)) return Number(cifra);
    }
    for (const el of document.querySelectorAll('button,[role="button"]')) {
      const etiqueta = [el.getAttribute('aria-label'), el.getAttribute('data-tooltip'), el.title].join(' ');
      if (el.closest(fueraDeLaBarra) || !el.getClientRects().length || !/mostrar a todos|ver a todos|show everyone|personas|people|participantes|participants/i.test(etiqueta)) continue;
      const n = el.innerText?.trim().match(/^([1-9]\d*)$/) ||
        etiqueta.match(/\b([1-9]\d*)\s+(?:participantes|participants|personas|people)\b/i);
      if (n) return Number(n[1]);
    }
    return null;
  });
}

module.exports = { NOMBRE, pedirEntrada, botonSalir, avisoAcceso, esperarAdmision, activarMicrofono, apagarCamara, numeroParticipantes };
