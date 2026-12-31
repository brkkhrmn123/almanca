"""Almanca Vikisözlük (de.wiktionary.org) üzerinden dilbilgisi denetimi ve
yapıştırılan video metninden kelime çıkarma. Yalnızca resmi MediaWiki API'si kullanılır."""
import json
import re
import urllib.parse
import urllib.request

API = "https://de.wiktionary.org/w/api.php"
UA = "almanca-akis/1.0 (yerel dil ogrenme uygulamasi)"
ARTIKEL = {"m": "der", "f": "die", "n": "das"}

# Metinden kelime seçerken elenen, A2 düzeyinde zaten bilinen işlev kelimeleri.
SIK = set("""
aber alle allem allen aller alles als also am an andere anderen anderer anderes auch auf aus bei beim bin bis bist
bisschen bitte da dabei dafür dagegen daher damit danach dann daran darauf darum das dass davon dazu dein deine deinem
deinen deiner dem den denen denn der deren des dessen dich die dies diese diesem diesen dieser dieses dir doch dort du
durch eben ein eine einem einen einer eines einfach einmal er es etwas euch euer eure für gab ganz geben gegen geht gehen
gemacht genau gerade gern gerne gesagt gibt ging gut gute guten guter gutes habe haben habt hallo hast hat hatte hatten
heißt her heute hier hin hinter ich ihm ihn ihnen ihr ihre ihrem ihren ihrer im immer in ins irgendwie ist ja jede jedem
jeden jeder jedes jetzt kann kannst kein keine keinem keinen keiner klar komme kommen kommt konnte können könnt könnte
lang lange leute mach mache machen macht mag mal man mehr mein meine meinem meinen meiner mich mir mit möchte morgen muss
musst müssen nach nein neu neue nicht nichts nie noch nun nur ob oben oder oft ohne okay schon sehr sei seid sein seine
seinem seinen seiner seit selbst sich sie sind so soll sollen sollte sonst tag tage trotzdem tun über um und uns unser
unsere unter viel viele vielen vielleicht vom von vor wann war waren warum was weg weil weiß welche welcher welches wem
wen wenig wenn wer werde werden wie wieder will willst wir wird wirklich wissen wo woher wohin wollen wollte worden wurde
wurden zu zum zur zusammen zwei drei vier fünf sechs sieben acht neun zehn jahr jahre jahren frau mann haus mal sagen
sagt sage sehen sieht finde finden findet gestern abend mensch menschen halt eigentlich natürlich
""".split())


def vikisozluk(basliklar):
    """Başlık -> vikimetin. En fazla 50'şerlik gruplarla sorar."""
    sonuc = {}
    basliklar = list(dict.fromkeys(basliklar))
    for i in range(0, len(basliklar), 50):
        q = urllib.parse.urlencode({
            "action": "query", "prop": "revisions", "rvprop": "content", "rvslots": "main",
            "titles": "|".join(basliklar[i:i + 50]), "format": "json", "formatversion": "2",
        })
        istek = urllib.request.Request(API + "?" + q, headers={"User-Agent": UA})
        with urllib.request.urlopen(istek, timeout=20) as y:
            veri = json.load(y)
        for s in veri.get("query", {}).get("pages", []):
            if "revisions" in s:
                sonuc[s["title"]] = s["revisions"][0]["slots"]["main"]["content"]
    return sonuc


def almanca_bolum(metin):
    m = re.search(r"\(\{\{Sprache\|Deutsch\}\}\)", metin)
    if not m:
        return ""
    son = re.search(r"\n== [^\n]*\(\{\{Sprache\|", metin[m.end():])
    return metin[m.end(): m.end() + son.start()] if son else metin[m.end():]


def _alanlar(metin, ad):
    """'Genus', 'Genus 1', 'Genus*' gibi bütün varyantların değerleri."""
    ham = re.findall(r"\|\s*" + ad + r"(?:[ _]?\d|\*)*\s*=\s*([^\n|}]*)", metin)
    temiz = []
    for h in ham:
        h = re.sub(r"<[^>]*>.*", "", h).strip()
        if h and h not in temiz:
            temiz.append(h)
    return temiz


def coz(metin):
    """Vikimetinden artikel, çoğul, Perfekt ve Türkçe karşılıkları çıkarır."""
    b = almanca_bolum(metin)
    ceviri = []
    for satir in re.findall(r"\{\{tr\}\}:([^\n]*)", b):
        ceviri += re.findall(r"\{\{Üt?\|tr\|([^|}]+)", satir)
    return {
        "turler": re.findall(r"\{\{Wortart\|([^|}]+)\|Deutsch\}\}", b),
        "artikel": [ARTIKEL[g] for g in _alanlar(b, "Genus") if g in ARTIKEL],
        "cogul": _alanlar(b, "Nominativ Plural"),
        "partizip": _alanlar(b, "Partizip II"),
        "yardimci": _alanlar(b, "Hilfsverb"),
        "simdiki": _alanlar(b, "Präsens_er, sie, es"),
        "tr": list(dict.fromkeys(ceviri))[:3],
        "kok": re.findall(r"\{\{Grundformverweis(?: \w+)?\|([^|}]+)", b),
    }


def cumlelere_bol(metin):
    # Altyazıdan gelen zaman damgalarını at, satırları birleştir.
    metin = re.sub(r"^\s*(\d+|WEBVTT|[\d:.,]+\s*-->.*|\d{1,2}(:\d{2}){1,2})\s*$", " ", metin, flags=re.M)
    metin = re.sub(r"\s+", " ", metin)
    return [c.strip() for c in re.split(r"(?<=[.!?…])\s+", metin) if c.strip()]


def metinden_kelimeler(metin, bilinen_bicimler, en_cok=8):
    """Metinde geçen kelimeleri bulur. Vikisözlük'te doğrulanamayanı döndürmez.
    bilinen_bicimler: küçük harfli biçim -> paket kelime kimliği."""
    cumleler = cumlelere_bol(metin[:60000])
    paketten, adaylar = {}, {}
    for c in cumleler:
        for sira, k in enumerate(re.findall(r"[A-Za-zÄÖÜäöüß]+", c)):
            kk = k.lower()
            if kk in bilinen_bicimler:
                # Dönüşlü fiil ancak cümlede dönüşlülük zamiri varsa sayılır.
                if bilinen_bicimler[kk].startswith("sich-") and not re.search(r"\b(sich|mich|mir|dich|dir|uns|euch)\b", c):
                    continue
                paketten.setdefault(bilinen_bicimler[kk], c)
            elif kk not in SIK and len(k) >= 4:
                # Cümle başındaki büyük harf isim olduğunu göstermez.
                adaylar.setdefault(k if sira else kk, c)
                if sira == 0:
                    adaylar.setdefault(k, c)
    sirali = sorted(adaylar, key=lambda k: -min(len(k), 12))[:90]
    if not sirali:
        return paketten, []
    sayfa = vikisozluk(sirali)
    cozum = {k: coz(sayfa[k]) for k in sirali if k in sayfa}
    kokler = {z["kok"][0] for z in cozum.values() if z["kok"]}
    ek = vikisozluk([k for k in kokler if k not in sayfa]) if kokler else {}
    yeni, gorulen = [], set()
    for k in sirali:
        if k not in cozum:
            continue
        lemma, z = k, cozum[k]
        if z["kok"]:
            lemma = z["kok"][0]
            ham = ek.get(lemma) or sayfa.get(lemma)
            if not ham:
                continue
            z = coz(ham)
        if lemma.lower() in bilinen_bicimler:
            paketten.setdefault(bilinen_bicimler[lemma.lower()], adaylar[k])
            continue
        if lemma in gorulen or lemma.lower() in SIK or not z["tr"]:
            continue
        kelime = {"id": "v-" + lemma, "de": lemma, "tr": ", ".join(z["tr"]), "konu": "video",
                  "cumleler": [{"de": adaylar[k], "tr": ""}], "kaynak": "vikisozluk"}
        turler = z["turler"]
        if "Substantiv" in turler and z["artikel"] and lemma[0].isupper():
            kelime.update(tur="isim", artikel="/".join(z["artikel"]), cogul=(z["cogul"] or ["—"])[0])
        elif "Verb" in turler and z["partizip"] and z["yardimci"]:
            yard = "/".join("ist" if y == "sein" else "hat" for y in z["yardimci"])
            kelime.update(tur="fiil", perfekt=yard + " " + z["partizip"][0], simdiki=(z["simdiki"] or [""])[0])
        elif set(turler) & {"Adjektiv", "Adverb"}:
            kelime.update(tur="diger")
        else:
            continue
        gorulen.add(lemma)
        yeni.append(kelime)
        if len(yeni) >= en_cok:
            break
    return paketten, yeni
