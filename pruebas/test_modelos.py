"""Sin sesiones de proveedores. Contratos comunes de clasificación, texto e imágenes."""
import base64
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import agentes
from herramientas import modelos
from especialistas import GUION, MONTAJE


class Motores(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz = Path(tmp.name)
        self.foto = self.raiz / "foto.jpg"
        self.foto.write_bytes(b"foto")
        self.esquema = {"type":"object", "properties":{"tema":{"type":"string"}},
                        "required":["tema"], "additionalProperties":False}
        self.datos = {"tema":"luz"}

    def test_perfiles(self):
        self.assertEqual(len(agentes.atender("perfiles", {})), 13)
        self.assertIn("instrucciones", agentes.atender("perfiles", {"rol":"contenidos"}))
        with self.assertRaises(ValueError):
            agentes.atender("perfiles", {"rol":"../../operacion"})

    def test_separar_vision(self):
        modelos.configurar({"proveedor":"antigravity"}, raiz=self.raiz)
        with self.assertRaisesRegex(ValueError, "vision"):
            modelos.generar("x", self.esquema, [self.foto], self.raiz)
        modelos.configurar({"proveedor":"gemini","modelo":"visual"}, True, self.raiz)
        with patch.dict(os.environ, {"MARKETINGIA_GEMINI_KEY":"solo-prueba"}):
            self.assertNotIn("solo-prueba", json.dumps(modelos.diagnostico(self.raiz)))
            self.assertNotIn("solo-prueba", (self.raiz / modelos.ARCHIVO).read_text())
            self.assertEqual(modelos.seleccion(True, self.raiz)["modelo"], "visual")
        modelos.configurar(None, True, self.raiz)
        self.assertEqual(modelos.seleccion(True, self.raiz)["proveedor"], "antigravity")

    def test_jornada_validacion_y_versiones(self):
        from pruebas.test_guion_rodaje import guion_de_prueba
        dia = "2030-02-17"
        with patch.object(agentes, "RAIZ", self.raiz):
            jornada = agentes.atender("iniciar_jornada", {"fecha":dia})
            carpeta = self.raiz / jornada["carpeta"]
            solicitud = {"fecha":dia, "revision":1, "tipo":"voz-reel", "contenido":"{}"}
            with self.assertRaises(ValueError):
                agentes.atender("validar_entrega", solicitud)
            self.assertFalse((carpeta / "guion/voz-reel-01.json").exists())
            guion = guion_de_prueba()
            solicitud["contenido"] = json.dumps(guion)
            entrega = agentes.atender("validar_entrega", solicitud)
            self.assertTrue((self.raiz / entrega["archivo"]).is_file())
            self.assertEqual(agentes.atender("validar_entrega", solicitud), entrega)
            solicitud["contenido"] = json.dumps({**guion, "titulo":"otro"})
            with self.assertRaisesRegex(ValueError, "Ya existe"):
                agentes.atender("validar_entrega", solicitud)
            historial = agentes.atender("historial_guiones", {"fecha":dia})
            self.assertEqual(historial["historial"][0]["titulo"], guion["titulo"])
            for tipo in ("montaje-reel", "carrusel"):
                with self.assertRaises(ValueError):
                    agentes.atender("validar_entrega", {**solicitud, "tipo":tipo})
                self.assertFalse((carpeta / "guion" / f"{tipo}-01.json").exists())
            (carpeta / "guion/foto.jpg").write_bytes(b"prueba")
            plan = {"cuenta":agentes.campana.cfg()["cuenta"], "objetivo":"compras", "cta":"visita",
                    "formato":[1080,1350], "laminas":[{"numero":i,"titulo":"faro","cuerpo":"","imagen":"guion/foto.jpg",
                     "recorte":"centro","tipografia":"a","posicion":"arriba","control":"borde","alt":"faro",
                     "capas":["foto","titulo"]} for i in range(1,5)]}
            orden = agentes.atender("validar_entrega",{**solicitud, "tipo":"carrusel","contenido":json.dumps(plan)})
            self.assertIn("guion/foto.jpg", orden["imagenes"])

    def test_rechaza_configuraciones_inseguras(self):
        for url in ("http://example.org", "https://user:pwd@example.org", "https://example.org/?key=1"):
            with self.assertRaises(ValueError):
                modelos.configurar({"proveedor":"compatible","modelo":"a","url":url}, raiz=self.raiz)
        modelos.configurar({"proveedor":"anfitrion"}, raiz=self.raiz)
        with self.assertRaisesRegex(RuntimeError, "herramientas directas"):
            modelos.generar("x", self.esquema, raiz=self.raiz)

    def test_no_compartir_clave_entre_servicios(self):
        texto = {"proveedor":"compatible","modelo":"a","url":"https://ejemplo.invalid/v1"}
        visual = {**texto, "url":"https://vision.invalid/v1"}
        modelos.configurar(texto, raiz=self.raiz)
        modelos.configurar(visual, True, self.raiz)
        with patch.dict(os.environ, {"MARKETINGIA_API_KEY":"prueba", "MARKETINGIA_VISION_KEY":""}):
            with self.assertRaisesRegex(RuntimeError, "VISION_KEY"):
                modelos.clave(visual, True, self.raiz)

    def test_mismos_contratos(self):
        for datos in ({"tema":7}, {"tema":"ok","campo":"extra"}, None):
            with self.assertRaises(ValueError):
                modelos.validar(datos, self.esquema)
        with self.assertRaises(ValueError):
            modelos.validar({"titulo":"x","relato":"x","escenas":[]}, GUION)
        escena = {"inicio":0,"segundos":1,"efecto":"corte","texto":"","recurso":"a.mp4"}
        plan = {"escenas":[escena],"sonido":"silencio","audio":None}
        modelos.validar(plan, MONTAJE)
        for v in [math.inf, math.nan, True, "45"]:
            with self.assertRaises(ValueError):
                modelos.validar({**plan, "escenas":[{**escena, "inicio":v}]}, MONTAJE)
        with self.assertRaises(ValueError):
            modelos.validar({**plan, "sonido":"musica"}, MONTAJE)

    def test_clientes_por_stdin(self):
        def invocar(cmd, **kwargs):
            entrada = kwargs["input"].decode()
            self.assertIn("encargo", entrada)
            self.assertIn("mod-prueba", cmd)
            if cmd[0] == "codex":
                self.assertIn("--image", cmd)
                Path(cmd[cmd.index("--output-last-message")+1]).write_text(json.dumps(self.datos))
                salida = b""
            elif cmd[0] == "claude":
                contenido = json.loads(entrada)["message"]["content"]
                self.assertEqual(base64.b64decode(contenido[-1]["source"]["data"]), b"foto")
                self.assertEqual(cmd[cmd.index("--tools")+1], "")
                salida = json.dumps({"structured_output":self.datos}).encode()
            else:
                self.assertEqual(json.loads(entrada)["event"], "user")
                evento = {"event":"result", "result":{"status":"SUCCESS","response":json.dumps(self.datos)}}
                salida = b'{"event":"start"}\n' + json.dumps(evento).encode()
            return subprocess.CompletedProcess(cmd, 0, stdout=salida)

        for p in modelos.CLIENTES:
            with self.subTest(p=p), patch.object(modelos, "cliente", return_value=p), patch.object(
                    subprocess, "run", side_effect=invocar):
                modelos.configurar({"proveedor":p,"modelo":"mod-prueba"}, raiz=self.raiz)
                fotos = [] if p == "antigravity" else [self.foto]
                self.assertEqual(modelos.generar("encargo", self.esquema, fotos, self.raiz), self.datos)

    def test_no_cambia_de_proveedor(self):
        modelos.configurar({"proveedor":"gemini","modelo":"vision"}, raiz=self.raiz)
        with patch.dict(os.environ, {"MARKETINGIA_GEMINI_KEY":"prueba"}), patch.object(
                modelos.http.client, "HTTPSConnection") as con, patch.object(modelos, "cli") as cli:
            peticion = con.return_value
            peticion.getresponse.return_value.status = 429
            with self.assertRaisesRegex(RuntimeError, "429"):
                modelos.generar("x", self.esquema, [self.foto], self.raiz)
            cli.assert_not_called()
            self.assertEqual(peticion.request.call_args.args[1], "/v1beta/openai/chat/completions")
            self.assertIn(b"data:image/jpeg", peticion.request.call_args.args[2])

    def test_clasificacion(self):
        import biblioteca
        ficha = {"tema":"azul","resumen":"luz","usos":["prueba"],"tramos":[{"inicio":0,"fin":1,"detalle":"plano"}],
                 "mejor_tramo":"inicio","audio":"silencio","limitaciones":"sin contexto","familia":"luz"}
        with patch.object(biblioteca, "fotogramas", return_value=(self.foto,[0,1])), patch.object(
                biblioteca,"binario",return_value="ffmpeg"), patch("herramientas.audio_biblioteca.analizar_audio",
                return_value={"estado":"ok"}), patch.object(modelos,"generar",return_value=ficha) as generar:
            resultado = biblioteca.agente(self.raiz, Path("video.mp4"), {"duracion":2})
            self.assertEqual(resultado["observacion_audio"], {"estado":"ok"})
            self.assertEqual(generar.call_args.args[2], [self.foto])


if __name__ == "__main__":
    unittest.main()
