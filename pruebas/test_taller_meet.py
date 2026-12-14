"""Pruebas del taller real en una carpeta temporal, con un clip y un guion de prueba."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "integraciones/meet"))
from produccion import Taller, BibliotecaMeet, biblioteca, campana


class TallerMeetTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.cuenta, self.dia = "prueba", "2026-11-27"
        carpeta = campana.start(self.root, self.cuenta, self.dia)
        ffmpeg, ffprobe = (biblioteca.binario(ROOT, n) for n in ("ffmpeg", "ffprobe"))
        parche = patch.dict(os.environ, {"MARKETINGIA_FFMPEG": ffmpeg, "MARKETINGIA_FFPROBE": ffprobe})
        parche.start()
        self.addCleanup(parche.stop)
        self.video = carpeta / campana.VIDEO / "01 - Videos crudos" / "faro.mp4"
        subprocess.run([ffmpeg, "-nostdin", "-v", "error", "-f", "lavfi", "-i", "color=blue:s=180x320:r=30",
                        "-f", "lavfi", "-i", "sine=frequency=580:sample_rate=48000", "-t", "2",
                        "-c:v", "libx264", "-c:a", "aac", str(self.video)], check=True)
        self.guion = carpeta / "guion/voz-reel-01.json"
        self.guion.write_text('{"titulo":"Faro", "texto":"Luz azul"}', encoding="utf-8")
        self.b = BibliotecaMeet(self.root, self.cuenta)
        self.t = Taller(self.b)
        self.fuente = self.t.rel(self.video)

    def esperar(self, recibo):
        inicio = time.monotonic()
        limite = 780 if os.environ.get("MARKETINGIA_PRUEBA_EQUIPO") == "1" else 55
        while recibo["estado"] in ("en_proceso", "preparando") and time.monotonic() - inicio < limite:
            time.sleep(.45)
            recibo = self.t.estado(recibo["encargo"])
        self.assertEqual(recibo["estado"], "listo", recibo)
        return recibo

    def test_buscar_modificar_y_renderizar(self):
        self.assertEqual(self.b.buscar("luz", "guion")["total"], 1)
        for ruta in ["../operacion.toml", ".codex/auth.json", self.fuente.replace("/prueba/", "/otra/")]:
            with self.assertRaises(ValueError):
                self.b.leer(ruta)
        args = {"titulo":"Nuevo cierre", "original":self.t.rel(self.guion), "buscar":"Luz azul", "reemplazo":"Luz roja"}
        recibo = self.t.iniciar("guardar_guion", args, "misma-peticion")
        self.assertEqual(self.t.iniciar("guardar_guion", args, "misma-peticion"), recibo)
        self.assertEqual(recibo["encargo"].split("/")[0], self.dia)
        self.assertEqual(json.loads((self.root / recibo["archivo"]).read_text("utf-8"))["texto"], "Luz roja")
        self.assertEqual(json.loads(self.guion.read_text("utf-8"))["texto"], "Luz azul")
        pedido = {"fecha":self.dia, "titulo":"Corte", "escenas":[{"recurso":self.fuente, "inicio":0.5,
                  "segundos":1, "texto":"Faro"}], "sonido":"original"}
        final = self.esperar(self.t.iniciar("montar_video", pedido, "corte"))
        info = biblioteca.inspeccionar(self.root, self.root / final["archivo"])
        self.assertEqual((info["ancho"], info["alto"], final["fotogramas"]), (1080, 1920, 30))
        self.assertTrue(info["audio"])
        self.assertTrue(self.b.leer(final["escaleta"])["contenido"])
        pedido["escenas"][0]["segundos"] = 50
        fallo = self.t.iniciar("montar_video", pedido, "fuera-de-limite")
        for _ in range(60):
            fallo = self.t.estado(fallo["encargo"])
            if fallo["estado"] == "error":
                break
            time.sleep(.25)
        self.assertEqual(fallo["estado"], "error")
        self.assertFalse((self.t.carpeta(fallo["encargo"]) / "video.mp4").exists())

    @unittest.skipUnless(os.environ.get("MARKETINGIA_PRUEBA_EQUIPO") == "1", "requiere sesión Codex y conexión")
    def test_equipo_real(self):
        carpeta = self.root / ".codex/agents"
        carpeta.mkdir(parents=True)
        for rol in ["contenidos", "editor_video"]:
            shutil.copy(ROOT / ".codex/agents" / (rol + ".toml"), carpeta)
        args = {"fecha":self.dia, "titulo":"Faro azul",
                "indicacion":"Crea una prueba visual de un segundo con el fondo azul del único clip y un rótulo Faro. Usa silencio.",
                "recursos":[self.fuente,self.t.rel(self.guion)]}
        resultado = self.esperar(self.t.iniciar("encargar_equipo", args, "pedido-azul"))
        self.assertTrue((self.root / resultado["guion"]).is_file())
        self.assertGreater(resultado["fotogramas"], 0)
        self.assertTrue((self.root / resultado["archivo"]).is_file())
        print("Equipo real verificado:", resultado["fotogramas"], "fotogramas con guion y escaleta.")


if __name__ == "__main__":
    unittest.main()
