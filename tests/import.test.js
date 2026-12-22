import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { loadMessages } from "../scripts/import.mjs";

const script = new URL("../scripts/import.mjs", import.meta.url).pathname;
const dir = () => mkdtempSync(join(tmpdir(), "inbox-"));

test("a folder of .eml and .txt files is read as one message per file", () => {
  const d = dir();
  writeFileSync(join(d, "01.eml"), "From: Ana Hoxha <ana@example.com>\n\nLooking to rent a flat in Tirana.");
  writeFileSync(join(d, "02.txt"), "Ciao, sono Marco. Cerco casa a Durazzo. 338 123 4567");
  writeFileSync(join(d, "notes.pdf"), "ignored");
  const msgs = loadMessages(d);
  assert.deepEqual(msgs.map((m) => [m.id, m.channel]), [["01", "email"], ["02", "message"]]);
});

test("JSONL input works and missing ids are filled in", () => {
  const d = dir();
  const p = join(d, "m.jsonl");
  writeFileSync(p, '{"raw":"hello"}\n{"id":"x","channel":"whatsapp","raw":"hi"}\n');
  assert.deepEqual(loadMessages(p).map((m) => m.id), ["msg-1", "x"]);
});

test("a message without text is reported, not silently skipped", () => {
  const d = dir();
  const p = join(d, "m.json");
  writeFileSync(p, '[{"id":"a"}]');
  assert.throws(() => loadMessages(p), /no "raw" text/);
});

test("the CLI writes contacts and a review queue from the sample data", () => {
  const d = dir();
  const out = join(d, "contacts.csv");
  const review = join(d, "review.csv");
  const data = new URL("../data/messages.json", import.meta.url).pathname;
  const r = spawnSync(process.execPath, [script, data, "--out", out, "--review", review], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /\d+ contacts · \d+ need review · \d+ ignored/);
  const rows = readFileSync(out, "utf8").trim().split("\n");
  assert.ok(rows[0].startsWith("id,name,emails,phones"));
  assert.ok(rows.length > 10);
  assert.ok(readFileSync(review, "utf8").startsWith("id,channel,reasons,message"));
});

test("the CLI prints usage and exits 2 with no input", () => {
  const r = spawnSync(process.execPath, [script], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Usage/);
});

test("the review queue export can't run a spreadsheet formula either", async () => {
  const { reviewCsv } = await import("../scripts/import.mjs");
  const csv = reviewCsv([{ id: "r1", channel: "web_form", raw: "=HYPERLINK(\"http://evil.example\")", extracted: { reasons: ["no name"] } }]);
  assert.ok(csv.split("\n")[1].includes(`"'=HYPERLINK(""http://evil.example"")"`));
});
