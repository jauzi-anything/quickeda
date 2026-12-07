// All generated sentences live here, one block per language (TDD 8.6).
// Rules: only measured facts, no cause-and-effect words, 1-decimal percentages.

import type { CheckId, CheckStatus, HealthStatus } from "../types";
import { fmtDate, fmtFixed, fmtInt, fmtNum, fmtPct, pad2, type Locale } from "./format";

export type { Locale } from "./format";

type P = Record<string, string | number>;

export interface CheckText {
  title: string;
  why: string;
  action: string;
  technicalDetail?: string;
}

export interface TextPack {
  locale: Locale;
  insight(key: string, p: P): string;
  check(id: CheckId, status: CheckStatus, p: P): CheckText;
  summary(p: P): string;
  health: Record<HealthStatus, string>;
}

const n = (v: string | number | undefined) => Number(v ?? 0);
const s = (v: string | number | undefined) => String(v ?? "");

// ---------------------------------------------------------------------------
// English

function en(): TextPack {
  const L: Locale = "en";
  const int = (v: unknown) => fmtInt(n(v as number), L);
  const pct = (v: unknown) => fmtPct(n(v as number), L);
  const num = (v: unknown) => fmtNum(n(v as number), L);
  const health: Record<HealthStatus, string> = { good: "good", attention: "needs attention", poor: "poor" };

  return {
    locale: L,
    health,
    insight(key, p) {
      switch (key) {
        case "cat.dominant":
          return `${s(p.top)} leads with ${pct(p.pct)}% of rows`;
        case "cat.balanced":
          return `The top ${int(p.k)} values are nearly even, ${pct(p.min)}–${pct(p.max)}% each`;
        case "num.skewed":
          return `Most values are below ${num(p.p90)}, but a few are much larger (max ${num(p.max)})`;
        case "num.lowcard":
          return `${pct(p.pct)}% of rows have the value ${s(p.top)}`;
        case "num.symmetric":
          return `Values center around ${num(p.median)} (middle half ${num(p.q1)}–${num(p.q3)})`;
        case "dt.trend":
          return `Average rows per day ${n(p.ratio) >= 1 ? "rose" : "fell"} ${fmtFixed(n(p.ratio), 2, L)}× from ${s(p.first)} to ${s(p.last)}`;
        case "dt.complete":
          return `Data is complete for every day from ${s(p.start)} to ${s(p.end)}`;
        case "dt.gaps":
          return `${int(p.count)} empty ${n(p.count) === 1 ? s(p.unit) : `${s(p.unit)}s`} between ${s(p.start)} and ${s(p.end)}`;
        case "time.peak":
          return `Peak at ${pad2(n(p.h))}:00; ${pad2(n(p.a))}:00–${pad2(n(p.b))}:59 holds ${pct(p.pct)}% of rows`;
        case "bool.share":
          return `${pct(p.pct)}% of rows are ${s(p.value)}`;
        case "text.sparse":
          return `Only ${pct(p.pct)}% of rows are filled in`;
        case "text.length":
          return `Entries average ${int(p.avg)} characters (longest ${int(p.max)})`;
        case "id.unique":
          return `${pct(p.pct)}% of values are unique; looks like an identifier`;
        case "cat.many":
          return `${int(p.unique)} different values; the most common is ${s(p.top)} (${pct(p.pct)}%)`;
        default:
          return "";
      }
    },
    check(id, status, p) {
      if (status === "passed") {
        const passed: Partial<Record<CheckId, string>> = {
          constant: "No constant columns",
          high_missing: n(p.none) ? "No empty cells" : "No column is mostly empty",
          exact_duplicates: "No exact duplicate rows",
          duplicates_excl_id: `No duplicate rows when ignoring ${s(p.idColumns)}`,
          whitespace: "No values with stray spaces",
        };
        return { title: passed[id] ?? "Passed", why: "", action: "" };
      }
      switch (id) {
        case "constant":
          return {
            title: `${s(p.column)} has only one value`,
            why: "A column that never changes carries no information.",
            action: "Drop it from the analysis.",
            technicalDetail: "unique = 1",
          };
        case "high_missing":
          return {
            title: `${s(p.column)} is empty in ${pct(p.pct)}% of rows`,
            why: "Findings from this column only describe part of the data.",
            action: "Treat it as a sample, or fill or drop it before modeling.",
            technicalDetail: `null_count = ${int(p.count)}`,
          };
        case "exact_duplicates":
          return {
            title: `${int(p.count)} rows are exact duplicates`,
            why: "Some records may be counted twice.",
            action: "Review and remove duplicates before analysis.",
            technicalDetail: `exact_rows = ${int(p.count)} (${pct(p.pct)}%)`,
          };
        case "duplicates_excl_id":
          return {
            title: `${int(p.count)} rows repeat another row except for ${s(p.idColumns)}`,
            why: "A unique ID hides double-recorded rows, so exact-duplicate checks miss them.",
            action: "Check whether these are real repeats or double entries, then remove the extras.",
            technicalDetail: `duplicates ignoring ${s(p.idColumns)} = ${int(p.count)} (${pct(p.pct)}%)`,
          };
        case "whitespace":
          return {
            title: `${s(p.column)} has values with stray spaces`,
            why: `Values like "${s(p.example)}" can split one category into two and break matching.`,
            action: "Trim leading and trailing spaces.",
            technicalDetail: `${int(p.count)} rows, ${int(p.values)} distinct value(s)`,
          };
        case "skewed":
          return {
            title: `A few very large values dominate ${s(p.column)}`,
            why: "The average is pulled up by a small number of rows.",
            action: `Use the median (${num(p.median)}) instead of the mean (${num(p.mean)}), or look at outliers.`,
            technicalDetail: `skewness ${fmtFixed(n(p.skewness), 2, L)} · ${int(p.outliers)} outliers above ${num(p.upperFence)}`,
          };
        case "high_cardinality":
          return {
            title: `${s(p.column)} has many different values`,
            why: "Charts can only show the most common ones.",
            action: "Group rare values or treat the column as free text.",
            technicalDetail: `unique = ${int(p.unique)} (${pct(p.pct)}% of rows)`,
          };
        case "imbalanced":
          return {
            title: `${s(p.column)} is mostly "${s(p.value)}" (${pct(p.pct)}%)`,
            why: "Other values have too little data to compare.",
            action: "Avoid conclusions about the rare values.",
            technicalDetail: `top share = ${pct(p.pct)}%`,
          };
        case "redundant_numeric":
          return {
            title: `${s(p.a)} and ${s(p.b)} move almost identically`,
            why: "They carry the same information.",
            action: "Keep only one for modeling.",
            technicalDetail: `Pearson r = ${fmtFixed(n(p.r), 3, L)}`,
          };
        case "redundant_categorical":
          return {
            title:
              s(p.kind) === "identical"
                ? `${s(p.columns)} contain the same values`
                : `${s(p.columns)} map one-to-one`,
            why:
              s(p.kind) === "identical"
                ? "Identical columns repeat information."
                : "Each value in one column always pairs with the same value in the other.",
            action: "Keep one of them, or use them as code and label.",
            technicalDetail: s(p.kind) === "identical" ? "identical content" : "uniq(a) = uniq(b) = uniq(a, b)",
          };
        case "key_conflict":
          return {
            title: `${int(p.count)} ${s(p.key)} ${n(p.count) === 1 ? "value has" : "values have"} more than one ${s(p.attr)}`,
            why: `Usually each ${s(p.key)} has one ${s(p.attr)}; these are exceptions.`,
            action: "Check whether the differences are expected, such as a price change, or an entry mistake.",
            technicalDetail: `${int(p.count)} of ${int(p.total)} keys with count(DISTINCT ${s(p.attr)}) > 1`,
          };
        case "id_gaps":
          return {
            title: `${int(p.count)} numbers are missing from ${s(p.column)}`,
            why: "Gaps in a running number can mean deleted or lost records.",
            action: "Confirm whether the missing numbers are expected.",
            technicalDetail: `range ${int(p.min)}–${int(p.max)}, ${int(p.count)} gaps`,
          };
      }
    },
    summary(p) {
      const parts: string[] = [];
      if (p.filtered !== undefined) {
        parts.push(`Showing ${int(p.filtered)} of ${int(p.rows)} rows.`);
      }
      const period = p.start ? `, covering ${fmtDate(s(p.start), L)} to ${fmtDate(s(p.end), L)}` : "";
      parts.push(`The dataset has ${int(p.rows)} rows and ${int(p.cols)} columns${period}.`);
      parts.push(
        `${s(p.status) === "attention" ? "Data quality needs attention" : `Data quality is ${health[s(p.status) as HealthStatus]}`}: ` +
          `${int(p.attention)} ${n(p.attention) === 1 ? "issue needs" : "issues need"} attention and ` +
          `${int(p.info)} ${n(p.info) === 1 ? "note" : "notes"}.`,
      );
      if (p.insights) parts.push(`Notable findings: ${s(p.insights)}.`);
      return parts.join(" ");
    },
  };
}

// ---------------------------------------------------------------------------
// Bahasa Indonesia

function id(): TextPack {
  const L: Locale = "id";
  const int = (v: unknown) => fmtInt(n(v as number), L);
  const pct = (v: unknown) => fmtPct(n(v as number), L);
  const num = (v: unknown) => fmtNum(n(v as number), L);
  const health: Record<HealthStatus, string> = { good: "baik", attention: "perlu perhatian", poor: "buruk" };

  return {
    locale: L,
    health,
    insight(key, p) {
      switch (key) {
        case "cat.dominant":
          return `${s(p.top)} mendominasi dengan ${pct(p.pct)}% baris`;
        case "cat.balanced":
          return `${int(p.k)} nilai teratas hampir setara, masing-masing ${pct(p.min)}–${pct(p.max)}%`;
        case "num.skewed":
          return `Sebagian besar nilai di bawah ${num(p.p90)}, tetapi ada beberapa yang jauh lebih besar (maks ${num(p.max)})`;
        case "num.lowcard":
          return `${pct(p.pct)}% baris bernilai ${s(p.top)}`;
        case "num.symmetric":
          return `Nilai berpusat di sekitar ${num(p.median)} (separuh tengah ${num(p.q1)}–${num(p.q3)})`;
        case "dt.trend":
          return `Rata-rata baris per hari ${n(p.ratio) >= 1 ? "naik" : "turun"} ${fmtFixed(n(p.ratio), 2, L)}× dari ${s(p.first)} ke ${s(p.last)}`;
        case "dt.complete":
          return `Data lengkap setiap hari dari ${s(p.start)} sampai ${s(p.end)}`;
        case "dt.gaps":
          return `Ada ${int(p.count)} ${s(p.unit) === "day" ? "hari" : "bulan"} kosong antara ${s(p.start)} dan ${s(p.end)}`;
        case "time.peak":
          return `Puncak pada pukul ${pad2(n(p.h))}; pukul ${pad2(n(p.a))}–${pad2(n(p.b))} memuat ${pct(p.pct)}% baris`;
        case "bool.share":
          return `${pct(p.pct)}% baris bernilai ${s(p.value)}`;
        case "text.sparse":
          return `Hanya ${pct(p.pct)}% baris yang terisi`;
        case "text.length":
          return `Rata-rata panjang isian ${int(p.avg)} karakter (terpanjang ${int(p.max)})`;
        case "id.unique":
          return `${pct(p.pct)}% nilai unik; tampaknya kolom ID`;
        case "cat.many":
          return `${int(p.unique)} nilai berbeda; yang terbanyak ${s(p.top)} (${pct(p.pct)}%)`;
        default:
          return "";
      }
    },
    check(cid, status, p) {
      if (status === "passed") {
        const passed: Partial<Record<CheckId, string>> = {
          constant: "Tidak ada kolom konstan",
          high_missing: n(p.none) ? "Tidak ada sel kosong" : "Tidak ada kolom yang sebagian besar kosong",
          exact_duplicates: "Tidak ada baris duplikat persis",
          duplicates_excl_id: `Tidak ada baris duplikat walaupun ${s(p.idColumns)} diabaikan`,
          whitespace: "Tidak ada nilai dengan spasi berlebih",
        };
        return { title: passed[cid] ?? "Lulus", why: "", action: "" };
      }
      switch (cid) {
        case "constant":
          return {
            title: `${s(p.column)} hanya punya satu nilai`,
            why: "Kolom yang tidak pernah berubah tidak membawa informasi.",
            action: "Keluarkan dari analisis.",
            technicalDetail: "unique = 1",
          };
        case "high_missing":
          return {
            title: `${s(p.column)} kosong di ${pct(p.pct)}% baris`,
            why: "Temuan dari kolom ini hanya menggambarkan sebagian data.",
            action: "Anggap sebagai sampel, atau isi/buang sebelum pemodelan.",
            technicalDetail: `null_count = ${int(p.count)}`,
          };
        case "exact_duplicates":
          return {
            title: `${int(p.count)} baris merupakan duplikat persis`,
            why: "Sebagian data mungkin terhitung dua kali.",
            action: "Periksa dan hapus duplikat sebelum analisis.",
            technicalDetail: `exact_rows = ${int(p.count)} (${pct(p.pct)}%)`,
          };
        case "duplicates_excl_id":
          return {
            title: `${int(p.count)} baris sama persis dengan baris lain kecuali ${s(p.idColumns)}`,
            why: "ID yang unik menyembunyikan baris yang tercatat ganda, sehingga pemeriksaan duplikat persis tidak menemukannya.",
            action: "Pastikan apakah ini transaksi berulang atau tercatat ganda, lalu hapus kelebihannya.",
            technicalDetail: `duplikat tanpa ${s(p.idColumns)} = ${int(p.count)} (${pct(p.pct)}%)`,
          };
        case "whitespace":
          return {
            title: `${s(p.column)} punya nilai dengan spasi berlebih`,
            why: `Nilai seperti "${s(p.example)}" bisa memecah satu kategori menjadi dua dan mengganggu pencocokan.`,
            action: "Hapus spasi di awal dan akhir nilai.",
            technicalDetail: `${int(p.count)} baris, ${int(p.values)} nilai berbeda`,
          };
        case "skewed":
          return {
            title: `Beberapa nilai sangat besar mendominasi ${s(p.column)}`,
            why: "Rata-rata tertarik ke atas oleh sedikit baris.",
            action: `Pakai median (${num(p.median)}) alih-alih rata-rata (${num(p.mean)}), atau periksa outlier.`,
            technicalDetail: `skewness ${fmtFixed(n(p.skewness), 2, L)} · ${int(p.outliers)} outlier di atas ${num(p.upperFence)}`,
          };
        case "high_cardinality":
          return {
            title: `${s(p.column)} punya sangat banyak nilai berbeda`,
            why: "Chart hanya bisa menampilkan nilai yang paling sering muncul.",
            action: "Kelompokkan nilai yang jarang, atau perlakukan sebagai teks bebas.",
            technicalDetail: `unique = ${int(p.unique)} (${pct(p.pct)}% baris)`,
          };
        case "imbalanced":
          return {
            title: `${s(p.column)} hampir selalu "${s(p.value)}" (${pct(p.pct)}%)`,
            why: "Nilai lainnya terlalu sedikit untuk dibandingkan.",
            action: "Hindari kesimpulan tentang nilai yang jarang.",
            technicalDetail: `porsi teratas = ${pct(p.pct)}%`,
          };
        case "redundant_numeric":
          return {
            title: `${s(p.a)} dan ${s(p.b)} bergerak hampir identik`,
            why: "Keduanya membawa informasi yang sama.",
            action: "Pakai salah satu saja untuk pemodelan.",
            technicalDetail: `Pearson r = ${fmtFixed(n(p.r), 3, L)}`,
          };
        case "redundant_categorical":
          return {
            title:
              s(p.kind) === "identical" ? `${s(p.columns)} berisi nilai yang sama` : `${s(p.columns)} berpasangan satu-satu`,
            why:
              s(p.kind) === "identical"
                ? "Kolom yang identik mengulang informasi."
                : "Setiap nilai di satu kolom selalu berpasangan dengan nilai yang sama di kolom lain.",
            action: "Pakai salah satunya, atau perlakukan sebagai pasangan kode dan label.",
            technicalDetail: s(p.kind) === "identical" ? "isi identik" : "uniq(a) = uniq(b) = uniq(a, b)",
          };
        case "key_conflict":
          return {
            title: `${int(p.count)} nilai ${s(p.key)} punya lebih dari satu ${s(p.attr)}`,
            why: `Biasanya setiap ${s(p.key)} punya satu ${s(p.attr)}; ini pengecualiannya.`,
            action: "Periksa apakah perbedaan ini wajar, mis. perubahan harga, atau salah input.",
            technicalDetail: `${int(p.count)} dari ${int(p.total)} kunci dengan count(DISTINCT ${s(p.attr)}) > 1`,
          };
        case "id_gaps":
          return {
            title: `${int(p.count)} nomor tidak muncul di ${s(p.column)}`,
            why: "Celah pada nomor urut bisa berarti data terhapus atau hilang.",
            action: "Pastikan apakah nomor yang hilang memang wajar.",
            technicalDetail: `rentang ${int(p.min)}–${int(p.max)}, ${int(p.count)} celah`,
          };
      }
    },
    summary(p) {
      const parts: string[] = [];
      if (p.filtered !== undefined) parts.push(`Menampilkan ${int(p.filtered)} dari ${int(p.rows)} baris.`);
      const period = p.start ? `, periode ${fmtDate(s(p.start), L)} sampai ${fmtDate(s(p.end), L)}` : "";
      parts.push(`Dataset berisi ${int(p.rows)} baris dan ${int(p.cols)} kolom${period}.`);
      parts.push(
        `Kualitas data ${health[s(p.status) as HealthStatus]}: ${int(p.attention)} hal perlu perhatian dan ${int(p.info)} catatan.`,
      );
      if (p.insights) parts.push(`Temuan menonjol: ${s(p.insights)}.`);
      return parts.join(" ");
    },
  };
}

const packs: Partial<Record<Locale, TextPack>> = {};

export function buildText(locale: Locale = "en"): TextPack {
  if (!packs[locale]) packs[locale] = locale === "id" ? id() : en();
  return packs[locale]!;
}

/** Words that would imply causation; generated text must never contain them (TC-INS-08). */
export const CAUSAL_WORDS = ["karena", "akibat", "disebabkan", "because", "caused", "due to", "therefore"];
