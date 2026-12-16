# sans_topu_havuz

Şans Topu kombinasyon havuzu: FastAPI + MongoDB backend, React (CRA + CRACO, Tailwind, shadcn/ui) frontend.
Emergent'te geliştirildi; aşağıdaki adımlarla Windows'ta yerelde çalışır.

## Yerelde çalıştırma (Windows, PowerShell)

Ön koşullar: Python 3.11, Node + yarn 1.22, MongoDB servisi `localhost:27017`.
Portlar 8002 / 3002 seçildi (ekipmaniz'in 8001 / 3000 portlarıyla çakışmasın diye).

Backend (http://localhost:8002):
```powershell
cd backend
py -3.11 -m venv venv                      # ilk kez
.\venv\Scripts\python.exe -m pip install -r requirements-local.txt
Copy-Item .env.example .env                # ilk kez; ardından SECRET_KEY'i doldurun (aşağıda)
.\venv\Scripts\python.exe -m uvicorn server:app --reload --host 127.0.0.1 --port 8002
```

Frontend (http://localhost:3002):
```powershell
cd frontend
Copy-Item .env.example .env                # ilk kez
yarn install
yarn start
```

`SECRET_KEY` (kupon hesapları için JWT imza anahtarı, en az 32 karakter; yoksa backend başlamaz). Üretmek için:
```powershell
.\venv\Scripts\python.exe -c "import secrets;print(secrets.token_urlsafe(48))"
```
Değiştirmek tüm oturumları kapatır.

## Hesaplar ve taslak kuponlar
- Uygulama giriş istemez; yalnızca kupon kaydetmek hesap ister (e-posta + şifre, `/api/auth`). Kayıt/giriş sağ alttaki kupon kutusundan yapılır.
- Toplu ID Sorgu'da kolonlar seçilip **Kupona Ekle** ile açık kupona eklenir. Kupon kutusu her sekmede sağ altta durur.
- Taslak kuponlar (`/api/coupons`, Mongo `coupons`) yalnızca sahibine görünür ve **yalnızca kolonların sayılarını** tutar; havuz ID'si kupona yazılmaz (ek alan gönderilirse 422).

Notlar
- `backend/requirements.txt` Emergent imajının tam listesidir (`emergentintegrations`, Emergent sunucusundan `litellm` vb.);
  yerelde `requirements-local.txt` kullanın — uygulamanın gerçekten kullandığı paketler bunlar.
- Veritabanı yerelde boş başlar. "278.256 Benzersiz Üret" yeni bir havuz üretir; bonus toplar rastgele olduğu için
  ID'ler Emergent'teki havuzla aynı olmaz. Aynı havuzu istiyorsanız Emergent'teki Mongo'dan
  `kombinasyon_chunks`, `kombinasyon_meta`, `draws`, `id_batches` koleksiyonlarını taşıyın.
- Testler çalışan backend'e gider: `$env:REACT_APP_BACKEND_URL="http://localhost:8002"; .\venv\Scripts\python.exe -m pytest tests -q`
