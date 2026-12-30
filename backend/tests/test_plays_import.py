"""Harcama günlüğü toplu içe aktarma (çalışan backend gerekir; hesaplar @example.com, sonda silinir)."""
import io
import os
import sys
from datetime import date, datetime

import pytest
import requests
from openpyxl import Workbook, load_workbook

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import coupon_scan as cs  # noqa: E402
import plays_import as imp  # noqa: E402
from coupon_render import render  # noqa: E402
from test_coupons import mongo as coupon_mongo, new_user  # noqa: E402,F401
from test_plays import DRAW, PLAYED, PLAYS, PRIZES, cols, day, mongo, month, records, save_draw  # noqa: E402,F401

HEAD = "Çekiliş tarihi;Oyun;Ödenen tutar;Kupon no;Kolon sayısı;İkramiye;Kolonlar"
NO_DRAW = "15.03.2012"


def post(u, path, **k):
    return requests.post(f"{PLAYS}/import{path}", headers=u["h"], timeout=60, **k)


def upload(u, data, name="kayitlar.csv"):
    r = post(u, "/file", files={"file": (name, data if isinstance(data, bytes) else data.encode("utf-8"))})
    assert r.status_code == 200, r.text
    return clean(r.json()["rows"])


def clean(rows):
    return [{k: v for k, v in r.items() if k not in ("source", "warning")} for r in rows]


def preview(u, rows):
    r = post(u, "/check", json={"rows": rows})
    assert r.status_code == 200, r.text
    return r.json()


def save(u, rows):
    r = post(u, "", json={"rows": rows})
    assert r.status_code == 200, r.text
    return r.json()


def undo(u, import_id):
    return requests.delete(f"{PLAYS}/import/{import_id}", headers=u["h"], timeout=10)


def row(**k):
    return {"date": NO_DRAW, "game": "sanstopu", "paid": "30", **k}


# ---------- Okuma ----------
@pytest.mark.parametrize("text,kurus", [("1.250,50", 125050), ("1250,5", 125050), ("1250.50", 125050), ("1.250", 125000), ("1,250.50", 125050),
                                        ("1.234.567,89", 123456789), ("150 TL", 15000), ("₺ 0,10", 10), ("0", 0)])
def test_amounts(text, kurus):
    assert imp.parse_amount(text) == kurus


@pytest.mark.parametrize("text", ["1,250", "-5", "abc", "1.25.0", "12,345", "1.250,505", "100.000.001"])
def test_ambiguous_or_bad_amounts_are_not_guessed(text):
    with pytest.raises(ValueError):
        imp.parse_amount(text)


def test_dates():
    assert {imp.parse_day(t) for t in ("30.12.2026", "30/12/2026", "30-12-2026", "2026-12-30")} == {"2026-12-30"}
    assert imp._cell(datetime(2026, 12, 30)) == imp._cell(date(2026, 12, 30)) == "30.12.2026"
    for bad in ("31.02.2026", "12/30/2026", "30.12.26", "30.12", "46386", "dün"):
        with pytest.raises(ValueError):
            imp.parse_day(bad)


def test_columns():
    got = imp.parse_columns("6-7-18-21-29+13; 24-3-4-10-21+6", "sanstopu")
    assert got == cols([([6, 7, 18, 21, 29], 13), ([3, 4, 10, 21, 24], 6)])
    assert imp.column_text(got) == "6-7-18-21-29+13; 3-4-10-21-24+6"
    assert imp.parse_columns("3-17-25-38-44-60", "superloto") == [{"main_numbers": [3, 17, 25, 38, 44, 60]}]
    for bad in ("6-7-18-21+13", "6-7-18-21-29", "6-6-18-21-29+13", "6-7-18-21-35+13", "6-7-18-21-29+15", "6-7-?-21-29+13"):
        with pytest.raises(ValueError):
            imp.parse_columns(bad, "sanstopu")
    with pytest.raises(ValueError):
        imp.parse_columns("1-2-3", "onnumara")


def test_csv_encodings_and_delimiters():
    text = f'{HEAD}\r\n30.12.2026;Şans Topu;1.250,50;A-1;1;;"6-7-18-21-29+13"\r\n'
    want = imp.read_file(text.encode("utf-8"), "a.csv")["rows"]
    assert want[0]["game"] == "sanstopu" and want[0]["paid"] == "1.250,50"
    for enc in ("utf-8-sig", "cp1254", "utf-16"):
        assert imp.read_file(text.encode(enc), "a.csv")["rows"] == want
    assert imp.read_text(text.replace(";", "\t"))["rows"] == want
    quoted = 'Tarih,Oyun,Tutar\n30.12.2026,Süper Loto,"1.250,50"'
    assert imp.read_text(quoted)["rows"][0]["paid"] == "1.250,50"
    shifted = imp.read_text("Tarih,Oyun,Tutar,İkramiye\n30.12.2026,Süper Loto,1.250,50,0")["rows"][0]
    assert set(shifted["unsure"]) >= {"paid", "won"} and shifted["warning"]
    split = imp.read_text(f"{HEAD}\n30.12.2026;Şans Topu;30;;;;6-7-18-21-29+13; 3-4-10-21-24+6")["rows"][0]
    assert split["columns"] == "6-7-18-21-29+13; 3-4-10-21-24+6" and not split["unsure"]
    bare = imp.read_text("30.12.2026\tKazı Kazan\t50")  # başlıksız yapıştırma
    assert bare["rows"][0]["game"] == "kazikazan" and bare["notes"]


def test_unknown_game_is_not_guessed():
    r = imp.read_text(f"{HEAD}\n30.12.2026;Bingo;10\n30.12.2026;Diğer: Bingo;10")["rows"]
    assert (r[0]["game"], r[0]["game_name"]) == ("", "Bingo") and "game" in imp.parse_row(r[0])[1]
    assert (r[1]["game"], r[1]["game_name"]) == ("diger", "Bingo") and not imp.parse_row(r[1])[1]


def test_excel_and_template():
    wb = load_workbook(io.BytesIO(imp.build_template()))
    ws = wb["Kayıtlar"]
    with pytest.raises(ValueError):
        imp.read_file(imp.build_template(), "s.xlsx")  # boş şablon, örnek satır kaydedilmez
    for c, v in zip(ws[2], (datetime(2026, 12, 30), "Şans Topu", 1250.5, "0012345678901234567", 1, 70.95, "6-7-18-21-29+13")):
        c.value = v
    b = io.BytesIO()
    wb.save(b)
    r = imp.read_file(b.getvalue(), "s.xlsx")["rows"][0]
    v, errors = imp.parse_row(r)
    assert not errors and v["date"] == "2026-12-30" and (v["paid_k"], v["won_k"]) == (125050, 7095) and v["coupon_no"] == "0012345678901234567"


# ---------- Kayıt ----------
def test_thirty_rows_exact_and_same_file_twice(mongo):
    u = new_user(mongo)
    paid, won = [3333 + 101 * i for i in range(30)], [(7 * i) % 13 * 1005 for i in range(30)]
    tl = lambda k: f"{k // 100:,}".replace(",", ".") + f",{k % 100:02d}"  # noqa: E731
    paid[0] = 125050
    lines = [f"{i % 28 + 1:02d}.05.2013;{'Kazı Kazan' if i % 2 else 'Şans Topu'};{tl(p)};{f'K-{i}' if i % 3 else ''};;{tl(w)};"
             for i, (p, w) in enumerate(zip(paid, won))]
    data = "\n".join([HEAD, *lines])
    rows = upload(u, data)
    t = preview(u, rows)["totals"]
    assert len(rows) == 30 and t["records"] == 30
    assert [round(t[k] * 100) for k in ("spent", "won", "net")] == [sum(paid), sum(won), sum(won) - sum(paid)]
    assert records(u) == []  # önizleme kaydetmez
    assert save(u, rows)["added"] == 30
    before = month(u, "2013-05-01")["current"]
    assert round(before["spent"] * 100) == sum(paid) and round(before["net"] * 100) == sum(won) - sum(paid)

    again = upload(u, data)
    p = preview(u, again)
    assert {r["status"] for r in p["rows"]} == {"skip", "ask"} and p["totals"]["records"] == 0
    assert save(u, again)["added"] == 0
    assert month(u, "2013-05-01")["current"] == before


def test_bad_row_does_not_block_and_no_columns_is_spending_only(mongo):
    u = new_user(mongo)
    rows = [row(), row(date="31.02.2012"), row(paid="1,250", game="kazikazan"), row(game="millipiyango", paid="1.250,50")]
    p = preview(u, rows)
    assert [r["status"] for r in p["rows"]] == ["ready", "error", "error", "ready"]
    assert set(p["rows"][1]["errors"]) == {"date"} and set(p["rows"][2]["errors"]) == {"paid"}
    out = save(u, rows)
    assert out["added"] == 2 and out["statuses"] == ["added", "error", "error", "added"]
    got = records(u)
    assert sorted(r["paid"] for r in got) == [30, 1250.5]
    assert all(r["won"] is None and r["net"] is None and r["state_label"] == "Kazanç bekleniyor" and r["column_count"] is None for r in got)


def test_columns_settle_from_draw_and_typed_prize_wins(mongo, day):
    u = new_user(mongo)
    d = datetime.fromisoformat(day).strftime("%d.%m.%Y")
    text = imp.column_text(cols(PLAYED[3]))
    rows = [row(date=d, paid="150", columns=text, coupon_no="1"), row(date=d, paid="150", columns=text, coupon_no="2", won="12,34")]
    assert preview(u, rows)["rows"][0]["state_label"] == "Çekiliş bekleniyor"
    assert save(u, rows)["added"] == 2
    assert save_draw(day, prizes=PRIZES).status_code in (200, 201)
    got = {r["coupon_no"]: r for r in records(u)}
    assert got["2"]["won"] == 12.34 and got["2"]["won_override"]
    assert got["1"]["column_count"] == 10 and got["1"]["auto"]
    expected = sum(PRIZES.get(h["tier"], 0) * h["count"] for h in got["1"]["hits"])
    assert got["1"]["hits"] and got["1"]["won"] == pytest.approx(expected)
    assert month(u, day)["current"]["spent"] == 300
    r = requests.put(f"{PLAYS}/{got['1']['id']}", headers=u["h"], json={"date": day, "paid": 100, "won": 5}, timeout=10)
    assert r.status_code == 200 and r.json()["net"] == -95


def test_superloto_two_hits_wait_for_prize():
    import plays as pl
    play = {"kind": "import", "game": "superloto", "columns": [{"main_numbers": [1, 2, 13, 14, 15, 16]}], "paid": 30}
    assert pl.settle(play, {"main_numbers": [1, 2, 3, 4, 5, 6]})["state"] == pl.WAIT_PRIZE
    assert pl.settle(play, {"main_numbers": [1, 22, 23, 24, 25, 26]})["state"] == pl.SETTLED


def test_duplicates(mongo):
    u = new_user(mongo)
    a = "6-7-18-21-29+13"
    rows = [row(coupon_no="AB 1", columns=a), row(coupon_no="ab1", paid="99"),      # aynı numara: atlanır
            row(columns=a),                                                          # numarasız ikiz: sorulur
            row(columns="3-4-10-21-24+6"),                                           # kolonlar farklı: ayrı kupon
            row(coupon_no="AB2", columns=a)]                                         # numaralar farklı: ayrı kupon
    assert [r["status"] for r in preview(u, rows)["rows"]] == ["ready", "skip", "ask", "ready", "ready"]
    assert save(u, rows)["added"] == 3
    assert save(u, [row(columns=a)])["statuses"] == ["ask"]
    assert save(u, [row(columns=a, decision="skip")])["statuses"] == ["skip"]
    assert save(u, [row(columns=a, decision="add")])["added"] == 1
    assert save(u, [row(coupon_no="AB1", decision="add")])["added"] == 0  # numara aynıysa karar da geçersiz
    assert len(records(u)) == 4


def test_undo_only_last_import(mongo):
    u, other = new_user(mongo), new_user(mongo)
    requests.post(PLAYS, headers=u["h"], json={"game": "iddaa", "date": "2012-03-15", "paid": 7, "won": 0}, timeout=10)
    first = save(u, [row(coupon_no="1")])["last"]
    second = save(u, [row(coupon_no="2"), row(coupon_no="3")])["last"]
    assert second["records"] == 2 and second["spent"] == 60
    assert undo(other, second["id"]).status_code == 409 and undo(u, first["id"]).status_code == 409
    assert undo(u, second["id"]).json()["deleted"] == 2
    assert undo(u, second["id"]).status_code == 409
    assert sorted(r["paid"] for r in records(u)) == [7, 30]
    assert save(u, [row(coupon_no="2")])["added"] == 1  # geri alınan kupon yeniden eklenebilir


def test_allowed_under_limit_and_break_and_private(mongo):
    u, other = new_user(mongo), new_user(mongo)
    now = datetime.now()
    assert requests.put(f"{PLAYS}/limit", headers=u["h"], json={"limit": 10}, timeout=10).status_code == 200
    assert save(u, [row(date=now.strftime("%d.%m.%Y"), paid="50", won="0")])["added"] == 1
    assert requests.post(f"{PLAYS}/break", headers=u["h"], json={"kind": "week"}, timeout=10).status_code == 200
    s = requests.get(f"{PLAYS}/status", headers=u["h"], timeout=10).json()
    assert s["locked"]
    assert save(u, [row(coupon_no="9")])["added"] == 1
    png = render("Geçmiş", cols(PLAYED[0]), "png")
    r = post(u, "/scan", files={"file": ("k.png", png)})
    assert r.status_code == 200 and not r.json()["unsure"]
    assert requests.delete(f"{PLAYS}/import/{requests.get(f'{PLAYS}/import/last', headers=u['h'], timeout=10).json()['id']}", headers=u["h"], timeout=10).ok
    assert requests.get(f"{PLAYS}/status", headers=u["h"], timeout=10).json()["locked"]
    assert records(other) == [] and requests.get(f"{PLAYS}/import/last", headers=other["h"], timeout=10).json() is None
    for path in ("/import/last", "/import/template"):
        assert requests.get(PLAYS + path, timeout=10).status_code == 401
    assert requests.post(f"{PLAYS}/import", json={"rows": [row()]}, timeout=10).status_code == 401


# ---------- Kupon görseli ----------
def test_scanned_coupon_row():
    r = imp.from_scan(cs.scan(render("Yılbaşı", cols(PLAYED[0]), "png"), details=True))
    assert r["game"] == "sanstopu" and r["name"] == "Yılbaşı" and r["date"] == r["paid"] == ""
    assert imp.parse_columns(r["columns"], "sanstopu") == cols([(sorted(m), b) for m, b in PLAYED[0]])
    assert set(imp.parse_row(r)[1]) == {"date", "paid"}


def test_ocr_values_need_confirmation():
    ok = {"numbers": [1, 2, 3, 4, 5], "bonus": 6, "ok": True, "text": ""}
    scan = {"source": "ocr", "game": "sanstopu", "game_certain": True, "name": None, "rows": {"sanstopu": [ok, {**ok, "bonus": None, "ok": False}]},
            "details": cs.read_ticket(["Çekiliş Tarihi: 30.12.2026", "TOPLAM TUTAR 1.250,50 TL", "Kupon No: 123 456 789", "Düzenleme 28.12.2026"])}
    assert scan["details"] == {"date": "30.12.2026", "paid": "1.250,50", "coupon_no": "123456789"}
    r = imp.from_scan(scan)
    assert set(r["unsure"]) == {"date", "paid", "coupon_no", "columns"} and r["columns"].endswith("+?")
    assert "columns" in imp.parse_row(r)[1]
    assert cs.read_ticket(["Toplam 10,00", "Toplam 20,00"]) == {}
