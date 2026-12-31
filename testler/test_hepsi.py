"""py -3 -m unittest discover testler   (ağ gerektirmez)"""
import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK))
import meclis  # noqa: E402
import site_kur  # noqa: E402
import sozluk  # noqa: E402
import sunucu  # noqa: E402
import youtube  # noqa: E402

KONULAR = [{"id": "ev", "ad": "Ev", "sorgular": ["Wohnung"]}]


def video(kimlik, **d):
    v = {"id": kimlik,
         "snippet": {"title": "Wohnung finden", "description": "", "channelTitle": d.get("kanal", "K"),
                     "defaultAudioLanguage": d.get("dil", "de"), "liveBroadcastContent": "none"},
         "status": {"embeddable": d.get("gomulur", True), "privacyStatus": "public"},
         "contentDetails": {"duration": d.get("sure", "PT45S"), **d.get("ek", {})},
         "player": {"embedWidth": "405", "embedHeight": "720"}}
    if d.get("dil") == "":
        del v["snippet"]["defaultAudioLanguage"]
        v["snippet"]["title"] = d["baslik"]
    return v


class YouTubeTesti(unittest.TestCase):
    def kur(self, videolar, simdi=None):
        self.klasor = tempfile.TemporaryDirectory()
        self.addCleanup(self.klasor.cleanup)
        self.saat = simdi or [1_800_000_000.0]
        yt = youtube.YouTube("ANAHTAR", KONULAR, Path(self.klasor.name), lambda: self.saat[0])
        self.istekler = []

        def iste(yol, **p):
            self.istekler.append((yol, p))
            if yol == "search":
                return {"items": [{"id": {"videoId": v["id"]}} for v in videolar], "nextPageToken": f"S{len(self.istekler)}"}
            return {"items": videolar}
        yt._iste = iste
        return yt

    def test_suzgec(self):
        yt = self.kur([video("iyi"), video("ingilizce", dil="en"), video("gomulmez", gomulur=False), video("uzun", sure="PT20M"),
                       video("yasak", ek={"regionRestriction": {"blocked": ["DE"]}}),
                       video("yazi-de", dil="", baslik="Wie man eine Wohnung in der Stadt findet und was ist wichtig"),
                       video("yazi-en", dil="", baslik="Learn German fast with these easy phrases today")])
        self.assertEqual({v["id"] for v in yt.getir([], 1, {}, [])["videolar"]}, {"iyi", "yazi-de"})
        self.assertTrue(yt.durum["videolar"]["iyi"]["dikey"])

    def test_gorulen_ve_engelli_kanal_gelmez(self):
        yt = self.kur([video("a"), video("b", kanal="X"), video("c")])
        self.assertEqual([v["id"] for v in yt.getir(["a"], 1, {}, ["X"])["videolar"]], ["c"])

    def test_arama_ayarlari_ve_sayfalama(self):
        yt = self.kur([video("a")])
        yt.getir([], 1, {}, [])
        aramalar = [p for y, p in self.istekler if y == "search"]
        self.assertEqual(len(aramalar), 3)
        self.assertEqual((aramalar[0]["videoEmbeddable"], aramalar[0]["videoDuration"], aramalar[0]["relevanceLanguage"]), ("true", "short", "de"))
        self.assertIn("pageToken", aramalar[1])

    def test_kota_bitince_durur_ertesi_gun_acilir(self):
        yt = self.kur([])

        def bitti(*a, **k):
            self.istekler.append(a)
            raise youtube.KotaBitti()
        yt._iste = bitti
        self.assertTrue(yt.getir([], 1, {}, [])["kotaBitti"])
        yt.getir([], 1, {}, [])
        self.assertEqual(len(self.istekler), 1)
        self.saat[0] += 86400
        yt.getir([], 1, {}, [])
        self.assertEqual(len(self.istekler), 2)

    def test_api_verisi_30_gunu_asmaz(self):
        yt = self.kur([video("a")])
        yt.getir([], 1, {}, [])
        yt._ara = lambda *a: None
        self.saat[0] += 26 * 86400
        self.assertEqual(yt.getir([], 1, {}, [])["videolar"], [])


class SunucuTesti(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sunucu.Istek.icerik = sunucu.icerik_yukle()
        cls.s = ThreadingHTTPServer(("127.0.0.1", 0), sunucu.Istek)
        threading.Thread(target=cls.s.serve_forever, daemon=True).start()
        cls.kok = f"http://127.0.0.1:{cls.s.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.s.shutdown()
        cls.s.server_close()

    def kod(self, yol, veri=None, tur="application/json"):
        i = urllib.request.Request(self.kok + yol, data=veri, headers={"Content-Type": tur} if veri is not None else {})
        try:
            with urllib.request.urlopen(i) as y:
                return y.status
        except urllib.error.HTTPError as h:
            h.close()
            return h.code

    def test_gizli_dosyalar_verilmez(self):
        for yol in ("/.env", "/../.env", "/%2e%2e/.env", "/..%5c.env", "/../yerel/video-onbellek.json", "/sunucu.py", "/js"):
            self.assertEqual(self.kod(yol), 404, yol)
        self.assertEqual(self.kod("/"), 200)

    def test_bozuk_istek(self):
        self.assertEqual(self.kod("/api/videolar", b"[]"), 400)
        self.assertEqual(self.kod("/api/videolar", b"{}", "text/plain"), 415)
        self.assertEqual(self.kod("/api/videolar", b"{}"), 200)


class SozlukTesti(unittest.TestCase):
    def test_coz(self):
        z = sozluk.coz("== x ({{Sprache|Deutsch}}) ==\n=== {{Wortart|Verb|Deutsch}} ===\n{{Deutsch Verb Übersicht\n|Präsens_er, sie, es=geht\n"
                       "|Partizip II=gegangen\n|Hilfsverb=sein\n}}\n*{{tr}}: [1] {{Ü|tr|gitmek}}\n== x ({{Sprache|Englisch}}) ==\n|Partizip II=yanlis\n")
        self.assertEqual((z["partizip"], z["yardimci"], z["tr"]), (["gegangen"], ["sein"], ["gitmek"]))

    def test_altyazi_damgalari_atilir(self):
        self.assertEqual(sozluk.cumlelere_bol("1\n00:00:01,000 --> 00:00:02,000\nIch gehe\nnach Hause. Tschüss!"), ["Ich gehe nach Hause.", "Tschüss!"])


def konusma(kimlik, grup="A", video="https://cldf-od.r53.cdn.tv1.eu/x.mp4", ara=None):
    cumle = [{"text": f"Das ist hier der Satz {i}.", "timeStart": str(i * 6), "timeEnd": str(i * 6 + 6)} for i in range(40)]
    govde = [{"type": "speech", "speakerstatus": "main-speaker", "speaker": "P", "sentences": cumle[:ara or 40]}]
    if ara:
        govde += [{"type": "speech", "speakerstatus": "president", "speaker": "B", "sentences": cumle[ara:ara + 1]},
                  {"type": "speech", "speakerstatus": "main-speaker", "speaker": "P", "sentences": cumle[ara + 1:]}]
    return {"id": kimlik, "attributes": {"aligned": True, "public": True, "videoFileURI": video, "audioFileURI": video,
                                         "dateStart": "2026-12-10T10:00:00", "textContents": [{"type": "proceedings", "textBody": govde}]},
            "relationships": {"people": {"data": [{"attributes": {"label": "P", "faction": {"label": grup}}}]}}}


class MeclisTesti(unittest.TestCase):
    def test_bolum_suresi_ve_kesintisizlik(self):
        k = meclis.kayittan(konusma("1", ara=20), "ev")
        self.assertTrue(40 <= k["sure"] <= 120)
        self.assertGreaterEqual(k["bas"], 7)
        self.assertFalse(k["bas"] < 20 * 6 < k["son"] - 1)  # başkanın sözü bölümün içinde kalmaz

    def test_sozcuk_bolumde_gecmeli(self):
        self.assertIsNotNone(meclis.kayittan(konusma("1"), "ev", "Satz"))
        self.assertIsNone(meclis.kayittan(konusma("1"), "ev", "Miete"))

    def test_yabanci_adres_alinmaz(self):
        for u in ("https://ornek.com/x.mp4", "http://cldf-od.r53.cdn.tv1.eu/x.mp4", None):
            self.assertIsNone(meclis.kayittan(konusma("1", video=u), "ev"))

    def test_partiler_dengeli_ve_hata_listeyi_silmez(self):
        asil = meclis.ARAMALAR
        with tempfile.TemporaryDirectory() as t:
            d = Path(t) / "m.json"
            veri = [konusma(f"a{i}", "A") for i in range(20)] + [konusma("b", "B"), konusma("c", "C")]
            meclis.ARAMALAR = {"ev": ["Satz"]}
            self.addCleanup(setattr, meclis, "ARAMALAR", asil)
            meclis.guncelle(d, {}, lambda s: veri)
            ilk = meclis.oku(d)["bolumler"]
            self.assertLessEqual({"B", "C"}, {k["grup"] for k in ilk})

            def bozuk(s):
                raise OSError()
            meclis.guncelle(d, {}, bozuk)
            self.assertEqual(meclis.oku(d)["bolumler"], ilk)

            def sinirli(k, b, n=[0]):
                n[0] += 1
                if n[0] > 2:
                    raise OSError()
                k["yeni"] = []
            self.assertEqual(meclis.kelimeleri_tamamla(d, {}, sinirli, ara_ver=0), len(ilk) - 2)

    def test_site_gizli_dosya_icermez(self):
        with tempfile.TemporaryDirectory() as t:
            s = site_kur.kur(Path(t) / "s", Path(t) / "yok.json")
            adlar = {str(f.relative_to(s)).replace("\\", "/") for f in s.rglob("*") if f.is_file()}
            self.assertFalse([a for a in adlar if ".env" in a or "yerel" in a or a.endswith(".py")])
            sw = (s / "sw.js").read_text("utf-8")
            for a in adlar - {"sw.js", "index.html"}:  # internetsiz açılış için hepsi listede
                self.assertTrue(a in sw or f'"{Path(a).stem}"' in sw, a)
            self.assertNotIn('"duzey": "A', (s / "veri" / "icerik.json").read_text("utf-8"))


class IcerikTesti(unittest.TestCase):
    def setUp(self):
        self.i = sunucu.icerik_yukle()

    def test_kelimeler(self):
        konular = {k["id"] for k in self.i["konular"]}
        self.assertGreaterEqual(len(self.i["kelimeler"]), 150)
        for k in self.i["kelimeler"]:
            with self.subTest(k["de"]):
                self.assertGreaterEqual(len(k["cumleler"]), 3)
                self.assertTrue(all(c["de"] and c["tr"] for c in k["cumleler"]))
                self.assertIn(k["konu"], konular)
                self.assertIn(k["kancaTuru"], ("uydurma", "yapi"))
                if k["tur"] == "isim":
                    self.assertIn(k["artikel"], ("der", "die", "das"))
                    self.assertTrue(k["cogul"])
                if k["tur"] == "fiil":
                    self.assertRegex(k["perfekt"], r"^(hat|ist) ")

    def test_kimlikler_tekil(self):
        for ad in ("cumleler", "hatalar", "sokak", "dinleme", "videolar", "konular", "kanallar"):
            kimlik = [x["id"] for x in self.i[ad]]
            self.assertEqual(len(kimlik), len(set(kimlik)), ad)

    def test_cumleler_ve_hatalar(self):
        for c in self.i["cumleler"]:
            for z in c["cozumler"]:
                self.assertEqual(sorted(z), list(range(len(c["parcalar"]))))
        for x in self.i["hatalar"]:
            self.assertNotIn(x["yanlis"], x["dogrular"])


if __name__ == "__main__":
    unittest.main()
