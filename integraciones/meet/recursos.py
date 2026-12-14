"""Biblioteca editorial de la cuenta activa, compartida con la reunión."""
import json
import os
import re
import stat
import unicodedata
from datetime import date
from pathlib import Path

import campana
import biblioteca

VIDEO = {".mp4", ".mov", ".webm", ".mkv", ".m4v", ".avi", ".mts", ".m2ts", ".mpg", ".mpeg", ".mxf", ".3gp"}
IMAGEN = {".jpg", ".jpeg", ".png", ".webp"}
AUDIO = {".wav", ".mp3", ".m4a", ".flac", ".aac", ".ogg"}
TEXTO = {".md", ".json", ".srt", ".txt", ".vtt"}
OMITIR = {"cache", "__pycache__", "node_modules", "proveedores", "logs", "venv"}


def normal(valor):
    return "".join(c for c in unicodedata.normalize("NFD", valor.casefold()) if not unicodedata.combining(c))


def enlazado(ruta):
    return ruta.is_symlink() or bool(getattr(ruta.lstat(), "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)


class BibliotecaMeet:
    def __init__(self, raiz, cuenta):
        self.raiz = Path(raiz).resolve()
        self.cuenta = campana.account_name(cuenta)
        self.campanas = self.raiz / "campanas" / self.cuenta
        self.carpeta_catalogo = self.raiz / "biblioteca" / self.cuenta
        self.marca = self.raiz / "referencias/marca" / self.cuenta
        self.documentos = {"OPERACION.md", "BIBLIOTECA.md", "herramientas/GUION.md",
                           "herramientas/DISENO.md", "integraciones/sonido/README.md",
                           "integraciones/converzzo/README.md", f"memoria/{self.cuenta}/MEMORIA.md",
                           f"memoria/{self.cuenta}/indicaciones-iniciales.json"}
        if self.cuenta == campana.account_name(campana.cfg()["cuenta"]):
            self.documentos.add("MARCA.md")
        self.fichas = {}
        catalogo = self.carpeta_catalogo / "catalogo.json"
        if catalogo.is_file() and self.seguro(catalogo):
            self.fichas = {x["archivo"].replace("\\", "/"): x for x in json.loads(catalogo.read_text("utf-8-sig"))}

    def seguro(self, ruta):
        if not ruta.is_relative_to(self.raiz) or not ruta.resolve().is_relative_to(self.raiz):
            return False
        p = ruta
        while p != self.raiz:
            if p.exists() and enlazado(p):
                return False
            p = p.parent
        return True

    def fecha(self, valor):
        fecha = valor or campana.local_day(campana.cfg()["zona"]).isoformat()
        if not isinstance(fecha, str) or date.fromisoformat(fecha).isoformat() != fecha:
            raise ValueError("Usa una fecha de campaña AAAA-MM-DD.")
        return fecha

    def tipo(self, ruta):
        ext = ruta.suffix.lower()
        if ext in VIDEO:
            return "video"
        if ext in IMAGEN:
            return "imagen"
        if ext in AUDIO:
            return "audio"
        if ext in TEXTO:
            return "guion" if "guion" in ruta.parts else "documento"
        return None

    def permitido(self, ruta):
        rel = ruta.relative_to(self.raiz)
        if any(s.startswith(".") or s.lower() in OMITIR or ":" in s or s == ".." for s in rel.parts):
            return False
        if rel.as_posix() in self.documentos:
            return True
        if not self.tipo(ruta):
            return False
        if ruta.is_relative_to(self.marca):
            return True
        if ruta.is_relative_to(self.carpeta_catalogo):
            return ruta.name in {"CATALOGO.md", "catalogo.json"}
        if not ruta.is_relative_to(self.campanas):
            return False
        partes = ruta.relative_to(self.campanas).parts
        if len(partes) < 2 or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", partes[0]):
            return False
        if any(x in ruta.name.casefold() for x in ("credencial", "token", "secreto", "cookie", "password", "api-key")):
            return False
        if self.tipo(ruta) in {"video", "imagen", "audio"}:
            return True
        if partes[1].startswith("edicion-"):
            return (ruta.suffix.lower() in {".md", ".srt", ".vtt", ".txt"}
                    or ruta.suffix.lower() == ".json" and ruta.stem.startswith((
                        "plan-", "ingredientes-", "alineacion-", "anclas-", "whisper-", "verificacion-", "ficha-voz")))
        return partes[1] in {"brief.md", "guion", "revision", "carrusel"}

    def resolver(self, valor):
        if not isinstance(valor, str) or not valor or len(valor) > 900 or Path(valor).anchor or any(
                s in {".", ".."} or ":" in s for s in valor.replace("\\", "/").split("/")):
            raise ValueError("Usa la ruta relativa devuelta por buscar_recursos.")
        ruta = self.raiz / valor
        if not self.permitido(ruta) or not self.seguro(ruta) or not ruta.is_file():
            raise ValueError("Ese recurso editorial no está disponible en la cuenta activa.")
        return ruta

    def buscar(self, consulta="", tipo="", fecha="", pagina=1):
        if tipo not in ("", "video", "imagen", "audio", "guion", "documento"):
            raise ValueError("Tipo de recurso desconocido.")
        palabras = normal(consulta).split()[:12]
        if fecha:
            fecha = self.fecha(fecha)
        if type(pagina) is not int or pagina < 1:
            raise ValueError("La página comienza en 1.")
        rutas = [self.raiz / x for x in self.documentos if self.seguro(self.raiz / x)]
        for base in [self.campanas / fecha if fecha else self.campanas, self.carpeta_catalogo, self.marca]:
            if not self.seguro(base):
                continue
            for directorio, dirs, archivos in os.walk(base):
                d = Path(directorio)
                dirs[:] = [n for n in dirs if not n.startswith(".") and n.lower() not in OMITIR and not enlazado(d / n)]
                rutas.extend(d / n for n in archivos)
        encontrados = []
        for ruta in rutas:
            clase = self.tipo(ruta)
            if not clase or (tipo and clase != tipo) or not self.permitido(ruta) or not ruta.is_file() or enlazado(ruta):
                continue
            rel = ruta.relative_to(self.raiz).as_posix()
            if fecha and not ruta.is_relative_to(self.campanas / fecha):
                continue
            ficha = self.fichas.get(rel, {})
            nombre = normal(rel)
            datos = nombre + " " + normal(json.dumps(ficha.get("ficha") or {}, ensure_ascii=False))
            if palabras and clase in {"guion", "documento"} and not all(p in datos for p in palabras):
                with ruta.open("rb") as f:
                    datos += " " + normal(f.read(24000).decode("utf-8-sig", errors="replace"))
            if not all(p in datos for p in palabras):
                continue
            puntos = sum(3 if p in normal(ruta.stem) else 1 for p in palabras if p in nombre)
            puntos += int(archivo_editorial(ruta)) * 2
            fila = {"ruta": rel, "tipo": clase}
            if ficha.get("ficha"):
                fila["tema"] = str(ficha["ficha"].get("tema", ""))[:230]
            encontrados.append((puntos, rel, fila))
        encontrados.sort(key=lambda x: (x[0], x[1]), reverse=True)
        inicio = (pagina - 1) * 12
        return {"cuenta": self.cuenta, "total": len(encontrados), "pagina": pagina,
                "recursos": [x[2] for x in encontrados[inicio:inicio + 12]]}

    def leer(self, ruta, desde=0):
        archivo = self.resolver(ruta)
        tipo = self.tipo(archivo)
        if type(desde) is not int or desde < 0:
            raise ValueError("Desde debe ser un entero positivo o cero.")
        if tipo in {"guion", "documento"}:
            with archivo.open(encoding="utf-8-sig", errors="replace") as f:
                while desde > 0:
                    leido = f.read(min(desde, 8192))
                    if not leido:
                        break
                    desde -= len(leido)
                contenido = f.read(5501)
            return {"ruta": ruta, "contenido": contenido[:5500], "hay_mas": len(contenido) > 5500}
        ficha = self.fichas.get(archivo.relative_to(self.raiz).as_posix(), {})
        datos = {"ruta": ruta, "tipo": tipo, "bytes": archivo.stat().st_size}
        if tipo == "video":
            datos["tecnica"] = ficha.get("tecnica") or biblioteca.inspeccionar(self.raiz, archivo)
        if ficha.get("ficha"):
            datos["ficha"] = ficha["ficha"]
        return datos


def archivo_editorial(ruta):
    return (ruta.name == "brief.md" or ruta.name.startswith("voz-reel-")
            or "03 - Videos terminados" in ruta.parts or "01 - Videos crudos" in ruta.parts)
