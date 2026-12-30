# Kolon Havuzu

Şans oyunları (Şans Topu, Süper Loto, İddaa) için kombinasyon havuzu, çekiliş analizi, tahmin ve kupon aracı: FastAPI + MongoDB backend, React (CRA + CRACO, Tailwind, shadcn/ui) frontend.

## Özellikler

- **Dashboard** (açılış sayfası): iddaa maç ve kupon özeti, oyunların havuzu, son çekilişi ve öne çıkan sayıları,
  taslak kuponlar ve araçlara kısayollar. Hesaba ait bölümler giriş ister.
- **Harcama Günlüğüm:** oynanan kuponların harcaması, kazancı ve net sonucu; aylık limit ve mola modu. Ayrıntı: "Harcama
  Günlüğüm, limit ve mola".
- **Yönetim paneli** (`/admin`): kullanıcılar ve oynadıkları oyunlar, canlı ziyaretçi hareketleri, banner, hikâye,
  kampanya, site ayarları ve yasal metinler. Ayrıntı: "Yönetim paneli".
- **Oyun Dashboard** (Şans Oyunları grubunda): Otomatik ID Üreteci, Çekilişler, Toplu ID Sorgu ve Geriye Dönük Test
  buradan açılır (menüde ayrı satırları yoktur; `Sidebar.jsx` `TABS` içinde `parent: "gamesdash"`).
- **Online Oyunlar:** 101 Okey, Tavla ve Satranç için menüde yer tutucu sayfalar ("Hazırlanıyor"); oyunlar henüz yok.
- **Şans Topu:** C(34,5) = 278.256 beşlinin her biri bir kez, artı top rastgele; sıra no ile arama, sayı filtreleme,
  örnek tahminler, Excel'e aktarma.
- **Süper Loto:** C(60,6) = 50.063.860 altılının her biri bir kez, rastgele sırada (sıra = ID); Şans Topu ile aynı
  sayfa: üretme / temizleme, sıra no ile arama, 6 sayı seçip ID bulma, örnek tahminler, Excel'e aktarma (ilk 100.000).
  Havuz bellekte altılıların sıra numarası (colex, uint32) olarak tutulur (~200 MB) ve MongoDB GridFS'e (`superloto`
  kovası, meta: `superloto_meta`) tek dosya olarak yazılır; backend açılışta arka planda yükler (birkaç saniye, bu
  sırada uçlar 503). Üretim ~10 sn sürer ve tüm ID'leri değiştirir.
- **Otomatik ID Üreteci:** hedef ortalamalı (aritmetik / geometrik / harmonik) ID listeleri.
- **Çekilişler:** üstteki oyun seçiciyle Şans Topu ya da Süper Loto; tek tek, metinle ya da Excel şablonuyla toplu
  çekiliş girişi, havuzla eşleşme ve istatistikler. Süper Loto çekilişleri `superloto_draws` koleksiyonunda; her
  çekilişin havuzdaki birebir ID'si, kademe sayıları (C(6,k)·C(54,6−k)) ve 5 tutan 324 ID'nin listesi gösterilir;
  istatistikte artı top yerine en sık birlikte çıkan sayı çiftleri yer alır.
  **Sıcak Sayı Haritası** (iki oyunda): her sayı bir hücre, renk beklenen çıkma sayısından (çekiliş × seçilen adet /
  aralık) sapmayı gösterir; sıcak (turuncu→kırmızı) / soğuk (mavi), hücrede çıkma sayısı ya da beklenenden fark.
- **Toplu ID Sorgu:** oyun seçiciyle Şans Topu ya da Süper Loto havuzunda en fazla 50.000 ID'yi sırayla sorgulama
  (her oyunun listesi ayrı), havuzda olmayan ID'ler, sık geçen sayılar, Excel / metin çıktısı, seçilen kolonları o
  oyunun kuponuna ekleme. Süper Loto ucu: `POST /api/superloto/bulk-lookup` (+ `/export-excel`).
- **İddaa › Maçlar & Kupon:** maçlar (resmî kupon kodu, lig, takımlar, tarih/saat) ve oranlar elle girilir: Maç Sonucu,
  Çifte Şans, 1,5 / 2,5 / 3,5 Alt-Üst, Karşılıklı Gol, İlk Yarı, İY/MS, Toplam Gol ve serbest metinli "Diğer". Oranlara
  dokunarak kupon oluşturulur (her maçtan bir tahmin, en fazla 20 maç; ad ve tutar isteğe bağlı), PDF / PNG / JPG olarak
  indirilir, `/?iddaa=…` salt okunur bağlantısıyla paylaşılır. Kupon, oluşturulduğu andaki oranı saklar.
  Maçlar **Excel** ile toplu da yüklenir: Maç Ekle panelinden şablon indirilir (her satır bir maç, her oran ayrı sütun,
  en fazla 500 satır; sütunlar başlığa göre okunur), hatalı ve zaten kayıtlı satırlar nedenleriyle listelenir
  (`backend/iddaa_excel.py`).
- **İddaa › Maç Sonuçları:** skorlar elle girilir (ilk yarı isteğe bağlı; ertelenen/iptal maçın oranı 1,00), tahminler
  kendiliğinden sonuçlanır ("Diğer" elle işaretlenir) ve sonuç kuponu oluşur. Kaydetme ve kupon oluşturma giriş ister;
  maçlar ve kuponlar yalnız sahibine görünür. Uçlar `/api/iddaa` (`backend/iddaa_routes.py`, `iddaa_render.py`),
  koleksiyonlar `iddaa_matches`, `iddaa_coupons`. Bahis türleri `frontend/src/lib/iddaa.js` ile aynı tutulmalıdır.
- **Geriye Dönük Test**.
- **Tema:** sağ üstteki anahtarla koyu (varsayılan) ya da açık tema; seçim tarayıcıda saklanır. Renkler
  `frontend/src/theme.css` değişkenlerinden gelir (açık temada slate ölçeği tersine döner).
- **Onay çubuğu:** silme / yeniden üretme gibi işlemlerde tarayıcı penceresi yerine ekranın üst-ortasında yatay onay
  çubuğu (`components/ConfirmBar.jsx`, `await confirmAction({ title, message, confirmText })`); Esc ya da dışarı
  tıklamak vazgeçer.
- **Kupon kutusu** (sağ alt, her sekmede): Toplu ID Sorgu, Örnek Tahminler ve Filtreleme sonuçlarından (Süper Loto
  sayfası dahil) kolon seçip kupona ekleme (en fazla 20 kolon; her oyunun ayrı açık kuponu, kutunun üstünde oyun seçici), hesaba taslak kaydetme, son çekilişe göre **Sonuç** (isabetler renkli),
  kuponu ve sonucu PDF / PNG / JPG olarak dışa aktarma, kayıtlı kuponu salt okunur bağlantıyla paylaşma.

## Yerelde çalıştırma (Windows, PowerShell)

Ön koşullar: Python 3.11, Node + yarn 1.22, MongoDB servisi `localhost:27017`. Portlar: backend 8002, frontend 3002.

Backend (http://localhost:8002):
```powershell
cd backend
py -3.11 -m venv venv                      # ilk kez
.\venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env                # ilk kez; ardından SECRET_KEY'i doldurun (aşağıda)
.\venv\Scripts\python.exe -m uvicorn server:app --reload --host 127.0.0.1 --port 8002
```

`SECRET_KEY`: hesap oturumları için JWT imza anahtarı, en az 32 karakter; yoksa backend başlamaz. Değiştirmek tüm oturumları kapatır.
```powershell
.\venv\Scripts\python.exe -c "import secrets;print(secrets.token_urlsafe(48))"
```

Frontend (http://localhost:3002):
```powershell
cd frontend
Copy-Item .env.example .env                # ilk kez
yarn install
yarn start
```

## Hesaplar ve taslak kuponlar

- Uygulama giriş istemez; yalnızca kupon kaydetmek ve dışa aktarmak hesap ister (e-posta + şifre, `/api/auth`).
  Kayıt/giriş kupon kutusunun içinden yapılır.
- Taslak kuponlar (`/api/coupons`, Mongo `coupons`) yalnızca sahibine görünür ve **yalnızca kolonların sayılarını**
  tutar; havuz ID'si kupona yazılmaz (kolonda ek alan gönderilirse 422).
- Dışa aktarma: `GET /api/coupons/{id}/export`, `POST /api/coupons/export` (kaydedilmemiş kupon),
  `POST /api/coupons/result-export` (`draw_id` çekilişine, verilmezse son çekilişe göre sonuç); `?format=pdf|png|jpg`. Görseller Pillow ile çizilir,
  yazı tipi sistemden alınır (Windows: Segoe UI / Arial, Linux: DejaVu / Liberation).
- **Sonuç sekmesi:** açık kupon için çekiliş tarihi seçilir (varsayılan son çekiliş; liste `GET /api/draws/brief` ve
  `/api/superloto/draws/brief`). Oynandı işaretlerken kuponun çekiliş tarihi sorulur, kendiliğinden doldurulmaz; oynanmış
  kuponun "Sonucu gör" ekranı hep o tarihin çekilişini kullanır, çekiliş yoksa başka tarihe geçmez.
- **Dengeli Artı Top** (yalnızca Şans Topu, `frontend/src/lib/bonus.js`): anahtar açıkken (varsayılan) kupona eklenen kolona
  kuponda en az kullanılan artı top verilir; "Artı Topları Dengele" tüm kolonları yeniden dağıtır (her artı top en az
  ⌊N/14⌋, en fazla ⌈N/14⌉ kez; aynı artı topu alanların ortak ana sayısı en az), artı topa tıklanarak elle de seçilir.
  Havuz ve ana sayılar değişmez. Artı topu havuzdakinden farklı kolon, taslakta `source_bonus` ve `bonus_by`
  (`dengeli` / `elle`) taşır; çıktı ve paylaşımda bunlar yer almaz.
- **Kupon karnesi:** ihtimal = k/14 + (1 − k/14) × p3 (k: farklı artı top sayısı). p3'ü `POST /api/coupons/three-plus`
  278.256 beşlinin tamamını tarayarak bulur ve önbelleğe alır (`backend/prize_odds.py`). Kolon ücreti yönetim panelinde
  Ayarlar › Şans Topu kolon ücreti (varsayılan 15 TL).
- **Kupon Optimize Edici** (yalnızca Şans Topu): `POST /api/coupons/optimize` (girişsiz) havuzdan rastgele ya da Toplu ID Sorgu
  listesinden aldığı 100 / 500 / 1000 adaydan ortak sayısı az, 1-34 sayılarını dengeli kullanan kolonları seçer
  (`backend/coupon_optimizer.py`: 25 başlangıç × 6000 deneme, en düşük cezalı 5 kupondan p3'ü en yüksek olan). Havuz yalnızca
  okunur. Kupon, önizlemede **Kupona Aktar** denince değişir; "Boş yerleri tamamla"da mevcut kolonlar aynen kalır ve hesaba
  katılır. 500 adaylı 20 kolonda p3 ortalaması %28,9 (rastgele kupon %26,3); 5+1 ihtimali değişmez.
- İçe aktarma: `POST /api/coupons/scan` (girişsiz; PDF/PNG/JPG, en fazla 10 MB) dosyadaki ya da fotoğraftaki kolonları okur,
  **hiçbir şey kaydetmez**; sonucu kullanıcı kontrol ekranında düzeltip açık kupona aktarır. Yazı tanıma (RapidOCR) sunucuda
  çalışır, görsel dış servise gitmez (`coupon_scan.py`):
  1. Kolon Havuzu çıktılarına kupon bilgisi gömülür (PDF anahtar kelimeleri, PNG metni, JPG yorumu); bunlar birebir okunur.
  2. Gömülü bilgisi olmayan Kolon Havuzu dosyasında (eski çıktı, mesajlaşma uygulamasından geçmiş görsel) kolon satırları okunur.
  3. Bayi kuponu, el yazısı ve fotoğrafta okunabilen satırlar gelir; emin olunmayanlar "kontrol edin" diye işaretlenir.
  Üstü kalemle işaretlenen oyun kartları (basılı sayı tablosu) okunmaz. Sınır: IP başına dakikada 10 tarama, sırayla.
- Paylaşım: Taslaklarım'da **Bağlantı oluştur** kupona tahmin edilemez bir anahtar (`share_token`) verir; bağlantı
  `/?kupon=<anahtar>`. Bağlantıyı açan herkes girişsiz yalnızca kupon adını, kolonları ve son çekilişe göre sonucu görür,
  indirebilir; değiştiremez. Yanıtta sahibi, e-postası ya da kupon id'si yoktur. Sahibi kuponu güncellerse bağlantı güncel
  hali gösterir; paylaşım kaldırılır ya da kupon silinirse bağlantı 404 olur, yeniden paylaşım yeni anahtar üretir.
  Uçlar: `POST|DELETE /api/coupons/{id}/share` (sahibi), `GET /api/coupons/shared/{anahtar}` ve `.../export`,
  `.../result-export` (girişsiz).

## Harcama Günlüğüm, limit ve mola

Uçlar `/api/plays` (`backend/plays.py`, `plays_routes.py`, `play_guard.py`); hepsi giriş ister ve yalnızca sahibinin verisini döner.

- **Oynandı işareti:** kupon `plays` kaydına bağlanır, kolonları kilitlenir (değiştirme ve silme 409). Kolon ücreti ve ödenen
  tutar kayda yazılır; ücret sonradan değişse de eski kayıt değişmez. Birlikte işaretlenen kuponlar grup olabilir.
  Diğer oyunlar elle girilir.
- **Sonuç:** Kayıt düzenlenirken kazanılan tutar elle yazılabilir; yazılırsa otomatik hesabın yerine geçer, silinirse otomatik
  hesap döner. Elle yazılmayan Şans Topu kazancı saklanmaz, her okumada o tarihin çekilişinden ve ikramiye tutarlarından hesaplanır; çekilişi
  yeniden kaydetmek kazancı katlamaz. Tutar yoksa kayıt "ikramiye tutarı bekleniyor" durumunda kalır ve kesin sayılmaz.
  Tutarlar çekiliş formunda ya da çekiliş satırındaki banknot düğmesiyle girilir (`PUT /api/draws/{id}/prizes`).
- **Toplu içe aktarma** (`plays_import.py`, `/api/plays/import/...`): CSV, Excel (`template` ile şablon), yapıştırılan tablo ya da
  birden çok kupon PDF'i / görseli. Zorunlu alanlar çekiliş tarihi, oyun ve ödenen tutardır. Satırlar kaydedilmeden düzenlenebilir
  tabloda gösterilir; okunamayan ya da iki anlama gelen değer (`1,250` gibi) tahmin edilmez, görselden okunan alanlar onay ister.
  Hatalı satır diğerlerini engellemez. Kupon no aynıysa satır atlanır; numara yoksa tarih, oyun, tutar ve kolonlar aynıysa sorulur.
  İkramiye yazılmamışsa Şans Topu ve Süper Loto kolonları kayıtlı çekilişten hesaplanır (Süper Loto'da ikramiye tutarı
  tutulmadığı için 2 ve üzeri isabet "bekleniyor" kalır, tutar elle yazılır). `DELETE /import/{id}` yalnızca son aktarmayı geri alır.
- **Ay sınırı** Türkiye saatine göredir; kayıt, çekiliş tarihinin ayına yazılır.
- **Aylık limit** (`play_limits`): düşürme hemen, artırma ve kaldırma 7 gün sonra geçerli olur. Limit dolunca yeni kupon
  oluşturma, taslak kolonu değiştirme, içe aktarma, optimize etme, kaydetmeden dışa aktarma ve iddaa kuponu ay sonuna kadar
  403 döner; kayıt silmek ya da düzenlemek kilidi açmaz. Oynanmış kuponun kaydı ve toplu içe aktarma her zaman açıktır.
- **Mola** (1 hafta / 1 ay / 3 ay): aynı uçlara ek olarak ID üretme de kapanır; erken bitirilemez, yalnızca uzatılabilir.
- Girişsiz açık olan uçlarda (optimize, içe aktarma, ID üretme) limit ve mola yalnızca istek oturumla gelirse uygulanır.
- **Veri:** `GET /export-all` tüm veriyi Excel olarak verir; `DELETE /api/plays?confirm=true` kayıtları siler, limit, mola ve ay
  kilidi kalır (limiti olanın bu ayki toplam tutarı ay sonuna kadar hesapta tutulur). Paylaşım bağlantılarında oynandı bilgisi,
  tutar, kazanç ve limit yer almaz.

## Yönetim paneli

Adres: http://localhost:3002/admin. Yalnızca `users.is_admin` hesapları girer; tüm `/api/admin` uçları bunu sunucuda denetler.
İlk yöneticiyi siz belirlersiniz (e-postayı ve yeni hesapsa şifreyi sorar, hiçbir yere yazmaz):
```powershell
cd backend
.\venv\Scripts\python.exe -m scripts.create_admin          # --list: yöneticileri gösterir
```
Sonraki yöneticiler panelden (Kullanıcılar › hesap › Yönetici yap) eklenir.

- **Kullanıcılar:** arama, kayıtlı kuponlardan çıkarılan oyunlar, engelleme, yönetici yetkisi, silme (kupon, iddaa ve katılım
  kayıtlarıyla birlikte). Kimse kendi yetkisini kaldıramaz; yönetici hesabı önce yetkisi kaldırılmadan silinemez.
- **Canlı hareketler:** site sekme ömürlü rastgele bir anahtarla açılan sayfaları ve banner/hikâye/kampanya tıklamalarını
  `POST /api/site/track` ile bildirir. IP, hesap ya da tarayıcı dökümü saklanmaz; kayıtlar 30 gün sonra silinir. Ayarlar'dan kapatılır.
- **Banner, hikâye, kampanya:** başlangıç/bitiş zamanı, sıra ve yayın durumu; görseller WebP'ye çevrilip Mongo'da
  (`site_media`) tutulur, EXIF silinir. Kampanyaya üye katılımı isteğe bağlıdır.
- **Yasal metinler:** taslak → yayın; yayınlanan sürüm değişmez (`/?metin=aydinlatma|sozlesme|gizlilik`). Aydınlatma metni ve
  sözleşme yayındaysa kayıtta ayrı ayrı işaretlenir, onaylanan sürüm `user_consents` içinde saklanır. Metinlerin hukuki
  içeriği programla gelmez; `[DOLDURULACAK …]` alanı kalan metin yayınlanamaz. Mevcut üyelere yeniden onay sorulmaz.

## Testler

Testler **entegrasyon testidir**: çalışan backend'e (`REACT_APP_BACKEND_URL`, varsayılan `http://localhost:8002`) HTTP ile
gider; kupon testleri `backend/.env`'deki `MONGO_URL` / `DB_NAME` ile doğrudan Mongo'ya da bakar. Test hesapları çalışma
anında `@example.com` adresleriyle üretilir ve test sonunda silinir.

```powershell
cd backend
$env:PYTHONIOENCODING = "utf-8"
.\venv\Scripts\python.exe -m pytest tests -q
```

Not: `tests/test_kombinasyonlar.py` havuzu silip yeniden üretir (`/clear` + `/generate`); havuzdaki ID'ler değişir.
`tests/test_superloto.py` Süper Loto havuzunu değiştirmez (havuz boşsa havuza bağlı testler atlanır); yeniden üretme
testi yalnızca `$env:SUPERLOTO_TEST_GENERATE = "1"` ile çalışır. `--reload` ile çalışan backend test dosyası
değişince yeniden başlar ve havuzu birkaç saniye yeniden yükler.
`tests/test_superloto_draws.py` yalnızca kendi eklediği 2099 tarihli çekilişleri siler.
`tests/test_admin.py` site ayarlarını ve metinleri değiştirdiği için yalnızca adı `_test` ile biten bir veritabanına bağlı
backend'le çalışır (aksi halde atlanır): backend'i ve pytest'i `$env:DB_NAME = "sans_topu_havuz_test"` ile, ayrı bir portta açın.
Gerçek veritabanında aydınlatma metni ya da sözleşme yayındaysa hesap açan diğer testler de kayıt onayı eksik diye başarısız olur;
onları da test veritabanında çalıştırın.
`tests/test_optimizer.py` içindeki boş havuz testi havuzu silip yeniden ürettiği için yalnızca adı `_test` ile biten veritabanında çalışır.
Artı top dağıtımının testleri ön yüzdedir (backend gerekmez): `cd frontend`, `$env:CI = "true"; yarn test src/lib/bonus.test.js`.
`tests/test_plays.py`, `tests/test_plays_import.py` ve `tests/test_play_guard.py` harcama, toplu içe aktarma, limit ve mola kurallarını dener; kendi geçici hesaplarını kullanır.
Yalnızca belirli dosyaları çalıştırmak için: `... -m pytest tests/test_coupons.py tests/test_draws.py -q`

## Veri

Veritabanı boş başlar; "278.256 Benzersiz Üret" yeni bir havuz üretir. Artı toplar rastgele seçildiği için her
üretimde ID → kolon eşleşmesi değişir. Koleksiyonlar: `kombinasyon_chunks`, `kombinasyon_meta`, `draws`, `id_batches`,
`users`, `coupons`, `site_banners`, `site_stories`, `site_campaigns`, `campaign_joins`, `site_media`, `site_settings`,
`legal_drafts`, `legal_versions`, `user_consents`, `visitor_sessions`, `admin_log`.
