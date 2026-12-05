// Plain numbers (percents, chart axes) in the language of the application, without the platform's number
// formatting: on the phone's engine every call of it goes through a slow bridge to the system.
const signs = (locale: string): [string, string] => (locale.startsWith("ru") ? [",", " "] : [".", ","]);

export function numberText(value: number, locale: string, maxFraction = 2): string {
  if (!Number.isFinite(value)) return "0";
  const [decimal, group] = signs(locale);
  const scale = 10 ** maxFraction;
  const rounded = Math.round(Math.abs(value) * scale);
  const whole = Math.floor(rounded / scale);
  let fraction = maxFraction ? String(rounded % scale).padStart(maxFraction, "0") : "";
  while (fraction.endsWith("0")) fraction = fraction.slice(0, -1);
  const digits = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, group);
  return (value < 0 && rounded > 0 ? "-" : "") + digits + (fraction ? decimal + fraction : "");
}

// 1.2K / 1,2 тыс. for large numbers (as the platform's compact notation).
export function compactText(value: number, locale: string): string {
  const ru = locale.startsWith("ru");
  const steps: [number, string, string][] = [
    [1e12, "T", " трлн"],
    [1e9, "B", " млрд"],
    [1e6, "M", " млн"],
    [1e3, "K", " тыс."],
  ];
  for (const [size, en, rus] of steps) if (Math.abs(value) >= size) return numberText(value / size, locale, Math.abs(value) / size < 100 ? 1 : 0) + (ru ? rus : en);
  return numberText(value, locale, 1);
}

// What a decimal field keeps of what was typed: digits and one point (a comma counts as the point), so "24.5.96" cannot happen.
export function cleanDecimal(text: string): string {
  const typed = text.replace(/,/g, ".").replace(/[^\d.]/g, "");
  const dot = typed.indexOf(".");
  return dot < 0 ? typed : typed.slice(0, dot + 1) + typed.slice(dot + 1).replace(/\./g, "");
}

// A rate is shown to three decimals (the long tails of the converted numbers are noise): 87.4512 → 87.451, 9 → 9.
// A small rate keeps three significant digits instead, so 0.0054 does not turn into 0.005 or 0.
export function rateText(rate: number | undefined): string {
  if (rate === undefined || !Number.isFinite(rate)) return "";
  const shown = rate >= 1 ? Math.round(rate * 1000) / 1000 : Number(rate.toPrecision(3));
  return /e/i.test(String(shown)) ? shown.toFixed(10).replace(/0+$/, "") : String(shown);
}
