// http://localhost:8787/testler.html — tarayıcıda çalışan testler. Kayıtlı ilerlemeye dokunmaz.
import { puanla, yeniOrani, kelimeSec, ARALIK } from "./tekrar.js";
import { fark, benzerlik, ayniMi, sirayiDenetle } from "./metin.js";
import { tamamla, bosDurum } from "./depo.js";

const sonuc = [];
const test = (ad, f) => { try { f(); sonuc.push([true, ad]); } catch (e) { sonuc.push([false, `${ad}: ${e.message}`]); } };
const esit = (a, b, m = "") => { const [x, y] = [JSON.stringify(a), JSON.stringify(b)]; if (x !== y) throw new Error(`${m} ${x} ≠ ${y}`); };
const dogru = (x, m) => { if (!x) throw new Error(m); };
const icerik = await (await fetch("veri/icerik.json")).json();

test("tekrar aralığı doğru cevapta büyür, yanlışta sıfırlanır", () => {
  let k = puanla(undefined, "yeni", 0);
  esit(k.sonraki, ARALIK[1]);
  k = puanla(k, "dogru", 0);
  esit(k.sonraki, ARALIK[2]);
  k = puanla(k, "yanlis", 0);
  esit([k.k, k.yanlis], [0, 1]);
});

const birKez = (basari, adet = 600) => {
  const d = bosDurum(), kelimeler = Array.from({ length: 500 }, (_, i) => ({ id: "k" + i, konu: "x" })), son = [];
  let t = 1e12, yeni = 0, toplam = 0;
  for (let i = 0; i < adet; i++) {
    t += 45e3;
    const s = kelimeSec(d, kelimeler, { sonGosterilen: son, simdi: t });
    if (!s) continue;
    toplam++;
    son.push(s.kelime.id);
    if (son.length > 5) son.shift();
    const iyi = Math.random() < basari;
    d.tekrar[s.kelime.id] = puanla(d.tekrar[s.kelime.id], s.yeni ? "yeni" : iyi ? "dogru" : "yanlis", t);
    if (s.yeni) yeni++; else d.sonuclar = [...d.sonuclar, iyi ? 1 : 0].slice(-20);
  }
  return yeni / toplam;
};
// Tek deneme şansa bağlı oynar; 20 denemenin ortalaması ölçülür.
const benzet = (basari) => Array.from({ length: 20 }, () => birKez(basari)).reduce((a, b) => a + b) / 20;
test("başarılıyken kartların yaklaşık 1/3'ü yeni", () => { const o = benzet(0.9); dogru(o > 0.27 && o < 0.42, "oran " + o.toFixed(2)); });
test("çok hatada yeni kelime azalır", () => { const o = benzet(0.4); dogru(o < 0.15, "oran " + o.toFixed(2)); });
test("yeni oranı eşikleri", () => { dogru(yeniOrani([0, 0, 0, 0, 1, 1]) < yeniOrani([1, 1, 1, 1, 1, 0]), "azalmadı"); });

test("dinleme farkı", () => {
  const f = fark("Ich habe den Bus verpasst.", "ich habe bus verpast");
  esit(f.map((x) => x.tur), ["ayni", "ayni", "eksik", "ayni", "yanlis"]);
  dogru(Math.abs(benzerlik(f) - 0.6) < 1e-9, "oran");
  esit(benzerlik(fark("Schönes Wetter!", "schoenes wetter")), 1);
  esit(fark("Hallo", "").map((x) => x.tur), ["eksik"]);
});
test("hata avı: noktalama ve büyük harf sayılmaz, ama hata kabul edilmez", () => {
  for (const x of icerik.hatalar) {
    dogru(x.dogrular.every((d) => ayniMi(d, d.toLowerCase().replace(/[.,!?]/g, ""))), x.id);
    dogru(!x.dogrular.some((d) => ayniMi(d, x.yanlis)), x.id + " yanlışı doğru sayıyor");
  }
});
test("cümle sırası: bütün çözümler kabul, yanlışın nedeni var", () => {
  for (const c of icerik.cumleler) {
    for (const z of c.cozumler) dogru(sirayiDenetle(c, z).dogru, c.id);
    const ters = [...c.cozumler[0]].reverse(), s = sirayiDenetle(c, ters);
    dogru(s.dogru || s.neden, c.id);
  }
  const w = icerik.cumleler.find((c) => c.parcalar[0] === "weil" && c.parcalar.includes("muss"));
  const i = (p) => w.parcalar.indexOf(p);
  dogru(/en sona/.test(sirayiDenetle(w, ["weil", "ich", "muss", "noch", "arbeiten"].map(i)).neden), "weil nedeni");
});
test("eski ya da eksik kayıt yüklenince ilerleme kaybolmaz", () => {
  const d = tamamla({ surum: 0, tekrar: { verpassen: { k: 3 }, silinmisKelime: { k: 2 } }, ayar: { tema: "koyu" }, sonuclar: "bozuk" });
  esit([d.tekrar.verpassen.k, d.tekrar.silinmisKelime.k, d.ayar.tema, d.sonuclar, d.video.duzey], [3, 2, "koyu", [], 1]);
  esit(Object.keys(tamamla(null)), Object.keys(bosDurum()));
});

document.body.append(...sonuc.map(([iyi, ad]) => { const p = document.createElement("p"); p.textContent = (iyi ? "✓ " : "✗ ") + ad; return p; }));
document.title = sonuc.every((x) => x[0]) ? "Hepsi geçti" : "HATA VAR";
