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

## Iteration 2 (2026-06)
- Şans Topu now generates exactly 278,256 combos: every C(34,5) five-set once (no twins), random bonus.
- New tab "Otomatik ID Üreteci" (/api/id-generator): Min/Max/N(≤278,256), target mean type (none/arithmetic/geometric/harmonic), target value, distribution (stochastic/homogeneous). Algorithm in backend/id_generator.py: feasibility check (N smallest/largest), sampling + bisection shift + vectorized dedupe + ±1/swap fine-tune, dense case via complement. Batches saved in MongoDB id_batches; list/get/delete/Excel; summary card with realized 3 means. Tested 100%.
## Backlog
- Link generated IDs to Şans Topu combos (ID → kolon), CSV export, preset templates

## Iteration 3 (2026-06)
- New "Çekilişler" tab (/api/draws): manual + bulk draw entry (MongoDB `draws`), each draw matched to the Şans Topu pool (exact ID, bonus match, 5/4/3/2-hit tier counts, 4-hit ID list, which saved ID lists contain the ID). Stats dashboard: most/least frequent, longest-unseen, bonus freq, avg sum/odd, recharts bar charts. Tested 100%.
## Backlog
- Fetch draw results automatically from an official source, pair/triple frequency, date range filter

## Iteration 4 (2026-06)
- Draws Excel export: GET /api/draws/export-excel (sheet Çekilişler with pool ID/bonus match/tier counts + Sayı Frekansları sheet); button draws-excel-export-button.
- Top tabs replaced by collapsible left sidebar (Sidebar.jsx; collapse state in localStorage; mobile off-canvas drawer with hamburger).
