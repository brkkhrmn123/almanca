"""Almanca Akış sunucusu. Ek paket gerektirmez: py -3 sunucu.py
Yalnızca web/ klasörünü ve birleştirilmiş içeriği sunar; .env ve yerel/ dışarı verilmez."""
import argparse
import json
import mimetypes
import os
import re
import socket
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

import meclis
import sozluk
from youtube import YouTube

KLASOR = Path(__file__).resolve().parent
WEB, ICERIK, YEREL = KLASOR / "web", KLASOR / "icerik", KLASOR / "yerel"
MECLIS = YEREL / "meclis.json"
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("application/manifest+json", ".webmanifest")
EN_BUYUK_GOVDE = 400_000
CSP = ("default-src 'self'; script-src 'self' https://www.youtube.com; frame-src https://www.youtube.com; "
       "media-src https://cldf-od.r53.cdn.tv1.eu https://static.p.core.cdn.streamfarm.net; "
       "img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'")


def env_oku():
    """.env dosyası; aynı adlı ortam değişkeni varsa o geçerlidir."""
    degerler = {}
    try:
        for satir in (KLASOR / ".env").read_text("utf-8-sig").splitlines():
            if "=" in satir and not satir.lstrip().startswith("#"):
                ad, deger = satir.split("=", 1)
                degerler[ad.strip()] = deger.strip().strip("\"'")
    except OSError:
        pass
    return os.environ.get("YOUTUBE_API_KEY") or degerler.get("YOUTUBE_API_KEY", "")


def json_oku(yol):
    return json.loads(yol.read_text("utf-8"))


def icerik_yukle():
    """icerik/kelimeler/ altındaki her paket birleştirilir: yeni paket eklemek için dosya koymak yeter."""
    kelimeler, gorulen = [], set()
    for d in sorted((ICERIK / "kelimeler").glob("*.json")):
        for k in json_oku(d)["kelimeler"]:
            if k["id"] not in gorulen:
                gorulen.add(k["id"])
                kelimeler.append(k)
    return {"kelimeler": kelimeler, **{ad: json_oku(ICERIK / f"{ad}.json")
                                       for ad in ("cumleler", "hatalar", "sokak", "dinleme", "videolar", "konular", "kanallar")}}


def bicimler(kelimeler):
    """Paketteki kelimelerin metinde tanınacak biçimleri."""
    b = {}
    for k in kelimeler:
        if " " in k["de"].removeprefix("sich "):  # "sich Sorgen machen" yalnızca "gemacht" görünce tanınmaz
            continue
        ham = [k["de"].replace("sich ", ""), k.get("cogul", ""), k.get("perfekt", "").split(" ")[-1]]
        simdiki = k.get("simdiki", "").replace(" sich", "")
        if " " not in simdiki:
            ham.append(simdiki)
        for h in ham:
            if h and " " not in h and h != "—":
                b.setdefault(h.lower(), k["id"])
    return b


class Istek(BaseHTTPRequestHandler):
    server_version = "AlmancaAkis"
    protocol_version = "HTTP/1.1"
    icerik = {}
    yt = None

    def log_message(self, *a):
        pass

    def _yolla(self, kod, govde, tur="application/json; charset=utf-8"):
        if not isinstance(govde, bytes):
            govde = json.dumps(govde, ensure_ascii=False).encode("utf-8")
        self.send_response(kod)
        self.send_header("Content-Type", tur)
        self.send_header("Content-Length", str(len(govde)))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        # YouTube gömülü oynatıcısı sayfanın kökenini görmek ister (yoksa hata 153).
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Content-Security-Policy", CSP)
        self.end_headers()
        self.wfile.write(govde)

    def do_GET(self):
        yol = unquote(urlsplit(self.path).path)
        if yol == "/veri/icerik.json":
            return self._yolla(200, self.icerik)
        if yol == "/veri/meclis.json":
            return self._yolla(200, meclis.oku(MECLIS))
        if yol == "/api/durum":
            return self._yolla(200, {"anahtar": self.yt is not None})
        hedef = (WEB / (yol.lstrip("/") or "index.html")).resolve()
        if not hedef.is_relative_to(WEB) or not hedef.is_file():
            return self._yolla(404, {"hata": "Bulunamadı"})
        tur = mimetypes.guess_type(hedef.name)[0] or "application/octet-stream"
        if tur.startswith("text/"):
            tur += "; charset=utf-8"
        self._yolla(200, hedef.read_bytes(), tur)

    def do_POST(self):
        uzunluk = int(self.headers.get("Content-Length") or 0)
        if uzunluk > EN_BUYUK_GOVDE:
            self.close_connection = True
            return self._yolla(413, {"hata": "Metin çok uzun"})
        ham = self.rfile.read(uzunluk)
        # Başka bir site tarayıcı üzerinden kotayı harcayamasın.
        if not self.headers.get("Content-Type", "").startswith("application/json"):
            return self._yolla(415, {"hata": "JSON bekleniyor"})
        try:
            g = json.loads(ham)
            if not isinstance(g, dict):
                raise ValueError
            if self.path == "/api/videolar":
                if not self.yt:
                    return self._yolla(200, {"videolar": [], "anahtarYok": True})
                return self._yolla(200, self.yt.getir(
                    [str(x) for x in g.get("gorulen", [])], float(g.get("duzey", 1)),
                    dict(g.get("agirlik", {})), [str(x) for x in g.get("engelliKanal", [])]))
            if self.path == "/api/metin":
                paketten, yeni = sozluk.metinden_kelimeler(str(g.get("metin", "")), bicimler(self.icerik["kelimeler"]))
                return self._yolla(200, {"paketten": paketten, "yeni": yeni})
        except (ValueError, TypeError):
            return self._yolla(400, {"hata": "Geçersiz istek"})
        except OSError:
            return self._yolla(502, {"hata": "Vikisözlük'e şu an ulaşılamıyor"})
        self._yolla(404, {"hata": "Bulunamadı"})


def meclisi_taze_tut(bicim):
    """Sunucu açık kaldıkça Bundestag bölümlerini günde bir yeniler."""
    while True:
        if time.time() - meclis.oku(MECLIS)["alindi"] > 20 * 3600:
            try:
                meclis.guncelle(MECLIS, bicim)
            except Exception as h:  # yenileme bozulsa da uygulama açık kalır
                print(f"  Bundestag yenilenemedi: {type(h).__name__}", flush=True)
        meclis.kelimeleri_tamamla(MECLIS, bicim, sure=1200)
        time.sleep(3600)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    a = argparse.ArgumentParser()
    a.add_argument("--port", type=int, default=8787)
    a.add_argument("--ag", action="store_true", help="aynı Wi-Fi'daki telefonlara da aç")
    a.add_argument("--tarayici-acma", action="store_true")
    s = a.parse_args()
    Istek.icerik = icerik_yukle()
    anahtar = env_oku()
    if anahtar:
        Istek.yt = YouTube(anahtar, Istek.icerik["konular"], YEREL)
    try:
        sunucu = ThreadingHTTPServer(("0.0.0.0" if s.ag else "127.0.0.1", s.port), Istek)
    except OSError:
        sys.exit(f"{s.port} numaralı port dolu. Uygulama zaten açık olabilir: http://localhost:{s.port}")
    threading.Thread(target=meclisi_taze_tut, args=(bicimler(Istek.icerik["kelimeler"]),), daemon=True).start()
    print(f"\n  Almanca Akış çalışıyor\n\n  Bu bilgisayar : http://localhost:{s.port}")
    if s.ag:
        print(f"  iPhone        : http://{socket.gethostname().lower()}.local:{s.port}")
        for ip in sorted({x[4][0] for x in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)}):
            if re.match(r"192\.168\.|172\.(1[6-9]|2\d|3[01])\.|10\.", ip):
                print(f"  olmazsa       : http://{ip}:{s.port}")
    print(f"\n  YouTube araması: {'açık' if anahtar else 'kapalı (anahtar yok, hazır videolar kullanılıyor)'}")
    print("  Kapatmak için bu pencereyi kapat.\n", flush=True)
    if not s.tarayici_acma:
        threading.Timer(0.6, webbrowser.open, [f"http://localhost:{s.port}"]).start()
    try:
        sunucu.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
