// Checks bradley-corro.vercel.app and draws the result as an LED departure board.
// No dependencies: the 5x7 font below is the whole typeface.
import { mkdir, writeFile } from "node:fs/promises";
import tls from "node:tls";

const HOST = "bradley-corro.vercel.app";
const SITE = `https://${HOST}`;

const FONT = Object.fromEntries(
  `A 0E11111F111111|B 1E11111E11111E|C 0E11101010110E|D 1C12111111121C|E 1F10101E10101F|F 1F10101E101010
G 0E11101711110F|H 1111111F111111|I 0E04040404040E|J 0702020202120C|K 11121418141211|L 1010101010101F
M 111B1515111111|N 11111915131111|O 0E11111111110E|P 1E11111E101010|Q 0E11111115120D|R 1E11111E141211
S 0F10100E01011E|T 1F040404040404|U 1111111111110E|V 11111111110A04|W 1111111515150A|X 11110A040A1111
Y 1111110A040404|Z 1F01020408101F|0 0E11131519110E|1 040C040404040E|2 0E11010204081F|3 1F02040201110E
4 02060A121F0202|5 1F101E0101110E|6 0608101E11110E|7 1F010204080808|8 0E11110E11110E|9 0E11110F01020C
. 00000000000C0C|: 000C0C000C0C00|- 0000001F000000`
    .split(/[|\n]/)
    .map((g) => [g[0], g.slice(2).match(/../g).map((h) => parseInt(h, 16))]),
);

const P = 5; // distance between LEDs
const COLS = 240;
const AMBER = "#ffb13b";
const GREEN = "#4ade80";
const RED = "#ff5a5a";

/** Path with one square per lit LED. Column and row are LED positions. */
function leds(text, col, row) {
  let d = "";
  let c = col;
  const dot = (x, y) => (d += `M${x * P} ${y * P}h4v4h-4z`);
  for (const ch of text.toUpperCase().normalize("NFD")) {
    if (ch === "\u0301") {
      dot(c - 3, row - 2);
      dot(c - 4, row - 1);
      continue;
    }
    FONT[ch]?.forEach((bits, y) => {
      for (let x = 0; x < 5; x++) if (bits & (16 >> x)) dot(c + x, row + y);
    });
    c += 6;
  }
  return d;
}
const width = (text) => text.normalize("NFD").replace(/\u0301/g, "").length * 6 - 1;

async function check(path) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const start = performance.now();
      const res = await fetch(SITE + path, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
      const body = await res.text();
      if (res.ok) return { ok: true, ms: Math.round(performance.now() - start), body };
    } catch {}
    await new Promise((r) => setTimeout(r, 2000));
  }
  return { ok: false };
}

const certificateDays = () =>
  new Promise((resolve) => {
    const socket = tls.connect({ host: HOST, port: 443, servername: HOST, timeout: 10_000 }, () => {
      const days = Math.floor((new Date(socket.getPeerCertificate().valid_to) - Date.now()) / 864e5);
      socket.end();
      resolve(days);
    });
    socket.on("error", () => resolve(null));
    socket.on("timeout", () => (socket.destroy(), resolve(null)));
  });

await check("/"); // warms up the connection, so the first row is not unfairly slow
const es = await check("/");
const en = await check("/en");
const cv = await check("/Bradley-Corro-CV-EN.pdf");
const days = await certificateDays();
// The site is static, so the date in its sitemap is the date it was built.
const built = (await check("/sitemap.xml")).body?.match(/<lastmod>([^<]+)/)?.[1];

const MONTHS = {
  en: "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" "),
  es: "ENE FEB MAR ABR MAY JUN JUL AGO SEP OCT NOV DIC".split(" "),
};
const when = (date, lang) => {
  const iso = new Date(date).toISOString();
  return `${iso.slice(8, 10)} ${MONTHS[lang][+iso.slice(5, 7) - 1]} ${iso.slice(11, 16)}`;
};

function board(lang) {
  const t = (english, spanish) => (lang === "en" ? english : spanish);
  const up = (r) =>
    r.ok ? [`${t("ON TIME", "A TIEMPO")} ${String(r.ms).padStart(4)} MS`, GREEN] : [t("OUT OF SERVICE", "SIN SERVICIO"), RED];
  const unknown = [t("NO DATA", "SIN DATOS"), RED];
  const rows = [
    [t("PORTFOLIO ES", "PORTAFOLIO ES"), ...up(es)],
    [t("PORTFOLIO EN", "PORTAFOLIO EN"), ...up(en)],
    [t("CV DOWNLOAD", "DESCARGA DEL CV"), ...up(cv)],
    [t("TLS CERTIFICATE", "CERTIFICADO TLS"), ...(days === null ? unknown : [t(`${days} DAYS LEFT`, `QUEDAN ${days} DÍAS`), days > 7 ? GREEN : RED])],
    [t("LAST DEPLOY", "ÚLTIMO DESPLIEGUE"), ...(built ? [when(built, lang), GREEN] : unknown)],
  ];
  const now = `${when(Date.now(), lang)} UTC`;
  const ticker = t(
    "THIS BOARD IS REDRAWN BY A GITHUB ACTIONS PIPELINE. NOBODY TOUCHES IT.",
    "ESTE TABLERO LO DIBUJA UN PIPELINE DE GITHUB ACTIONS. NADIE LO TOCA.",
  );
  const H = 107;
  const travel = COLS + width(ticker);
  let svg = `<path fill="#fff" d="${leds(t("DEPARTURES", "SALIDAS"), 8, 7)}"/>`;
  svg += `<path fill="#fff" d="${leds(now, COLS - 8 - width(now), 7)}"/>`;
  svg += `<path fill="#4a4a50" d="M0 ${18 * P}h${COLS * P}v4h-${COLS * P}z"/>`;
  rows.forEach(([name, status, color], i) => {
    const y = 25 + i * 13;
    svg += `<path class="lamp" style="animation-delay:${i * 0.35}s" fill="${color}" d="${[0, 1, 2, 3, 4].map((r) => (r % 4 ? `M${8 * P} ${(y + 1 + r) * P}h24v4h-24z` : `M${9 * P} ${(y + 1 + r) * P}h14v4h-14z`)).join("")}"/>`;
    svg += `<path fill="${AMBER}" d="${leds(name, 17, y)}"/>`;
    svg += `<path fill="${color}" d="${leds(status, COLS - 8 - width(status), y)}"/>`;
  });
  svg += `<path fill="#4a4a50" d="M0 ${90 * P}h${COLS * P}v4h-${COLS * P}z"/>`;
  svg += `<path class="ticker" fill="${AMBER}" d="${leds(ticker, 8, 96)}"/>`;
  const label = [t("Departure board", "Tablero de salidas"), now, ...rows.map(([a, b]) => `${a}: ${b.replace(/ +/g, " ")}`)].join(". ");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${COLS * P} ${H * P}" role="img"><title>${label}</title><style>.lamp{animation:lamp 2.4s steps(1) infinite}@keyframes lamp{0%,70%{opacity:1}71%,100%{opacity:.3}}.ticker{animation:ticker ${Math.round(travel / 28)}s steps(${travel}) -6s infinite}@keyframes ticker{0%{transform:translateX(${(COLS - 8) * P}px)}100%{transform:translateX(${-(width(ticker) + 8) * P}px)}}@media(prefers-reduced-motion:reduce){.lamp,.ticker{animation:none}}</style><defs><pattern id="off" width="${P}" height="${P}" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#1d1d21"/></pattern><clipPath id="edge"><rect width="${COLS * P}" height="${H * P}" rx="14"/></clipPath></defs><g clip-path="url(#edge)"><rect width="100%" height="100%" fill="#121214"/><rect width="100%" height="100%" fill="url(#off)"/>${svg}</g></svg>\n`;
}

await mkdir("assets", { recursive: true });
for (const lang of ["en", "es"]) await writeFile(`assets/board-${lang}.svg`, board(lang));
console.log({ es: es.ms, en: en.ms, cv: cv.ms, days, built });
