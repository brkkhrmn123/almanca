"""Kelime paketlerini ikinci kaynaklardan denetler. Hiçbir veriyi kendisi değiştirmez.
  py -3 araclar/dogrula.py            artikel, çoğul, Perfekt (Vikisözlük) ve düzey (DWDS Goethe listesi)
  py -3 araclar/dogrula.py --cumle    ek olarak bütün Almanca cümleleri LanguageTool ile denetler (yaklaşık yarım dakika)
Sonuç: yerel/dogrulama.json (internete konmaz)."""
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK))
import sozluk  # noqa: E402

sys.stdout.reconfigure(encoding="utf-8")


def oku(yol):
    return json.loads((KOK / "icerik" / yol).read_text("utf-8"))


def indir(url, veri=None):
    istek = urllib.request.Request(url, data=veri, headers={"User-Agent": sozluk.UA})
    with urllib.request.urlopen(istek, timeout=40) as y:
        return json.load(y)


kelimeler = [k for d in sorted((KOK / "icerik/kelimeler").glob("*.json"))
             for k in json.loads(d.read_text("utf-8"))["kelimeler"]]
rapor = {"uyusmayan": [], "bulunamayan": [], "dogrulanan": []}


def baslik(k):
    """Sözlükte aranacak biçim: 'sich beeilen' -> 'beeilen', 'Bescheid sagen' -> 'sagen'."""
    b = k["de"].replace("sich ", "")
    if k["tur"] == "fiil":
        return b.split(" ")[-1]
    return "Unterlage" if b == "Unterlagen" else b


sayfalar = sozluk.vikisozluk([baslik(k) for k in kelimeler])
for k in kelimeler:
    ham = sayfalar.get(baslik(k))
    if not ham:
        rapor["bulunamayan"].append(k["de"])
        continue
    z, sorun = sozluk.coz(ham), []
    if k["tur"] == "isim":
        if k["artikel"] not in z["artikel"] and not (z["turler"] and "Deklinierte" in " ".join(z["turler"])):
            sorun.append(f"artikel {k['artikel']} ↔ {z['artikel']}")
        if k["cogul"] not in z["cogul"] and "Plural" not in k["cogul"]:
            sorun.append(f"çoğul {k['cogul']} ↔ {z['cogul']}")
        if k["cogul"] == "kein Plural" and [c for c in z["cogul"] if c not in "—-–"]:
            sorun.append(f"çoğul yok denmiş ↔ {z['cogul']}")
    elif k["tur"] == "fiil":
        yard, part = k["perfekt"].split(" ")[0], k["perfekt"].split(" ")[-1]
        if part not in z["partizip"]:
            sorun.append(f"Partizip {part} ↔ {z['partizip']}")
        if {"hat": "haben", "ist": "sein"}[yard] not in z["yardimci"]:
            sorun.append(f"yardımcı fiil {yard} ↔ {z['yardimci']}")
        sim = [s.replace(" sich", "") for s in z["simdiki"]]
        if len(k["de"].replace("sich ", "").split(" ")) == 1 and k["simdiki"].replace(" sich", "") not in sim:
            sorun.append(f"şimdiki {k['simdiki']} ↔ {z['simdiki']}")
    elif not z["turler"]:
        sorun.append("Almanca madde yok")
    (rapor["uyusmayan"] if sorun else rapor["dogrulanan"]).append(f"{k['de']}: {'; '.join(sorun)}" if sorun else k["de"])

# Düzey: DWDS'nin açık API'sindeki Goethe-Zertifikat listesi
goethe = {}
for duzey in ("A1", "A2", "B1"):
    try:
        for m in indir(f"https://www.dwds.de/api/lemma/goethe/{duzey}.json"):
            for s in m.get("sch", []):
                goethe.setdefault(s["lemma"].replace("sich ", ""), duzey)
    except (urllib.error.URLError, ValueError, KeyError, TypeError) as h:
        print("DWDS listesi okunamadı:", duzey, h)
rapor["duzey"] = [f"{k['de']}: bizde {k['duzey']}, Goethe {goethe[baslik(k)]}" for k in kelimeler
                  if baslik(k) in goethe and goethe[baslik(k)] != k["duzey"]]
rapor["goetheDisi"] = [k["de"] for k in kelimeler if baslik(k) not in goethe] if goethe else []

if "--cumle" in sys.argv:
    cumleler = [c["de"] for k in kelimeler for c in k["cumleler"]]
    for c in oku("cumleler.json"):
        for z in c["cozumler"]:
            s = " ".join(([c["on"]] if c["on"] else []) + [c["parcalar"][i] for i in z]) + c["son"]
            cumleler.append(s[0].upper() + s[1:])
    cumleler += [d for h in oku("hatalar.json") for d in h["dogrular"]]
    cumleler += [s["standart"] for s in oku("sokak.json")] + [d["de"] for d in oku("dinleme.json")]
    rapor["cumleSayisi"], rapor["cumleUyari"] = len(cumleler), []
    for i in range(0, len(cumleler), 200):
        metin = "\n\n".join(cumleler[i:i + 200])
        veri = urllib.parse.urlencode({"language": "de-DE", "text": metin}).encode()
        for deneme in range(3):
            try:
                for m in indir("https://api.languagetool.org/v2/check", veri)["matches"]:
                    b = metin.rfind("\n", 0, m["offset"]) + 1
                    s = metin.find("\n", m["offset"])
                    rapor["cumleUyari"].append(f"{metin[b:s if s > 0 else None]}  →  [{metin[m['offset']:m['offset'] + m['length']]}] "
                                               f"{re.sub(chr(10), ' ', m['message'])}")
                break
            except urllib.error.HTTPError as h:
                if h.code != 429 or deneme == 2:
                    raise
                time.sleep(30)
        time.sleep(3.1)  # açık API: dakikada en çok 20 istek

(KOK / "yerel").mkdir(exist_ok=True)
(KOK / "yerel/dogrulama.json").write_text(json.dumps(rapor, ensure_ascii=False, indent=1), "utf-8")
print(f"{len(rapor['dogrulanan'])}/{len(kelimeler)} kelime Vikisözlük ile uyuşuyor")
for ad in ("uyusmayan", "bulunamayan", "duzey", "goetheDisi", "cumleUyari"):
    if rapor.get(ad):
        print(f"\n{ad} ({len(rapor[ad])}):", *rapor[ad], sep="\n  ")
