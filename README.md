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
Copy-Item .env.example .env                # ilk kez
.\venv\Scripts\python.exe -m uvicorn server:app --reload --host 127.0.0.1 --port 8002
```

Frontend (http://localhost:3002):
```powershell
cd frontend
Copy-Item .env.example .env                # ilk kez
yarn install
yarn start
```

Notlar
- `backend/requirements.txt` Emergent imajının tam listesidir (`emergentintegrations`, Emergent sunucusundan `litellm` vb.);
  yerelde `requirements-local.txt` kullanın — uygulamanın gerçekten kullandığı paketler bunlar.
- Veritabanı yerelde boş başlar. "278.256 Benzersiz Üret" yeni bir havuz üretir; bonus toplar rastgele olduğu için
  ID'ler Emergent'teki havuzla aynı olmaz. Aynı havuzu istiyorsanız Emergent'teki Mongo'dan
  `kombinasyon_chunks`, `kombinasyon_meta`, `draws`, `id_batches` koleksiyonlarını taşıyın.
- Testler çalışan backend'e gider: `$env:REACT_APP_BACKEND_URL="http://localhost:8002"; .\venv\Scripts\python.exe -m pytest tests -q`
