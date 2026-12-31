"""YouTube Data API ile video arama. Anahtar yalnızca bu süreçte kalır.
Günlük sınır: 100 arama (search.list). API verisi en çok 25 gün saklanır (kural: 30 gün)."""
import json
import random
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

KOK = "https://www.googleapis.com/youtube/v3/"
GUN = 86400
SAKLAMA = 25 * GUN
ARAMA_SINIRI = 90          # 100'lük sınıra pay bırakır
HAVUZ_ALT_SINIR = 6
EN_UZUN = 8 * 60

ALMANCA = set("der die das und ist nicht ich du wir ihr sie ein eine mit für auf im von zu wie was so auch deutsch "
              "lernen wenn weil über beim zum zur den dem man mehr nur noch heute warum".split())

# Düzey 0-3: "kolay" dedikçe artar, "zor" dedikçe azalır.
DUZEY_EKI = ["Deutsch lernen A2 langsam", "Deutsch lernen A2 B1", "Deutsch lernen B1 B2", ""]


class KotaBitti(Exception):
    pass


class ApiHatasi(Exception):
    pass


def sure_sn(iso):
    m = re.fullmatch(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", iso or "")
    if not m:
        return 0
    g, s, d, sn = (int(x or 0) for x in m.groups())
    return g * GUN + s * 3600 + d * 60 + sn


def almanca_mi(snippet):
    ses = (snippet.get("defaultAudioLanguage") or "").lower()
    if ses:
        return ses.startswith("de")
    metin = (snippet.get("title", "") + " " + snippet.get("description", "")[:600]).lower()
    kelimeler = re.findall(r"[a-zäöüß]+", metin)
    if len(kelimeler) < 5:
        return False
    return sum(k in ALMANCA for k in kelimeler) / len(kelimeler) >= 0.16


def uygun_mu(v):
    sn, d, ay = v.get("snippet", {}), v.get("status", {}), v.get("contentDetails", {})
    bolge = ay.get("regionRestriction", {})
    if "DE" in bolge.get("blocked", []) or ("allowed" in bolge and "DE" not in bolge["allowed"]):
        return False
    if ay.get("contentRating", {}).get("ytRating") == "ytAgeRestricted":
        return False
    return (d.get("embeddable") is True and d.get("privacyStatus") == "public"
            and sn.get("liveBroadcastContent", "none") == "none"
            and 8 <= sure_sn(ay.get("duration")) <= EN_UZUN and almanca_mi(sn))


class YouTube:
    def __init__(self, anahtar, konular, klasor: Path, simdi=time.time):
        self.anahtar, self.konular, self.simdi = anahtar, konular, simdi
        self.dosya = klasor / "video-onbellek.json"
        self.kilit = threading.Lock()
        self.durum = {"videolar": {}, "sayfalar": {}, "gun": "", "arama": 0, "bitti": False}
        try:
            self.durum.update(json.loads(self.dosya.read_text("utf-8")))
        except (OSError, ValueError):
            pass

    def _kaydet(self):
        self.dosya.parent.mkdir(exist_ok=True)
        gecici = self.dosya.with_suffix(".tmp")
        gecici.write_text(json.dumps(self.durum, ensure_ascii=False), "utf-8")
        gecici.replace(self.dosya)

    def _gunu_yenile(self):
        # Kota Pasifik saatiyle gece yarısı sıfırlanır; UTC-8 yazın en fazla 1 saat geç kalır.
        gun = time.strftime("%Y-%m-%d", time.gmtime(self.simdi() - 8 * 3600))
        if gun != self.durum["gun"]:
            self.durum.update(gun=gun, arama=0, bitti=False)
        sinir = self.simdi() - SAKLAMA
        self.durum["videolar"] = {k: v for k, v in self.durum["videolar"].items() if v["alindi"] > sinir}
        self.durum["sayfalar"] = {k: v for k, v in self.durum["sayfalar"].items() if v["alindi"] > sinir}

    def _iste(self, yol, **p):
        url = KOK + yol + "?" + urllib.parse.urlencode(p)
        # Anahtar adreste değil başlıkta gider; böylece hata iletilerine sızmaz.
        istek = urllib.request.Request(url, headers={"X-Goog-Api-Key": self.anahtar})
        try:
            with urllib.request.urlopen(istek, timeout=15) as y:
                return json.load(y)
        except urllib.error.HTTPError as h:
            try:
                hata = json.load(h).get("error", {})
                neden = (hata.get("errors") or [{}])[0].get("reason", "")
            except ValueError:
                neden = ""
            if neden in ("quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded") or h.code == 429:
                raise KotaBitti() from None
            if h.code in (400, 401, 403):
                raise ApiHatasi("YouTube anahtarı geçersiz ya da YouTube Data API etkin değil") from None
            raise ApiHatasi(f"YouTube {h.code} {neden}".strip()) from None
        except (urllib.error.URLError, TimeoutError, ValueError):
            raise ApiHatasi("YouTube'a ulaşılamadı") from None

    def _ara(self, konu, duzey):
        sorgu = (random.choice(konu["sorgular"]) + " " + DUZEY_EKI[duzey]).strip()
        sayfa = self.durum["sayfalar"].get(sorgu, {}).get("jeton")
        p = dict(part="id", type="video", q=sorgu, maxResults=25, relevanceLanguage="de", regionCode="DE",
                 videoEmbeddable="true", videoSyndicated="true", videoDuration="short", safeSearch="strict")
        if sayfa:
            p["pageToken"] = sayfa
        self.durum["arama"] += 1
        yanit = self._iste("search", **p)
        self.durum["sayfalar"][sorgu] = {"jeton": yanit.get("nextPageToken"), "alindi": self.simdi()}
        kimlikler = [o["id"]["videoId"] for o in yanit.get("items", []) if o.get("id", {}).get("videoId")]
        if not kimlikler:
            return
        ayrinti = self._iste("videos", part="snippet,contentDetails,status,player", id=",".join(kimlikler),
                             maxHeight=720)
        for v in ayrinti.get("items", []):
            if not uygun_mu(v):
                continue
            oy = v.get("player", {})
            dikey = int(oy.get("embedHeight") or 0) > int(oy.get("embedWidth") or 0)
            self.durum["videolar"][v["id"]] = {
                "id": v["id"], "baslik": v["snippet"]["title"], "kanal": v["snippet"]["channelTitle"],
                "sure": sure_sn(v["contentDetails"]["duration"]), "konu": konu["id"], "duzey": duzey,
                "dikey": dikey, "alindi": self.simdi(),
            }

    def getir(self, gorulen, duzey, agirlik, engelli_kanal, adet=6):
        """Görülmemiş videoları döndürür; havuz azaldıysa önce yeni arama yapar."""
        with self.kilit:
            self._gunu_yenile()
            gorulen, hata = set(gorulen), None
            duzey = max(0, min(3, int(round(duzey))))

            def havuz():
                return [v for v in self.durum["videolar"].values()
                        if v["id"] not in gorulen and v["kanal"] not in engelli_kanal and abs(v["duzey"] - duzey) <= 1]

            for _ in range(3):
                if len(havuz()) >= HAVUZ_ALT_SINIR or self.durum["bitti"] or self.durum["arama"] >= ARAMA_SINIRI:
                    break
                w = [max(0.1, float(agirlik.get(k["id"], 1))) for k in self.konular]
                try:
                    self._ara(random.choices(self.konular, w)[0], duzey)
                except KotaBitti:
                    self.durum["bitti"] = True
                except ApiHatasi as h:
                    hata = str(h)
                    break
            self._kaydet()
            adaylar = havuz()

            def puan(v):  # kısa, düzeye yakın ve sevilen konu önce; biraz rastgelelik
                return (v["sure"] / 120 + abs(v["duzey"] - duzey) - float(agirlik.get(v["konu"], 1)) + random.random())
            adaylar.sort(key=puan)
            kota = self.durum["bitti"] or self.durum["arama"] >= ARAMA_SINIRI
            return {"videolar": [{k: d for k, d in v.items() if k != "alindi"} for v in adaylar[:adet]],
                    "kotaBitti": kota, "hata": hata}
