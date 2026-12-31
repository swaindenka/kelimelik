// Oyun mantığı: puanlama, tahmin, yıldız, tuzaklar, küfür filtresi
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../game');
const { sansurle, temizMi } = require('../kufur');

const sayac = (w) => [...w].reduce((c, h) => ({ ...c, [h]: (c[h] || 0) + 1 }), {});
const sigar = (w, h) => Object.entries(sayac(w)).every(([k, n]) => (h[k] || 0) >= n);
const seviyeler = (n, seviye, tur, secenek) => Array.from({ length: n }, (_, i) =>
  G.seviyeUret(seviye + (i % 10), 'normal', tur, i % 5 ? 'tr' : 'en', { oyuncu: 1 + (i % 6), ...secenek }));

// Elle kurulmuş küçük seviye: "kalem" harfleri
const kucukSeviye = (ek = {}) => ({
  dil: 'tr', minHarf: 3, buyukUzunluk: 5, puanCarpan: 1, bonus: [], takimPuan: 0,
  harfSayaci: sayac('kalem'), harfler: [...'kalem'].map((ch) => ({ ch, carpan: 1 })),
  tahta: [{ w: 'kale', bulan: null }, { w: 'kalem', bulan: null }], ...ek,
});

test('kelime puanı: harf toplamı × 10 × uzunluk × büyük kelime', () => {
  const lv = kucukSeviye();
  assert.equal(G.kelimePuani(lv, 'kale'), 50);       // 4 × 10 × 1.25
  assert.equal(G.kelimePuani(lv, 'kalem'), 180);     // 6 × 10 × 1.5 × 2
  lv.harfler[0].carpan = 3;                          // K ×3
  assert.equal(G.kelimePuani(lv, 'kale'), 75);
});

test('tahmin sonuçları', () => {
  const lv = kucukSeviye();
  const tur = (w) => G.tahminKontrol(lv, w).tur;
  assert.equal(tur('KALE'), 'yeni');
  assert.equal(tur('ka'), 'kisa');
  assert.equal(tur('masa'), 'harf');
  assert.equal(tur('elma'), 'bonus');
  assert.equal(tur('lmk'), 'yok');
  lv.tahta[0].bulan = 'x';
  assert.equal(tur('kale'), 'zaten');
  lv.harfler[4].buz = true; // M buzlu
  assert.equal(tur('kalem'), 'buz');
});

test('yıldız eşikleri', () => {
  const lv = kucukSeviye({ puanHedef: 100, puanMax: 200 });
  for (const [puan, y] of [[99, 0], [100, 1], [150, 2], [200, 3]]) { lv.takimPuan = puan; assert.equal(G.yildiz(lv), y); }
  lv.takimPuan = 0; lv.tahta.forEach((s) => { s.bulan = 'x'; });
  assert.equal(G.yildiz(lv), 3);
});

test('üretilen her seviye oynanabilir', () => {
  for (const lv of seviyeler(400, 1)) {
    assert.ok(lv.tahta.length >= 8, `${lv.tohum}: ${lv.tahta.length} kelime`);
    assert.ok(lv.tahta.every((s) => sigar(s.w, lv.harfSayaci) && s.w.length >= lv.minHarf));
    assert.ok(lv.puanHedef > 0 && lv.puanHedef < lv.puanMax);
    for (const h of lv.harfler) assert.equal(!!h.sahte, !lv.harfSayaci[h.ch]);
  }
});

test('buz ve bomba adil', () => {
  let buz = 0, bomba = 0;
  for (const lv of seviyeler(600, 10, 'normal')) {
    const b = lv.harfler.find((h) => h.buz);
    if (b) {
      buz++;
      const serbest = lv.tahta.filter((s) => !G.buzluKelime(lv, s.w)).length;
      assert.ok(lv.buzKalan >= 2 && lv.buzKalan <= serbest * 0.55 && serbest < lv.tahta.length);
    }
    const m = lv.harfler.find((h) => h.bomba);
    if (m) {
      bomba++;
      assert.ok(!m.gizli && !m.buz && !m.sahte);
      assert.ok(lv.tahta.filter((s) => s.w.length >= lv.bombaMin && s.w.includes(m.ch) && !G.buzluKelime(lv, s.w)).length >= 2);
    }
  }
  assert.ok(buz > 50 && bomba > 50);
});

test('görev metni gizli harfi söylemez', () => {
  let bakilan = 0;
  for (const lv of seviyeler(1500, 10, 'gorev')) {
    const g = lv.harfler.find((h) => h.gizli);
    if (!g) continue;
    bakilan++;
    assert.ok(!lv.gorevler.some((x) => x.tur === 'harf' && x.ch === g.ch));
  }
  assert.ok(bakilan > 300);
});

test('kaba kelimeler tahtaya çıkmaz ama sözlükte kalır', () => {
  const { yaygin, tum } = G.DILLER.tr;
  for (const w of ['fahişe', 'sıçmak', 'şerefsiz', 'porno', 'tecavüz']) { assert.ok(!yaygin[w], w); assert.ok(tum.has(w), w); }
  for (const { yaygin: y } of Object.values(G.DILLER)) for (const w of Object.keys(y)) assert.ok(temizMi(w), w);
});

test('küfür filtresi', () => {
  for (const m of ['siktir git', 'S1KTİR', 's i k t i r', 'p.i.ç', 'piççççsin', 'FUCK you', 'orospu123']) assert.ok(!temizMi(m), m);
  for (const m of ['çok sıkıntı var', 'götürmek', 'siklet', 'cunta', 'Amina geldi', 'I am ok', 'a b c d', 'boksör 45']) assert.ok(temizMi(m), m);
  assert.equal(sansurle('sen siktir git'), 'sen ****** git');
});
