#!/usr/bin/env python3
"""Convierte MOVIMIENTOS.xlsx (una hoja por mes) al JSON que importa la app.

Uso:  python3 tools/convert_excel.py MOVIMIENTOS.xlsx salida.json

No guarda nada en el repositorio: el JSON resultante contiene tus datos y
debe quedarse fuera (ver .gitignore).
"""
import collections
import datetime as dt
import json
import re
import sys
import unicodedata

import openpyxl

MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio",
         "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
IGNORAR = {"RESUMEN 2025", "TIPOS DE GASTO", "Copia de Copia de Copia"}

CATEGORIAS = [
    # id, nombre, emoji, tipo por defecto (ingreso/gasto)
    ("NOMINA", "Nómina", "💼", "ingreso"),
    ("PAGA_EXTRA", "Paga extra", "💰", "ingreso"),
    ("INGRESO_VARIADO", "Ingreso variado", "💶", "ingreso"),
    ("GASTO_FIJO", "Gasto fijo", "🔁", "gasto"),
    ("COMIDA", "Comida", "🍕", "gasto"),
    ("OCIO", "Ocio", "🎮", "gasto"),
    ("DEPORTE", "Deporte", "🎾", "gasto"),
    ("REGALOS", "Regalos", "🎁", "gasto"),
    ("VIAJES", "Viajes", "✈️", "gasto"),
    ("SALUD", "Salud", "💊", "gasto"),
    ("TRANSPORTE", "Transporte", "🚌", "gasto"),
    ("PISO", "Piso", "🏠", "gasto"),
    ("OTROS", "Otros", "❔", "gasto"),
]
EXCEL_A_ID = {
    "NOMINA": "NOMINA", "INGRESO VARIADO": "INGRESO_VARIADO",
    "GASTO FIJO": "GASTO_FIJO", "COMIDA": "COMIDA", "OCIO": "OCIO",
    "DEPORTE": "DEPORTE", "REGALOS": "REGALOS", "VIAJES": "VIAJES",
    "SALUD": "SALUD", "TRANSPORTE": "TRANSPORTE", "PISO": "PISO",
}
PALABRAS = [  # para descripciones sin historial
    (r"padel|pádel|playtomic|tenis|patinaje", "DEPORTE"),
    (r"nomina", "NOMINA"),
    (r"regalo|reloj|collar|chaleco|ebook", "REGALOS"),
    (r"spotify|icloud|cloud|seguro|gasolina", "GASTO_FIJO"),
    (r"peluquer|podolog|farmac", "SALUD"),
    (r"kfc|mcdonal|pizza|coca|crema de orujo|cena", "COMIDA"),
    (r"pedales|t818|quick release|entradas|cine", "OCIO"),
    (r"abuela|ahorro|wallapop|sellos|venta", "INGRESO_VARIADO"),
]


def norm(s):
    s = unicodedata.normalize("NFD", str(s or "").lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]", "", s)


def periodo_de_hoja(titulo):
    partes = titulo.strip().split()
    mes = MESES.index(partes[0].lower()) + 1
    if len(partes) > 1:
        anio = 2000 + int(partes[1])
    else:  # hojas sin año: Diciembre (2024) y Enero..Noviembre (2025)
        anio = 2024 if mes == 12 else 2025
    return f"{anio}-{mes:02d}"


def main(xlsx, salida):
    wb = openpyxl.load_workbook(xlsx, data_only=True)
    wf = openpyxl.load_workbook(xlsx, data_only=False)  # para detectar =TODAY()
    hojas, crudo, avisos = {}, [], []
    for ws in wb.worksheets:
        if ws.title in IGNORAR:
            continue
        p = periodo_de_hoja(ws.title)
        if ws.title == "Diciembre 25":
            p = "2025-12"
        assert p not in hojas, (ws.title, p)
        hojas[p] = ws.title
        # resumen del Excel (fila con GASTOS TOTAL)
        resumen = None
        for row in ws.iter_rows(min_col=5, max_col=8):
            for c in row:
                if c.value == "GASTOS TOTAL":
                    v = [ws.cell(c.row + 1, c.column + k).value for k in range(3)]
                    resumen = [round(x, 2) for x in v]
        ultima_fecha = None
        for r in range(2, ws.max_row + 1):
            fecha, desc, imp = (ws.cell(r, k).value for k in (1, 2, 3))
            cat = ws.cell(r, 4).value if ws.cell(1, 4).value == "TIPO" else None
            if desc is None and imp is None:
                continue
            formula = wf[ws.title].cell(r, 1).value
            if isinstance(formula, str) and formula.upper().startswith("="):
                avisos.append(f"{ws.title}: '{desc}' tenía fecha {formula}; se usa {ultima_fecha}")
                fecha = ultima_fecha
            fecha = fecha.date() if isinstance(fecha, dt.datetime) else fecha
            ultima_fecha = fecha
            crudo.append(dict(hoja=ws.title, periodo=p, fecha=fecha,
                              desc=str(desc).strip(), importe=round(float(imp), 2),
                              cat_excel=cat, resumen=resumen))

    # historial descripción -> categoría
    hist = collections.defaultdict(collections.Counter)
    for m in crudo:
        if m["cat_excel"] in EXCEL_A_ID:
            hist[norm(m["desc"])][EXCEL_A_ID[m["cat_excel"]]] += 1

    movs, autocat, cambios = [], [], []
    nominas_por_periodo = collections.Counter()
    for i, m in enumerate(crudo):
        d, imp = m["desc"], m["importe"]
        if m["cat_excel"] in EXCEL_A_ID:
            cat = EXCEL_A_ID[m["cat_excel"]]
        else:
            cat = None
            h = hist.get(norm(d))
            if h:
                cat = h.most_common(1)[0][0]
            else:
                for patron, c in PALABRAS:
                    if re.search(patron, norm(d)) or re.search(patron, d.lower()):
                        cat = c
                        break
            if cat is None:
                cat = "INGRESO_VARIADO" if imp > 0 else "OTROS"
            autocat.append(f"{m['hoja']}: {d} ({imp}) -> {cat}")

        # pagas extra
        nd = norm(d)
        if cat == "NOMINA" or "nomina" in nd or nd in ("extra", "pagaextra"):
            if "extra" in nd:
                cat = "PAGA_EXTRA"
            elif cat == "NOMINA":
                nominas_por_periodo[m["periodo"]] += 1
                if nominas_por_periodo[m["periodo"]] > 1:
                    cat = "PAGA_EXTRA"
            if cat == "PAGA_EXTRA" and m["cat_excel"] != "PAGA_EXTRA":
                cambios.append(f"{m['hoja']}: {d} {m['fecha']} {imp} -> Paga extra")
        # C.Ahorro positivo mal categorizado
        if nd == "cahorro" and imp > 0 and cat != "INGRESO_VARIADO":
            cambios.append(f"{m['hoja']}: {d} {m['fecha']} {imp} {cat} -> Ingreso variado")
            cat = "INGRESO_VARIADO"

        # mal categorizado en el Excel (el propio "RESUMEN 2025 SIN PISO" lo cuenta como gasto normal)
        if nd == "camisetatermica" and cat == "PISO":
            cambios.append(f"{m['hoja']}: {d} {imp} Piso -> Deporte")
            cat = "DEPORTE"

        # fechas fuera de la hoja
        fecha = m["fecha"]
        anio, mes = map(int, m["periodo"].split("-"))
        ini = dt.date(anio, mes, 1) - dt.timedelta(days=40)
        fin = dt.date(anio + (mes == 12), mes % 12 + 1, 1) + dt.timedelta(days=5)
        if not (ini <= fecha <= fin):
            nueva = fecha.replace(year=anio, month=mes)
            cambios.append(f"{m['hoja']}: {d} fecha {fecha} -> {nueva}")
            fecha = nueva
        elif fecha > fin - dt.timedelta(days=5) or fecha.month not in (mes, (mes - 2) % 12 + 1):
            avisos.append(f"{m['hoja']}: {d} con fecha {fecha} (se queda en {m['hoja']})")

        movs.append(dict(
            id=f"x{i:04d}", fecha=fecha.isoformat(), desc=d, importe=imp,
            cat=cat, periodo=m["periodo"], extra=(cat == "PISO"),
        ))

    # verificación contra los resúmenes del Excel
    errores = 0
    for p, titulo in sorted(hojas.items()):
        ms = [m for m in movs if m["periodo"] == p]
        g = round(sum(m["importe"] for m in ms if m["importe"] < 0), 2)
        ing = round(sum(m["importe"] for m in ms if m["importe"] >= 0), 2)
        res = next(c["resumen"] for c in crudo if c["periodo"] == p)
        ok = res == [g, ing, round(g + ing, 2)]
        errores += not ok
        print(f"{'OK ' if ok else 'ERR'} {titulo:14} {p} {len(ms):3} movs  gastos {g:>10} ingresos {ing:>10}  excel {res}")

    fijos = [
        dict(desc="Spotify", importe=-3.5, cat="GASTO_FIJO"),
        dict(desc="iCloud", importe=-1.0, cat="GASTO_FIJO"),
        dict(desc="Seguro", importe=-52.0, cat="GASTO_FIJO"),
    ]
    datos = dict(
        version=1, app="gastos",
        categorias=[dict(id=a, nombre=b, emoji=c, tipo=d, presupuesto=None)
                    for a, b, c, d in CATEGORIAS],
        fijos=fijos, movimientos=movs,
        ajustes=dict(ultimaCopia=None),
    )
    with open(salida, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)

    print(f"\n{len(movs)} movimientos, {len(hojas)} meses -> {salida}")
    print("\nAUTOCATEGORIZADOS:\n  " + "\n  ".join(autocat))
    print("\nCORRECCIONES:\n  " + "\n  ".join(cambios))
    print("\nAVISOS:\n  " + "\n  ".join(avisos))
    sys.exit(1 if errores else 0)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
