// Sonsuz akış: 1 video, 2-3 kart, yeni video. Ekrandakinin iki ilerisi hazır tutulur.
import { h, dugme, simge, bildir, sus } from "./arac.js";
import { durum, kaydet, bugun } from "./depo.js";
import { KARTLAR, uygunKelimeler, parcaSus } from "./kartlar.js";
import { kelimeSec } from "./tekrar.js";
import { siradakiVideo, videoCiz, videoAdresi, videoDurumu, geriKoy } from "./video.js";

const SAKLANAN = 12;
let kap, slaytlar = [], simdiki = 0, metinAc;
let kalanKart = 0, sonVideo = null, sonTur = "", videoYokBildirildi = false;
const son = [], sonKelime = []; // yakın zamanda çıkanlar

const hatirla = (liste, x, n) => { liste.push(x); if (liste.length > n) liste.shift(); };

function kelimeVerisi(secenek, not) {
  const s = kelimeSec(durum, uygunKelimeler(), { sonGosterilen: sonKelime, ...secenek });
  return s && { tur: "kelime", anahtar: "kelime:" + s.kelime.id, veri: { ...s, not } };
}

function videodanSonra(v) {
  if (v.tur === "meclis") {
    // Bu videonun metni var: önce konuşmanın kendisinden bir cümle, yoksa içinde geçen bir kelime.
    const kelimeler = [...(v.yeni ?? []).map((k) => k.id), ...(v.paketten ?? [])].filter((id) => !durum.bilinen[id]);
    const uygun = v.cumleler.filter((c) => { const n = c.de.split(" ").length, s = c.son - c.bas; return n >= 4 && n <= 10 && s <= 7 && n / s >= 1.5 && n / s <= 5; /* zamanı tutmayan cümleler elenir */ });
    if (uygun.length && (!kelimeler.length || Math.random() < 0.65)) {
      const c = uygun[Math.floor(Math.random() * uygun.length)], id = `${v.id}@${Math.round(c.bas)}`;
      return { tur: "dinleme", anahtar: "dinleme:" + id, not: "Az önceki konuşmadan bir cümle.", veri: { id, de: c.de, bas: Math.max(0, c.bas - 0.15), son: c.son + 0.15, ses: v.ses, kaynak: v.kaynak, konusmaci: v.konusmaci, konu: v.konu, anahtar: "dinleme:" + id } };
    }
    for (const k of v.yeni ?? []) durum.ekKelimeler[k.id] ??= k;
    durum.metinler[v.id] ??= kelimeler;
  }
  const metinden = (durum.metinler[v.id] ?? []).filter((id) => !sonKelime.includes(id));
  if (metinden.length) {
    const s = kelimeSec(durum, uygunKelimeler().filter((k) => metinden.includes(k.id)), { sonGosterilen: sonKelime });
    if (s) return { tur: "kelime", anahtar: "kelime:" + s.kelime.id, veri: { ...s, not: "Bu kelime az önceki videonun metninde geçiyor." } };
  }
  const not = (v.tur === "meclis" ? "" : "Az önceki videonun metni yok. ") + "Bu kart videodan alınmadı, yalnızca konusuyla ilgili.";
  const k = kelimeVerisi({ konu: v.konu }, not);
  if (k) return k;
  for (const tur of ["dinleme", "sokak"]) {
    const veri = KARTLAR[tur].sec({ son, konu: v.konu });
    if (veri) return { tur, anahtar: `${tur}:${veri.id}`, veri, not };
  }
  return null;
}

function siradaki() {
  if (kalanKart <= 0) {
    kalanKart = 2 + Math.floor(Math.random() * 2);
    const v = siradakiVideo();
    if (v) { sonVideo = v; videoYokBildirildi = false; return { tur: "video", anahtar: "video:" + v.id, veri: v }; }
    if (!videoYokBildirildi) { videoYokBildirildi = true; return { tur: "bilgi" }; }
  }
  kalanKart--;
  if (sonVideo) {
    const s = videodanSonra(sonVideo);
    sonVideo = null;
    if (s) return s;
  }
  const turler = Object.entries(KARTLAR).filter(([ad]) => ad !== sonTur || ad === "kelime");
  for (let deneme = 0; deneme < 12; deneme++) {
    let x = Math.random() * turler.reduce((t, [, k]) => t + k.agirlik, 0);
    const [tur, k] = turler.find(([, k]) => (x -= k.agirlik) < 0) ?? turler[0];
    if (tur === "kelime") {
      const s = kelimeVerisi({});
      if (s) return s;
    } else {
      const veri = k.sec({ son });
      if (veri) return { tur, anahtar: `${tur}:${veri.id}`, veri };
    }
  }
  return { tur: "bos" };
}

function bilgiMetni() {
  if (navigator.onLine === false) return ["İnternet yok", "Kartlar internetsiz de çalışır. Bağlantı gelince videolar geri döner."];
  if (!videoDurumu.anahtar) return ["Hazır videolar bitti", "Akış kartlarla sürüyor. Yeni videolar için YouTube anahtarını eklemen gerekiyor; adımlar OKU.md dosyasında."];
  if (videoDurumu.kota) return ["Bugünlük video araması doldu", "Akış kartlarla sürüyor. Arama hakkı Almanya saatiyle sabah 9'da yenilenir."];
  return ["Şu an yeni video yok", (videoDurumu.hata ?? "Aranıyor") + ". Akış kartlarla sürüyor, video bulununca araya girecek."];
}

function altCubuk(o, slayt) {
  if (o.tur === "bilgi" || o.tur === "bos") return h("footer", {}, h("span", { class: "bosluk" }), sonrakiD());
  // Eşleştirme kartında üç kayıt birden var; kaydet ve gizle hepsine uygulanır.
  // Kanal videosunun kimliği ancak oynatıcı açılınca belli olur; o yüzden her basışta yeniden okunur.
  const anahtarlari = () => (o.tur === "sokak" ? o.veri.ucluk.map((u) => "sokak:" + u.id) : [o.tur === "video" ? "video:" + o.veri.id : o.anahtar]);
  const adiniSakla = (a) => { if (o.tur === "video") durum.videoAdlari[a] = { ad: o.veri.baslik, alt: o.veri.kanal, url: videoAdresi(o.veri) }; else if (o.veri.ses) durum.videoAdlari[a] = { ad: o.veri.de, alt: "Bundestag: " + o.veri.konusmaci, url: o.veri.kaynak }; };
  const kayitD = h("button", { type: "button", class: "alt-dugme", "aria-pressed": String(!!durum.kayitli[anahtarlari()[0]]), onclick: () => {
    const anahtarlar = anahtarlari();
    const var_ = !!durum.kayitli[anahtarlar[0]];
    for (const a of anahtarlar) if (var_) delete durum.kayitli[a]; else { durum.kayitli[a] = Date.now(); adiniSakla(a); }
    kaydet();
    kayitD.setAttribute("aria-pressed", String(!var_));
  } }, simge("M6 4h12v16l-6-4.5L6 20z", false), "Kaydet");
  const gizleD = h("button", { type: "button", class: "alt-dugme", onclick: () => {
    const anahtarlar = anahtarlari();
    for (const a of anahtarlar) { durum.gizli[a] = Date.now(); adiniSakla(a); }
    kaydet();
    bildir("Kart gizlendi.", () => { for (const a of anahtarlar) delete durum.gizli[a]; kaydet(); });
    ilerle(slayt);
  } }, simge("M12 8v5M12 16.5v.5M4 20 12 4l8 16z", false), "Hatalı, gizle");
  const bilinenD = o.tur === "kelime" ? h("button", { type: "button", class: "alt-dugme", onclick: () => {
    const id = o.veri.kelime.id;
    durum.bilinen[id] = Date.now();
    durum.oncelik = durum.oncelik.filter((x) => x !== id);
    kaydet();
    bildir(`„${o.veri.kelime.de}“ bir daha çıkmayacak.`, () => { delete durum.bilinen[id]; kaydet(); });
    ilerle(slayt);
  } }, simge("M5 12.5l4.5 4.5L19 7.5", false), "Biliyorum") : null;
  return h("footer", {}, kayitD, gizleD, bilinenD, h("span", { class: "bosluk" }), sonrakiD());
}
const sonrakiD = () => h("button", { type: "button", class: "alt-dugme ileri", "aria-label": "Sonraki kart", onclick: () => git(simdiki + 1) }, simge("M6 9.5l6 6 6-6", false));

function ekle() {
  const o = siradaki();
  if (o.anahtar) hatirla(son, o.anahtar, 14);
  if (o.tur === "sokak") for (const u of o.veri.ucluk) hatirla(son, "sokak:" + u.id, 14);
  if (o.tur === "kelime") hatirla(sonKelime, o.veri.kelime.id, 5);
  if (o.tur !== "video") sonTur = o.tur;
  const slayt = { o, bolum: h("section", { class: "slayt t-" + o.tur, "data-tur": o.tur }), gir: null, cik: null, bitti: false };
  const ad = o.tur === "video" ? "Video" : o.tur === "bilgi" || o.tur === "bos" ? "Bilgi" : KARTLAR[o.tur].ad + (o.tur === "kelime" && o.veri.yeni ? " · yeni" : "");
  const rozet = h("p", { class: "rozet" }, ad);
  let govde;
  if (o.tur === "video") {
    const v = videoCiz(o.veri, { sonraki: () => ilerle(slayt), metinYapistir: metinAc });
    govde = [v.dugum];
    slayt.gir = v.gir;
    slayt.cik = v.cik;
  } else if (o.tur === "bilgi" || o.tur === "bos") {
    const [b, m] = o.tur === "bilgi" ? bilgiMetni() : ["Şimdilik bu kadar", "Gösterilecek kart kalmadı. Gizlediklerini ve bildiklerini menüden geri alabilirsin."];
    govde = [h("div", { class: "govde" }, h("h2", {}, b), h("p", {}, m))];
  } else {
    govde = [o.not ? h("p", { class: "not dis" }, o.not) : "", ...KARTLAR[o.tur].ciz(o.veri, ({ ilerle: gec } = {}) => {
      if (!slayt.bitti) { slayt.bitti = true; bugun().kart++; kaydet(); }
      if (gec) ilerle(slayt);
    })];
  }
  slayt.bolum.append(rozet, h("div", { class: "icerik" }, govde), altCubuk(o, slayt));
  slaytlar.push(slayt);
  kap.append(slayt.bolum);
}

function git(i, ani = false) {
  while (slaytlar.length <= i + 1) ekle();
  document.activeElement?.blur?.();
  slaytlar[i]?.bolum.scrollIntoView({ behavior: ani || matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
}
const ilerle = (slayt) => git(slaytlar.indexOf(slayt) + 1);
export const sonrakineGit = (yon) => git(Math.max(0, simdiki + yon));

function gorunen(i) {
  if (i === simdiki && slaytlar[i].acik) return;
  slaytlar[simdiki].acik = false;
  slaytlar[simdiki].cik?.();
  sus();
  parcaSus();
  simdiki = i;
  slaytlar[i].acik = true;
  slaytlar[i].gir?.();
  while (slaytlar.length < i + 3) ekle();
  // Çok geride kalanların içi boşaltılır; bölüm yerinde kaldığı için kaydırma zıplamaz.
  const eski = slaytlar[i - SAKLANAN];
  if (eski && !eski.bosaldi) { eski.bosaldi = true; eski.gir = eski.cik = null; eski.bolum.replaceChildren(h("p", { class: "bos" }, "Bu kart geride kaldı.")); }
}

/** Menü açılınca video durur, kapanınca kaldığı karta dönülür. */
export function duraklat() { slaytlar[simdiki]?.cik?.(true); sus(); parcaSus(); if (slaytlar[simdiki]) slaytlar[simdiki].acik = false; }
export function surdur() { slaytlar[simdiki]?.bolum.scrollIntoView({ behavior: "instant", block: "start" }); if (slaytlar[simdiki]) gorunen(simdiki); }

/** Metin yapıştırılınca sıradaki kart o videonun kelimelerinden gelsin. */
export function metinHazir(videoId) {
  // Henüz görülmeyen hazır kartlar atılır ki yeni kelimeler hemen gelsin.
  for (const s of slaytlar.splice(simdiki + 1)) { s.bolum.remove(); if (s.o.tur === "video") geriKoy(s.o.veri); }
  if (videoId) { sonVideo = { id: videoId, konu: slaytlar[simdiki].o.veri.konu }; kalanKart = 3; }
}

export function baslat(kapsayici, metinYapistir) {
  kap = kapsayici;
  metinAc = metinYapistir;
  ekle();
  slaytlar[0].acik = false;
  let bekle = 0;
  const bul = () => { bekle = 0; const i = Math.round(kap.scrollTop / Math.max(1, slaytlar[0].bolum.getBoundingClientRect().height)); if (slaytlar[i] && !document.body.classList.contains("menude")) gorunen(i); };
  kap.addEventListener("scroll", () => { if (!bekle) bekle = setTimeout(bul, 120); }, { passive: true });
  // Özet satırı açılıp kapanınca ya da telefon dönünce aynı kartta kal.
  let boy = kap.clientHeight;
  new ResizeObserver(() => { if (kap.clientHeight && kap.clientHeight !== boy) { boy = kap.clientHeight; slaytlar[simdiki].bolum.scrollIntoView({ behavior: "instant", block: "start" }); } }).observe(kap);
  gorunen(0);
}
