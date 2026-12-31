// Aralıklı tekrar. Saf işlevler: durum dışarıdan verilir.
const DK = 60e3, GUN = 864e5;
export const ARALIK = [1 * DK, 10 * DK, GUN, 3 * GUN, 7 * GUN, 16 * GUN, 35 * GUN, 90 * GUN];

// sonuc: "yanlis" | "zor" | "dogru" | "yeni" (ilk kez görüldü, öğreniliyor)
export function puanla(kayit, sonuc, simdi = Date.now()) {
  const k0 = kayit?.k ?? 0;
  // Vadesinden önce sorulan yerleşmiş kelime doğru bilinirse takvimi değişmez.
  if (sonuc === "dogru" && k0 >= 2 && simdi < kayit.sonraki) return { ...kayit, son: simdi };
  const k = sonuc === "yanlis" ? 0
    : sonuc === "yeni" ? 1
    : sonuc === "zor" ? Math.max(1, k0 - 1)
    : Math.min(ARALIK.length - 1, k0 + 1);
  return { k, son: simdi, sonraki: simdi + ARALIK[k], yanlis: (kayit?.yanlis ?? 0) + (sonuc === "yanlis" ? 1 : 0) };
}

// Kelime kartlarının yaklaşık üçte biri yeni; çok hata varsa daha az.
export function yeniOrani(sonuclar) {
  if (sonuclar.length < 6) return 1 / 3;
  const hata = sonuclar.filter((x) => !x).length / sonuclar.length;
  return hata > 0.5 ? 0.08 : hata > 0.35 ? 0.18 : 1 / 3;
}

const rastgele = (l) => l[Math.floor(Math.random() * l.length)];

/** Sıradaki kelimeyi seçer: {kelime, yeni} veya null (o an uygun kelime yoksa).
 *  uygun: gösterilebilecek kelimeler; konu verilirse yalnızca o konudan. */
export function kelimeSec(durum, uygun, { konu = null, sonGosterilen = [], simdi = Date.now() } = {}) {
  const aday = uygun.filter((k) => !sonGosterilen.includes(k.id) && (!konu || k.konu === konu));
  const yeniler = aday.filter((k) => !durum.tekrar[k.id]);
  const gorulmus = aday.filter((k) => durum.tekrar[k.id]);
  const vadeli = gorulmus.filter((k) => durum.tekrar[k.id].sonraki <= simdi)
    .sort((a, b) => durum.tekrar[a.id].sonraki - durum.tekrar[b.id].sonraki);
  // Henüz oturmamış kelimeler vadesi biraz erken de gelse sorulabilir.
  const ogrenilen = gorulmus.filter((k) => durum.tekrar[k.id].k <= 1)
    .sort((a, b) => durum.tekrar[a.id].son - durum.tekrar[b.id].son);

  // İkisi de yoksa bugünlerde öğrenilenler ara vererek pekiştirilir.
  if (!vadeli.length && !ogrenilen.length) ogrenilen.push(...gorulmus.filter((k) => durum.tekrar[k.id].k <= 3 && simdi - durum.tekrar[k.id].son > 15 * DK)
    .sort((a, b) => durum.tekrar[a.id].son - durum.tekrar[b.id].son));

  const tekrarVar = vadeli.length || ogrenilen.length;
  if (tekrarVar && yeniler.length) durum.yeniBirikim += yeniOrani(durum.sonuclar);
  const yeniSirasi = yeniler.length && (durum.yeniBirikim >= 1 || !Object.keys(durum.tekrar).length);
  if (yeniSirasi) {
    durum.yeniBirikim = Math.max(0, durum.yeniBirikim - 1);
    const once = durum.oncelik.map((id) => yeniler.find((k) => k.id === id)).find(Boolean);
    return { kelime: once ?? rastgele(yeniler), yeni: true };
  }
  if (vadeli.length) return { kelime: vadeli[0], yeni: false };
  if (ogrenilen.length) return { kelime: ogrenilen[0], yeni: false };
  // Tekrar edilecek bir şey yok: sıra boş geçmesin diye birikim artar, akış başka kart gösterir.
  durum.yeniBirikim = Math.min(1, durum.yeniBirikim + yeniOrani(durum.sonuclar) / 2);
  return null;
}
