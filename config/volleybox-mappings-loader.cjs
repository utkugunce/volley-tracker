/**
 * Turbopack yükleyicisi: data/volleybox-mappings.json dosyasını YALNIZCA tarayıcı paketi için sıkıştırır.
 *
 * Ham JSON (~1 MB) neredeyse her sayfanın JS'inin yarısıydı. Kaynak dosya, sunucu kodu ve testler
 * özgün JSON'u kullanmaya devam eder; üretilmiş/bayatlayabilecek bir ara dosya yoktur.
 * İstemcide okunmayan alanlar DROPPED_FIELDS'tedir: tarayıcıda bunlardan birine ihtiyaç duyulursa
 * listeden çıkarılmalıdır.
 *
 * Not: scripts/ dizini .vercelignore'da olduğu için bu dosya orada duramaz.
 */
const DROPPED_FIELDS = ["logo_url", "local_logo", "verified_at", "team_id", "league"];
/** Sık tekrar eden değerler sözlüğe alınır; satırda 1 tabanlı sıra numarası durur. */
const DICTIONARY_FIELDS = new Set([
  "internal_category",
  "city",
  "city_slug",
  "age_category",
  "confidence",
  "season",
  "note",
  "status_override",
]);
const URL_PREFIX = "https://women.volleybox.net/";

function packRows(rows) {
  const fields = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter(
    (field) => !DROPPED_FIELDS.includes(field)
  );
  // En sık dolu alanlar öne: satır sonundaki boş hücreler atılabilsin.
  const filled = (field) => rows.filter((row) => row[field] !== undefined).length;
  fields.sort((a, b) => filled(b) - filled(a));

  const dict = [];
  const dictIndex = new Map();
  const packed = rows.map((row) => {
    const cells = fields.map((field) => {
      const value = row[field];
      if (value === undefined) return 0; // 0 = alan yok (null ayrı korunur)
      if (typeof value !== "string") return value;
      if (DICTIONARY_FIELDS.has(field)) {
        if (!dictIndex.has(value)) dictIndex.set(value, dict.push(value));
        return dictIndex.get(value);
      }
      if (field === "volleybox_url" && value.startsWith(URL_PREFIX)) return `~${value.slice(URL_PREFIX.length)}`;
      return value;
    });
    while (cells.length > 0 && cells[cells.length - 1] === 0) cells.pop();
    return cells;
  });
  return { fields, dict, rows: packed };
}

function compact(data) {
  return { prefix: URL_PREFIX, mappings: packRows(data.mappings || []), leagues: packRows(data.leagues || []) };
}

/** Tarayıcıda çalışır (kaynağı pakete gömülür): dış kapsama referans vermemelidir. */
function expand(packed) {
  const unpack = ({ fields, dict, rows }) =>
    rows.map((cells) => {
      const item = {};
      cells.forEach((cell, i) => {
        if (cell === 0) return;
        const field = fields[i];
        if (typeof cell === "number") item[field] = dict[cell - 1];
        else if (field === "volleybox_url" && typeof cell === "string" && cell[0] === "~") item[field] = packed.prefix + cell.slice(1);
        else item[field] = cell;
      });
      return item;
    });
  return { mappings: unpack(packed.mappings), leagues: unpack(packed.leagues) };
}

/** @param {string} source @returns {string} */
function volleyboxMappingsLoader(source) {
  const json = JSON.stringify(compact(JSON.parse(source)));
  // JSON.parse(string), büyük nesne literalinden daha hızlı ayrıştırılır.
  return `const expand = ${expand.toString()};\nexport default expand(JSON.parse(${JSON.stringify(json)}));\n`;
}
volleyboxMappingsLoader.DROPPED_FIELDS = DROPPED_FIELDS;

module.exports = volleyboxMappingsLoader;
