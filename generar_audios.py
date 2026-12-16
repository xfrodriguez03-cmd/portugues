"""Graba la pronunciación en portugués de Brasil de cada tarjeta (archivos MP3).

Lee la palabra y la oración de ejemplo de cada tarjeta de catalogo.js y, si existe,
de audio/extra.txt (una palabra o frase por línea, o "portugués | español | nota | ejemplo | traducción").

Dos motores de voz:
  - azure  (por defecto): voces neuronales de Microsoft, las más naturales. Gratis hasta
    500 mil caracteres por mes. Necesita la clave guardada en Windows con:
        setx AZURE_SPEECH_KEY "<tu clave>"
        setx AZURE_SPEECH_REGION "<región, por ejemplo eastus>"
    La clave nunca se escribe en un archivo: se lee del entorno o del registro de Windows.
  - kokoro: voz local y gratis (la del piloto de Shorts); necesita el venv de piloto-canal/tools.

Uso (desde esta carpeta):
    python -X utf8 generar_audios.py                      graba lo que falta, con Azure
    python -X utf8 generar_audios.py --rehacer            vuelve a grabar todo
    python -X utf8 generar_audios.py --voz pt-BR-AntonioNeural
    python -X utf8 generar_audios.py --muestras           una frase con varias voces, en muestras/
    ..\\piloto-canal\\tools\\venv\\Scripts\\python.exe -X utf8 generar_audios.py --motor kokoro

Salida:
    audio/<nombre>.mp3   un archivo por palabra u oración
    audio/indice.js      la lista de audios que existen (la usan app.js y sw.js)
"""
import argparse
import json
import os
import re
import subprocess
import tempfile
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path
from xml.sax.saxutils import escape

AQUI = Path(__file__).parent
FFMPEG = AQUI.parent / "piloto-canal" / "tools" / "bin" / "ffmpeg.exe"

VOZ_AZURE = "pt-BR-FranciscaNeural"
VELOCIDAD_AZURE = "-10%"  # un poco más lento que lo normal, para aprender
VOCES_MUESTRA = ["pt-BR-FranciscaNeural", "pt-BR-AntonioNeural", "pt-BR-ThalitaNeural"]
FRASE_MUESTRA = "Oi! Tudo bem? Me vê uma cerveja bem gelada, por favor. Amanhã a gente vai pra praia em Pipa."

VOZ_KOKORO = "pf_dora"
VELOCIDAD_KOKORO = 0.9
UMBRAL = 0.012

# Las tildes quedan en el nombre como un número, porque cambian la palabra:
# avô (abuelo) = avo3.mp3, avó (abuela) = avo1.mp3
MARCAS = {"́": "1", "̀": "2", "̂": "3", "̃": "4", "̧": "5"}


def nombre_archivo(texto):
    """Igual que nombreAudio() en app.js: minúsculas, tildes como número, guiones."""
    salida = []
    for ch in unicodedata.normalize("NFD", texto.lower()):
        if ch in MARCAS:
            salida.append(MARCAS[ch])
        elif ch.isascii() and ch.isalnum():
            salida.append(ch)
        else:
            salida.append("-")
    return re.sub(r"-+", "-", "".join(salida)).strip("-")


def palabras():
    """Palabra y ejemplo de cada tarjeta de catalogo.js, más audio/extra.txt."""
    catalogo = (AQUI / "catalogo.js").read_text(encoding="utf-8")
    texto = re.search(r"self\.CATALOGO = `(.*?)`;", catalogo, re.S).group(1)
    pares = []
    for linea in texto.splitlines():
        partes = [p.strip() for p in linea.split("|")]
        if len(partes) >= 5 and not linea.strip().startswith("#"):
            pares.append((partes[1], partes[4]))  # id | pt | es | nota | ejemplo | traducción
    extra = AQUI / "audio" / "extra.txt"
    if extra.exists():
        for linea in extra.read_text(encoding="utf-8").splitlines():
            if linea.strip() and not linea.strip().startswith("#"):
                partes = [p.strip() for p in linea.split("|")]
                pares.append((partes[0], partes[3] if len(partes) > 3 else ""))
    vistas = {}
    for palabra, ejemplo in pares:
        # una tarjeta puede traer varios ejemplos separados por " // ": un audio por cada uno
        for t in [palabra] + [e.strip() for e in ejemplo.split("//")]:
            if t:
                vistas.setdefault(nombre_archivo(t), t)
    return vistas


# Palabras que la voz lee mal: se le pasa una escritura que suena bien
# (solo para grabar; en la tarjeta queda la escritura correcta)
PRONUNCIACION = {r"\bÔxe\b": "Ôche", r"\bôxe\b": "ôche"}


def para_leer(texto):
    """'mão / mal' se lee 'mão, mal'; 'Onde fica...?' se lee sin los puntos suspensivos."""
    texto = texto.replace(" / ", ", ").replace("...", "")
    for patron, sonido in PRONUNCIACION.items():
        texto = re.sub(patron, sonido, texto)
    return texto


# ---------- Azure ----------
def leer_variable(nombre):
    """Del entorno o, si la guardaste con setx y esta ventana es vieja, del registro de Windows."""
    valor = os.environ.get(nombre)
    if valor:
        return valor.strip()
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as clave:
            return str(winreg.QueryValueEx(clave, nombre)[0]).strip()
    except OSError:
        return None


class Azure:
    def __init__(self, voz):
        self.clave = leer_variable("AZURE_SPEECH_KEY")
        self.region = leer_variable("AZURE_SPEECH_REGION")
        if not self.clave or not self.region:
            raise SystemExit("Falta la clave de Azure: guardala con setx AZURE_SPEECH_KEY y AZURE_SPEECH_REGION.")
        self.voz = voz

    def grabar(self, texto, destino, voz=None):
        voz = voz or self.voz
        ssml = (
            "<speak version='1.0' xml:lang='pt-BR'>"
            f"<voice name='{voz}'><prosody rate='{VELOCIDAD_AZURE}'>{escape(para_leer(texto))}</prosody></voice>"
            "</speak>"
        )
        pedido = urllib.request.Request(
            f"https://{self.region}.tts.speech.microsoft.com/cognitiveservices/v1",
            data=ssml.encode("utf-8"),
            headers={
                "Ocp-Apim-Subscription-Key": self.clave,
                "Content-Type": "application/ssml+xml",
                "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
                "User-Agent": "tarjetas-portugues",
            },
        )
        try:
            with urllib.request.urlopen(pedido, timeout=30) as r:
                Path(destino).write_bytes(r.read())
        except urllib.error.HTTPError as e:
            raise SystemExit(f"Azure respondió {e.code}: {e.read()[:200]!r} (¿clave o región mal guardadas?)")


# ---------- Kokoro ----------
class KokoroLocal:
    def __init__(self):
        import numpy as np
        import soundfile as sf
        from kokoro_onnx import Kokoro
        self.np, self.sf = np, sf
        cache = Path.home() / ".cache" / "hyperframes" / "tts"
        self.k = Kokoro(str(cache / "models" / "kokoro-v1.0.onnx"), str(cache / "voices" / "voices-v1.0.bin"))

    def grabar(self, texto, destino, voz=None):
        np = self.np
        m, sr = self.k.create(para_leer(texto), voice=voz or VOZ_KOKORO, speed=VELOCIDAD_KOKORO, lang="pt-br")
        m = np.asarray(m, dtype=np.float32)
        activos = np.flatnonzero(np.abs(m) > UMBRAL)
        if activos.size:
            aire = int(0.05 * sr)
            m = m[max(activos[0] - aire, 0): min(activos[-1] + aire, len(m))]
        with tempfile.TemporaryDirectory() as tmp:
            wav = Path(tmp) / "voz.wav"
            self.sf.write(wav, m, sr)
            subprocess.run([str(FFMPEG), "-loglevel", "error", "-y", "-i", str(wav), "-ac", "1", "-b:a", "48k", str(destino)], check=True)


def main():
    p = argparse.ArgumentParser(description="Graba los audios de las tarjetas.")
    p.add_argument("--motor", choices=["azure", "kokoro"], default="azure")
    p.add_argument("--voz", default=None, help="voz de Azure (por ejemplo pt-BR-AntonioNeural)")
    p.add_argument("--rehacer", action="store_true", help="vuelve a grabar todos los audios")
    p.add_argument("--muestras", action="store_true", help="graba una frase con varias voces en muestras/")
    args = p.parse_args()

    motor = Azure(args.voz or VOZ_AZURE) if args.motor == "azure" else KokoroLocal()

    if args.muestras:
        carpeta = AQUI.parent / "curso-portugues" / "muestras-de-voz"
        carpeta.mkdir(parents=True, exist_ok=True)
        voces = VOCES_MUESTRA if args.motor == "azure" else [VOZ_KOKORO]
        for voz in voces:
            destino = carpeta / f"{args.motor}-{voz}.mp3"
            motor.grabar(FRASE_MUESTRA, destino, voz)
            print("muestra:", destino)
        return

    carpeta = AQUI / "audio"
    carpeta.mkdir(exist_ok=True)
    lista = palabras()
    hechos = 0
    for nombre, pt in lista.items():
        destino = carpeta / f"{nombre}.mp3"
        if destino.exists() and not args.rehacer:
            continue
        motor.grabar(pt, destino)
        hechos += 1
        print(f"listo ({hechos}):", destino.name, "←", pt)

    # Audios que ya no usa ninguna tarjeta: afuera
    for viejo in carpeta.glob("*.mp3"):
        if viejo.stem not in lista:
            viejo.unlink()
            print("borrado (ya no se usa):", viejo.name)
    nombres = sorted(n for n in lista if (carpeta / f"{n}.mp3").exists())
    faltan = [lista[n] for n in lista if n not in nombres]
    if faltan:
        print("SIN AUDIO:", faltan)
    (carpeta / "indice.js").write_text(
        "// Generado por generar_audios.py: palabras que tienen audio grabado.\n"
        f"self.AUDIOS = {json.dumps(nombres, ensure_ascii=False)};\n",
        encoding="utf-8",
    )
    print(f"{len(nombres)} audios en audio/indice.js ({hechos} grabados ahora)")


if __name__ == "__main__":
    main()
