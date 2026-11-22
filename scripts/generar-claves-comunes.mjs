// Genera src/lib/claves-comunes.ts con las contraseñas más usadas que cumplen la política
// de QTPago. OWASP ASVS 5.0, requisito 6.2.4: comparar las contraseñas nuevas con al menos
// las 3000 más comunes que cumplan la política (por ejemplo, la longitud mínima).
// Fuente: SecLists (licencia MIT), lista xato-net-10-million-passwords-1000000, que viene
// ordenada de más a menos usada.
// Uso: node scripts/generar-claves-comunes.mjs [copia-local-de-la-lista.txt]
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FUENTE =
  "https://raw.githubusercontent.com/danielmiessler/SecLists/master/Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt";
const CANTIDAD = 3000;
// Deben coincidir con MIN_CLAVE y MAX_CLAVE_BYTES de src/lib/credenciales.ts.
const MIN_CLAVE = 15;
const MAX_CLAVE_BYTES = 72;

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const local = process.argv[2];
const texto = local ? await readFile(local, "utf8") : await (await fetch(FUENTE)).text();

const elegidas = new Set();
for (const linea of texto.split(/\r?\n/)) {
  const clave = linea.toLowerCase();
  if ([...clave].length >= MIN_CLAVE && Buffer.byteLength(clave, "utf8") <= MAX_CLAVE_BYTES) elegidas.add(clave);
  if (elegidas.size === CANTIDAD) break;
}
if (elegidas.size < CANTIDAD) throw new Error(`La fuente solo dio ${elegidas.size} contraseñas que cumplen la política.`);

const salida = [
  "// Archivo generado por scripts/generar-claves-comunes.mjs: no editar a mano.",
  `// Las ${CANTIDAD} contraseñas más usadas que cumplen la política de QTPago (al menos ${MIN_CLAVE} caracteres`,
  `// y como máximo ${MAX_CLAVE_BYTES} bytes), en minúsculas y por orden de uso. Fuente: SecLists (licencia MIT),`,
  "// xato-net-10-million-passwords-1000000. Vienen de filtraciones reales: pueden contener palabras ofensivas.",
  "const LISTA: readonly string[] = [",
  ...[...elegidas].map((c) => `  ${JSON.stringify(c)},`),
  "];",
  "",
  "export const CLAVES_COMUNES: ReadonlySet<string> = new Set(LISTA);",
  "",
].join("\n");
await writeFile(path.join(raiz, "src", "lib", "claves-comunes.ts"), salida, "utf8");
console.log(`src/lib/claves-comunes.ts: ${elegidas.size} contraseñas.`);
