import test from "node:test";
import assert from "node:assert/strict";
import {
  dateKey,
  monthDays,
  monthStart,
  move,
  empty,
  scanEntry,
  MatchSequence,
  attendanceChange,
  summary,
  record,
  identify,
  csv,
  validate,
  checkEntry,
} from "../site/core.js";
import { seal, createKey, openVault } from "../site/vault.js";
const p = {
  name: "Test Person",
  code: "001",
  role: "",
  phone: "",
  team: "Group",
  email: "",
  uid: crypto.randomUUID(),
  start: "2024-02-02",
  faces: [],
};
const work = () => ({
  ...empty(),
  people: [p],
  records: { ["2024-02-02_" + p.uid]: scanEntry({}, "09:30", "09:30") },
});
test("local date keys and month boundaries across leap years", () => {
  assert.equal(dateKey(new Date(2026, 0, 1, 0, 10)), "2026-01-01");
  assert.equal(move("2024-03-01", -1), "2024-02-29");
  assert.equal(monthStart("2026-01-31", -1), "2025-12-01");
  assert.equal(monthDays("2024-02-25", "2025-03-01").length, 29);
  assert.equal(monthDays("2025-02-25", "2025-03-01").length, 28);
  assert.equal(monthDays("2025-03-01", "2025-03-13").length, 13);
});
test("summary excludes time before joining and separates unmarked from absent", () => {
  const db = work();
  assert.equal(record(db, p, "2024-02-01").status, "Not enrolled");
  assert.deepEqual(summary(db, [p], monthDays("2024-02-01", "2024-02-10")), {
    Present: 1,
    Late: 0,
    Absent: 0,
    Unmarked: 8,
  });
});
test("late cutoff and scan order are enforced", () => {
  const r = scanEntry({}, "09:31", "09:30");
  assert.equal(r.status, "Late");
  assert.throws(() => scanEntry(r, "09:31", "09:30"));
  const out = scanEntry(r, "16:31", "09:30");
  assert.equal(out.in, "09:31");
  assert.equal(out.out, "16:31");
  assert.throws(() => scanEntry(out, "17:00", "09:30"));
  assert.throws(() => checkEntry({ ...out, out: "08:00" }));
  assert.throws(() => checkEntry({ ...out, in: "25:00" }));
  assert.throws(() => checkEntry({ ...out, status: "Absent" }));
});
test("rejects duplicate identifiers, malformed templates and orphan records", () => {
  const db = work();
  assert.equal(validate(db), db);
  assert.throws(() =>
    validate({ ...db, people: [p, { ...p, uid: crypto.randomUUID() }] }),
  );
  assert.throws(() =>
    validate({ ...db, people: [{ ...p, faces: [[1], [2]] }] }),
  );
  assert.throws(() => validate({ ...db, people: [] }));
});
test("rejects ambiguous and unknown vectors", () => {
  const face = (n) => ({
    ...p,
    faces: [
      [n, 0],
      [n, 0],
    ],
  });
  assert.throws(() => identify([face(0), face(0.1)], [0.06, 0]), /too close/);
  assert.throws(() => identify([face(0)], [0.7, 0]), /No close/);
  assert.equal(identify([face(0), face(0.8)], [0.12, 0]).code, p.code);
});
test("CSV escapes quotes and formulas and excludes phone, email and face data", () => {
  const text = csv(
    work(),
    [
      {
        ...p,
        name: "=SUM(1,2)",
        team: 'Group "A"',
        email: "secret@example.com",
        phone: "888777444",
      },
    ],
    ["2024-02-01", "2024-02-02"],
  );
  assert.match(text, /"'\=SUM/);
  assert.match(text, /Group ""A""/);
  assert.doesNotMatch(text, /2024-02-01|888777444|secret@/);
});
test("vault round trip, independent nonces, wrong password and corrupt backups", async () => {
  const keys = await createKey("an example password"),
    db = work();
  const raw = await seal(db, keys),
    copy = await seal(db, keys);
  assert.notEqual(raw, copy);
  assert.ok(!raw.includes(p.name));
  assert.deepEqual((await openVault(raw, "an example password")).db, db);
  await assert.rejects(openVault(raw, "wrong password"));
  const bad = JSON.parse(raw);
  bad.data = bad.data.slice(4);
  await assert.rejects(openVault(JSON.stringify(bad), "an example password"));
});

test("automatic arrival never toggles, including after reload or departure", () => {
  const arrival = attendanceChange({ status: "Unmarked" }, "09:30", "09:30");
  assert.equal(arrival.status, "Present");
  assert.equal(attendanceChange(arrival, "17:10", "09:30"), null);
  assert.equal(
    attendanceChange({ status: "Not enrolled" }, "09:10", "09:30"),
    null,
  );
  assert.equal(
    attendanceChange({ status: "Unmarked" }, "09:10", "09:30", true),
    null,
  );
  assert.equal(attendanceChange(arrival, "09:30", "09:30", true), null);
  const departure = attendanceChange(arrival, "17:00", "09:30", true);
  assert.equal(departure.in, "09:30");
  assert.equal(departure.out, "17:00");
  assert.equal(attendanceChange(departure, "17:10", "09:30"), null);
  assert.equal(attendanceChange(departure, "17:10", "09:30", true), null);
});
test("face consensus needs three distinct recent frames from one person", () => {
  const a = { uid: "a", faces: [[0], [0.02]] },
    b = { uid: "b", faces: [[0.8], [0.78]] };
  const tracker = new MatchSequence();
  const see = (x, t) => tracker.observe([a, b], x === null ? null : [x], t);
  assert.equal(see(0.1, 0), null);
  assert.equal(tracker.verify, true);
  assert.equal(see(0.1, 0), null);
  assert.equal(see(0.1, 1), null);
  assert.equal(see(0.1, 2), null);
  assert.equal(see(0.1, 3), a);
  assert.equal(see(0.1, 4), null);
  assert.equal(see(0.4, 5), null);
  assert.equal(see(0.1, 6), null);
  assert.equal(see(0.1, 7), null);
  assert.equal(see(0.8, 8), null);
  assert.equal(see(0.8, 9), null);
  assert.equal(see(0.8, 16), null);
  assert.equal(see(null, 17), null);
  assert.equal(see(0.8, 18), null);
  assert.equal(see(0.79, 19), null);
  assert.equal(see(0.81, 20), b);
  assert.equal(see(2, 21), null);
});
test("a bad enrollment sample or invalid vector cannot pass on mean alone", () => {
  const people = [{ uid: "a", faces: [[0], [0.4]] }];
  assert.throws(() => identify(people, [0.56]));
  assert.throws(() => identify(people, [NaN]));
});
