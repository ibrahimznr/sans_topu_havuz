import { Dice5, Gem } from "lucide-react";
import api, { drawApi, superLotoApi, superLotoDrawApi } from "@/lib/api";

// Oyun kuralları ve oyuna özel ayarlar: Çekilişler sekmesi ve kupon kutusu buradan okur.
export const GAMES = {
  sanstopu: {
    id: "sanstopu",
    label: "Şans Topu",
    short: "Şans Topu",
    icon: Dice5,
    pick: 5,
    max: 34,
    bonusMax: 14,
    drawApi,
    poolApi: api, // havuz uçları (/bulk-lookup vb.)
    poolTab: "sans", // havuzun üretildiği sekme
    total: 278256,
    bulkExportFile: (n) => `toplu_id_sorgu_${n}.xlsx`,
    rule: "5 ana sayı (1–34) + artı top (1–14)",
    nearKey: "four_matches",
    nearLabel: "4 ana sayı tutan ID'ler",
    rowTierHits: [4, 3],
    templateFile: "cekilis_sablonu.xlsx",
    exportFile: (n) => `cekilisler_${n}.xlsx`,
    bulkPlaceholder: "Her satıra bir çekiliş:\n01.06.2026 5,12,23,27,34+8\n2026-05-28 3 9 14 22 31 2",
    excelColumns: "Tarih, Sayı 1–5, Artı Top",
    winning: ["5+1", "5+0", "4+1", "4+0", "3+1", "3+0", "2+1", "1+1", "0+1"],
    winningText: "5+1, 5, 4+1, 4, 3+1, 3, 2+1, 1+1, 0+1",
  },
  superloto: {
    id: "superloto",
    label: "Süper Loto",
    short: "Süper Loto",
    icon: Gem,
    pick: 6,
    max: 60,
    bonusMax: null,
    drawApi: superLotoDrawApi,
    poolApi: superLotoApi,
    poolTab: "superloto",
    total: 50063860,
    bulkExportFile: (n) => `super_loto_toplu_id_sorgu_${n}.xlsx`,
    rule: "6 sayı (1–60), artı top yok",
    nearKey: "five_matches",
    nearLabel: "5 sayı tutan ID'ler",
    rowTierHits: [5, 4],
    templateFile: "super_loto_cekilis_sablonu.xlsx",
    exportFile: (n) => `super_loto_cekilisler_${n}.xlsx`,
    bulkPlaceholder: "Her satıra bir çekiliş:\n04.06.2026 3,17,25,38,44,59\n2026-06-01 8 12 19 33 47 52",
    excelColumns: "Tarih, Sayı 1–6",
    winning: ["6", "5", "4", "3"],
    winningText: "6, 5, 4 ve 3 bilen",
  },
};

export const GAME_IDS = Object.keys(GAMES);
export const gameOf = (id) => GAMES[id] || GAMES.sanstopu;

// Kolonun isabet sonucu: Şans Topu "4+1" gibi, Süper Loto "4" gibi anahtar verir
export const evaluateColumn = (game, col, draw) => {
  const drawn = new Set(draw.main_numbers);
  const hits = col.main_numbers.filter((n) => drawn.has(n)).length;
  if (!game.bonusMax) {
    const key = String(hits);
    return { hits, bonusHit: false, key, winning: game.winning.includes(key) };
  }
  const bonusHit = col.bonus_number === draw.bonus_number;
  const key = `${hits}+${bonusHit ? 1 : 0}`;
  return { hits, bonusHit, key, winning: game.winning.includes(key) };
};

export const bestKey = (game, keys) => [...keys].sort((a, b) => game.winning.indexOf(a) - game.winning.indexOf(b))[0];
