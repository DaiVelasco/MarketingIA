"""Selección local de modelos y herramientas del director de MarketingIA."""
import argparse
import base64
import json
from pathlib import Path
import subprocess
import sys
import tempfile

import biblioteca
import campana
from herramientas import modelos

RAIZ = Path(__file__).resolve().parent
sys.path.insert(0, str(RAIZ / "integraciones/meet"))
from recursos import BibliotecaMeet
from produccion import texto
from especialistas import objeto, CADENA


def diagnostico():
    return {"perfiles": len(modelos.perfiles()), "motores": modelos.diagnostico(),
            "voz_meet": "Gemini Live, configuración independiente"}


def ver_planos(recursos, ruta):
    archivo = recursos.resolver(ruta)
    tipo = recursos.tipo(archivo)
    with tempfile.TemporaryDirectory() as tmp:
        tiempos = []
        if tipo == "video":
            info = biblioteca.inspeccionar(recursos.raiz, archivo)
            foto, tiempos = biblioteca.fotogramas(recursos.raiz, archivo, info["duracion"], Path(tmp))
        elif tipo == "imagen":
            foto = Path(tmp) / "muestra.jpg"
            subprocess.run([biblioteca.binario(recursos.raiz, "ffmpeg"), "-nostdin", "-v", "error",
                            "-i", str(archivo), "-vf", "scale=960:960:force_original_aspect_ratio=decrease",
                            "-frames:v", "1", str(foto)], capture_output=True, check=True, timeout=60)
        else:
            raise ValueError("Selecciona un video o una foto del catálogo.")
        return {"ruta": ruta, "segundos": [round(t, 3) for t in tiempos],
                "jpeg": base64.b64encode(foto.read_bytes()).decode("ascii")}


def validar_entrega(recursos, fecha, tipo, revision, contenido=None):
    if tipo not in ("voz-reel", "montaje-reel", "carrusel") or type(revision) is not int or not 1 <= revision <= 999:
        raise ValueError("Indica el tipo de entrega y una revisión entre 1 y 999.")
    carpeta = recursos.campanas / recursos.fecha(fecha)
    destino = carpeta / "guion" / f"{tipo}-{revision:02}.json"
    if not recursos.seguro(destino) or not destino.parent.is_dir():
        raise ValueError("Primero abre una jornada válida.")
    with tempfile.TemporaryDirectory() as tmp:
        archivo = destino
        if contenido is not None:
            archivo = Path(tmp) / destino.name
            archivo.write_bytes(texto(contenido, 500000).encode("utf-8"))
        if not archivo.is_file():
            raise ValueError("No existe esa revisión. Adjunta contenido para crearla.")
        datos = campana.cargar(archivo)
        if tipo == "voz-reel":
            resultado = campana.guion_rodaje.validar_turno(carpeta, datos)
        elif tipo == "montaje-reel":
            resultado = campana.orden_montaje(carpeta, revision, borrador=archivo)
        else:
            if campana.account_name(datos.get("cuenta", "")) != recursos.cuenta:
                raise ValueError("El carrusel pertenece a otra cuenta.")
            resultado = campana.orden_carrusel(carpeta, revision, borrador=archivo)
            resultado.pop("orden")
        if contenido is not None:
            try:
                with destino.open("xb") as salida:
                    salida.write(archivo.read_bytes())
            except FileExistsError:
                if destino.read_bytes() != archivo.read_bytes():
                    raise ValueError("Ya existe esa revisión. Elige otro número para el cambio.") from None
        return {"estado": "validado", "archivo": destino.relative_to(recursos.raiz).as_posix(), **resultado}


def atender(nombre, args):
    if nombre == "diagnostico":
        return diagnostico()
    if nombre == "perfiles":
        if args.get("rol"):
            return modelos.perfil(args["rol"])
        return {k: v["descripcion"] for k, v in modelos.perfiles().items()}
    cfg = campana.cfg()
    recursos = BibliotecaMeet(RAIZ, cfg["cuenta"])
    if nombre == "direccion":
        return {"cuenta": recursos.cuenta, "modo": cfg["modo"], "zona": cfg["zona"],
                "formatos": cfg["formatos"], "presupuesto_creativo": cfg["presupuesto_creativo"],
                "moneda": cfg["moneda"], "acciones_habilitadas": cfg["acciones_habilitadas"],
                "guia": (RAIZ / "AGENTS.md").read_text("utf-8-sig")}
    if nombre == "iniciar_jornada":
        dia = recursos.fecha(args.get("fecha"))
        carpeta = recursos.campanas / dia
        destinos = ["brief.md", "guion", "carrusel/arte", "revision",
                    *(campana.VIDEO + "/" + p for p in ("01 - Videos crudos", "02 - Referencias", "03 - Videos terminados"))]
        if not all(recursos.seguro(carpeta / p) for p in destinos):
            raise ValueError("Carpeta de jornada inválida.")
        campana.start(RAIZ, recursos.cuenta, dia)
        return {"carpeta": carpeta.relative_to(recursos.raiz).as_posix(), "fecha": dia,
                "brief": recursos.leer((carpeta / "brief.md").relative_to(recursos.raiz).as_posix())}
    if nombre == "ver_planos":
        return ver_planos(recursos, args["ruta"])
    if nombre == "historial_guiones":
        carpeta = recursos.campanas / recursos.fecha(args.get("fecha"))
        if not recursos.seguro(carpeta) or not carpeta.is_dir():
            raise ValueError("Primero abre una jornada válida.")
        return {"historial": campana.guion_rodaje.historial(carpeta)}
    if nombre == "validar_entrega":
        return validar_entrega(recursos, **args)
    if nombre == "consultar_especialista":
        rol = args["rol"]
        perfil = modelos.perfil(rol)
        pedido = texto(args["pedido"], 30000)
        rutas = args.get("recursos", [])
        if not isinstance(rutas, list) or len(rutas) > 12:
            raise ValueError("Selecciona hasta 12 fuentes.")
        fuentes = [recursos.leer(r) for r in rutas]
        prompt = (f"Eres {rol} en MarketingIA. Criterios del especialista.\n{perfil['instrucciones']}\n"
                  "Prepara un dictamen para Dirección. Este encargo es consultivo. Indica qué falta verificar. "
                  "No afirmes haber ejecutado acciones, visto clips o publicado. Responde en español.\n"
                  + json.dumps({"cuenta": recursos.cuenta, "pedido": pedido, "fuentes": fuentes}, ensure_ascii=False))
        contrato = objeto({"entrega": CADENA, "pendientes": {"type": "array", "items": CADENA}})
        return {"rol": rol, **modelos.generar(prompt, contrato)}
    raise ValueError("Herramienta desconocida.")


def probar(vision):
    """Prueba voluntaria con material sintético, sin enviar campañas."""
    with tempfile.TemporaryDirectory() as tmp:
        imagenes = []
        if vision:
            imagen = Path(tmp) / "muestra.jpg"
            subprocess.run([biblioteca.binario(RAIZ, "ffmpeg"), "-v", "error", "-nostdin", "-f", "lavfi",
                            "-i", "color=blue:s=320x240", "-frames:v", "1", str(imagen)],
                           capture_output=True, timeout=30, check=True)
            imagenes.append(imagen)
            consulta = "Indica el color de la imagen en español y en minúsculas."
            esperado = "azul"
        else:
            consulta = "Ordena estas letras para formar la palabra que nombra una estrella diurna. Letras l, o, s. Usa minúsculas."
            esperado = "sol"
        respuesta = modelos.generar(consulta, objeto({"respuesta": CADENA}), imagenes)
        if respuesta["respuesta"].strip().lower() != esperado:
            raise ValueError("El modelo respondió, pero falló el ejercicio. Revisa sus capacidades.")
        return {"estado": "correcto", "canal": "vision" if vision else "general",
                "proveedor": modelos.seleccion(vision)["proveedor"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    comandos = parser.add_subparsers(dest="accion", required=True)
    comandos.add_parser("diagnostico", help="Comprobar la configuración sin consumir cuota")
    config = comandos.add_parser("configurar", help="Elegir el motor de encargos automáticos")
    config.add_argument("proveedor", choices=[*modelos.PROVEEDORES, "heredar"])
    config.add_argument("--modelo")
    config.add_argument("--url", help="Base compatible con Chat Completions, por ejemplo http://localhost:1234/v1")
    config.add_argument("--vision", action="store_true", help="Usar solo cuando se envían imágenes")
    comandos.add_parser("probar", help="Realizar una consulta sintética al modelo, puede usar cuota").add_argument(
        "--vision", action="store_true")
    args = parser.parse_args()
    if args.accion == "configurar":
        config = {k: v for k, v in vars(args).items() if k in ("proveedor", "modelo", "url") and v}
        if args.proveedor == "heredar":
            if not args.vision or args.modelo or args.url:
                parser.error("Usa configurar heredar --vision para volver al motor general.")
            config = None
        modelos.configurar(config, args.vision)
    return probar(args.vision) if args.accion == "probar" else diagnostico()


if __name__ == "__main__":
    try:
        if len(sys.argv) == 1 and not sys.stdin.isatty():
            solicitud = json.load(sys.stdin)
            respuesta = atender(solicitud["nombre"], solicitud["args"])
        else:
            respuesta = main()
        print(json.dumps(respuesta, ensure_ascii=False, indent=2))
    except Exception as exc:
        print(json.dumps({"estado": "error", "motivo": str(exc)[:450]}, ensure_ascii=True))
        sys.exit(1)
