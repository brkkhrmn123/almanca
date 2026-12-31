// Kart türleri. Yeni tür eklemek için KARTLAR'a bir kayıt eklemek yeter (2. aşamadaki sesli kartlar gibi):
//   ad: rozet metni, agirlik: akıştaki payı, sec(baglam) -> veri | null, ciz(veri, bitir) -> düğümler
import { h, dugme, bildir, de, oku, sesDugmesi, karistir, almancaVar, YAVAS, NORMAL, HIZLI } from "./arac.js";
import { durum, kaydet, bugun } from "./depo.js";
import { puanla } from "./tekrar.js";
import { fark, benzerlik, ayniMi, sirayiDenetle, kelimelere } from "./metin.js";

export let icerik = null;
export const icerikAta = (i) => { icerik = i; };
export const butunKelimeler = () => [...icerik.kelimeler, ...Object.values(durum.ekKelimeler)];
export const kelimeBul = (id) => butunKelimeler().find((k) => k.id === id);
export const uygunKelimeler = () => butunKelimeler().filter((k) => !durum.bilinen[k.id] && !durum.gizli["kelime:" + k.id]);

export const KURAL = { fiilsonu: "weil / dass: fiil sonda", seinhaben: "Perfekt: sein / haben", sich: "sich", artikel: "Artikel ve hâl", edat: "Edatlar", fiilyeri: "Fiilin yeri" };

export function sonucYaz(anahtar, dogru, kural) {
  const k = (durum.kartlar[anahtar] ??= { son: 0, dogru: 0, yanlis: 0 });
  k.son = Date.now();
  k[dogru ? "dogru" : "yanlis"]++;
  bugun()[dogru ? "dogru" : "yanlis"]++;
  if (kural) (durum.kurallar[kural] ??= { d: 0, y: 0 })[dogru ? "d" : "y"]++;
  kaydet();
}

// Havuzdan kart: hiç görülmeyen önce, sonra yanlış yapılan, sonra en eski. Zayıf kurallar daha sık.
function havuzdan(tur, liste, { son, konu }) {
  let a = liste.filter((x) => !durum.gizli[`${tur}:${x.id}`] && !son.includes(`${tur}:${x.id}`));
  if (konu) a = a.filter((x) => x.konu === konu);
  if (!a.length) return null;
  const puan = (x) => {
    const g = durum.kartlar[`${tur}:${x.id}`], r = durum.kurallar[x.kural];
    const zayif = r && r.d + r.y >= 3 ? (r.y / (r.d + r.y)) * 1.5 : 0;
    if (!g) return 3 + zayif + Math.random() * 2;
    const saat = (Date.now() - g.son) / 36e5;
    return Math.min(3, saat / 24) + (g.yanlis > g.dogru && saat > 0.2 ? 1.5 : 0) + zayif + Math.random();
  };
  return a.map((x) => [puan(x), x]).sort((p, q) => q[0] - p[0])[0][1];
}

const satir = (...c) => h("div", { class: "satir" }, c);
const giris = (yer, deger = "") => {
  const g = h("textarea", { rows: 2, lang: "de", placeholder: yer, "aria-label": yer, autocapitalize: "off", autocomplete: "off", autocorrect: "off", spellcheck: "false", enterkeyhint: "done" });
  g.value = deger;
  return g;
};
const enterla = (g, f) => g.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); g.blur(); f(); } });
const sonucKutusu = (iyi, ...c) => h("div", { class: "sonuc " + (iyi ? "iyi" : "kotu"), role: "status" }, c);
const cumleSatiri = (c) => h("li", {}, sesDugmesi(c.de), h("div", {}, h("p", { lang: "de" }, c.de), h("p", { class: "ceviri" }, c.tr || (c.nereden ? `${c.nereden} konuşmasından; çevirisi yok.` : "Yapıştırdığın metinden; çevirisi yok."))));

export function kelimeBasligi(k, artikelsiz = false) {
  return h("h2", { class: "kelime", lang: "de" }, k.tur === "isim" && !artikelsiz ? [h("span", { class: "art " + k.artikel.slice(0, 3) }, k.artikel), " "] : null, k.de);
}

export function kelimeAyrintisi(k) {
  const bilgi = k.tur === "isim" ? [["Artikel", k.artikel], ["Çoğul", /Plural|—/.test(k.cogul) ? { "kein Plural": "yok", "nur Plural": "yalnız çoğul kullanılır" }[k.cogul] ?? k.cogul : "die " + k.cogul]]
    : k.tur === "fiil" ? [["Perfekt", k.perfekt], ["er/sie/es", k.simdiki]] : [];
  const kendi = durum.kancalar[k.id];
  const dwds = k.kaynak === "dwds", wort = k.sozluk ?? k.de.replace("sich ", "").split(" ").at(-1);
  return [
    h("p", { class: "anlam" }, k.tr),
    bilgi.length ? h("dl", { class: "bilgi" }, bilgi.filter((b) => b[1]).map(([a, d]) => h("div", {}, h("dt", {}, a), h("dd", { lang: "de" }, d)))) : null,
    kendi ? h("div", { class: "kanca" }, h("b", {}, "Senin kancan"), h("p", {}, kendi)) : null,
    k.kanca ? h("div", { class: "kanca" }, h("b", {}, k.kancaTuru === "yapi" ? "Kelimenin yapısı" : "Hazır kanca (uydurma, kelimenin kökeni değil)"), h("p", {}, k.kanca)) : null,
    h("ul", { class: "cumleler" }, k.cumleler.map((c) => cumleSatiri({ nereden: k.nereden, ...c }))),
    h("p", { class: "kaynak" }, k.id.startsWith("v-") ? (k.nereden ? `Kelime bir ${k.nereden} konuşmasından, bilgiler: ` : "Kelime yapıştırdığın metinden, bilgiler: ") : "Cümleler bu uygulama için yazıldı. Dilbilgisi denetimi: ",
      h("a", { href: (dwds ? "https://www.dwds.de/wb/" : "https://de.wiktionary.org/wiki/") + encodeURIComponent(wort), target: "_blank", rel: "noopener" }, dwds ? "DWDS" : "Vikisözlük")),
  ];
}

function kelimeCiz({ kelime: k, yeni, not }, bitir) {
  const anahtar = "kelime:" + k.id, govde = h("div", { class: "govde" });
  const notu = not ? h("p", { class: "not" }, not) : null;
  let puanlandi = false;
  const puanVer = (sonuc) => {
    if (puanlandi) return bitir({ ilerle: true });
    puanlandi = true;
    durum.tekrar[k.id] = puanla(durum.tekrar[k.id], sonuc);
    durum.oncelik = durum.oncelik.filter((x) => x !== k.id);
    if (sonuc === "yeni") bugun().yeni++;
    else {
      durum.sonuclar = [...durum.sonuclar, sonuc === "yanlis" ? 0 : 1].slice(-20);
      sonucYaz(anahtar, sonuc !== "yanlis");
    }
    kaydet();
    bitir({ ilerle: true });
  };

  if (yeni) {
    const g = giris("Bana şunu çağrıştırıyor…", durum.kancalar[k.id] ?? "");
    g.lang = "tr";
    const ac = () => {
      if (g.value.trim()) durum.kancalar[k.id] = g.value.trim(); else delete durum.kancalar[k.id];
      kaydet();
      govde.replaceChildren(...[notu, satir(kelimeBasligi(k), sesDugmesi(k.de)), ...kelimeAyrintisi(k),
        h("div", { class: "eylem" }, dugme("Öğreniyorum", () => puanVer("yeni"), "ana"))].filter(Boolean));
    };
    enterla(g, ac);
    const kaydetD = dugme("Kancamı kaydet", ac, "ana", { hidden: !g.value.trim() });
    g.addEventListener("input", () => { kaydetD.hidden = !g.value.trim(); });
    govde.append(...[notu, satir(kelimeBasligi(k), sesDugmesi(k.de)), h("p", { class: "anlam" }, k.tr),
      h("label", { class: "soru" }, "Sana neyi çağrıştırıyor?", g), h("div", { class: "eylem" }, kaydetD, dugme(k.kanca ? "Hazır kancayı aç" : "Ayrıntıları aç", ac))].filter(Boolean));
    return [govde];
  }

  // Tekrar: önce artikel ya da yardımcı fiil sorulur, sonra anlam açılır.
  const kisa = h("div", { class: "secenek" });
  const sor = (secenekler, dogru, kural, soru) => {
    kisa.append(h("p", { class: "soru" }, soru), h("div", { class: "ucluk" }, secenekler.map((s) => dugme(s, (e) => {
      if (kisa.dataset.bitti) return;
      kisa.dataset.bitti = "1";
      const iyi = s === dogru;
      (durum.kurallar[kural] ??= { d: 0, y: 0 })[iyi ? "d" : "y"]++;
      kaydet();
      e.currentTarget.classList.add(iyi ? "dogru" : "yanlis");
      if (!iyi) [...kisa.querySelectorAll("button")].find((b) => b.textContent === dogru)?.classList.add("dogru");
    }, "", { lang: "de" }))));
  };
  if (k.tur === "isim" && !k.artikel.includes("/") && k.cogul !== "nur Plural") sor(["der", "die", "das"], k.artikel, "artikel", "Artikeli hangisi?");
  if (k.tur === "fiil" && !k.perfekt.includes("/")) sor(["hat", "ist"], k.perfekt.split(" ")[0], "seinhaben", "Perfekt'i hangisiyle?");
  const ipucu = durum.kancalar[k.id] ?? (k.kancaTuru === "uydurma" ? null : k.kanca);
  const ipucuKutu = h("div");
  govde.append(...[notu, satir(kelimeBasligi(k, true), sesDugmesi(k.de)), kisa, h("p", { class: "soru" }, "Türkçesini hatırlıyor musun?"), ipucuKutu,
    h("div", { class: "eylem" },
      dugme("Göster", () => govde.replaceChildren(...[satir(kelimeBasligi(k), sesDugmesi(k.de)), ...kelimeAyrintisi(k),
        h("div", { class: "eylem uclu" }, dugme("Bilemedim", () => puanVer("yanlis"), "kotu"), dugme("Zorlandım", () => puanVer("zor")), dugme("Bildim", () => puanVer("dogru"), "ana"))].filter(Boolean)), "ana"),
      ipucu ? dugme("Kancamı hatırlat", () => ipucuKutu.replaceChildren(h("div", { class: "kanca" }, h("p", {}, ipucu)))) : null)].filter(Boolean));
  return [govde];
}

// Orijinal konuşmadan tek cümle çalar. Kart değişince ses kesilsin diye tek oynatıcı kullanılır.
let calan = null, calanSon = 0;
function parcaCal(d, hiz) {
  if (!calan) {
    calan = new Audio();
    calan.addEventListener("timeupdate", () => { if (calan.currentTime >= calanSon) calan.pause(); });
    calan.addEventListener("error", () => { if (calan.getAttribute("src")) bildir("Ses şu an açılmıyor. İnternet bağlantını denetle."); });
  }
  const adres = d.ses + "#t=" + d.bas;
  if (calan.dataset.adres !== adres) { calan.dataset.adres = adres; calan.src = adres; }
  calanSon = d.son;
  calan.playbackRate = hiz;
  const cal = () => { calan.currentTime = d.bas; calan.play().catch(() => {}); };
  if (calan.readyState >= 1) cal(); else { calan.addEventListener("loadedmetadata", cal, { once: true }); calan.load(); }
}
export const parcaSus = () => calan?.pause();

function dinlemeCiz(d, bitir) {
  const cal = d.ses ? (h) => parcaCal(d, h) : (h) => oku(d.de, h);
  const g = giris("Duyduğunu yaz…"), alt = h("div", { class: "alt" }), kontrolD = dugme("Kontrol et", kontrol, "ana");
  function kontrol() {
    if (alt.childElementCount) return;
    const f = fark(d.de, g.value), oran = benzerlik(f), iyi = oran >= 0.85;
    sonucYaz(d.anahtar, iyi);
    g.disabled = true;
    kontrolD.hidden = true;
    alt.append(sonucKutusu(iyi,
      h("b", {}, !g.value.trim() ? "Doğrusu bu:" : f.every((x) => x.tur === "ayni") ? "Hepsini duydun." : `${kelimelere(d.de).length} kelimenin ${f.filter((x) => x.tur === "ayni").length} tanesini duydun.`),
      h("p", { class: "fark", lang: "de" }, f.map((x) => [
        x.tur === "yanlis" ? [h("s", {}, x.yazilan), " "] : null,
        x.tur === "ayni" ? x.k : x.tur === "fazla" ? h("s", {}, x.k) : h("mark", { title: "kaçan kelime" }, x.k), " "])),
      d.tr ? h("p", { class: "ceviri" }, d.tr) : null, d.ipucu ? h("p", { class: "ceviri" }, d.ipucu) : null),
    d.ses ? h("p", { class: "kaynak" }, "Orijinal ses: Deutscher Bundestag, ", h("a", { href: d.kaynak, target: "_blank", rel: "noopener" }, d.konusmaci), ". Metin resmî tutanaktan; tutanak konuşmayı biraz düzeltebilir.")
      : h("p", { class: "kaynak" }, "Cümle bu uygulama için yazıldı. Ses: cihazının kendi Almanca sesi."));
    bitir({});
  }
  enterla(g, kontrol);
  return [h("div", { class: "govde" }, h("p", { class: "soru buyuk" }, "Ne dedi?"),
    h("div", { class: "ucluk" }, dugme("Dinle", () => cal(NORMAL), "ana"), dugme("Yavaş", () => cal(d.ses ? 0.7 : YAVAS)), dugme("Hızlı", () => cal(HIZLI))),
    g, h("div", { class: "eylem" }, kontrolD), alt)];
}

function cumleCiz(c, bitir) {
  const dizi = [], sira = karistir(c.parcalar.map((_, i) => i));
  // Karışık hâl tesadüfen doğruysa ters çevir.
  if (sirayiDenetle(c, sira).dogru) sira.reverse();
  const hedef = h("div", { class: "dizi", lang: "de", "aria-label": "Cümlen" }), kaynak = h("div", { class: "parcalar", lang: "de" }), alt = h("div", { class: "alt" });
  const kur = (z) => { const s = [c.on, ...z.map((i) => c.parcalar[i])].filter(Boolean).join(" ") + c.son; return s[0].toLocaleUpperCase("de") + s.slice(1); };
  let kilit = false, ilk = true;
  const kontrolD = dugme("Kontrol et", kontrol, "ana", { disabled: true });
  function yenile() {
    hedef.replaceChildren(...[c.on ? h("span", { class: "on" }, c.on) : null, ...dizi.map((i) => h("button", { type: "button", class: "parca", onclick: () => { if (!kilit) { dizi.splice(dizi.indexOf(i), 1); alt.replaceChildren(); yenile(); } } }, c.parcalar[i])),
      h("span", { class: "on" }, dizi.length === c.parcalar.length ? c.son : "…")].filter(Boolean));
    kaynak.replaceChildren(...sira.map((i) => h("button", { type: "button", class: "parca", disabled: dizi.includes(i), onclick: () => { if (!kilit) { dizi.push(i); yenile(); } } }, c.parcalar[i])));
    kontrolD.disabled = dizi.length !== c.parcalar.length;
  }
  const goster = () => {
    kilit = true;
    kontrolD.hidden = true;
    const digerleri = c.cozumler.slice(1, 5);
    alt.append(h("p", { class: "dogrusu", lang: "de" }, sesDugmesi(kur(c.cozumler[0])), kur(c.cozumler[0])),
      digerleri.length ? h("details", {}, h("summary", {}, "Kabul edilen başka sıralar"), h("ul", { lang: "de" }, digerleri.map((z) => h("li", {}, kur(z))))) : "",
      h("p", { class: "kaynak" }, "Cümle bu uygulama için yazıldı, LanguageTool ile denetlendi."));
    bitir({});
  };
  function kontrol() {
    const s = sirayiDenetle(c, dizi);
    if (ilk) { sonucYaz("cumle:" + c.id, s.dogru, c.kural); ilk = false; }
    alt.replaceChildren(sonucKutusu(s.dogru, h("b", {}, s.dogru ? "Doğru." : "Olmadı."), h("p", {}, s.dogru ? (s.enDogal ? "En doğal sıra da bu." : "Bu sıra da olur; aşağıdaki daha doğal.") : s.neden)));
    if (s.dogru) goster();
    else alt.append(h("div", { class: "eylem" }, dugme("Baştan diz", () => { dizi.length = 0; alt.replaceChildren(); yenile(); }), dugme("Doğrusunu göster", (e) => { e.currentTarget.parentElement.remove(); goster(); })));
  }
  yenile();
  return [h("div", { class: "govde" }, h("p", { class: "soru buyuk" }, "Cümleyi kur"), h("p", { class: "ceviri" }, c.tr), hedef, kaynak, h("div", { class: "eylem" }, kontrolD), alt)];
}

function hataCiz(x, bitir) {
  const g = giris("Doğrusunu yaz", x.yanlis), alt = h("div", { class: "alt" });
  let ilk = true;
  const kontrolD = dugme("Kontrol et", () => kontrol(), "ana"), gosterD = dugme("Göremedim, göster", () => kontrol(true));
  function kontrol(pes = false) {
    const iyi = !pes && x.dogrular.some((d) => ayniMi(d, g.value));
    if (ilk) { sonucYaz("hata:" + x.id, iyi, x.kural); ilk = false; }
    if (!iyi && !pes) return alt.replaceChildren(sonucKutusu(false, h("b", {}, "Hâlâ bir hata var."), h("p", {}, "İpucu: " + KURAL[x.kural])));
    g.disabled = true;
    kontrolD.hidden = gosterD.hidden = true;
    alt.replaceChildren(sonucKutusu(iyi, h("b", {}, iyi ? "Buldun." : "Doğrusu bu:"),
      h("p", { class: "dogrusu", lang: "de" }, sesDugmesi(x.dogrular[0]), x.dogrular[0]), h("p", {}, x.aciklama)),
      h("p", { class: "kaynak" }, "Cümle bu uygulama için yazıldı, doğrusu LanguageTool ile denetlendi."));
    bitir({});
  }
  enterla(g, () => kontrol());
  return [h("div", { class: "govde" }, h("p", { class: "soru buyuk" }, "Hatayı bul, düzelt"),
    h("p", { class: "uyari" }, "Bu cümle bilerek hatalı: ", h("span", { lang: "de" }, x.yanlis)), h("p", { class: "ceviri" }, x.tr),
    g, h("div", { class: "eylem" }, kontrolD, gosterD), alt)];
}

function sokakCiz({ ucluk }, bitir) {
  let secili = null, kalan = ucluk.length, hatali = false;
  const alt = h("div", { class: "eslesen" });
  const yap = (x, yan) => h("button", { type: "button", class: "parca", lang: "de", "data-id": x.id, onclick: (e) => tik(e.currentTarget, x, yan) }, x[yan]);
  function tik(b, x, yan) {
    if (!secili || secili.yan === yan) {
      secili?.b.classList.remove("secili");
      secili = { b, x, yan };
      return b.classList.add("secili");
    }
    const once = secili;
    secili = null;
    once.b.classList.remove("secili");
    if (once.x.id !== x.id) {
      hatali = true;
      sonucYaz("sokak:" + once.x.id, false);
      for (const d of [b, once.b]) { d.classList.add("sallan"); setTimeout(() => d.classList.remove("sallan"), 500); }
      return;
    }
    sonucYaz("sokak:" + x.id, true);
    b.disabled = once.b.disabled = true;
    alt.append(h("div", { class: "es" }, h("p", { class: "satir" }, h("span", { class: "etiket " + x.etiket }, x.etiket === "berlin" ? "Berlin ağzı" : "Genel konuşma dili"), h("span", { class: "ceviri" }, x.tr)),
      h("p", { lang: "de" }, x.standart, " → ", h("b", {}, x.sokak)), h("p", { class: "ceviri" }, x.aciklama)));
    if (!--kalan) {
      eslesme.hidden = true;
      soru.textContent = hatali ? "Hepsi eşleşti." : "Hepsi eşleşti, hatasız.";
      alt.append(h("p", { class: "kaynak" }, "Cümleler bu uygulama için yazıldı. Berlin ağzının ses kuralları ve kelimeleri şuradan: ",
        h("a", { href: "https://de.wikipedia.org/wiki/Berliner_Dialekt", target: "_blank", rel: "noopener" }, "Vikipedi"), ", ", h("a", { href: "https://www.berlin.de/tourismus/berlinerisch/", target: "_blank", rel: "noopener" }, "Berlin.de")));
      bitir({});
    }
  }
  const soru = h("p", { class: "soru buyuk" }, "Kitapta / sokakta");
  const eslesme = h("div", {}, h("p", { class: "ceviri" }, "Soldaki cümlenin sokaktaki hâlini bul."), h("div", { class: "eslestir" },
    h("div", {}, karistir(ucluk).map((x) => yap(x, "standart"))), h("div", {}, karistir(ucluk).map((x) => yap(x, "sokak")))));
  return [h("div", { class: "govde" }, soru, eslesme, alt)];
}

export const KARTLAR = {
  kelime: { ad: "Kelime", agirlik: 5, ciz: kelimeCiz },
  dinleme: {
    ad: "Ne dedi?", agirlik: 1.7, ciz: dinlemeCiz,
    sec(b) {
      if (!almancaVar()) return null; // sessiz dinleme kartı işe yaramaz
      // Bazen öğrenilen kelimelerin kendi cümlesi sorulur.
      const ogrenilen = b.konu ? [] : icerik.kelimeler.filter((k) => durum.tekrar[k.id] && !durum.gizli["kelime:" + k.id]);
      if (ogrenilen.length > 3 && Math.random() < 0.4) {
        const liste = ogrenilen.flatMap((k) => k.cumleler.map((c, i) => ({ id: `${k.id}-${i}`, konu: k.konu, ...c }))).filter((c) => c.de.split(" ").length <= 9);
        const c = havuzdan("dinleme", liste, b);
        if (c) return { ...c, anahtar: "dinleme:" + c.id };
      }
      const d = havuzdan("dinleme", icerik.dinleme, b);
      return d && { ...d, anahtar: "dinleme:" + d.id };
    },
  },
  cumle: { ad: "Cümle kurma", agirlik: 1.3, sec: (b) => (b.konu ? null : havuzdan("cumle", icerik.cumleler, b)), ciz: cumleCiz },
  hata: { ad: "Hata avı", agirlik: 1.2, sec: (b) => (b.konu ? null : havuzdan("hata", icerik.hatalar, b)), ciz: hataCiz },
  sokak: {
    ad: "Kitapta / sokakta", agirlik: 0.8, ciz: sokakCiz,
    sec(b) {
      if (b.konu && b.konu !== "gunluk") return null;
      const ucluk = [];
      while (ucluk.length < 3) {
        const x = havuzdan("sokak", icerik.sokak, { son: [...b.son, ...ucluk.map((u) => "sokak:" + u.id)] });
        if (!x) return null;
        ucluk.push(x);
      }
      return { id: ucluk.map((u) => u.id).join("+"), ucluk };
    },
  },
};
