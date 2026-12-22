#!/usr/bin/env node
// Turn a real export of messages into CRM rows, from the command line.
//
//   node scripts/import.mjs data/messages.json > contacts.csv
//   node scripts/import.mjs inbox/ --out contacts.csv --review review.csv
//
// Input is a JSON array or JSONL of {id?, channel?, raw}, or a folder of
// .txt / .eml files (one message per file, read in file-name order).
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCrm, toCsv } from "../src/crm.js";

const CHANNEL_BY_EXT = { ".eml": "email", ".txt": "message" };

export function loadMessages(path) {
  if (statSync(path).isDirectory()) {
    return readdirSync(path)
      .filter((f) => CHANNEL_BY_EXT[extname(f).toLowerCase()])
      .sort()
      .map((f) => ({ id: basename(f, extname(f)), channel: CHANNEL_BY_EXT[extname(f).toLowerCase()], raw: readFileSync(join(path, f), "utf8") }));
  }
  const text = readFileSync(path, "utf8").trim();
  const rows = text.startsWith("[") ? JSON.parse(text) : text.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  return rows.map((r, i) => {
    if (typeof r.raw !== "string") throw new Error(`Message ${i + 1} has no "raw" text.`);
    return { id: r.id ?? `msg-${i + 1}`, channel: r.channel ?? "message", raw: r.raw };
  });
}

export function reviewCsv(review) {
  // Same formula-injection guard as the contacts export: raw messages come from strangers.
  const esc = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  return ["id,channel,reasons,message", ...review.map((m) => [m.id, m.channel, m.extracted.reasons.join("; "), m.raw.replace(/\s+/g, " ").slice(0, 200)].map(esc).join(","))].join("\n");
}

function main(argv) {
  const [path, ...rest] = argv;
  if (!path || path === "--help") {
    console.error("Usage: node scripts/import.mjs <messages.json | messages.jsonl | folder/> [--out contacts.csv] [--review review.csv]");
    return 2;
  }
  const opt = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : null);
  const { contacts, review, ignored } = buildCrm(loadMessages(path));
  const csv = toCsv(contacts) + "\n";
  if (opt("--out")) writeFileSync(opt("--out"), csv);
  else process.stdout.write(csv);
  if (opt("--review")) writeFileSync(opt("--review"), reviewCsv(review) + "\n");
  console.error(`${contacts.length} contacts · ${review.length} need review · ${ignored.length} ignored`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
