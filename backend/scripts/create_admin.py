"""Kayıtlı bir hesabı yönetici yapar; hesap yoksa oluşturur. Kullanım: python -m scripts.create_admin [--list]

E-posta ve (yeni hesapta) şifre komut satırında sorulur; hiçbir yere yazılmaz, komut geçmişinde kalmaz.
"""
import getpass
import os
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

import bcrypt
from dotenv import load_dotenv
from pymongo import MongoClient

sys.path.insert(0, str(Path(__file__).parent.parent))
from auth_routes import EMAIL_RE  # noqa: E402


def main():
    load_dotenv(Path(__file__).parent.parent / ".env")
    users = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]].users
    if "--list" in sys.argv:
        for u in users.find({"is_admin": True}):
            print(u["email"])
        return
    email = input("Yönetici e-postası: ").strip().lower()
    if not EMAIL_RE.match(email):
        sys.exit("Geçerli bir e-posta adresi girin.")
    if users.find_one({"email": email}):
        users.update_one({"email": email}, {"$set": {"is_admin": True, "blocked": False}})
        print("Mevcut hesap yönetici yapıldı; kendi şifresiyle /admin adresinden girebilir.")
        return
    password = getpass.getpass("Bu e-posta kayıtlı değil. Yeni hesap için şifre (en az 12 karakter, yazarken görünmez): ")
    if not 12 <= len(password) <= 72:
        sys.exit("Şifre 12–72 karakter olmalı.")
    if getpass.getpass("Şifre (tekrar): ") != password:
        sys.exit("Şifreler aynı değil.")
    users.insert_one({"id": str(uuid.uuid4()), "email": email, "name": None, "is_admin": True,
                      "password_hash": bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode(),
                      "created_at": datetime.now(timezone.utc).isoformat()})
    print("Yönetici hesabı oluşturuldu; /admin adresinden girebilir.")


if __name__ == "__main__":
    main()
