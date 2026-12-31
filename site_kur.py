"""Bilgisayarsız çalışan sürümü site/ klasörüne kurar: py -3 site_kur.py [--yenile]
--yenile: Bundestag bölümlerini de tazeler (GitHub'daki günlük iş bunu kullanır). .env ve yerel/ siteye girmez."""
import json
import shutil
import sys
from pathlib import Path

import meclis
import sunucu

KLASOR = Path(__file__).resolve().parent
SITE, LISTE = KLASOR / "site", KLASOR / "icerik" / "meclis.json"


def kur(hedef=SITE, liste=LISTE, yenile=False):
    icerik = sunucu.icerik_yukle()
    if yenile:
        eklenen, hatalar = meclis.guncelle(liste, sunucu.bicimler(icerik["kelimeler"]))
        print(f"Bundestag: {eklenen} yeni bölüm", *hatalar, sep="\n  ")
        print("Kelimesi sonraki tura kalan:", meclis.kelimeleri_tamamla(liste, sunucu.bicimler(icerik["kelimeler"]), sure=900))
    for k in icerik["kelimeler"]:
        k.pop("duzey", None)  # düzeyler Goethe listelerinden; yayınlanmaz
    if hedef.exists():
        shutil.rmtree(hedef)
    shutil.copytree(sunucu.WEB, hedef, ignore=shutil.ignore_patterns("testler*"))
    (hedef / "veri").mkdir()
    (hedef / "veri" / "icerik.json").write_text(json.dumps(icerik, ensure_ascii=False), "utf-8")
    (hedef / "veri" / "meclis.json").write_text(json.dumps(meclis.oku(liste), ensure_ascii=False), "utf-8")
    return hedef


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    print("Hazır:", kur(yenile="--yenile" in sys.argv))
