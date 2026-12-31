import { h, dugme, bildir, sesDugmesi } from "./arac.js";
import { durum, kaydet, bugun, yedekMetni, yedektenYukle, kayitHatasi } from "./depo.js";
import { icerik, icerikAta, kelimeBul, kelimeAyrintisi, KURAL } from "./kartlar.js";
import { videoDurumu, hazirVideolariEkle, kuyruguDoldur, meclisiYenile } from "./video.js";
import { baslat, duraklat, surdur, sonrakineGit, metinHazir } from "./akis.js";

const $ = (id) => document.getElementById(id);
const menu = $("menu"), akis = $("akis"), ozet = $("ozet");

function temaUygula() {
  const t = durum.ayar.tema;
  if (t === "otomatik") delete document.documentElement.dataset.tema; else document.documentElement.dataset.tema = t;
}

// ---- Üst satır ve 10 dakikalık özet
const OZET_ARASI = 600;
let sure = 0, onceki = { ...bugun() };
function sayac() {
  const g = bugun(), t = g.dogru + g.yanlis;
  $("sayac").textContent = kayitHatasi ? "Dikkat: ilerleme kaydedilemiyor" : `Bugün ${g.kart} kart` + (t ? ` · %${Math.round((g.dogru / t) * 100)} doğru` : "");
}
function ozetGoster() {
  const g = bugun(), f = (a) => Math.max(0, g[a] - (onceki[a] ?? 0));
  const d = f("dogru"), y = f("yanlis");
  const parca = [`${f("kart")} kart`, d + y ? `${d + y} cevabın ${d} tanesi doğru` : null, `${f("yeni")} yeni kelime`, `${f("video")} video`].filter(Boolean);
  ozet.replaceChildren(h("div", {}, h("p", {}, h("b", {}, "Son 10 dakika: "), parca.join(", ") + "."), h("button", { type: "button", onclick: () => { ozet.hidden = true; } }, "Kapat")));
  ozet.hidden = false;
  onceki = { ...g };
}
setInterval(() => {
  sayac();
  if (document.hidden) return;
  if (++sure % 60 === 0) { bugun().dakika++; kaydet(); }
  if (sure % OZET_ARASI === 0) ozetGoster();
}, 1000);

// ---- Menü
function menuyuKapat() {
  menu.hidden = true;
  akis.hidden = false;
  document.body.classList.remove("menude");
  $("menuAc").textContent = "Menü";
  surdur();
}
function menuyuAc(video) {
  duraklat();
  document.body.classList.add("menude");
  ozet.hidden = true;
  akis.hidden = true; // oynatıcının üstüne pencere açılmaz, akış tamamen kalkar
  $("menuAc").textContent = "Akışa dön";
  menu.hidden = false;
  menuCiz(video);
  menu.scrollTop = 0;
}
$("menuAc").addEventListener("click", () => (menu.hidden ? menuyuAc() : menuyuKapat()));

const bolum = (baslik, ...c) => h("section", {}, h("h2", {}, baslik), c);

function anahtarAdi(a) {
  const [tur, id] = [a.slice(0, a.indexOf(":")), a.slice(a.indexOf(":") + 1)];
  if (tur === "kelime") { const k = kelimeBul(id); return k ? { tur, k, ad: (k.artikel ? k.artikel + " " : "") + k.de, alt: k.tr } : null; }
  if (durum.videoAdlari[a]) return { tur, ...durum.videoAdlari[a] };
  if (tur === "video") { const v = icerik.videolar.find((x) => x.id === id); return { tur, ad: v?.baslik ?? "YouTube videosu", alt: "Video", url: "https://www.youtube.com/watch?v=" + id }; }
  const x = { cumle: icerik.cumleler, hata: icerik.hatalar, sokak: icerik.sokak, dinleme: icerik.dinleme }[tur]?.find((y) => y.id === id);
  if (!x) {
    const m = tur === "dinleme" && id.match(/^(.*)-(\d+)$/), c = m && kelimeBul(m[1])?.cumleler[m[2]];
    return c ? { tur, ad: c.de, alt: c.tr } : null;
  }
  if (tur === "cumle") return { tur, ad: [x.on, ...x.cozumler[0].map((i) => x.parcalar[i])].filter(Boolean).join(" ") + x.son, alt: x.tr };
  if (tur === "hata") return { tur, ad: x.dogrular[0], alt: x.aciklama };
  if (tur === "sokak") return { tur, ad: `${x.standart} → ${x.sokak}`, alt: x.tr };
  return { tur, ad: x.de, alt: x.tr };
}

function kayitListesi(kaynak, dugmeAdi, bosMetin, onEk = "") {
  const liste = h("ul", { class: "liste" });
  const ciz = () => {
    const l = Object.keys(kaynak).sort((a, b) => kaynak[b] - kaynak[a]).map((id) => [id, anahtarAdi(onEk + id)]).filter((x) => x[1]);
    liste.replaceChildren(...(l.length ? l.map(([id, a]) => h("li", {},
      a.k ? h("details", {}, h("summary", { lang: "de" }, a.ad), kelimeAyrintisi(a.k))
        : h("div", {}, h("p", { lang: "de" }, a.url ? h("a", { href: a.url, target: "_blank", rel: "noopener" }, a.ad) : a.ad), h("p", { class: "ceviri" }, a.alt)),
      a.k || a.url || a.tur === "sokak" ? null : sesDugmesi(a.ad),
      h("button", { type: "button", onclick: () => { delete kaynak[id]; kaydet(); ciz(); } }, dugmeAdi))) : [h("li", {}, h("p", { class: "ceviri" }, bosMetin))]));
  };
  ciz();
  return liste;
}

function metinBolumu(video) {
  const alan = h("textarea", { rows: 6, lang: "de", "aria-label": "Almanca metin", placeholder: "Almanca metni buraya yapıştır" });
  const sonuc = h("div", { role: "status" });
  const gonder = dugme("Kelimeleri çıkar", async () => {
    if (alan.value.trim().length < 20) return sonuc.replaceChildren(h("p", {}, "Biraz daha uzun bir metin yapıştır."));
    gonder.disabled = true;
    sonuc.replaceChildren(h("p", { class: "ceviri" }, "Kelimeler sözlükte denetleniyor…"));
    try {
      const y = await fetch("api/metin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ metin: alan.value }) });
      const v = await y.json();
      if (!y.ok) throw new Error(v.hata);
      for (const k of v.yeni) durum.ekKelimeler[k.id] = durum.ekKelimeler[k.id] ?? k;
      const idler = [...v.yeni.map((k) => k.id), ...Object.keys(v.paketten)].filter((id) => !durum.bilinen[id]);
      durum.oncelik = [...new Set([...idler, ...durum.oncelik])].slice(0, 60);
      if (video) durum.metinler[video.id] = idler;
      kaydet();
      if (idler.length) metinHazir(video?.id);
      sonuc.replaceChildren(h("p", {}, idler.length ? `${idler.length} kelime bulundu, sıradaki kelime kartlarında öne alındı:` : "Bu metinde uygun yeni kelime bulunamadı."),
        h("p", { lang: "de" }, idler.map((id) => kelimeBul(id)?.de).filter(Boolean).join(", ")));
      alan.value = "";
    } catch (e) {
      sonuc.replaceChildren(h("p", {}, (e.message && !/fetch|JSON/i.test(e.message) ? e.message : "Sunucuya ulaşılamadı") + ". Metnin duruyor, yeniden deneyebilirsin."));
    }
    gonder.disabled = false;
  }, "ana");
  return bolum(video ? "Bu videonun metni" : "Metin yapıştır",
    video ? h("p", { lang: "de" }, video.baslik) : null,
    h("p", { class: "ceviri" }, "Yalnızca kullanma hakkın olan bir metni yapıştır. Metin bu bilgisayardaki sunucuda işlenir ve saklanmaz; anlam ve artikel için tek tek kelimeler Vikisözlük'e sorulur. Bulunan kelimenin geçtiği cümle bu cihazda kalır."),
    alan, gonder, sonuc);
}

function yedekBolumu() {
  const alan = h("textarea", { rows: 3, "aria-label": "Yedek metni", placeholder: "Yedek metnini buraya yapıştır" });
  const yukle = (m) => { try { yedektenYukle(m); location.reload(); } catch (e) { bildir(e.message); } };
  const dosya = h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: async (e) => {
    const d = e.target.files[0];
    if (d && confirm("Bu cihazdaki ilerlemenin yerine yedekteki geçecek. Sürdürülsün mü?")) yukle(await d.text());
    e.target.value = "";
  } });
  return bolum("Yedek",
    h("p", { class: "ceviri" }, "İlerlemen yalnızca bu cihazda durur. Safari uzun süre açılmayan sitelerin verisini silebilir; haftada bir yedek al."),
    h("div", { class: "eylem" },
      dugme("Dosya olarak indir", () => {
        const u = URL.createObjectURL(new Blob([yedekMetni()], { type: "application/json" }));
        const a = h("a", { href: u, download: `almanca-yedek-${new Date().toISOString().slice(0, 10)}.json` });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(u), 10000);
      }, "ana"),
      dugme("Metin olarak kopyala", async () => {
        const m = yedekMetni();
        try { await navigator.clipboard.writeText(m); } catch { alan.value = m; alan.select(); document.execCommand("copy"); alan.value = ""; }
        bildir("Yedek kopyalandı.");
      })),
    dosya, alan,
    h("div", { class: "eylem" }, dugme("Dosyadan geri yükle", () => dosya.click()),
      dugme("Metinden geri yükle", () => { if (alan.value.trim() && confirm("Bu cihazdaki ilerlemenin yerine yedekteki geçecek. Sürdürülsün mü?")) yukle(alan.value); })));
}

function menuCiz(video) {
  const g = bugun(), t = Object.values(durum.tekrar);
  const satirlar = [["Bugün", `${g.kart} kart, ${g.video} video, ${g.dakika} dk`], ["Öğrenilen kelime", t.length], ["Yerleşen (bir haftayı aştı)", t.filter((x) => x.k >= 4).length], ["Bildiğin için çıkarılan", Object.keys(durum.bilinen).length]];
  const kurallar = Object.entries(durum.kurallar).filter(([k, x]) => KURAL[k] && x.d + x.y).sort((a, b) => b[1].y / (b[1].d + b[1].y) - a[1].y / (a[1].d + a[1].y));
  const tablo = (l) => h("table", { class: "tablo" }, h("tbody", {}, l.map(([a, d]) => h("tr", {}, h("th", { scope: "row" }, a), h("td", {}, String(d))))));
  const oynat = h("input", { type: "checkbox", checked: durum.ayar.otomatikOynat, onchange: (e) => { durum.ayar.otomatikOynat = e.target.checked; kaydet(); } });
  const tema = h("select", { onchange: (e) => { durum.ayar.tema = e.target.value; kaydet(); temaUygula(); } },
    [["otomatik", "Cihaza göre"], ["acik", "Açık"], ["koyu", "Koyu"]].map(([d, ad]) => h("option", { value: d, selected: durum.ayar.tema === d }, ad)));
  menu.replaceChildren(...[
    video ? metinBolumu(video) : null,
    bolum("İlerleme", tablo(satirlar), kurallar.length ? [h("h2", {}, "Hata payın"), tablo(kurallar.map(([k, x]) => [KURAL[k], `%${Math.round((x.y / (x.d + x.y)) * 100)} (${x.y}/${x.d + x.y})`]))] : null),
    video || !videoDurumu.sunucu ? null : metinBolumu(),
    bolum("Kaydettiklerin", kayitListesi(durum.kayitli, "Çıkar", "Henüz kaydettiğin kart yok.")),
    bolum("Gizlediklerin", kayitListesi(durum.gizli, "Geri al", "Gizlediğin kart yok.")),
    bolum("Bildiğin kelimeler", kayitListesi(durum.bilinen, "Geri al", "Henüz „Biliyorum“ dediğin kelime yok.", "kelime:")),
    bolum("Ayarlar", h("label", { class: "ayar" }, "Görünüm", tema), h("label", { class: "ayar" }, "Videoyu kendiliğinden başlat", oynat),
      Object.keys(durum.video.kanalEksi).length ? dugme("Video tercihlerini sıfırla", () => { Object.assign(durum.video, { duzey: 1, agirlik: {}, kanalEksi: {} }); kaydet(); bildir("Video tercihlerin sıfırlandı."); }) : null),
    yedekBolumu(),
    bolum("Kaynaklar ve gizlilik",
      h("p", {}, "Bu uygulama videolar için YouTube API Hizmetleri'ni kullanır. Video izlerken ", h("a", { href: "https://www.youtube.com/t/terms", target: "_blank", rel: "noopener" }, "YouTube Hizmet Şartları"), " ve ", h("a", { href: "https://policies.google.com/privacy", target: "_blank", rel: "noopener" }, "Google Gizlilik Politikası"), " geçerlidir; oynatıcı çerez kullanabilir."),
      h("p", {}, "İlerlemen, kancaların ve cevapların cihazından çıkmaz. Yeni video aranırken izlediğin video kimlikleri ve konu tercihlerin yalnızca kendi bilgisayarındaki sunucuya gider; YouTube'a sadece arama sözcükleri iletilir."),
      h("p", {}, "Bundestag konuşmaları: video Deutscher Bundestag (Parlamentsfernsehen), metin ve zamanlar ", h("a", { href: "https://de.openparliament.tv", target: "_blank", rel: "noopener" }, "Open Parliament TV"), " (ODbL). Video doğrudan Bundestag'ın yayın sunucusundan oynar."),
      h("p", {}, "Artikel, çoğul ve Perfekt bilgileri ", h("a", { href: "https://de.wiktionary.org", target: "_blank", rel: "noopener" }, "Vikisözlük"), " (CC BY-SA) ve ", h("a", { href: "https://www.dwds.de", target: "_blank", rel: "noopener" }, "DWDS"), " ile karşılaştırıldı. Cümleler bu uygulama için yazıldı.")),
  ].filter(Boolean));
}

// ---- Açılış
document.addEventListener("keydown", (e) => {
  if (/TEXTAREA|INPUT|SELECT/.test(e.target.tagName)) return;
  if (!menu.hidden) { if (e.key === "Escape") menuyuKapat(); return; }
  const yon = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key];
  if (yon) { e.preventDefault(); sonrakineGit(yon); }
});
addEventListener("pagehide", kaydet);

async function ac() {
  temaUygula();
  sayac();
  try {
    const [i, d] = await Promise.all([
      fetch("veri/icerik.json").then((y) => { if (!y.ok) throw new Error(); return y.json(); }),
      // İnternetteki sürümde sunucu yoktur; arama ve metin yapıştırma yalnızca bilgisayarda çalışır.
      fetch("api/durum").then((y) => (y.ok ? y.json() : null)).catch(() => null)]);
    icerikAta(i);
    videoDurumu.sunucu = !!d;
    videoDurumu.anahtar = !!d?.anahtar;
    await Promise.race([meclisiYenile(), new Promise((t) => setTimeout(t, 2500))]);
  } catch {
    return akis.replaceChildren(h("div", { class: "bos" }, h("p", {}, "İçerik yüklenemedi. İnternet bağlantını denetle; bilgisayardan açıyorsan uygulama penceresi açık olmalı."), dugme("Yeniden dene", () => location.reload(), "ana")));
  }
  hazirVideolariEkle();
  kuyruguDoldur();
  akis.replaceChildren();
  baslat(akis, menuyuAc);
  if ("serviceWorker" in navigator && !videoDurumu.sunucu) navigator.serviceWorker.register("sw.js").catch(() => {});
  document.addEventListener("visibilitychange", () => { if (!document.hidden) meclisiYenile(); });
}
ac();
