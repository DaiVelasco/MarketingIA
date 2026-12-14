"""Herramientas locales de Meet. Los argumentos llegan como JSON, nunca como comandos."""
import argparse
import hashlib
import json
import math
import os
import re
import subprocess
import sys
import tempfile
import time
import traceback
import uuid
import wave
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ))
import biblioteca
import campana
import montaje
from recursos import BibliotecaMeet


def texto(v, maximo=4000):
    if not isinstance(v, str) or not v.strip() or len(v) > maximo:
        raise ValueError(f"Se requiere texto de 1 a {maximo} caracteres.")
    return v


def numero(v, minimo, maximo):
    if type(v) not in (int, float) or not math.isfinite(v) or not minimo <= v <= maximo:
        raise ValueError(f"Usa un número entre {minimo} y {maximo}.")
    return v


def escribir(ruta, datos):
    tmp = ruta.with_name("." + uuid.uuid4().hex + ".tmp")
    try:
        tmp.write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")
        # En Windows un lector de estado.json puede bloquear el reemplazo unos milisegundos.
        for espera in (0.02, 0.05, 0.1, 0.2, 0.4, None):
            try:
                os.replace(tmp, ruta)
                break
            except PermissionError:
                if os.name != "nt" or espera is None:
                    raise
                time.sleep(espera)
    finally:
        tmp.unlink(missing_ok=True)


class Taller:
    def __init__(self, recursos):
        self.recursos = recursos
        self.raiz = recursos.raiz

    def rel(self, ruta):
        return ruta.relative_to(self.raiz).as_posix()

    def carpeta(self, referencia):
        if not isinstance(referencia, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}/[a-f0-9]{16}", referencia):
            raise ValueError("Indica el identificador de encargo que devolvió la reunión.")
        fecha, clave = referencia.split("/")
        base = self.recursos.campanas / self.recursos.fecha(fecha) / "revision/reuniones" / clave
        if not self.recursos.seguro(base):
            raise ValueError("El destino del encargo no pertenece a esta campaña.")
        return base

    def estado(self, encargo):
        f = self.carpeta(encargo) / "estado.json"
        if not self.recursos.seguro(f) or not f.is_file():
            raise ValueError("No hay un estado disponible para ese encargo.")
        return json.loads(f.read_text("utf-8"))

    def especificacion(self, args):
        escenas = args.get("escenas")
        if not isinstance(escenas, list) or not 1 <= len(escenas) <= 60:
            raise ValueError("Indica entre una y sesenta escenas concretas.")
        plan = []
        for escena in escenas:
            p = self.recursos.resolver(escena["recurso"])
            tipo = self.recursos.tipo(p)
            if tipo not in ("video", "imagen"):
                raise ValueError("Cada plano debe referirse a un video o imagen del catálogo.")
            inicio = numero(escena.get("inicio", 0), 0, 86400)
            duracion = numero(escena["segundos"], 0.2, 90)
            efecto = escena.get("efecto", "corte")
            if efecto not in {"corte", "fundido"} and not (efecto == "acercamiento" and tipo == "imagen"):
                raise ValueError("Usa corte o fundido, o acercamiento en una imagen.")
            rotulo = escena.get("texto", "")
            if not isinstance(rotulo, str) or len(rotulo) > 110 or any(c in rotulo for c in "{}\\"):
                raise ValueError("El rótulo debe ser breve y de texto simple.")
            if tipo == "imagen" and inicio:
                raise ValueError("El inicio de una imagen es cero.")
            plan.append({"recurso": self.rel(p), "inicio": inicio, "segundos": duracion, "texto": rotulo, "efecto": efecto})
        if sum(s["segundos"] for s in plan) > 600:
            raise ValueError("El montaje de una pieza admite hasta diez minutos.")
        sonido = args.get("sonido", "original")
        if sonido not in ("original", "silencio", "pista"):
            raise ValueError("Indica sonido original, silencio o pista.")
        pista = None
        if sonido == "pista":
            p = self.recursos.resolver(args.get("audio"))
            if self.recursos.tipo(p) != "audio":
                raise ValueError("Elige una pista de audio del catálogo.")
            pista = self.rel(p)
        return {"escenas": plan, "sonido": sonido, "audio": pista}

    def guardar_guion(self, base, args):
        original = args.get("original")
        ext = ".md"
        anterior = None
        if original:
            p = self.recursos.resolver(original)
            if self.recursos.tipo(p) != "guion":
                raise ValueError("Selecciona un guion de la campaña como original.")
            if p.stat().st_size > 2_000_000:
                raise ValueError("El guion supera el tamaño admitido para edición en la llamada.")
            anterior = p.read_text("utf-8-sig")
            ext = p.suffix.lower()
        if "buscar" in args:
            patron = texto(args["buscar"], 10000)
            if anterior is None or anterior.count(patron) != 1 or not isinstance(args.get("reemplazo"), str):
                raise ValueError("El fragmento debe aparecer una vez en el guion original. Léelo y precisalo.")
            contenido = anterior.replace(patron, args["reemplazo"], 1)
        else:
            contenido = texto(args.get("contenido"), 100000)
        if ext == ".json":
            json.loads(contenido)
        destino = base.parents[2] / "guion/reuniones" / base.name / ("guion" + ext)
        if not self.recursos.seguro(destino):
            raise ValueError("Destino de guion inválido.")
        destino.parent.mkdir(parents=True, exist_ok=True)
        with destino.open("x", encoding="utf-8") as f:
            f.write(contenido)
        return {"archivo": self.rel(destino), "original": original, "tipo": "guion versionado"}

    def iniciar(self, herramienta, args, llamada):
        fecha = args.get("fecha")
        if not fecha and args.get("original"):
            original = self.recursos.resolver(args["original"])
            if original.is_relative_to(self.recursos.campanas):
                fecha = original.relative_to(self.recursos.campanas).parts[0]
        fecha = self.recursos.fecha(fecha)
        clave = hashlib.sha256(texto(llamada, 500).encode()).hexdigest()[:16]
        encargo = f"{fecha}/{clave}"
        base = self.carpeta(encargo)
        if base.exists():
            return self.estado(encargo)
        titulo = texto(args.get("titulo"), 180)
        pedido = {"herramienta": herramienta, "titulo": titulo, "encargo": encargo}
        if herramienta == "montar_video":
            pedido["montaje"] = self.especificacion(args)
        if herramienta == "encargar_equipo":
            pedido["indicacion"] = texto(args.get("indicacion"))
            seleccion = args.get("recursos")
            if not isinstance(seleccion, list) or not 1 <= len(seleccion) <= 24:
                raise ValueError("Elige entre 1 y 24 recursos de la cuenta para el equipo.")
            pedido["recursos"] = [self.rel(self.recursos.resolver(r)) for r in seleccion]
        if not base.parents[2].exists():
            campana.start(self.raiz, self.recursos.cuenta, fecha)
        base.parent.mkdir(parents=True, exist_ok=True)
        try:
            base.mkdir()
        except FileExistsError:
            return self.estado(encargo)
        estado = {"encargo": encargo, "titulo": titulo, "estado": "preparando"}
        escribir(base / "estado.json", estado)
        try:
            escribir(base / "pedido.json", pedido)
            if herramienta == "guardar_guion":
                estado.update(self.guardar_guion(base, args), estado="listo")
                escribir(base / "estado.json", estado)
                return estado
            estado["estado"] = "en_proceso"
            escribir(base / "estado.json", estado)
            subprocess.Popen([sys.executable, "-X", "utf8", str(Path(__file__).resolve()), "--trabajo", encargo,
                              "--raiz", str(self.raiz), "--cuenta", self.recursos.cuenta],
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), close_fds=True)
            return estado
        except Exception as e:
            estado.update(estado="error", motivo=str(e)[:500])
            escribir(base / "estado.json", estado)
            return estado

    def render(self, base, especificacion):
        with tempfile.TemporaryDirectory(dir=base) as tmp:
            temporal = Path(tmp)
            escenas, pistas = [], []
            for escena in especificacion["escenas"]:
                recurso = self.recursos.resolver(escena["recurso"])
                fila = {k: escena[k] for k in ("inicio", "segundos", "texto", "efecto")}
                fila["archivo"] = os.path.relpath(recurso, temporal)
                escenas.append(fila)
                info = {}
                if self.recursos.tipo(recurso) == "video":
                    info = biblioteca.inspeccionar(self.raiz, recurso)
                    if escena["inicio"] + escena["segundos"] > info["duracion"] + 0.04:
                        raise ValueError(f"El corte excede la duración de {recurso.name} ({info['duracion']:.2f} s).")
                pistas.append(recurso if info.get("audio") else None)
            plan = {"escenas": escenas}
            ejecutable = biblioteca.binario(self.raiz, "ffmpeg")
            if especificacion["sonido"] == "pista":
                plan["audio"] = os.path.relpath(self.recursos.resolver(especificacion["audio"]), temporal)
            elif especificacion["sonido"] == "original" and any(pistas):
                # Ensamblar PCM con la misma rejilla de fotogramas que el renderer, también para planos sin audio.
                with wave.open(str(temporal / "original.wav"), "wb") as wav:
                    wav.setparams((2, 2, 48000, 0, "NONE", "not compressed"))
                    for fila, pista in zip(escenas, pistas):
                        muestras = round(fila["segundos"] * montaje.FPS) * (48000 // montaje.FPS)
                        data = b""
                        if pista:
                            cmd = [ejecutable, "-nostdin", "-v", "error", "-ss", str(fila["inicio"]), "-i", str(pista),
                                   "-t", str(muestras / 48000), "-map", "0:a:0", "-ar", "48000", "-ac", "2", "-f", "s16le", "pipe:1"]
                            data = subprocess.run(cmd, check=True, capture_output=True, timeout=180).stdout
                        wav.writeframes(data[:muestras * 4].ljust(muestras * 4, b"\x00"))
                plan["audio"] = "original.wav"
            archivo = temporal / "escaleta.json"
            escribir(archivo, plan)
            salida = base / "video.mp4"
            resultado = montaje.render(archivo, salida, ejecutable)
        return {"archivo": self.rel(salida), "fotogramas": resultado["fotogramas"], "segundos": resultado["segundos"],
                "tipo": "montaje local para revisión", "escaleta": self.rel(base / "montaje.json")}

    def trabajar(self, encargo):
        base = self.carpeta(encargo)
        estado = self.estado(encargo)
        try:
            pedido = json.loads((base / "pedido.json").read_text("utf-8"))
            if pedido["herramienta"] == "encargar_equipo":
                from especialistas import planificar
                plan = planificar(self, base, pedido)
                estado["guion"] = json.loads((base / "guion-equipo.json").read_text("utf-8"))["archivo"]
            else:
                plan = pedido["montaje"]
            normalizado = self.especificacion(plan)
            escribir(base / "montaje.json", normalizado)
            estado.update(self.render(base, normalizado), estado="listo")
        except Exception as e:
            estado.update(estado="error", motivo=str(e)[:500])
            (base / "diagnostico.log").write_text(traceback.format_exc(), encoding="utf-8")
        escribir(base / "estado.json", estado)


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--trabajo")
    cli.add_argument("--raiz", type=Path, default=RAIZ)
    cli.add_argument("--cuenta", default=campana.cfg()["cuenta"])
    args = cli.parse_args()
    recursos = BibliotecaMeet(args.raiz, args.cuenta)
    taller = Taller(recursos)
    if args.trabajo:
        taller.trabajar(args.trabajo)
        return
    peticion = json.load(sys.stdin)
    nombre, datos = peticion["nombre"], peticion["args"]
    if nombre == "buscar_recursos":
        respuesta = recursos.buscar(**datos)
    elif nombre == "leer_recurso":
        respuesta = recursos.leer(**datos)
    elif nombre == "estado_encargo":
        respuesta = taller.estado(**datos)
    elif nombre in ("montar_video", "guardar_guion", "encargar_equipo"):
        respuesta = taller.iniciar(nombre, datos, peticion["llamada"])
    else:
        raise ValueError("Herramienta desconocida.")
    print(json.dumps(respuesta, ensure_ascii=True))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"estado": "error", "motivo": str(exc)[:450]}, ensure_ascii=True))
        sys.exit(1)
