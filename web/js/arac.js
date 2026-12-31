// Küçük arayüz yardımcıları ve seslendirme.
export function h(etiket, ozellik = {}, ...cocuk) {
  const e = document.createElement(etiket);
  for (const [a, d] of Object.entries(ozellik)) {
    if (d === null || d === undefined || d === false) continue;
    if (a.startsWith("on")) e.addEventListener(a.slice(2), d);
    else if (a === "class") e.className = d;
    else e.setAttribute(a, d === true ? "" : d);
  }
  e.append(...cocuk.flat(9).filter((c) => c !== null && c !== undefined && c !== false));
  return e;
}

export const dugme = (metin, tik, sinif = "", ek = {}) => h("button", { type: "button", class: "dugme " + sinif, onclick: tik, ...ek }, metin);
export const de = (metin, sinif = "") => h("span", { lang: "de", class: sinif }, metin);

let bildirimZamani;
export function bildir(metin, geriAl) {
  const kutu = document.getElementById("bildirim");
  clearTimeout(bildirimZamani);
  const kapat = () => { kutu.hidden = true; };
  kutu.replaceChildren(h("span", {}, metin));
  if (geriAl) kutu.append(h("button", { type: "button", onclick: () => { geriAl(); kapat(); } }, "Geri al"));
  kutu.hidden = false;
  bildirimZamani = setTimeout(kapat, 4500);
}

const SES = "speechSynthesis" in window ? window.speechSynthesis : null;
let okunan = null; // Safari, başvurusu kalmayan cümleyi yarıda kesebiliyor
function almancaSes() {
  const sesler = (SES?.getVoices() ?? []).filter((s) => /^de([-_]|$)/i.test(s.lang));
  const puan = (s) => (/de[-_]DE/i.test(s.lang) ? 4 : 0) + (/natural|premium|enhanced|anna|petra|markus|katja/i.test(s.name) ? 2 : 0) + (s.localService ? 1 : 0);
  return sesler.sort((a, b) => puan(b) - puan(a))[0] ?? null;
}
SES?.getVoices(); // listeyi yüklemeye başlat

// Liste boşsa henüz yüklenmemiştir (iPhone'da olağan); ses varmış gibi davranılır.
export const almancaVar = () => !!SES && (!SES.getVoices().length || !!almancaSes());

export const YAVAS = 0.6, NORMAL = 1, HIZLI = 1.3;
export function oku(metin, hiz = NORMAL) {
  if (!SES) return bildir("Bu tarayıcı sesli okumayı desteklemiyor.");
  const ses = almancaSes();
  if (!ses && SES.getVoices().length) return bildir("Bu tarayıcıda Almanca ses yok. iPhone'da ya da Edge'de dene.");
  SES.cancel();
  okunan = new SpeechSynthesisUtterance(metin);
  okunan.lang = "de-DE";
  if (ses) okunan.voice = ses;
  okunan.rate = hiz;
  SES.speak(okunan);
}
export const sus = () => SES?.cancel();

export const sesDugmesi = (metin, hiz = NORMAL) => h("button", { type: "button", class: "ses", "aria-label": "Dinle: " + metin, onclick: () => oku(metin, hiz) },
  simge("M4 9v6h4l5 4V5L8 9H4zm12.5 3a4 4 0 0 0-2-3.5v7a4 4 0 0 0 2-3.5z"));

export function simge(yol, dolu = true) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", yol);
  if (dolu) p.setAttribute("fill", "currentColor");
  else for (const [a, d] of [["fill", "none"], ["stroke", "currentColor"], ["stroke-width", "1.8"], ["stroke-linecap", "round"], ["stroke-linejoin", "round"]]) p.setAttribute(a, d);
  s.append(p);
  return s;
}

export const karistir = (l) => {
  const a = [...l];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
