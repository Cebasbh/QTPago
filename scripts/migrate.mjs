// Aplica en orden las migraciones de supabase/migrations que aún no se aplicaron.
// Uso: npm run db:migrate   (requiere DATABASE_URL en .env.local o .env, Session pooler)
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import pg from "pg";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Igual que Next: .env.local tiene prioridad sobre .env.
dotenv.config({ path: path.join(raiz, ".env.local"), quiet: true });
dotenv.config({ path: path.join(raiz, ".env"), quiet: true });

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Falta DATABASE_URL en .env.local o .env (Supabase > Connect > Direct > Session pooler).");
  process.exit(1);
}

const cliente = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await cliente.connect();
try {
  await cliente.query(`create table if not exists public._migraciones (
    nombre text primary key, aplicada_en timestamptz not null default now())`);
  await cliente.query(`alter table public._migraciones enable row level security`);
  const { rows } = await cliente.query("select nombre from public._migraciones");
  const hechas = new Set(rows.map((r) => r.nombre));
  const dir = path.join(raiz, "supabase", "migrations");
  const archivos = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();

  for (const archivo of archivos) {
    if (hechas.has(archivo)) continue;
    const sql = await readFile(path.join(dir, archivo), "utf8");
    process.stdout.write(`Aplicando ${archivo}... `);
    await cliente.query("begin");
    try {
      await cliente.query(sql);
      await cliente.query("insert into public._migraciones (nombre) values ($1)", [archivo]);
      await cliente.query("commit");
      console.log("ok");
    } catch (e) {
      await cliente.query("rollback");
      console.log("ERROR");
      throw e;
    }
  }
  console.log("Base de datos al día.");
} finally {
  await cliente.end();
}
