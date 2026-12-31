// Metin karşılaştırma ve cümle sırası denetimi. Saf işlevler.
export const kelimelere = (s) => s.normalize("NFC").replace(/[’‘`´]/g, "'").match(/[\p{L}\p{N}']+/gu) ?? [];

// Türkçe ya da İngilizce klavyeyle yazılan ae/oe/ue/ss kabul edilir; büyük-küçük harf sayılmaz.
export const sade = (k) => k.toLocaleLowerCase("de").replace(/'/g, "")
  .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");

export const ayniMi = (a, b) => kelimelere(a).map(sade).join(" ") === kelimelere(b).map(sade).join(" ");

/** Doğru cümle ile yazılanı hizalar: [{tur: "ayni"|"eksik"|"fazla"|"yanlis", k, yazilan?}] */
export function fark(dogru, yazilan) {
  const a = kelimelere(dogru), b = kelimelere(yazilan);
  const m = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  const es = (i, j) => sade(a[i - 1]) === sade(b[j - 1]);
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      m[i][j] = Math.min(m[i - 1][j - 1] + (es(i, j) ? 0 : 1), m[i - 1][j] + 1, m[i][j - 1] + 1);
  const s = [];
  let i = a.length, j = b.length;
  while (i || j) {
    if (i && j && m[i][j] === m[i - 1][j - 1] + (es(i, j) ? 0 : 1)) {
      s.push(es(i, j) ? { tur: "ayni", k: a[i - 1] } : { tur: "yanlis", k: a[i - 1], yazilan: b[j - 1] });
      i--; j--;
    } else if (i && m[i][j] === m[i - 1][j] + 1) s.push({ tur: "eksik", k: a[--i] });
    else s.push({ tur: "fazla", k: b[--j] });
  }
  return s.reverse();
}

export const benzerlik = (liste) => {
  const beklenen = liste.filter((x) => x.tur !== "fazla").length;
  return beklenen ? liste.filter((x) => x.tur === "ayni").length / beklenen : 0;
};

const NEDEN = {
  BAG: (p) => `Yan cümle bağlaçla başlar: „${p}“ en başta durmalı.`,
  NS: (p) => `Yan cümlede çekimli fiil en sona gider: „${p}“ sonda olmalı.`,
  V1: (p) => `Yan cümle ilk sırayı doldurdu; virgülden hemen sonra fiil gelir: „${p}“.`,
  V2: (p) => `Ana cümlede çekimli fiil ikinci sıradadır: „${p}“ ikinci öge olmalı.`,
  SORU: (p) => `Evet-hayır sorusu çekimli fiille başlar: „${p}“ başta olmalı.`,
  SON: (p) => `Ana cümlede „${p}“ en sona gider; fiilin öbür parçası öndedir.`,
  SICH: (p) => `„${p}“ olabildiğince öne, fiilin (ya da öznenin) hemen arkasına gelir.`,
};

/** Dizilişi denetler: {dogru, neden, enDogal} */
export function sirayiDenetle(kart, dizilis) {
  const ayni = (c) => c.length === dizilis.length && c.every((x, i) => x === dizilis[i]);
  const no = kart.cozumler.findIndex(ayni);
  if (no >= 0) return { dogru: true, enDogal: no === 0 };
  for (const rol of ["BAG", "V1", "NS", "SORU", "V2", "SON", "SICH"]) {
    const parca = Object.keys(kart.roller).find((p) => kart.roller[p] === rol);
    if (parca === undefined) continue;
    const yer = dizilis.indexOf(Number(parca));
    if (!kart.cozumler.some((c) => c.indexOf(Number(parca)) === yer)) return { dogru: false, neden: NEDEN[rol](kart.parcalar[parca]) };
  }
  return { dogru: false, neden: "Fiilin yeri doğru, ama öbür ögeler bu sırayla kulağa doğal gelmiyor." };
}
