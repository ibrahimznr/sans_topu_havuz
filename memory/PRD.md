# Şans Topu Tahmin Üretici
## Problem
Copy only the Şans Topu kombinasyonları program from github.com/ibrahimznr/ekos2 into a standalone app. Choices: modernized design, MongoDB storage, no login.
## Architecture
FastAPI (/api/kombinasyonlar/*) + numpy in-memory index (key = 34-bit mask | bonus<<34), persisted to MongoDB (kombinasyon_chunks 20k/doc, kombinasyon_meta), loaded on startup. React dark single page.
## Implemented (2026-06)
- Generate 1,030,144 unique 5+1 combos, stats, clear, ID lookup, filter (5 main + optional bonus, max 100 rows), random 5 samples + copy, Excel export (100k rows), random 5+1 picker. Tested 100%.
## Backlog
- P1: Favorites/saved coupons, real draw results comparison, frequency stats
- P2: Paginated filter results, CSV export
