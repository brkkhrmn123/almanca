// Video kuyruğu ve resmî YouTube oynatıcısı (IFrame API). Oynatıcının üstüne hiçbir şey konmaz.
import { h, dugme, bildir } from "./arac.js";
import { durum, kaydet, bugun } from "./depo.js";
import { icerik } from "./kartlar.js";

export const videoDurumu = { sunucu: false, anahtar: false, kota: false, hata: null };
const KANAL_SINIRI = 3; // bu kadar "ilgimi çekmedi" sonrası kanal önerilmez
const kuyruk = [];
const cikan = new Set(); // bu oturumda akışa konanlar
let istekte = null, sonIstek = 0;

const uygun = (v) => !durum.video.izlenen[v.id] && (durum.video.atlanan[v.id] ?? 0) < 2 && !durum.gizli["video:" + v.id]
  && (durum.video.kanalEksi[v.kanal] ?? 0) < KANAL_SINIRI && !cikan.has(v.id);

export function hazirVideolariEkle() {
  const puan = (v) => v.sure / 150 + Math.abs(v.duzey - durum.video.duzey) - (durum.video.agirlik[v.konu] ?? 1) + Math.random();
  kuyruk.push(...icerik.videolar.filter(uygun).map((v) => [puan(v), v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]));
}

/** Kuyruk azaldıysa sunucudan ister. Hata ya da kota sonunda akış kartlarla sürer. */
export function kuyruguDoldur() {
  if (!videoDurumu.anahtar || istekte || kuyruk.filter(uygun).length >= 4 || Date.now() - sonIstek < 20000) return istekte;
  sonIstek = Date.now();
  const gorulen = [...new Set([...Object.keys(durum.video.izlenen), ...Object.keys(durum.video.atlanan).filter((i) => durum.video.atlanan[i] >= 2), ...cikan, ...kuyruk.map((v) => v.id)])];
  istekte = fetch("api/videolar", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gorulen: gorulen.slice(-5000), duzey: durum.video.duzey, agirlik: durum.video.agirlik, engelliKanal: Object.keys(durum.video.kanalEksi).filter((k) => durum.video.kanalEksi[k] >= KANAL_SINIRI) }),
  }).then((y) => y.json()).then((y) => {
    kuyruk.push(...(y.videolar ?? []));
    videoDurumu.kota = !!y.kotaBitti;
    videoDurumu.hata = y.hata ?? null;
  }).catch(() => { videoDurumu.hata = "Sunucuya ulaşılamadı"; }).finally(() => { istekte = null; });
  return istekte;
}

// ---- Bundestag bölümleri: günde bir yenilenen liste
let meclis = [], meclisZamani = 0;
export async function meclisiYenile() {
  if (Date.now() - meclisZamani < (meclis.length ? 6 * 36e5 : 20000)) return;
  meclisZamani = Date.now();
  try {
    const y = await fetch("veri/meclis.json");
    if (y.ok) meclis = (await y.json()).bolumler;
  } catch { /* eldeki liste kalır */ }
}
function meclisten() {
  meclisiYenile();
  const puan = (v) => Math.abs(v.duzey - Math.max(1, durum.video.duzey)) - (durum.video.agirlik[v.konu] ?? 1) + Math.random() * 1.5;
  const v = meclis.filter(uygun).map((v) => [puan(v), v]).sort((a, b) => a[0] - b[0])[0]?.[1];
  if (v) cikan.add(v.id);
  return v ?? null;
}

// ---- YouTuber kanalları: hangi videonun açılacağını oynatıcı, kanalın güncel listesinden seçer
export const BOLUM = 120;
const sonKanallar = [];
let kanalNo = 0;
function kanaldan() {
  const a = icerik.kanallar.filter((k) => (durum.video.kanalEksi[k.ad] ?? 0) < KANAL_SINIRI && !sonKanallar.includes(k.id));
  if (!a.length) return null;
  const agirlik = (k) => (durum.video.agirlik[k.konu] ?? 1) / (1 + Math.abs(k.duzey - Math.max(1, durum.video.duzey)));
  let x = Math.random() * a.reduce((t, k) => t + agirlik(k), 0);
  const k = a.find((k) => (x -= agirlik(k)) < 0) ?? a[0];
  sonKanallar.push(k.id);
  if (sonKanallar.length > 5) sonKanallar.shift();
  return { id: `kanal-${++kanalNo}`, tur: "kanal", kanalId: k.id, kanal: k.ad, baslik: k.ad, konu: k.konu, duzey: k.duzey, sure: 0, dikey: false };
}
const izlenmedi = (id) => !durum.video.izlenen[id] && (durum.video.atlanan[id] ?? 0) < 2 && !durum.gizli["video:" + id] && !cikan.has(id);

function kuyruktan() {
  while (kuyruk.length) {
    const v = kuyruk.shift();
    if (uygun(v)) { cikan.add(v.id); kuyruguDoldur(); return v; }
  }
  kuyruguDoldur();
  return null;
}

/** Orijinal konuşmalar ağırlıkta: YouTuber, Bundestag, arada ders videosu. Biri boşsa öbürüne geçer. */
let sonKaynak = null;
export function siradakiVideo() {
  if (navigator.onLine === false) return null;
  const l = [[kanaldan, 5], [meclisten, 3], [kuyruktan, 2]].filter(([f]) => f !== sonKaynak || f === kanaldan)
    .map(([f, p]) => [Math.random() ** (1 / p), f]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  for (const f of new Set([...l, kanaldan, meclisten, kuyruktan])) {
    const v = f();
    if (v) { sonKaynak = f; return v; }
  }
  return null;
}
export const videoAdresi = (v) => (v.tur === "meclis" ? v.kaynak : v.kanalId && v.id.startsWith("kanal-") ? "https://www.youtube.com/channel/" + v.kanalId : "https://www.youtube.com/watch?v=" + v.id);

/** Gösterilmeden kaldırılan video kuyruğun başına döner. */
export function geriKoy(v) { cikan.delete(v.id); if (!v.tur) kuyruk.unshift(v); }

let api = null;
function apiYukle() {
  return (api ??= new Promise((tamam, hata) => {
    window.onYouTubeIframeAPIReady = () => tamam(window.YT);
    const s = h("script", { src: "https://www.youtube.com/iframe_api" });
    s.onerror = () => { api = null; hata(new Error("ağ")); };
    document.head.append(s);
  }));
}

const sureYaz = (s) => (s = Math.round(s), s >= 3600 ? `${Math.floor(s / 3600)}.${String(Math.floor(s / 60) % 60).padStart(2, "0")}.${String(s % 60).padStart(2, "0")}` : dkYaz(s));
const dkYaz = (s) => `${Math.floor(s / 60)}.${String(s % 60).padStart(2, "0")}`;
const konuAdi = (id) => icerik.konular.find((k) => k.id === id)?.ad ?? "";

/** Video kartını çizer. Dönen nesnenin gir() ve cik() işlevlerini akış çağırır. */
export function videoCiz(v, { sonraki, metinYapistir }) {
  const kutu = h("div", { class: "oynatici" + (v.dikey ? " dikey" : "") });
  let oynatici = null, icerde = false, sayac = null, sayildi = false, izlenen = 0;
  let bolumSonu = null, secildi = false, deneme = 0;
  const baslik = h("h2", { lang: "de" }, v.baslik), bilgi = h("p", { class: "ceviri" }), adres = h("a", { target: "_blank", rel: "noopener" });
  const devam = dugme("Devam et", () => { devam.hidden = true; devamEt?.(); }, "ana", { hidden: true });
  let devamEt = null;
  const bilgiYaz = () => {
    baslik.textContent = v.baslik;
    const aralik = v.bas != null ? `${sureYaz(v.bas)}–${sureYaz(v.son)} arası` : v.sure ? sureYaz(v.sure) : null;
    bilgi.textContent = [v.tur === "meclis" ? v.konusmaci + (v.grup ? ` (${v.grup})` : "") : v.kanal, aralik, v.tur === "meclis" ? v.tarih.split("-").reverse().join(".") : null, konuAdi(v.konu)].filter(Boolean).join(" · ");
    adres.href = videoAdresi(v);
  };
  adres.textContent = v.tur === "meclis" ? "Deutscher Bundestag, konuşmanın tamamı" : "YouTube'da aç";
  bilgiYaz();
  const kendiliginden = () => icerde && durum.ayar.otomatikOynat && navigator.userActivation?.hasBeenActive !== false;

  const izlendi = () => {
    if (sayildi) return;
    sayildi = true;
    durum.video.izlenen[v.id] = Date.now();
    bugun().video++;
    kaydet();
  };
  const calmiyor = () => { clearInterval(sayac); sayac = null; };
  const olmadi = (metin) => { try { oynatici?.destroy(); } catch { /* kapanmış */ } oynatici = null; kutu.replaceChildren(h("p", { class: "bos" }, metin)); };

  /** Kanalın son yüklemelerinden izlenmemiş birini açar. */
  function kanalVideosuAc(p) {
    const liste = p.getPlaylist?.() ?? [];
    // Önce en yeni 25, onlar bittiyse daha eskiler.
    const yeni = liste.slice(0, 25).filter(izlenmedi), aday = yeni.length ? yeni : liste.filter(izlenmedi);
    if (!aday.length) return olmadi("Bu kanaldan şu an yeni video yok. Kaydırıp devam et.");
    v.id = aday[Math.floor(Math.random() * aday.length)];
    cikan.add(v.id);
    secildi = true;
    if (kendiliginden()) p.loadVideoById({ videoId: v.id }); else p.cueVideoById({ videoId: v.id });
  }
  /** Uzun videoda 2 dakikalık bir bölüm seçer; kısa video baştan sona oynar. */
  function bolumAyarla(p) {
    if (v.tur !== "kanal" || v.sure) return;
    v.sure = Math.round(p.getDuration?.() ?? 0);
    const b = p.getVideoData?.();
    if (b?.title) v.baslik = b.title;
    if (v.sure > BOLUM * 2) {
      v.bas = Math.round(v.sure * (0.15 + Math.random() * 0.5));
      v.son = Math.min(v.sure, v.bas + BOLUM);
      p.seekTo(v.bas, true);
    }
    // Shorts en çok 3 dakikadır ve dikeydir; onlara boydan yer açılır.
    if (v.sure <= 180) kutu.classList.add("dikey");
    bolumSonu = v.son ?? null;
    bilgiYaz();
  }
  function sonaBak(p) {
    if (bolumSonu === null) return;
    const t = p.getCurrentTime();
    if (t > bolumSonu + 4 || (izlenen > 4 && t < v.bas - 4)) { bolumSonu = null; return; } // kullanıcı başka yere atladı
    if (t < bolumSonu) return;
    p.pauseVideo();
    bolumSonu = null;
    devam.hidden = v.son >= v.sure - 2;
    devamEt = () => { v.bas = v.son; v.son = Math.min(v.sure, v.son + BOLUM); bolumSonu = v.son; bilgiYaz(); p.playVideo(); };
  }

  async function gir() {
    icerde = true;
    if (oynatici) return;
    if (v.tur === "meclis") return meclisGir();
    const hedef = h("div");
    kutu.replaceChildren(hedef);
    let YT;
    try { YT = await apiYukle(); } catch { return kutu.replaceChildren(h("p", { class: "bos" }, "YouTube'a bağlanılamadı. Akış kartlarla sürüyor.")); }
    if (!icerde || !hedef.isConnected) return;
    const listeden = v.tur === "kanal" && !secildi;
    oynatici = new YT.Player(hedef, {
      width: "100%", height: "100%", ...(listeden ? {} : { videoId: v.id }),
      playerVars: { playsinline: 1, rel: 0, hl: "tr", cc_lang_pref: "de", origin: location.origin,
        ...(listeden ? { listType: "playlist", list: "UU" + v.kanalId.slice(2) } : {}), ...(v.bas != null ? { start: Math.floor(v.bas) } : {}) },
      events: {
        // Oynatma yalnızca kart ekrandayken ve ayar açıksa başlar.
        onReady: (e) => {
          if (listeden) {
            let kez = 0;
            const bak = () => { if (!icerde || !oynatici) return; if (e.target.getPlaylist?.()?.length || ++kez > 20) kanalVideosuAc(e.target); else setTimeout(bak, 250); };
            return bak();
          }
          bolumSonu = v.son ?? null;
          if (kendiliginden()) e.target.playVideo();
        },
        onStateChange: (e) => {
          calmiyor();
          if (e.data === 5 && secildi) { v.baslik = e.target.getVideoData?.()?.title || v.baslik; bilgiYaz(); }
          if (e.data === 1) {
            if (listeden && !secildi) return;
            bolumAyarla(e.target);
            sayac = setInterval(() => { if (++izlenen >= 5) izlendi(); sonaBak(e.target); }, 1000);
          }
          if (e.data === 0) izlendi();
        },
        onError: (e) => {
          if (v.tur === "kanal") {
            if (secildi) { durum.video.atlanan[v.id] = 9; kaydet(); }
            // Bu video dışarıda oynatılamıyorsa kanaldan başka biri denenir.
            if (secildi && ++deneme < 4) { secildi = false; oynatici?.destroy(); oynatici = null; v.sure = 0; v.bas = v.son = undefined; if (icerde) gir(); return; }
            return olmadi("Bu kanal şu an burada açılmıyor. Kaydırıp devam et.");
          }
          durum.video.atlanan[v.id] = 9;
          kaydet();
          olmadi("Bu video artık burada açılmıyor. Bir daha gösterilmeyecek.");
        },
      },
    });
  }

  // ---- Bundestag: yayın sunucusundaki video, yalnızca seçilen saniyeler
  const satirlar = (v.tur === "meclis" ? v.cumleler : []).map((c) => h("button", { type: "button", lang: "de", onclick: () => { if (oynatici) { oynatici.currentTime = c.bas; oynatici.play().catch(() => {}); } } }, c.de));
  const metin = h("div", { class: "konusma", hidden: true }, satirlar, h("p", { class: "kaynak" }, "Resmî tutanak; konuşmayı biraz düzeltmiş olabilir. Cümleye dokun, oradan oynasın."));
  function meclisGir() {
    const e = h("video", { controls: true, playsinline: true, preload: "metadata", src: `${v.video}#t=${v.bas}` });
    let bitti = false;
    e.addEventListener("timeupdate", () => {
      if (!e.paused && e.currentTime >= v.son && !bitti && e.currentTime < v.son + 2) { bitti = true; e.pause(); izlendi(); devam.hidden = false; devamEt = () => e.play().catch(() => {}); }
      satirlar.forEach((s, i) => s.classList.toggle("simdi", e.currentTime >= v.cumleler[i].bas && e.currentTime < v.cumleler[i].son));
    });
    e.addEventListener("play", () => { calmiyor(); sayac = setInterval(() => { if (++izlenen >= 5) izlendi(); }, 1000); });
    e.addEventListener("pause", calmiyor);
    e.addEventListener("error", () => { if (icerde) olmadi("Bundestag videosu şu an açılmıyor. Kaydırıp devam et."); });
    e.destroy = () => { e.pause(); e.removeAttribute("src"); e.load(); };
    oynatici = e;
    kutu.replaceChildren(e);
    if (kendiliginden()) e.play().catch(() => {});
  }
  function cik(menuye) {
    if (!icerde) return;
    icerde = false;
    calmiyor();
    try { oynatici?.destroy(); } catch { /* henüz hazır değildi */ }
    oynatici = null;
    kutu.replaceChildren();
    if (!sayildi && !menuye && !v.id.startsWith("kanal-")) { durum.video.atlanan[v.id] = (durum.video.atlanan[v.id] ?? 0) + 1; kaydet(); }
  }

  const a = durum.video;
  const tepkiler = h("div", { class: "ucluk" });
  let onceki = 0;
  for (const [ad, fark, etki] of [["Kolay", 0.3, 0], ["Tam", 0, 0.3], ["Zor", -0.3, 0]]) {
    tepkiler.append(dugme(ad, (e) => {
      if (e.currentTarget.classList.contains("secili")) return;
      a.duzey = Math.min(3, Math.max(0, a.duzey - onceki + fark));
      onceki = fark;
      if (etki) a.agirlik[v.konu] = Math.min(3, (a.agirlik[v.konu] ?? 1) + etki);
      tepkiler.querySelectorAll("button").forEach((b) => b.classList.toggle("secili", b === e.currentTarget));
      izlendi();
      kaydet();
      bildir(ad === "Tam" ? "Bu konu daha sık gelecek." : ad === "Kolay" ? "Biraz daha zor videolar aranacak." : "Biraz daha kolay videolar aranacak.");
    }));
  }
  const ilgisiz = dugme("İlgimi çekmedi", () => {
    a.agirlik[v.konu] = Math.max(0.2, (a.agirlik[v.konu] ?? 1) * 0.7);
    a.kanalEksi[v.kanal] = (a.kanalEksi[v.kanal] ?? 0) + 1;
    izlendi();
    kaydet();
    bildir(a.kanalEksi[v.kanal] >= KANAL_SINIRI ? `${v.kanal} artık önerilmeyecek.` : "Bu konu daha az gelecek.");
    sonraki();
  });
  const ikinci = v.tur === "meclis" ? dugme("Metni göster", (e) => { metin.hidden = !metin.hidden; e.currentTarget.textContent = metin.hidden ? "Metni göster" : "Metni gizle"; })
    : videoDurumu.sunucu ? dugme("Metnini yapıştır", () => metinYapistir(v)) : null;
  const dugum = h("div", { class: "video" }, kutu, h("div", { class: "video-alt" },
    devam, baslik, bilgi, tepkiler, h("div", { class: "ikili" }, ilgisiz, ikinci), metin, h("p", { class: "kaynak" }, "Kaynak: ", adres)));
  return { dugum, gir, cik };
}
