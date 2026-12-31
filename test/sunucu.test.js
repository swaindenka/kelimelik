// Sunucu: gerçek süreç + gerçek soketlerle oda, kimlik, bağlantı kopması ve kötüye kullanım
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { io } = require('socket.io-client');

const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
async function kadar(kosul, aciklama, ms = 5000) {
  for (const son = Date.now() + ms; Date.now() < son; await bekle(15)) if (kosul()) return;
  assert.fail('beklenen olmadı: ' + aciklama);
}

// Boş bir portta sunucu başlatır; test bitince soketlerle birlikte kapanır
async function sunucu(t, env = {}) {
  const c = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: 0, ...env }, stdio: ['ignore', 'pipe', 'ignore'] });
  const soketler = [];
  t.after(() => { soketler.forEach((s) => s.disconnect()); c.kill(); });
  const url = await new Promise((r) => c.stdout.on('data', (d) => { const m = /http:\S+/.exec(d); if (m) r(m[0]); }));
  return {
    url,
    ayakta: () => c.exitCode === null,
    async baglan() {
      const s = io(url, { transports: ['websocket'], forceNew: true, reconnection: false });
      soketler.push(s);
      s.sohbet = []; s.olay = [];
      s.on('durum', (d) => { s.d = d; });
      s.on('sohbet', (k) => s.sohbet.push(k));
      s.onAny((ad) => s.olay.push(ad));
      s.katil = (v) => new Promise((r) => s.emit('katil', v, r));
      await new Promise((r) => s.on('connect', r));
      return s;
    },
  };
}
const kisi = (s, isim) => s.d?.oyuncular.find((p) => p.isim === isim);

test('bozuk mesajlar sunucuyu düşürmez', async (t) => {
  const sv = await sunucu(t);
  const s = await sv.baglan();
  const kotu = [null, undefined, 5, 'x', [], { toString: 1, valueOf: 1 }, { kod: { toString: 1 }, isim: { toString: 1 }, sure: { valueOf: 1 }, zorluk: { toString: 1 } }];
  const olaylar = ['ayar', 'baslat', 'lobi', 'atla', 'hazir', 'sohbet', 'tepki', 'ipucu', 'tahmin', 'cikar', 'ayril', 'listeIzle', 'listeBirak'];
  for (const k of kotu) { s.emit('katil', k); s.emit('katil', k, () => {}); }
  await bekle(100);
  const s2 = await sv.baglan();
  assert.ok((await s2.katil({ isim: 'a' })).ok);
  for (const o of olaylar.filter((x) => x !== 'ayril')) for (const k of kotu) { s2.emit(o, k); s2.emit(o, k, () => {}); }
  await bekle(200);
  assert.ok(sv.ayakta());
  assert.ok((await (await sv.baglan()).katil({ isim: 'b' })).ok);
});

test('kimlik anahtarsız devralınamaz, anahtarla geri dönülür', async (t) => {
  const sv = await sunucu(t);
  const [a, b, c] = [await sv.baglan(), await sv.baglan(), await sv.baglan()];
  const r = await a.katil({ isim: 'Sahip' });
  await b.katil({ kod: r.kod, isim: 'Misafir' });
  await kadar(() => b.d, 'durum');
  assert.ok(!JSON.stringify(b.d).includes(r.anahtar), 'anahtar başkalarına gitmemeli');
  const x = await c.katil({ kod: r.kod, isim: 'Hirsiz', oyuncuId: r.oyuncuId, anahtar: 'yanlis' });
  assert.notEqual(x.oyuncuId, r.oyuncuId);
  assert.ok(a.connected);
  const a2 = await sv.baglan();
  assert.equal((await a2.katil({ kod: r.kod, isim: 'Sahip', oyuncuId: r.oyuncuId, anahtar: r.anahtar })).oyuncuId, r.oyuncuId);
  await kadar(() => !a.connected && a.olay.includes('baskaSekme'), 'eski sekme kapanmalı');
  await kadar(() => kisi(b, 'Sahip').bagli && b.d.sahip === r.oyuncuId, 'sahip bağlı ve sahip kalmalı');
});

test('sahip kısa kopmada sahipliği korur, uzun kopmada devreder', async (t) => {
  const sv = await sunucu(t, { SAHIP_BEKLEME: 500 });
  const [a, b] = [await sv.baglan(), await sv.baglan()];
  const r = await a.katil({ isim: 'Sahip' });
  const rb = await b.katil({ kod: r.kod, isim: 'Misafir' });
  a.disconnect();
  await kadar(() => b.d && !kisi(b, 'Sahip').bagli, 'kopma');
  const a2 = await sv.baglan();
  await a2.katil({ kod: r.kod, isim: 'Sahip', oyuncuId: r.oyuncuId, anahtar: r.anahtar });
  await bekle(700);
  assert.equal(b.d.sahip, r.oyuncuId);
  a2.disconnect();
  await kadar(() => b.d.sahip === rb.oyuncuId, 'sahiplik devri');
});

test('kopan oyuncular lobiyi doldurmaz', async (t) => {
  const sv = await sunucu(t, { KOPUK_SILME: 200, SUPURME: 100 });
  const a = await sv.baglan();
  const r = await a.katil({ isim: 'Sahip' });
  const digerleri = await Promise.all(Array.from({ length: 29 }, () => sv.baglan()));
  await Promise.all(digerleri.map((s, i) => s.katil({ kod: r.kod, isim: 'g' + i })));
  assert.match((await (await sv.baglan()).katil({ kod: r.kod, isim: 'x' })).hata, /dolu/);
  digerleri.forEach((s) => s.disconnect());
  await kadar(() => a.d.oyuncular.length === 1, 'kopanlar silinmeli');
  assert.ok((await (await sv.baglan()).katil({ kod: r.kod, isim: 'x' })).ok);
});

test('odada kimse kalmayınca oyun durur, dönünce devam eder', async (t) => {
  const sv = await sunucu(t);
  const a = await sv.baglan();
  const r = await a.katil({ isim: 'Solo' });
  a.emit('baslat');
  await kadar(() => a.d?.durum === 'oyun', 'başlangıç');
  a.disconnect();
  const kalan = a.d.bitis - a.d.simdi;
  await bekle(1500);
  const b = await sv.baglan();
  await b.katil({ kod: r.kod, isim: 'Solo', oyuncuId: r.oyuncuId, anahtar: r.anahtar });
  await kadar(() => b.d, 'durum');
  assert.equal(b.d.durum, 'oyun');
  assert.ok(Math.abs(b.d.bitis - b.d.simdi - kalan) < 700, `kalan ${kalan} → ${b.d.bitis - b.d.simdi}`);
});

test('bir bağlantı tek odada olur; boş kalan oda kapanır', async (t) => {
  const sv = await sunucu(t);
  const [a, g] = [await sv.baglan(), await sv.baglan()];
  const r = await a.katil({ isim: 'Sahip' });
  await g.katil({ kod: r.kod, isim: 'Gezgin' });
  const r2 = await g.katil({ isim: 'Gezgin' });
  await kadar(() => !kisi(a, 'Gezgin'), 'ilk odadan ayrılmalı');
  await g.katil({ kod: r.kod, isim: 'Gezgin' });
  assert.match((await (await sv.baglan()).katil({ kod: r2.kod, isim: 'x' })).hata, /bulunamadı/);
});

test('oda açma sınırı', async (t) => {
  const sv = await sunucu(t, { IP_ODA: 5 });
  const c = [];
  for (let i = 0; i < 7; i++) c.push(await (await sv.baglan()).katil({ isim: 'x' }));
  assert.equal(c.filter((r) => r.ok).length, 5);
  assert.match(c[6].hata, /oda açılamıyor/);
});

test('sahip oyuncu çıkarır; çıkarılan geri giremez, başkası çıkaramaz', async (t) => {
  const sv = await sunucu(t);
  const [a, b, c] = [await sv.baglan(), await sv.baglan(), await sv.baglan()];
  const r = await a.katil({ isim: 'Sahip', cihaz: 'cihaz-a' });
  const rb = await b.katil({ kod: r.kod, isim: 'Kaba', cihaz: 'cihaz-b' });
  await c.katil({ kod: r.kod, isim: 'Iyi', cihaz: 'cihaz-c' });
  c.emit('cikar', rb.oyuncuId);
  await bekle(150);
  assert.ok(kisi(a, 'Kaba'));
  a.emit('cikar', rb.oyuncuId);
  await kadar(() => b.olay.includes('cikarildin') && !kisi(a, 'Kaba'), 'çıkarılma');
  b.sohbet.length = 0;
  a.emit('sohbet', 'gitti mi');
  assert.match((await b.katil({ kod: r.kod, isim: 'Kaba', cihaz: 'cihaz-b' })).hata, /çıkarıldın/);
  assert.match((await b.katil({ kod: r.kod, isim: 'K', cihaz: 'cihaz-b', oyuncuId: rb.oyuncuId, anahtar: rb.anahtar })).hata, /çıkarıldın/);
  assert.equal(b.sohbet.length, 0);
  // Aynı ağdaki başkası etkilenmez
  assert.ok((await (await sv.baglan()).katil({ kod: r.kod, isim: 'Yeni', cihaz: 'cihaz-d' })).ok);
});

test('sohbet sınırı iki kutu için ortak; isim ve mesaj sansürlenir', async (t) => {
  const sv = await sunucu(t);
  const a = await sv.baglan();
  await a.katil({ isim: 'orospu' });
  await kadar(() => kisi(a, 'Oyuncu'), 'küfürlü isim değişmeli');
  a.emit('sohbet', 'siktir git');
  for (let i = 0; i < 20; i++) { a.emit('sohbet', 'x' + i); a.emit('tahmin', '/y' + i, () => {}); }
  await bekle(250);
  const m = a.sohbet.filter((k) => k.tur === 'sohbet');
  assert.equal(m.length, 6);
  assert.equal(m[0].metin, '****** git');
});

test('statik dosyalar sıkıştırılır', async (t) => {
  const sv = await sunucu(t);
  const r = await fetch(sv.url + '/client.js', { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(r.headers.get('content-encoding'), 'gzip');
  assert.ok((await r.text()).includes('Kelime Avı'));
});
