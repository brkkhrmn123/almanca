# Almanca Akış

## Aç
`baslat.cmd` dosyasına çift tıkla. Siyah pencere açık kaldığı sürece uygulama çalışır; tarayıcı kendiliğinden açılır (http://localhost:8787). Python dışında bir şey gerekmez.

## iPhone'da aç
1. iPhone ve bilgisayar aynı Wi-Fi'da olsun. Bilgisayarda VPN açıksa kapat ya da yerel ağa izin ver.
2. `baslat.cmd` ilk çalıştığında Windows Güvenlik Duvarı sorarsa **İzin ver**'e bas (bu bilgisayarda Python için izin zaten var).
3. Siyah pencerede "iPhone" satırındaki adresi Safari'ye yaz. Açılmazsa "olmazsa" satırındaki 192.168… adresini dene.
4. Paylaş → **Ana Ekrana Ekle**. Bundan sonra hep o simgeden aç: Safari ile ana ekran simgesi ilerlemeyi ayrı saklar.

Hep aynı adresi kullan; ilerleme adrese bağlıdır. Başka cihaza ya da adrese geçerken Menü → Yedek ile taşı.
Bilgisayar kapalıyken iPhone'da çalışmaz. Kalıcı HTTPS adresi 2. aşamada, mikrofonla birlikte gelecek.

## Dışarıda kullan: bilgisayarsız sürüm
`py -3 site_kur.py --yenile` komutu `site/` klasörüne sunucu istemeyen sürümü kurar. Bu proje GitHub'a konup **Settings → Pages → Source: GitHub Actions** seçilirse:
- Uygulama tek bir HTTPS adresinden açılır; bilgisayarın kapalı olabilir.
- `.github/workflows/yenile.yml` her sabah yeni Bundestag bölümlerini ekler ve yayınlar. YouTuber videoları zaten her açılışta kanalın güncel listesinden gelir.
- Kartlar internet yokken de açılır; videolar bağlantı ister.
- Adresi bilen herkes uygulamayı açabilir, ama ilerlemen yalnızca senin cihazında durur. `.env` ve `yerel/` yüklenmez.
- YouTube araması ve metin yapıştırma bu sürümde yoktur, bilgisayardaki sürümde vardır.

## YouTube anahtarı (isteğe bağlı, ücretsiz, kart istemez)
YouTuber ve Bundestag bölümleri anahtarsız gelir. Anahtar yalnızca konuya göre YouTube araması ekler.

1. https://console.cloud.google.com adresine Google hesabınla gir.
2. Üstteki proje menüsü → **Yeni proje** → ad ver → **Oluştur**, sonra o projeyi seç.
3. **API'ler ve Hizmetler → Kitaplık** → "YouTube Data API v3" → **Etkinleştir**.
4. **API'ler ve Hizmetler → Kimlik bilgileri → Kimlik bilgisi oluştur → API anahtarı**.
5. Anahtarın ayarlarında **API kısıtlamaları → Anahtarı kısıtla → YouTube Data API v3** → **Kaydet**.
6. `.env.example` dosyasını `.env` adıyla kopyala, anahtarı `YOUTUBE_API_KEY=` satırının sonuna yapıştır.
7. Siyah pencereyi kapat, `baslat.cmd` ile yeniden aç. Pencerede "YouTube araması: açık" yazmalı.

Anahtarı kimseyle, benimle de sohbette paylaşma. `.env` tarayıcıya verilmez ve `.gitignore` içindedir.
Günlük sınır 100 aramadır; uygulama 90'da durur ve akış kartlarla sürer.

## Klasörler
| Yer | Ne işe yarar |
|---|---|
| `icerik/kelimeler/*.json` | Kelime paketleri. Yeni paket koymak yeter, ilerleme silinmez |
| `icerik/*.json` | Cümle kurma, hata avı, sokak dili, dinleme, videolar, arama konuları |
| `web/js/kartlar.js` | Kart türleri. Yeni tür tek kayıtla eklenir |
| `sunucu.py`, `youtube.py`, `sozluk.py` | Yerel sunucu, video arama, sözlük denetimi |
| `yerel/` | Önbellek ve denetim raporu; yayınlanmaz |

## Denetle
- `py -3 -m unittest discover testler` — sunucu, video süzgeci ve içerik
- http://localhost:8787/testler.html — tekrar düzeni, dinleme farkı, cümle sıraları
- `py -3 araclar/dogrula.py --cumle` — kelimeleri ve cümleleri ikinci kaynaklardan yeniden denetler

## Kaynaklar ve nedenleri
- **Vikisözlük** (açık API, CC BY-SA): artikel, çoğul, Perfekt. Uyuşmayan iki kelime için **DWDS**.
- **Goethe-Zertifikat A1–B1 listeleri**, DWDS'nin açık API'sinden: yalnızca kelimelerin düzeyi. Listenin kendisi burada yok.
- **LanguageTool**: bütün Almanca cümlelerin dilbilgisi denetimi.
- **Vikipedi "Berliner Dialekt"** ve **Berlin.de**: Berlin ağzının ses kuralları ve kelimeleri.
- **Deutscher Bundestag** (video) ve **Open Parliament TV** (metin ve cümle zamanları, açık API): orijinal konuşma, resmî metniyle. Bundestag eğitim amaçlı kullanıma ve bölüm bölüm gösterime izin veriyor.
- **YouTuber kanalları** (`icerik/kanallar.json`): orijinal konuşma. Kanal eklemek için bir satır yeter. Liste resmî oynatıcıdan gelir; uzun videodan 2 dakikalık bölüm oynar.
- **YouTube ders kanalları**: Easy German (sokakta gerçek konuşma), Deutsche Welle (A2 dizisi, net konuşma), Dein Sprachcoach (kısaltılmış konuşma biçimleri).
- Örnek cümleler ve çevirileri bu uygulama için yazıldı, bir yerden kopyalanmadı.
