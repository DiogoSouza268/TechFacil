import os
import re
import json
import pandas as pd
import psycopg2
from psycopg2.extras import execute_values

CSV_PATH = "Global_Mobile_Phone_Specifications_and_Prices_2026.csv"
DATABASE_URL = os.getenv("DATABASE_URL", "") # Use a conexão direta do Supabase para o script local
MIN_YEAR = 2022  # Altere para 2023 (2.255 modelos) ou 0 (todos os 5.447 smartphones)
DEFAULT_IMAGE = "/img/projeto/celular-padrao.svg"



def clean(val) -> str:
    if pd.isna(val):
        return ""
    s = str(val).strip()
    if s.lower() in ("", "-", "n/a", "none", "nan", "unknown", "tba"):
        return ""
    return re.sub(r"\s+", " ", s)


def get_year(row):
    for col in ("Released", "Launch_Announced", "Launch_Status"):
        val = clean(row.get(col))
        m = re.search(r"(20\d{2})", val)
        if m:
            return int(m.group(1))
    return None


def parse_mem_values(text) -> list[str]:
    text = clean(text)
    if not text:
        return []
    text = re.sub(r"(?i)up to\s*", "", text)
    text = re.sub(r"\+\s*\d+\s*GB.*", "", text, flags=re.IGNORECASE)

    results = []
    for m in re.finditer(r"(\d+(?:\s*/\s*\d+)*)\s*(TB|GB|MB)", text, re.IGNORECASE):
        nums = re.findall(r"\d+", m.group(1))
        unit = m.group(2).upper()
        for n in nums:
            val = f"{n}{unit}"
            if val not in results:
                results.append(val)

    if not results:
        for n in re.findall(r"\b(16|32|64|128|256|512|1024)\b", text):
            results.append(f"{n}GB")
    return results


def parse_versoes(row) -> list[dict]:
    versoes = []
    variant = clean(row.get("Memory_Variant"))

    if variant:
        for part in re.split(r"\s*/\s*|\s*,\s*", variant):
            m = re.search(r"(\d+\s*(?:GB|MB))\s+(\d+\s*(?:TB|GB))", part, re.IGNORECASE)
            if m:
                item = {
                    "ram": re.sub(r"\s+", "", m.group(1)).upper(),
                    "armazenamento": re.sub(r"\s+", "", m.group(2)).upper(),
                }
                if item not in versoes:
                    versoes.append(item)

    if not versoes:
        rams = parse_mem_values(row.get("Memory_RAM")) or ["Não informado"]
        arms = parse_mem_values(row.get("Memory_Internal")) or ["Não informado"]
        if len(rams) == len(arms):
            for r, a in zip(rams, arms):
                versoes.append({"ram": r, "armazenamento": a})
        else:
            for r in rams[:3]:
                for a in arms[:3]:
                    item = {"ram": r, "armazenamento": a}
                    if item not in versoes:
                        versoes.append(item)

    return versoes[:8]


def split_lenses(text) -> list[str]:
    text = clean(text)
    if not text:
        return []
    # Separa apenas quando uma letra, parêntese, aspas ou µ vem imediatamente antes de "<num> MP"
    parts = re.split(r'(?<=[a-zA-Z\)"µ])(?=\d+(?:\.\d+)?\s*MP\b)', text)
    return [p.strip(" ,;") for p in parts if p.strip(" ,;")]


def lens_label(lens_text: str, idx: int) -> str:
    low = lens_text.lower()
    if "ultrawide" in low:
        return "Ultrawide"
    if "periscope" in low or "telephoto" in low:
        return "Telefoto"
    if "macro" in low:
        return "Macro"
    if "depth" in low:
        return "Profundidade"
    if "wide" in low or idx == 0:
        return "Principal (Wide)"
    return f"Câmera {idx + 1}"


def build_detalhes(row) -> dict:
    # Tela
    tela = []
    if clean(row.get("Display_Size")):
        tela.append({"rotulo": "Tamanho", "valor": clean(row.get("Display_Size"))})
    if clean(row.get("Display_Type")):
        tela.append({"rotulo": "Tipo e fluidez", "valor": clean(row.get("Display_Type"))})
    if clean(row.get("Display_Resolution")):
        tela.append({"rotulo": "Resolução", "valor": clean(row.get("Display_Resolution"))})
    prot = [p for p in (clean(row.get("Display_Protection")), clean(row.get("Display_Features"))) if p]
    if prot:
        tela.append({"rotulo": "Proteção e recursos", "valor": " | ".join(prot)})
    if not tela:
        tela.append({"rotulo": "Tela", "valor": clean(row.get("Display")) or "Não informado"})

    # Câmera
    camera = []
    main_raw = ""
    for col in (
        "Main camera_Penta",
        "Main camera_Quad",
        "Main camera_Triple",
        "Main camera_Dual",
        "Main camera_Single",
        "Camera_Primary",
    ):
        if clean(row.get(col)):
            main_raw = clean(row.get(col))
            break

    for i, lens in enumerate(split_lenses(main_raw)):
        camera.append({"rotulo": lens_label(lens, i), "valor": lens})

    selfie_raw = ""
    for col in ("Selfie camera_Triple", "Selfie camera_Dual", "Selfie camera_Single", "Camera_Secondary"):
        if clean(row.get(col)):
            selfie_raw = clean(row.get(col))
            break
    if selfie_raw:
        camera.append({"rotulo": "Selfie", "valor": " | ".join(split_lenses(selfie_raw))})

    cam_feat = clean(row.get("Main camera_Features")) or clean(row.get("Camera_Features"))
    if cam_feat:
        camera.append({"rotulo": "Aspectos", "valor": cam_feat})

    cam_vid = clean(row.get("Main camera_Video")) or clean(row.get("Camera_Video"))
    if cam_vid:
        camera.append({"rotulo": "Gravação de vídeo", "valor": cam_vid})

    if not camera:
        camera.append({"rotulo": "Câmera", "valor": clean(row.get("Camera")) or "Não informado"})

    # Bateria
    bateria = []
    if clean(row.get("Battery_Type")):
        bateria.append({"rotulo": "Tipo", "valor": clean(row.get("Battery_Type"))})
    if clean(row.get("Battery_Capacity")):
        bateria.append({"rotulo": "Capacidade", "valor": clean(row.get("Battery_Capacity"))})
    if clean(row.get("Battery_Charging")):
        bateria.append({"rotulo": "Carregamento", "valor": clean(row.get("Battery_Charging"))})
    if not bateria:
        bateria.append({"rotulo": "Bateria", "valor": clean(row.get("Battery")) or "Não informado"})

    # Processador (garante Chipset/CPU/GPU sempre preenchidos para o Facilito.AI)
    processador = [
        {"rotulo": "Chipset", "valor": clean(row.get("Platform_Chipset")) or "Não informado"},
        {"rotulo": "CPU", "valor": clean(row.get("Platform_CPU")) or "Não informado"},
        {"rotulo": "GPU", "valor": clean(row.get("Platform_GPU")) or "Não informado"},
    ]

    # Recursos extras
    extras = []
    os_val = clean(row.get("Platform_OS")) or clean(row.get("OS"))
    if os_val:
        extras.append({"rotulo": "Sistema", "valor": os_val})

    rel_val = clean(row.get("Released")) or clean(row.get("Launch_Announced"))
    if rel_val:
        extras.append({"rotulo": "Lançamento", "valor": rel_val})

    conn = []
    if clean(row.get("Network_5G bands")):
        conn.append("5G")
    elif clean(row.get("Network_4G bands")):
        conn.append("4G")
    if clean(row.get("Connectivity_WLAN")):
        conn.append(clean(row.get("Connectivity_WLAN")))
    if clean(row.get("Connectivity_Bluetooth")):
        conn.append(f"Bluetooth {clean(row.get('Connectivity_Bluetooth'))}")
    if clean(row.get("Connectivity_NFC")):
        conn.append(f"NFC: {clean(row.get('Connectivity_NFC'))}")
    if clean(row.get("Body_SIM")):
        conn.append(clean(row.get("Body_SIM")))
    if conn:
        extras.append({"rotulo": "Conectividade", "valor": " | ".join(conn)})

    corpo = [p for p in (clean(row.get("Body_Build")), clean(row.get("Body_Weight"))) if p]
    if corpo:
        extras.append({"rotulo": "Construção e peso", "valor": " | ".join(corpo)})

    audio = []
    if clean(row.get("Sound_Loudspeaker")):
        audio.append(f"Alto-falante: {clean(row.get('Sound_Loudspeaker'))}")
    if clean(row.get("Connectivity_USB")):
        audio.append(clean(row.get("Connectivity_USB")))
    if clean(row.get("Sound_3.5mm jack")):
        audio.append(f"P2 3.5mm: {clean(row.get('Sound_3.5mm jack'))}")
    if clean(row.get("Memory_Card slot")):
        audio.append(f"microSD: {clean(row.get('Memory_Card slot'))}")
    if audio:
        extras.append({"rotulo": "Áudio e entradas", "valor": " | ".join(audio)})

    if clean(row.get("Features_Sensors")):
        extras.append({"rotulo": "Sensores", "valor": clean(row.get("Features_Sensors"))})

    return {
        "tela": tela,
        "camera": camera,
        "bateria": bateria,
        "faixaPreco": "Não informado",
        "processador": processador,
        "recursosExtras": extras,
    }


def main():
    df = pd.read_csv(CSV_PATH, low_memory=False)
    sp = df[df["General_Device"] == "Smartphones"].copy()
    sp["Year"] = sp.apply(get_year, axis=1)

    if MIN_YEAR > 0:
        sp = sp[sp["Year"] >= MIN_YEAR]

    sp = sp.drop_duplicates(subset=["Name"], keep="first")

    conn = psycopg2.connect(DATABASE_URL)
    cur = conn.cursor()

    # Busca nomes existentes para não sobrescrever seus aparelhos curados
    cur.execute("SELECT LOWER(TRIM(nome)) FROM celulares;")
    existentes = {row[0] for row in cur.fetchall()}

    linhas_para_inserir = []
    for _, row in sp.iterrows():
        nome = clean(row.get("Name"))
        if not nome or nome.lower() in existentes:
            continue

        versoes = parse_versoes(row)
        detalhes = build_detalhes(row)

        linhas_para_inserir.append((
            nome,
            DEFAULT_IMAGE,
            json.dumps(versoes, ensure_ascii=False),
            json.dumps(detalhes, ensure_ascii=False),
        ))
        existentes.add(nome.lower())

    print(f"Novos celulares preparados para inserção: {len(linhas_para_inserir)}")

    if linhas_para_inserir:
        sql = """
            INSERT INTO celulares (nome, imagem, versoes, detalhes_tecnicos)
            VALUES %s
        """
        execute_values(cur, sql, linhas_para_inserir, page_size=200)
        conn.commit()
        print("Importação concluída com sucesso!")

    cur.close()
    conn.close()


if __name__ == "__main__":
    main()