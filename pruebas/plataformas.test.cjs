const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const {rpc, llamar, tools} = require('../marketingia.cjs');
const raiz = path.resolve(__dirname, '..');
const inicio = {jsonrpc:'2.0', id:1, method:'initialize', params:{protocolVersion:'2025-06-18'}};
const peticion = (method, params) => rpc(JSON.stringify({jsonrpc:'2.0', id:7, method, params}));

test('MCP negocia versiones, ignora notificaciones y no ofrece acciones remotas', async () => {
  assert.equal((await rpc(JSON.stringify(inicio))).result.protocolVersion, '2025-06-18');
  assert.equal(await rpc('{"jsonrpc":"2.0","method":"notifications/initialized"}'), undefined);
  const respuesta = await peticion('tools/list');
  assert.equal(respuesta.result.tools.length, 14);
  assert.ok(tools.every(t => t.inputSchema.type === 'object' && !t.inputSchema.additionalProperties));
  assert.ok(!tools.some(t => /publicar|shell|configurar/.test(t.name)));
  assert.equal((await peticion('tools/call',{name:'shell'})).error.code, -32602);
  assert.equal((await rpc('x')).error.code, -32700);
  assert.equal((await peticion('tools/call',{name:'buscar_recursos',arguments:{cuenta:'otra'}})).result.isError,true);
  await assert.rejects(llamar('montar_video', {titulo:'x', escenas:[{segundos:true, recurso:'x'}]}));
});

test('MCP por stdin y comandos desde otra carpeta leen los mismos perfiles', () => {
  const cli = path.join(raiz, 'marketingia.cjs');
  const opciones = {cwd:__dirname, encoding:'utf8', timeout:30000};
  const llamada = {jsonrpc:'2.0', id:2, method:'tools/call',params:{name:'perfiles',arguments:{}}};
  const mcp = spawnSync(process.execPath, [cli,'mcp'], {...opciones, input:[inicio,llamada].map(m => JSON.stringify(m)+'\n').join('')});
  assert.equal(mcp.status, 0, mcp.stderr);
  const respuestas = mcp.stdout.trim().split('\n').map(s => JSON.parse(s));
  assert.equal(respuestas.length, 2);
  const perfiles = JSON.parse(respuestas.find(r => r.id===2).result.content[0].text);
  assert.equal(Object.keys(perfiles).length, 13);
  const directo = spawnSync(process.execPath, [cli,'ejecutar','perfiles','{}'], opciones);
  assert.equal(directo.status, 0, directo.stderr);
  assert.deepEqual(perfiles, JSON.parse(directo.stdout));
});

test('misma configuración de dirección, perfiles y permisos de lectura', async () => {
  const cfg = await llamar('direccion', {});
  assert.ok(cfg.guia.includes('OPERACION.md'));
  assert.ok((await llamar('perfiles',{rol:'editor_video'})).instrucciones);
  const {result} = await peticion('tools/call',{name:'leer_recurso',arguments:{ruta:'.local/modelos.json'}});
  assert.equal(result.isError, true);
});
