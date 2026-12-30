import { money, moneyInput, parseMoney } from "./money";

test("Türkçe ve noktalı tutar yazımları", () => {
  expect(["70,95", "70.95", "1.234,56", "1.234", "1.234.567", "600", " 34,9 TL "].map(parseMoney)).toEqual([70.95, 70.95, 1234.56, 1234, 1234567, 600, 34.9]);
  expect(parseMoney("")).toBeNull();
  ["-5", "abc", "1,234", "1,2,3"].forEach((t) => expect(parseMoney(t)).toBeNaN());
});

test("gösterim", () => {
  expect(money(-459.25)).toBe("-459,25 TL");
  expect(money(600)).toBe("600,00 TL");
  expect(parseMoney(moneyInput(70.95))).toBe(70.95);
});
