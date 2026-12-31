// İlerleme yalnızca bu cihazda, localStorage'da durur. İçerik güncellemeleri buraya dokunmaz:
// kayıtlar kelime ve kart kimliğine bağlıdır, tanınmayan kimlikler de silinmez.
const ANAHTAR = "akis.durum";
const ESKI = "akis.durum.onceki";
export const SURUM = 1;

export function bosDurum() {
  return {
    surum: SURUM,
    tekrar: {},        // kelimeId -> {k: basamak, sonraki, son, yanlis}
    bilinen: {},       // kelimeId -> zaman
    gizli: {},         // "tür:id" -> zaman
    kayitli: {},       // "tür:id" -> zaman
    kancalar: {},      // kelimeId -> metin
    ekKelimeler: {},   // yapıştırılan metinlerden gelen kelimeler
    oncelik: [],       // sıradaki kelime kartlarında öne alınacak kimlikler
    videoAdlari: {},   // kaydedilen ya da gizlenen videonun adı ve adresi
    metinler: {},      // videoId -> bulunan kelime kimlikleri
    kartlar: {},       // "tür:id" -> {son, dogru, yanlis}
    kurallar: {},      // kural -> {d, y}
    sonuclar: [],      // son 20 kelime sonucu (1 doğru, 0 yanlış)
    yeniBirikim: 0.7,
    video: { izlenen: {}, atlanan: {}, duzey: 1, agirlik: {}, kanalEksi: {} },
    gunler: {},        // "2026-12-30" -> {kart, dogru, yanlis, yeni, video, dakika}
    ayar: { tema: "otomatik", otomatikOynat: !/iPhone|iPad/.test(navigator.userAgent) },
  };
}

// İleride alan eklenince eski kayıt eksik alanları varsayılandan alır, dolu alanlar korunur.
export function tamamla(ham) {
  const temel = bosDurum();
  if (!ham || typeof ham !== "object" || Array.isArray(ham)) return temel;
  const sonuc = { ...temel, ...ham, surum: SURUM };
  for (const [ad, varsayilan] of Object.entries(temel)) {
    const dizi = Array.isArray(varsayilan);
    if (dizi && !Array.isArray(sonuc[ad])) sonuc[ad] = varsayilan;
    else if (!dizi && typeof varsayilan === "object") {
      const gelen = sonuc[ad];
      sonuc[ad] = gelen && typeof gelen === "object" && !Array.isArray(gelen) ? { ...varsayilan, ...gelen } : varsayilan;
    }
  }
  return sonuc;
}

function oku() {
  for (const a of [ANAHTAR, ESKI]) {
    try {
      const ham = localStorage.getItem(a);
      if (ham) return tamamla(JSON.parse(ham));
    } catch { /* bozuk kayıt: bir öncekine bak */ }
  }
  return bosDurum();
}

export const durum = oku();
export let kayitHatasi = false;

export function kaydet() {
  try {
    localStorage.setItem(ANAHTAR, JSON.stringify(durum));
    kayitHatasi = false;
  } catch {
    kayitHatasi = true;
  }
}

// Açılışta sağlam kaydın bir kopyası ayrılır.
try { localStorage.setItem(ESKI, JSON.stringify(durum)); } catch { kayitHatasi = true; }

export function bugun(t = Date.now()) {
  const d = new Date(t);
  const iki = (n) => String(n).padStart(2, "0");
  const gun = `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}`;
  return (durum.gunler[gun] ??= { kart: 0, dogru: 0, yanlis: 0, yeni: 0, video: 0, dakika: 0 });
}

export const yedekMetni = () => JSON.stringify({ uygulama: "almanca-akis", tarih: new Date().toISOString(), durum });

export function yedektenYukle(metin) {
  let veri;
  try { veri = JSON.parse(metin); } catch { throw new Error("Bu metin bir yedek değil."); }
  if (veri?.uygulama !== "almanca-akis" || typeof veri.durum !== "object") throw new Error("Bu dosya bu uygulamanın yedeği değil.");
  const yeni = tamamla(veri.durum);
  for (const k of Object.keys(durum)) delete durum[k];
  Object.assign(durum, yeni);
  kaydet();
}
