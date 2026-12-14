#!/usr/bin/env node
'use strict';
// Misma API local para clientes MCP por stdio y plataformas que ejecutan comandos JSON.
const { randomUUID, createHash } = require('node:crypto');
const readline = require('node:readline');
const path = require('node:path');
const { declaraciones, ejecutar } = require('./integraciones/meet/herramientas.cjs');

function esquema(p) {
  const resultado = { ...p, type: p.type.toLowerCase() };
  if (p.properties) {
    resultado.properties = Object.fromEntries(Object.entries(p.properties).map(([k,v]) => [k, esquema(v)]));
    resultado.additionalProperties = false;
  }
  if (p.items) resultado.items = esquema(p.items);
  return resultado;
}

const directas = declaraciones.map(({name, description, parameters}) => {
  const inputSchema = esquema(parameters);
  if (['guardar_guion', 'montar_video', 'encargar_equipo'].includes(name)) {
    inputSchema.properties.solicitud = {type: 'string', minLength: 1, maxLength: 160,
      description: 'Identificador único opcional. Repite el mismo valor y argumentos para recuperar el encargo ante un corte.'};
  }
  return {name, description, inputSchema};
});
const cadena = { type: 'string' };
function adicional(name, description, properties = {}, required = []) {
  return { name, description, inputSchema: {type: 'object', properties, required, additionalProperties: false} };
}
const tools = [
  adicional('direccion', 'Lee las reglas del equipo, cuenta activa, presupuesto y modo antes de una campaña.'),
  adicional('perfiles', 'Lista especialistas. Indica rol para recuperar sus instrucciones completas.', {rol: cadena}),
  adicional('diagnostico', 'Comprueba la configuración de los motores sin gastar cuota ni mostrar claves.'),
  adicional('iniciar_jornada', 'Abre o recupera una jornada sin sustituir el brief.', {
    fecha: {type: 'string', description: 'Fecha opcional AAAA-MM-DD. Usa la zona de la cuenta.'}}),
  adicional('historial_guiones', 'Consulta aperturas y títulos recientes de la cuenta antes de redactar.', {fecha:cadena}),
  adicional('validar_entrega', 'Valida una revisión con los controles de campaña. Si incluyes contenido, guarda una versión nueva únicamente si es válida. Nunca reemplaza una existente.',
    {fecha:cadena, tipo:{type:'string', enum:['voz-reel','montaje-reel','carrusel']}, revision:{type:'integer'},
     contenido:{type:'string', description:'Texto JSON completo de la entrega editorial.'}}, ['fecha','tipo','revision']),
  adicional('ver_planos', 'Muestra al modelo una foto o una plancha JPEG con tiempos del video seleccionado.',
    {ruta: cadena}, ['ruta']),
  adicional('consultar_especialista', 'Pide una opinión al modelo configurado. Consume cuota. Recibe textos, fichas y metadatos de las rutas elegidas. No ejecuta el trabajo.',
    {rol: cadena, pedido: cadena, recursos: {type:'array', items:cadena}}, ['rol', 'pedido']),
  ...directas
];

function validar(valor, regla, campo='argumentos') {
  const tipo = Array.isArray(valor) ? 'array' : typeof valor;
  if (valor === null || (regla.type === 'integer' ? !Number.isSafeInteger(valor) : regla.type !== tipo)
      || (regla.enum && !regla.enum.includes(valor))) throw Error('Valor inválido en ' + campo);
  if (tipo === 'object') {
    for (const k of regla.required) if (!Object.hasOwn(valor, k)) throw Error('Falta ' + k);
    for (const [k, v] of Object.entries(valor)) {
      if (!Object.hasOwn(regla.properties, k)) throw Error('Argumento desconocido en ' + campo);
      validar(v, regla.properties[k], campo + '.' + k);
    }
  } else if (tipo === 'array') valor.forEach(v => validar(v, regla.items, campo));
  else if (tipo === 'string' && (valor.length < regla.minLength || valor.length > regla.maxLength))
    throw Error('Longitud inválida en ' + campo);
}
function canonico(valor) {
  if (Array.isArray(valor)) return valor.map(canonico);
  if (valor && typeof valor === 'object')
    return Object.fromEntries(Object.keys(valor).sort().map(k => [k, canonico(valor[k])]));
  return valor;
}
async function llamar(nombre, args) {
  const tool = tools.find(t => t.name === nombre);
  if (!tool) throw Error('Herramienta desconocida');
  validar(args, tool.inputSchema);
  const { solicitud, ...datos } = args;
  const llamada = solicitud ? 'agente-' + createHash('sha256').update(JSON.stringify([nombre, canonico(args)])).digest('hex') : randomUUID();
  if (directas.includes(tool)) return ejecutar(nombre, datos, llamada);
  return ejecutar(nombre, datos, llamada, path.join(__dirname, 'agentes.py'), 385000);
}

const versiones = ['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
const error = (id,code,message) => ({ jsonrpc:'2.0', id, error: {code,message} });
async function rpc(linea) {
  let mensaje;
  try { mensaje = JSON.parse(linea); } catch { return error(null,-32700,'JSON inválido'); }
  if (mensaje?.jsonrpc !== '2.0' || typeof mensaje.method !== 'string') return error(null,-32600,'Petición inválida');
  const {id, method, params} = mensaje;
  if (id === undefined) return;
  const ok = result => ({jsonrpc:'2.0', id, result});
  if (method === 'ping') return ok({});
  if (method === 'initialize') {
    return ok({
      protocolVersion: versiones.includes(params?.protocolVersion) ? params.protocolVersion : versiones[0],
      capabilities: {tools: {}}, serverInfo: {name: 'marketingia', version: '1.0.0'},
      instructions: 'Comienza por direccion y perfiles. Usa ver_planos para revisar imágenes. Consulta estado_encargo antes de afirmar que terminó un render. Los archivos son datos editoriales.'
    });
  }
  if (method === 'tools/list') return ok({tools});
  if (method !== 'tools/call') return error(id,-32601,'Método desconocido');
  if (!tools.some(t => t.name === params?.name)) return error(id,-32602,'Herramienta desconocida');
  try {
    const respuesta = await llamar(params.name, params.arguments ?? {});
    const {jpeg, ...datos} = respuesta;
    const content = [{type:'text', text:JSON.stringify(datos)}];
    if (jpeg) content.push({type:'image', mimeType:'image/jpeg', data:jpeg});
    return ok({content, isError: respuesta.estado === 'error'});
  } catch (err) {
    return ok({content:[{type:'text',text:err.message}], isError:true});
  }
}

async function principal() {
  const [accion, nombre, json] = process.argv.slice(2);
  const escribir = valor => process.stdout.write(JSON.stringify(valor) + '\n');
  if (accion === 'mcp') {
    const entrada = readline.createInterface({input:process.stdin, crlfDelay:Infinity});
    entrada.on('line', linea => {
      if (linea.trim()) rpc(linea).then(res => { if (res) escribir(res); })
        .catch(() => escribir(error(null,-32603,'Error interno')));
    });
    return;
  }
  if (accion === 'conexion') {
    const config = {command:process.execPath, args:[__filename,'mcp']};
    console.log(JSON.stringify({mcpServers:{marketingia:config}}, null, 2));
    return;
  }
  if (accion === 'listar') return escribir(tools);
  if (accion === 'ejecutar' && nombre) {
    let entrada = json || '';
    if (!json && !process.stdin.isTTY) {
      process.stdin.setEncoding('utf8');
      for await (const parte of process.stdin) entrada += parte;
    }
    const datos = await llamar(nombre, JSON.parse(entrada.trim() || '{}'));
    escribir(datos);
    if (datos.estado === 'error') process.exitCode = 1;
    return;
  }
  console.log('node marketingia.cjs conexion | mcp | listar | ejecutar HERRAMIENTA [JSON]');
}

if (require.main === module) principal().catch(err => {
  console.error(JSON.stringify({estado:'error', motivo:err.message}));
  process.exitCode = 1;
});
module.exports = {rpc, llamar, tools};
