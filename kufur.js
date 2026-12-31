// Küfür filtresi: isimler, sohbet ve açık oda listesi için.
// Kelimeler bütün olarak eşleşir; "götürmek", "siklet", "sıkıntı" gibi masum kelimelere dokunmaz.
const H = '\\p{L}*';
const KALIPLAR = [
  `or[ou]s+[pb][uıo]${H}`,
  `sik(i|im|in|iş${H}|ik${H}|er|erim|ersin|erler|ey${H}|ec${H}|ic${H}|iyor${H}|me|mek|mem|meye|ti|tim|tin|tiler|tiğ${H}|tir${H}|ko)?`,
  `am[kq]|aq|am[ıi]na[kmsy]${H}|amına|amc[ıi][kğ]${H}`,
  'piç(i|in|ler|leri|lik|sin|siniz)?|oç',
  `göt(ü|üm|ün|üne|ünü|ünüz|e|ten|ler|oş|lek${H}|veren${H})?`,
  `yarra[kğ]${H}|dalyara[kğ]${H}|ibne${H}|kahpe${H}|pezeven${H}|gavat${H}|puşt${H}|kalta[kğ]${H}|sürtü[kğ]${H}`,
  `fahişe${H}|kancı[kğ]${H}|taşşa[kğ]${H}|taşa[kğ]${H}|yavşa[kğ]${H}|şerefsiz${H}`,
  `${H}fuck${H}|shit(s|ty|head|ting)?|bitch${H}|cunts?|nigg(er|a)s?|whore${H}|slut${H}|asshole${H}|fag(got)?s?|pussy`,
];
const KOTU = new RegExp(`^(?:${KALIPLAR.join('|')})$`, 'u');
const RAKAM = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };

const kucuk = (s) => s.replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr-TR');
const tekrarsiz = (s) => s.replace(/(.)\1{2,}/gu, '$1');

function kufurMu(kelime) {
  const k = kucuk(kelime);
  // "s1ktir" gibi rakamla yazılanlar ve "xxx123" gibi sonuna rakam eklenenler; I tuşuyla yazılan İngilizce kelimeler
  const bicimler = [k.replace(/[013457@$]/g, (c) => RAKAM[c]), k.replace(/[\d@$]/g, ''), kelime.toLowerCase()];
  return bicimler.some((b) => KOTU.test(b) || KOTU.test(tekrarsiz(b)));
}

const yildizla = (s) => '*'.repeat(Math.min(8, [...s].length));

// Metindeki küfürleri yıldızlar
function sansurle(metin) {
  return metin
    // Harfleri ayrılarak yazılanlar: "s i k t i r", "p.i.ç"
    .replace(/(?<![\p{L}\p{N}])\p{L}(?:[\s._*-]+\p{L}(?![\p{L}\p{N}])){2,}/gu, (m) => (kufurMu(m.replace(/[^\p{L}]/gu, '')) ? yildizla(m) : m))
    .replace(/[\p{L}\p{N}@$]+/gu, (m) => (kufurMu(m) ? yildizla(m) : m));
}

const temizMi = (metin) => sansurle(metin) === metin;

module.exports = { kufurMu, sansurle, temizMi };
