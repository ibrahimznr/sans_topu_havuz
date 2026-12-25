"""Basit e-posta + şifre hesabı (JWT). Yalnızca kupon kaydetmek gibi kullanıcıya ait işlemler giriş ister."""
import os
import re
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional

import bcrypt
import jwt
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, field_validator

from site_common import REGISTER_KINDS, current_legal, get_settings, now as utcnow

ALGORITHM = "HS256"
TOKEN_DAYS = 7
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
LOGIN_WINDOW_S = 15 * 60
LOGIN_MAX_FAILS = 10
BLOCKED = "Hesabınız engellendi. Site yönetimiyle iletişime geçin."


def secret_key() -> str:
    key = os.environ.get("SECRET_KEY", "")
    if len(key) < 32:
        raise RuntimeError(
            "SECRET_KEY tanımlı değil ya da 32 karakterden kısa. backend/.env dosyasına ekleyin: "
            "python -c \"import secrets;print(secrets.token_urlsafe(48))\"")
    return key


class RegisterIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=128)
    name: Optional[str] = Field(default=None, max_length=80)
    accepted: Dict[str, int] = Field(default_factory=dict, max_length=10)  # yasal metin türü → onaylanan sürüm

    @field_validator("email")
    @classmethod
    def check_email(cls, v):
        v = v.strip().lower()
        if not EMAIL_RE.match(v):
            raise ValueError("Geçerli bir e-posta adresi girin.")
        return v

    @field_validator("name")
    @classmethod
    def clean_name(cls, v):
        v = (v or "").strip()
        return v or None


class LoginIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=128)


def make_auth(db):
    users = db.users
    bearer = HTTPBearer(auto_error=False)
    fails: dict = defaultdict(deque)

    def public(u: dict) -> dict:
        return {"id": u["id"], "email": u["email"], "name": u.get("name")}

    def issue(u: dict) -> dict:
        now = datetime.now(timezone.utc)
        token = jwt.encode({"sub": u["id"], "iat": now, "exp": now + timedelta(days=TOKEN_DAYS)},
                           secret_key(), algorithm=ALGORITHM)
        return {"token": token, "user": public(u)}

    async def current_user(cred: Optional[HTTPAuthorizationCredentials] = Depends(bearer)) -> dict:
        if not cred or cred.scheme.lower() != "bearer":
            raise HTTPException(401, "Giriş yapmanız gerekiyor.")
        try:
            payload = jwt.decode(cred.credentials, secret_key(), algorithms=[ALGORITHM])
        except jwt.PyJWTError:
            raise HTTPException(401, "Oturumunuzun süresi doldu, lütfen yeniden giriş yapın.")
        u = await users.find_one({"id": payload.get("sub")}, {"_id": 0})
        if not u:
            raise HTTPException(401, "Hesap bulunamadı.")
        if u.get("blocked"):
            raise HTTPException(401, BLOCKED)
        return u

    def throttled(key: str) -> bool:
        q, now = fails[key], time.monotonic()
        while q and now - q[0] > LOGIN_WINDOW_S:
            q.popleft()
        return len(q) >= LOGIN_MAX_FAILS

    router = APIRouter(prefix="/api/auth")

    @router.post("/register")
    async def register(body: RegisterIn):
        if not (await get_settings(db))["registration_open"]:
            raise HTTPException(403, "Yeni üyelik şu anda kapalı.")
        texts = [t for t in [await current_legal(db, k) for k in REGISTER_KINDS] if t]
        for t in texts:
            if body.accepted.get(t["kind"]) != t["version"]:
                raise HTTPException(400, f"Kayıt için “{t['title']}” metninin güncel sürümünü onaylayın.")
        if await users.find_one({"email": body.email}):
            raise HTTPException(400, "Bu e-posta ile zaten bir hesap var.")
        u = {"id": str(uuid.uuid4()), "email": body.email, "name": body.name,
             "password_hash": bcrypt.hashpw(body.password.encode(), bcrypt.gensalt()).decode(),
             "created_at": datetime.now(timezone.utc).isoformat(), "last_login_at": utcnow()}
        await users.insert_one(dict(u))
        if texts:
            await db.user_consents.insert_many([{"user_id": u["id"], "kind": t["kind"], "title": t["title"],
                                                 "version": t["version"], "at": utcnow()} for t in texts])
        return issue(u)

    @router.post("/login")
    async def login(body: LoginIn, request: Request):
        email = body.email.strip().lower()
        key = f"{request.client.host if request.client else '-'}|{email}"
        if throttled(key):
            raise HTTPException(429, "Çok fazla hatalı deneme. Lütfen 15 dakika sonra tekrar deneyin.")
        u = await users.find_one({"email": email}, {"_id": 0})
        if not u or not bcrypt.checkpw(body.password.encode(), u["password_hash"].encode()):
            fails[key].append(time.monotonic())
            raise HTTPException(401, "E-posta ya da şifre hatalı.")
        fails.pop(key, None)
        if u.get("blocked"):
            raise HTTPException(403, BLOCKED)
        await users.update_one({"id": u["id"]}, {"$set": {"last_login_at": utcnow()}})
        return issue(u)

    @router.get("/me")
    async def me(u: dict = Depends(current_user)):
        return public(u)

    return router, current_user
