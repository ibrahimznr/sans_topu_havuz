"""Kupon tarama sırası: PDF okuyucu ve yazı tanıma aynı anda tek iş yapar; kişi başına dakikalık sınır vardır."""
import asyncio
import time

from fastapi import HTTPException, UploadFile

SCAN_QUEUE = 5  # aynı anda bekleyen en fazla tarama


class ScanQueue:
    def __init__(self):
        self.lock = asyncio.Lock()
        self.waiting, self.minute, self.hits = 0, 0, {}

    async def run(self, file: UploadFile, who: str, per_minute: int, *args, **kwargs) -> dict:
        import coupon_scan  # yazı tanıma paketleri yalnızca kullanılınca yüklensin
        minute = int(time.time() // 60)
        if self.minute != minute:
            self.minute, self.hits = minute, {}
        self.hits[who] = self.hits.get(who, 0) + 1
        if self.hits[who] > per_minute:
            raise HTTPException(429, "Çok sık tarama yaptınız. Lütfen bir dakika sonra tekrar deneyin.")
        data = await file.read(coupon_scan.MAX_BYTES + 1)
        if len(data) > coupon_scan.MAX_BYTES:
            raise HTTPException(400, "Dosya en fazla 10 MB olabilir.")
        if self.waiting >= SCAN_QUEUE:
            raise HTTPException(503, "Şu anda çok sayıda kupon taranıyor. Lütfen biraz sonra tekrar deneyin.")
        self.waiting += 1
        try:
            async with self.lock:
                return await asyncio.to_thread(coupon_scan.scan, data, *args, **kwargs)
        except coupon_scan.ScanError as e:
            raise HTTPException(400, str(e))
        finally:
            self.waiting -= 1
