"""Bundestag konuşmalarından kısa bölümler. Anahtar istemez.
Metin ve cümle zamanları: Open Parliament TV açık API'si (ODbL). Video: Parlamentsfernsehen, "Deutscher Bundestag".
Video indirilmez ve kesilmez; yalnızca hangi saniyeler arasının oynatılacağı seçilir."""
import json
import random
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import sozluk

API = "https://de.openparliament.tv/api/v1/search/media?"
UA = "almanca-akis/1.0 (kisisel dil ogrenme uygulamasi)"
VIDEO_YERLERI = {"cldf-od.r53.cdn.tv1.eu", "static.p.core.cdn.streamfarm.net"}
EN_KISA, EN_UZUN = 40, 120
GERI_GUN = 150
SAKLANAN = 140

# Uygulamadaki konu -> mecliste o konuda geçen gündelik sözcükler
ARAMALAR = {
    "ulasim": ["Bahn", "Fahrrad", "Deutschlandticket", "Führerschein"],
    "ev": ["Miete", "Wohnung", "Heizung", "Nachbarn"],
    "resmi": ["Arbeit", "Ausbildung", "Rente", "Behörde"],
    "gunluk": ["Handy", "Sport", "Ehrenamt", "Verein"],
    "yemek": ["Lebensmittel", "Supermarkt", "Schulessen", "Landwirtschaft"],
    "duygu": ["Familie", "Freunde", "Kinder", "Einsamkeit"],
    "saglik": ["Krankenhaus", "Pflege", "Arzttermin", "Apotheke"],
}


def cumleler(kayit):
    """Konuşmacının zaman damgalı cümleleri. Araya giren başka ses (soru, başkan) yerine None gelir."""
    metinler = [m for m in kayit.get("textContents") or [] if m.get("type") == "proceedings"]
    sonuc = []
    for p in (metinler[0].get("textBody") or []) if metinler else []:
        if p.get("type") != "speech":
            continue  # "(Beifall ...)" gibi tutanak notları
        if p.get("speakerstatus") not in ("main-speaker", "speaker"):
            sonuc.append(None)
            continue
        for c in p.get("sentences") or []:
            try:
                bas, son = float(c["timeStart"]), float(c["timeEnd"])
            except (KeyError, TypeError, ValueError):
                sonuc.append(None)
                continue
            metin = re.sub(r"\s+", " ", c.get("text", "")).strip(" –")
            if metin and son > bas:
                sonuc.append({"de": metin, "bas": round(bas, 2), "son": round(son, 2), "kim": p.get("speaker")})
    return sonuc


def zorluk(parca):
    """Cümle başına kelime sayısı ve uzun kelime oranı; küçük olan kolay."""
    kelimeler = [k for c in parca for k in re.findall(r"[A-Za-zÄÖÜäöüß]+", c["de"])]
    if not kelimeler:
        return 99
    return round(len(kelimeler) / len(parca) + 40 * sum(len(k) > 12 for k in kelimeler) / len(kelimeler), 1)


def bolum_sec(liste, sozcuk=""):
    """Aynı kişinin kesintisiz konuştuğu, aranan sözcüğün geçtiği 40-120 saniyelik en kolay bölüm."""
    aranan = sozcuk.lower()
    en_iyi = None
    for i in range(len(liste)):
        parca = []
        for c in liste[i:]:
            if c is None or (parca and (c["kim"] != parca[-1]["kim"] or c["bas"] < parca[-1]["bas"]
                                        or c["bas"] - parca[-1]["son"] > 4)):
                break
            if c["son"] - (parca[0]["bas"] if parca else c["bas"]) > EN_UZUN:
                break
            parca.append(c)
        # Baştaki selamlama atlanır
        if len(parca) < 5 or parca[0]["de"][0].islower() or parca[0]["bas"] < 8 or parca[-1]["son"] - parca[0]["bas"] < EN_KISA:
            continue
        if aranan not in " ".join(c["de"] for c in parca).lower():
            continue  # sözcük konuşmanın başka yerindeyse bölüm o konudan sayılmaz
        z = zorluk(parca)
        if en_iyi is None or z < en_iyi[0]:
            en_iyi = (z, parca)
    return en_iyi


def _guvenli(adres):
    a = urllib.parse.urlsplit(adres or "")
    return a.scheme == "https" and a.hostname in VIDEO_YERLERI


def kayittan(veri, konu, sozcuk=""):
    a = veri["attributes"]
    if not a.get("aligned") or not a.get("public") or not _guvenli(a.get("videoFileURI")):
        return None
    secim = bolum_sec(cumleler(a), sozcuk)
    if not secim:
        return None
    z, parca = secim
    kisiler = veri.get("relationships", {}).get("people", {}).get("data", [])
    kisi = next((k["attributes"] for k in kisiler if k["attributes"].get("label") == parca[0]["kim"]), {})
    gundem = veri.get("relationships", {}).get("agendaItem", {}).get("data") or {}
    return {
        "id": "bt-" + veri["id"], "tur": "meclis", "konu": konu, "kanal": "Deutscher Bundestag",
        "baslik": (gundem.get("attributes") or {}).get("title") or "Rede im Bundestag",
        "konusmaci": parca[0]["kim"], "grup": (kisi.get("faction") or {}).get("label") or "", "tarih": a["dateStart"][:10],
        "video": a["videoFileURI"], "ses": a["audioFileURI"] if _guvenli(a.get("audioFileURI")) else a["videoFileURI"],
        "bas": max(0, round(parca[0]["bas"] - 0.3, 2)), "son": round(parca[-1]["son"] + 0.3, 2),
        "sure": round(parca[-1]["son"] - parca[0]["bas"]), "zorluk": z, "duzey": 1 if z < 13 else 2 if z < 18 else 3,
        "kaynak": "https://de.openparliament.tv/media/" + veri["id"],
        "cumleler": [{k: c[k] for k in ("de", "bas", "son")} for c in parca],
    }


def ara(sozcuk):
    tarih = time.strftime("%Y-%m-%d", time.gmtime(time.time() - GERI_GUN * 86400))
    istek = urllib.request.Request(API + urllib.parse.urlencode({"q": sozcuk, "dateFrom": tarih, "sort": "date-desc"}),
                                   headers={"User-Agent": UA})
    with urllib.request.urlopen(istek, timeout=45) as y:
        return json.load(y).get("data", [])


def kelime_ekle(k, bicimler):
    paketten, yeni = sozluk.metinden_kelimeler(" ".join(c["de"] for c in k["cumleler"]), bicimler, 3)
    for y in yeni:
        y["nereden"] = "Bundestag"
    k["paketten"], k["yeni"] = list(paketten), yeni


def oku(dosya: Path):
    try:
        return json.loads(dosya.read_text("utf-8"))
    except (OSError, ValueError):
        return {"alindi": 0, "bolumler": []}


def yaz(dosya, veri):
    dosya.parent.mkdir(parents=True, exist_ok=True)
    gecici = dosya.with_suffix(".tmp")
    gecici.write_text(json.dumps(veri, ensure_ascii=False), "utf-8")
    gecici.replace(dosya)


def kelimeleri_tamamla(dosya: Path, bicimler, ekle=kelime_ekle, sure=240, ara_ver=4):
    """Kelimesi çıkarılmamış bölümleri yavaşça işler; Vikisözlük sınırlarsa kalanı sonraki tura bırakır."""
    veri, basla = oku(dosya), time.time()
    for k in veri["bolumler"]:
        if "yeni" in k:
            continue
        while time.time() - basla < sure:
            try:
                ekle(k, bicimler)
                yaz(dosya, veri)
                time.sleep(ara_ver)
                break
            except urllib.error.HTTPError as h:
                bekle = h.headers.get("Retry-After", "") if h.code == 429 else ""
                if not bekle.isdigit():
                    return sum("yeni" not in x for x in veri["bolumler"])
                time.sleep(min(int(bekle) + 1, sure))  # sitenin istediği kadar bekle
            except (OSError, ValueError):
                return sum("yeni" not in x for x in veri["bolumler"])
    return sum("yeni" not in k for k in veri["bolumler"])


def guncelle(dosya: Path, bicimler, arama=ara, konu_basina=5):
    """Her konudan bir sözcük arar, partileri sırayla alır, eskileri kaydırır. Hata olursa eldeki liste durur."""
    eski = oku(dosya)
    bolumler, hatalar = {k["id"]: k for k in eski["bolumler"]}, []
    for konu, sozcukler in ARAMALAR.items():
        try:
            sozcuk = random.choice(sozcukler)
            veri = arama(sozcuk)
        except (OSError, ValueError) as h:
            hatalar.append(f"{konu}: {type(h).__name__}")
            continue
        gruplar = {}
        for v in veri:
            try:
                k = kayittan(v, konu, sozcuk)
            except (KeyError, TypeError, AttributeError):
                continue
            if k and k["id"] not in bolumler:
                gruplar.setdefault(k["grup"], []).append(k)
        for g in gruplar.values():
            g.sort(key=lambda k: k["zorluk"])
        # Her partiden sırayla bir tane: akış tek tarafa kaymasın.
        secilen, sira = [], random.sample(list(gruplar.values()), len(gruplar))
        while len(secilen) < konu_basina and any(sira):
            secilen += [g.pop(0) for g in sira if g]
        for k in secilen[:konu_basina]:
            bolumler[k["id"]] = k
    sirali = sorted(bolumler.values(), key=lambda k: k["tarih"], reverse=True)[:SAKLANAN]
    alindi = time.time() if len(hatalar) < len(ARAMALAR) else eski["alindi"]
    yaz(dosya, {"alindi": alindi, "bolumler": sirali})
    return len(sirali) - len(eski["bolumler"]), hatalar
