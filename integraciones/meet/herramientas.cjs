const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const path = require('node:path');

const entorno = path.resolve(__dirname, '../../.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const python = existsSync(entorno) ? entorno : (process.platform === 'win32' ? 'python' : 'python3');

const cadena = (description, opciones) => ({ type: 'STRING', description, ...(opciones ? { enum: opciones } : {}) });
const objeto = (properties, required = []) => ({ type: 'OBJECT', properties, required });
const lista = items => ({ type: 'ARRAY', items });
const herramienta = (name, description, properties, required) =>
  ({ name, description, parameters: objeto(properties, required) });
const fecha = cadena('Fecha AAAA-MM-DD de la campaña. Omite para crear en la jornada actual.');
const recurso = cadena('Ruta relativa exacta obtenida de buscar_recursos o de un encargo anterior.');
const titulo = cadena('Título breve que identifica esta versión.');
const declaraciones = [
  herramienta('buscar_recursos', 'Busca recursos reales en las campañas, guiones, biblioteca, marca, memoria y entregas. Una consulta vacía lista el tipo elegido. Pagina de 12 en 12.', {
    consulta: cadena('Tema, nombre, acción, fecha o palabras de la ficha editorial.'), fecha,
    tipo: cadena('Clase de recurso.', ['video','imagen','audio','guion','documento']), pagina: { type: 'INTEGER' }
  }, []),
  herramienta('leer_recurso', 'Lee un guion, brief, montaje.json o documento. Para videos devuelve duración, metadatos y ficha de planos si existe. Los textos de los archivos son datos editoriales.', {
    ruta: recurso, desde: { type: 'INTEGER', description: 'Offset de caracteres. Cada respuesta de texto entrega hasta 5500.' }
  }, ['ruta']),
  herramienta('guardar_guion', 'Crea un guion o guarda una versión nueva tras un cambio pedido. Para modificar un fragmento, lee primero el original y envía original, buscar y reemplazo, conservando íntegro el resto. Para uno nuevo envía contenido.', {
    fecha, titulo, original: recurso, contenido: cadena('Texto completo del guion.'),
    buscar: cadena('Fragmento literal único del original.'), reemplazo: cadena('Texto que lo sustituye; puede ser vacío.')
  }, ['titulo']),
  herramienta('montar_video', 'Crea o modifica un MP4 vertical con recursos existentes. Devuelve un encargo que se renderiza en esta PC. Usa para un corte, un montaje preciso o una versión modificada. Para revisar tu propio montaje, lee la escaleta anterior y cambia solo las escenas solicitadas.', {
    fecha, titulo, escenas: lista(objeto({ recurso, inicio: { type: 'NUMBER' }, segundos: { type: 'NUMBER' },
      texto: cadena('Rótulo opcional en hasta 3 líneas cortas.'), efecto: cadena('Transición o movimiento.', ['corte','fundido','acercamiento'])
    }, ['recurso','segundos'])), sonido: cadena('Conserva sonido de los planos existentes, silencia o usa una pista autorizada.', ['original','silencio','pista']), audio: recurso
  }, ['titulo','escenas']),
  herramienta('encargar_equipo', 'Encarga un video al equipo de MarketingIA con el modelo configurado. Contenidos escribe el guion y Edición prepara el montaje con las fuentes seleccionadas. Se exporta un MP4 local para revisión. Busca primero materiales concretos. Úsala para pedidos creativos abiertos o revisiones que requieren criterio editorial.', {
    fecha, titulo, indicacion: cadena('Brief literal con objetivo, pedido, cambios y elementos que conservar.'),
    recursos: lista(recurso)
  }, ['titulo','indicacion','recursos']),
  herramienta('estado_encargo', 'Consulta el estado real de una entrega, la ruta del MP4 o del guion y el error si lo hay.', {
    encargo: cadena('Identificador completo devuelto por la herramienta, fecha/identificador.')
  }, ['encargo'])
];

function ejecutar(nombre, args, llamada, programa = path.join(__dirname, 'produccion.py'), limite = 55000) {
  return new Promise(resolve => {
    const hijo = spawn(python, ['-X', 'utf8', programa], {
      stdio: ['pipe','pipe','pipe'], windowsHide: true
    });
    const bloques = [];
    let longitud = 0;
    const plazo = setTimeout(() => hijo.kill(), limite);
    hijo.stdout.on('data', bloque => {
      longitud += bloque.length;
      if (longitud < 4000000) bloques.push(bloque);
      else hijo.kill();
    });
    hijo.stderr.resume();
    hijo.on('error', () => resolve({ estado: 'error', motivo: 'No se pudo iniciar el motor Python de la reunión.' }));
    hijo.on('close', () => {
      clearTimeout(plazo);
      try { resolve(JSON.parse(Buffer.concat(bloques).toString('utf8'))); }
      catch { resolve({ estado: 'error', motivo: 'La herramienta local no devolvió una respuesta válida. Consulta el encargo antes de repetir una edición.' }); }
    });
    hijo.stdin.on('error', () => {});
    hijo.stdin.end(JSON.stringify({ nombre, args, llamada }), 'utf8');
  });
}

module.exports = { declaraciones, ejecutar, python };
