import { test } from "node:test";
import assert from "node:assert/strict";
import { extract, implausibleBudget, extractEmail, extractName, detectLanguage, extractIntent, extractProperty, extractCity, extractBedrooms } from "../src/extract.js";

test("a full English enquiry is filed automatically with every field", () => {
  const r = extract("Hi, my name is John Smith. Looking to rent a 2 bed flat in Durres, around 600 EUR a month. john.smith@example.com");
  assert.deepEqual(
    { ...r, reasons: undefined },
    { name: "John Smith", email: "john.smith@example.com", phone: null, language: "en", intent: "rent", property_type: "apartment", budget: 600, currency: "EUR", city: "Durres", bedrooms: 2, status: "auto", reasons: undefined },
  );
});

test("Italian and Albanian enquiries are read in their own language", () => {
  const it = extract("Buongiorno, mi chiamo Giulia Rossi. Vorrei acquistare un appartamento a Tirana, budget 120 mila euro. Tel 338 123 4567");
  assert.equal(it.language, "it");
  assert.equal(it.name, "Giulia Rossi");
  assert.equal(it.intent, "buy");
  assert.equal(it.phone, "+393381234567");
  const sq = extract("Pershendetje, jam Arben. Kerkoj nje apartament 2+1 me qera ne Tirane. 069 234 5678");
  assert.equal(sq.language, "sq");
  assert.equal(sq.intent, "rent");
  assert.equal(sq.bedrooms, 2);
  assert.equal(sq.city, "Tirana");
});

test("no-reply and newsletter addresses are never saved as the customer's email", () => {
  assert.equal(extractEmail("From noreply@portal.example, reply to Sara@Example.com"), "sara@example.com");
  assert.equal(extractEmail("newsletter@agency.example"), null);
});

test("a newsletter address mentioned in a real enquiry doesn't get the enquiry ignored", () => {
  const r = extract("I want to sell my apartment in Tirana. I already get your newsletter@agency.example emails.\n\nThanks\nSara Leka\nsara@example.com");
  assert.equal(r.status, "auto");
  assert.equal(r.intent, "list");
});

test("'let me know' is not a request to rent", () => {
  assert.equal(extractIntent("I would like to buy a flat in Tirana, please let me know what you have.", "apartment"), "buy");
  assert.equal(extractIntent("Do you have a flat to let in Durres?", "apartment"), "rent");
});

test("notifications are ignored and keep no personal fields", () => {
  const r = extract("From: \"Newsletter\" <noreply@portal.example>\nNew views on your listing! Unsubscribe");
  assert.equal(r.status, "ignored");
  assert.equal(r.name, null);
  assert.equal(r.email, null);
});

test("names come from form fields, sign-offs and introductions", () => {
  assert.equal(extractName("Name: anna bianchi\nMessage: hello"), "Anna Bianchi");
  assert.equal(extractName("Can we view it Saturday?\n\nBest regards\nPeter Brown"), "Peter Brown");
  assert.equal(extractName("Ciao, sono Marco e cerco casa"), "Marco");
  assert.equal(extractName("Hi\nThanks"), null);
});

test("an enquiry with no way to reply goes to the review queue, not the CRM", () => {
  const r = extract("Hi, looking for a villa in Saranda or Vlora, budget 300000. Mark");
  assert.equal(r.status, "review");
  assert.ok(r.reasons.includes("no contact details"));
  assert.ok(r.reasons.includes("budget without currency"));
  assert.ok(r.reasons.includes("more than one city"));
});

test("property type, city and bedrooms across languages", () => {
  assert.equal(extractProperty("cerco un ufficio"), "office");
  assert.equal(extractProperty("dua nje shtepi"), "villa");
  assert.equal(extractCity("near Blloku"), "Tirana");
  assert.equal(extractCity("Durazzo o Valona"), "Durres", "first city mentioned wins");
  assert.equal(extractBedrooms("tre camere"), 3);
  assert.equal(extractBedrooms("dy dhoma gjumi"), 2);
  assert.equal(detectLanguage("🙂👍"), null);
});

test("self-introductions at the start of a sentence are found", () => {
  assert.equal(extractName("Hi, I'm Marco Rossi, want to buy a villa"), "Marco Rossi");
  assert.equal(extractName("My name is Sara Leka."), "Sara Leka");
  assert.equal(extractName("Buongiorno. Mi chiamo Giulia e cerco casa"), "Giulia");
});

test("a budget that can't fit the intent sends the record to review", () => {
  assert.equal(implausibleBudget({ intent: "rent", budget: 300000, currency: "EUR" }), true, "300k a month");
  assert.equal(implausibleBudget({ intent: "buy", budget: 800, currency: "EUR" }), true, "a flat for 800");
  assert.equal(implausibleBudget({ intent: "rent", budget: 60000, currency: "ALL" }), false, "60,000 lekë is about €600 a month");
  assert.equal(implausibleBudget({ intent: "buy", budget: 13000000, currency: "ALL" }), false);
  assert.equal(implausibleBudget({ intent: "rent", budget: 900, currency: null }), false, "no currency is a different check");
  const r = extract("Hi, my name is John Smith. Looking to rent a flat in Tirana, budget 250,000 EUR per month. john@example.com");
  assert.equal(r.status, "review");
  assert.ok(r.reasons.some((x) => x.startsWith("budget doesn't fit a rent")));
});

test("normal budgets for renting and buying are still filed automatically", () => {
  assert.equal(extract("Hi, my name is John Smith. Looking to rent a 2 bed flat in Durres, around 600 EUR a month. john@example.com").status, "auto");
  assert.equal(extract("Buongiorno, mi chiamo Giulia Rossi. Vorrei acquistare un appartamento a Tirana, budget 120 mila euro. Tel 338 123 4567").status, "auto");
});
