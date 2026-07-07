import Database from "@tauri-apps/plugin-sql";

let db: Database | null = null;

export async function getDatabase() {
  if (db) {
    return db;
  }

  db = await Database.load("sqlite:consulta-local.db");

  return db;
}