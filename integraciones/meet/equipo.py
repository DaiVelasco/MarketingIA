"""Equipos que el representante presenta en Meet y especialidades que cubre cada uno."""

import json
import tomllib
from pathlib import Path

EQUIPOS = {
    "Marketing": ("Valeria", {
        "director": "Valeria", "investigacion": "Vera", "analitica": "Alba", "crecimiento": "Leo",
        "pauta": "Víctor", "comunidad": "Camila", "publicacion": "Paula",
    }),
    "Producción audiovisual": ("Mario", {
        "editor_video": "Mario", "contenidos": "Emma", "diseno": "Luna",
        "bibliotecario_video": "Bruno", "revision": "Irene",
    }),
    "Desarrollo": ("Mateo", {"codigo": "Mateo", "ux": "Nora"}),
    "Comercial": ("Diego", {"ventas": "Diego", "conversion": "Sofía", "reservas": "Inés"}),
}


def equipo():
    raiz = Path(__file__).resolve().parents[2]
    operacion = tomllib.loads((raiz / "operacion.toml").read_text("utf-8-sig"))
    roles = {"director": "Dirección de campaña y coordinación del equipo.",
             "codigo": "Código y desarrollo web. Explica formularios, arquitectura y medición.",
             "pauta": "Pauta digital, anuncios y coste por resultado.",
             "ux": "Experiencia de usuario y recorridos de compra o reserva."}
    for archivo in sorted((raiz / ".codex/agents").glob("*.toml")):
        perfil = tomllib.loads(archivo.read_text("utf-8-sig"))
        roles[perfil["name"]] = perfil["description"]
    equipos = []
    for area, (portavoz, nombres) in EQUIPOS.items():
        equipos.append({
            "area": area, "portavoz": portavoz,
            "funciones": [roles[rol] for rol in nombres],
            "alias": [nombre for nombre in nombres.values() if nombre != portavoz],
        })
    return {"cuenta": operacion["cuenta"], "equipos": equipos,
            "usuarioMeet": operacion.get("reuniones", {}).get("usuario", "")}


if __name__ == "__main__":
    print(json.dumps(equipo(), ensure_ascii=True))
