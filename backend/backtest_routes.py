import asyncio
from typing import Dict, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

import backtest as bt


class BacktestRequest(BaseModel):
    count: int = Field(100, ge=1, le=1000, description="Haftalık oynanan kombinasyon sayısı")
    repeats: int = Field(20, ge=1, le=200, description="Tüm haftaların kaç kez tekrar oynatılacağı")
    min_history: int = Field(10, ge=2, le=500, description="Teste başlamadan önce gereken geçmiş çekiliş sayısı")
    cost_per_combo: float = Field(15.0, ge=0)
    prizes: Dict[str, float] = Field(default_factory=dict, description="Kademe -> ortalama ikramiye (₺)")
    strategies: Optional[List[str]] = None
    seed: Optional[int] = None
    full_sim: bool = False


def make_backtest_router(db) -> APIRouter:
    router = APIRouter(prefix="/api/backtest")

    @router.get("/meta")
    async def meta():
        n = await db.draws.count_documents({})
        return {"draw_count": n, "strategies": bt.STRATEGIES, "tiers": bt.TIERS, "theory_probs": bt.theory_probs()}

    @router.post("/run")
    async def run(req: BacktestRequest):
        if req.strategies and any(s not in bt.STRATEGIES for s in req.strategies):
            raise HTTPException(400, "Bilinmeyen strateji.")
        if req.full_sim and req.count * req.repeats > 2000:
            raise HTTPException(400, "Tam simülasyon çok yavaştır: kombinasyon × tekrar en fazla 2.000 olabilir.")
        docs = await db.draws.find({}, {"_id": 0, "draw_date": 1, "main_numbers": 1, "bonus_number": 1, "created_at": 1}).to_list(None)
        # tarihsiz kayıtlar için ekleme zamanı kullanılır
        draws = [(d.get("draw_date") or d.get("created_at", ""), d["main_numbers"], d["bonus_number"]) for d in docs]
        try:
            return await asyncio.to_thread(
                bt.run, draws, req.count, req.repeats, req.min_history, req.cost_per_combo,
                req.prizes, req.strategies, req.seed, req.full_sim)
        except ValueError as e:
            raise HTTPException(400, str(e))

    return router
