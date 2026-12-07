// FR-36: categorical values with a natural order (days, months, day segments).

const DICTIONARIES: string[][] = [
  ["senin", "selasa", "rabu", "kamis", "jumat", "sabtu", "minggu"],
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
  ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
  ["sen", "sel", "rab", "kam", "jum", "sab", "min"],
  [
    "januari", "februari", "maret", "april", "mei", "juni",
    "juli", "agustus", "september", "oktober", "november", "desember",
  ],
  [
    "january", "february", "march", "april", "may", "june",
    "july", "august", "september", "october", "november", "december",
  ],
  ["jan", "feb", "mar", "apr", "mei", "jun", "jul", "agu", "sep", "okt", "nov", "des"],
  ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"],
  ["pagi", "siang", "sore", "malam"],
  ["morning", "afternoon", "evening", "night"],
];

function norm(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/\.$/, "");
}

/**
 * Returns the values sorted in their natural order when every value belongs to
 * one dictionary, otherwise undefined. Original spelling is preserved.
 */
export function naturalOrder(values: string[]): string[] | undefined {
  const distinct = [...new Set(values.filter((v) => v !== null && v !== undefined && v !== ""))];
  if (distinct.length < 2) return undefined;
  for (const dict of DICTIONARIES) {
    const positions = distinct.map((v) => dict.indexOf(norm(v)));
    if (positions.every((p) => p >= 0)) {
      return distinct
        .map((v, i) => ({ v, p: positions[i] }))
        .sort((a, b) => a.p - b.p)
        .map((x) => x.v);
    }
  }
  return undefined;
}
