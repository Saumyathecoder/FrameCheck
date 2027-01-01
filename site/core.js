export const pad = (n) => String(n).padStart(2, "0");
export const dateKey = (d = new Date()) =>
  [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");
export const timeKey = (d = new Date()) =>
  pad(d.getHours()) + ":" + pad(d.getMinutes());
export const dateObj = (iso) => new Date(iso + "T12:00:00");
export const move = (date, n) => {
  const d = dateObj(date);
  d.setDate(d.getDate() + n);
  return dateKey(d);
};
export const monthStart = (date, n = 0) => {
  const d = dateObj(date);
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  return dateKey(d);
};
export const monthDays = (date, today) => {
  const days = [],
    end = monthStart(date, 1);
  for (let d = monthStart(date); d < end && d <= today; d = move(d, 1))
    days.push(d);
  return days;
};
export const empty = () => ({ people: [], records: {}, cutoff: "09:30" });
export const states = ["Present", "Late", "Absent", "Unmarked"];
export function record(db, p, d) {
  if (d < p.start) return { status: "Not enrolled" };
  return db.records[d + "_" + p.uid] || { status: "Unmarked" };
}
export function summary(db, list, dates) {
  const totals = Object.fromEntries(states.map((s) => [s, 0]));
  for (const d of dates)
    for (const p of list) {
      const { status } = record(db, p, d);
      if (Object.hasOwn(totals, status)) totals[status]++;
    }
  return totals;
}
export function scanEntry(previous, time, cutoff) {
  if (previous.out) throw Error("Both times are already recorded today.");
  if (previous.in) {
    if (time <= previous.in)
      throw Error("Already checked in. Check-out must be later than check-in.");
    return { ...previous, out: time, outMethod: "Face" };
  }
  return {
    status: time > cutoff ? "Late" : "Present",
    in: time,
    out: "",
    note: previous.note || "",
    method: "Face",
    outMethod: "",
  };
}
const validTime = (s) =>
  typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export function checkEntry(r) {
  if (
    !states.slice(0, 3).includes(r.status) ||
    !["Face", "Manual"].includes(r.method) ||
    !["", "Manual", "Face"].includes(r.outMethod) ||
    typeof r.note !== "string" ||
    r.note.length > 300
  )
    throw Error("Invalid attendance entry.");
  if (r.status === "Absent" ? r.in !== "" || r.out !== "" : !validTime(r.in))
    throw Error("Please enter a check-in time.");
  if (r.out !== "" && (!validTime(r.out) || r.out <= r.in))
    throw Error("Check-out must be later than check-in.");
}
const validDate = (d) =>
  typeof d === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  dateKey(dateObj(d)) === d;
export function validate(db) {
  if (
    !Array.isArray(db?.people) ||
    !validTime(db.cutoff) ||
    !db.records ||
    Array.isArray(db.records) ||
    typeof db.records !== "object"
  )
    throw Error("Invalid workspace.");
  const ids = new Set(),
    people = new Map();
  for (const p of db.people) {
    if (
      !/^[a-f0-9-]{36}$/.test(p.uid) ||
      people.has(p.uid) ||
      !validDate(p.start) ||
      ![p.name, p.code, p.team, p.email, p.phone, p.role].every(
        (s) => typeof s === "string" && s.length <= 120,
      ) ||
      !p.name.trim() ||
      !p.code.trim()
    )
      throw Error("Check the name, ID and start date.");
    const code = p.code.toLowerCase().trim();
    if (ids.has(code)) throw Error("That ID is already in use.");
    ids.add(code);
    people.set(p.uid, p);
    if (
      !Array.isArray(p.faces) ||
      ![0, 2].includes(p.faces.length) ||
      !p.faces.every(
        (v) =>
          Array.isArray(v) &&
          v.length === 128 &&
          v.every((n) => Number.isFinite(n) && Math.abs(n) < 10),
      ) ||
      (p.faces.length && !validDate(p.consent))
    )
      throw Error("Invalid face template.");
  }
  for (const [key, r] of Object.entries(db.records)) {
    const d = key.slice(0, 10),
      p = people.get(key.slice(11));
    if (key[10] !== "_" || !validDate(d) || !p || d < p.start)
      throw Error("A record falls outside the enrollment period.");
    checkEntry(r);
  }
  return db;
}
export const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
export function rank(people, vector) {
  return people
    .filter((p) => p.faces.length)
    .map((p) => ({
      p,
      score:
        p.faces.reduce((v, x) => v + distance(vector, x), 0) / p.faces.length,
    }))
    .sort((a, b) => a.score - b.score);
}
export function identify(people, vector) {
  const [first, next] = rank(people, vector);
  if (
    !first ||
    !Number.isFinite(first.score) ||
    first.score > 0.46 ||
    first.p.faces.some((x) => distance(vector, x) > 0.53)
  )
    throw Error("No close match");
  if (next && next.score - first.score < 0.07)
    throw Error("Two matches are too close");
  return first.p;
}

// Reject single-frame coincidences and stale, mixed or ambiguous evidence.
export class MatchSequence {
  constructor() {
    this.reset();
  }
  reset() {
    this.frames = [];
    this.candidate = null;
    this.lastTime = -1;
  }
  get verify() {
    return this.frames.length === 1;
  }
  observe(people, vector, time) {
    if (!vector || !Number.isFinite(time) || time <= this.lastTime) {
      this.reset();
      return null;
    }
    if (time - this.lastTime > 5) this.reset();
    let p;
    try {
      p = identify(people, vector);
    } catch {
      this.reset();
      return null;
    }
    if (
      p.uid !== this.candidate ||
      this.frames.some((x) => distance(x, vector) > 0.4)
    )
      this.reset();
    this.candidate = p.uid;
    this.frames.push(vector);
    this.lastTime = time;
    if (this.frames.length < 3) return null;
    const mean = vector.map(
      (_, i) =>
        this.frames.reduce((sum, v) => sum + v[i], 0) / this.frames.length,
    );
    this.reset();
    try {
      return identify(people, mean).uid === p.uid ? p : null;
    } catch {
      return null;
    }
  }
}

// The default scanner never toggles an arrival into a departure. In particular,
// a person who walks past again cannot change the day's record.
export function attendanceChange(previous, time, cutoff, checkout = false) {
  if (previous.status === "Not enrolled" || previous.out) return null;
  if (checkout) {
    if (!previous.in || time <= previous.in) return null;
  } else if (previous.in) return null;
  return scanEntry(previous, time, cutoff);
}

export function csv(db, people, dates) {
  const lines = [
    [
      "Date",
      "Name",
      "Person ID",
      "Group",
      "Role",
      "Status",
      "Check-in",
      "Check-out",
      "In / status method",
      "Out method",
      "Note",
    ],
  ];
  for (const d of dates)
    for (const p of people) {
      const r = record(db, p, d);
      if (r.status === "Not enrolled") continue;
      lines.push([
        d,
        p.name,
        p.code,
        p.team,
        p.role,
        r.status,
        r.in,
        r.out,
        r.method,
        r.outMethod,
        r.note,
      ]);
    }
  const field = (x) => {
    let s = String(x ?? "");
    if (/^\s*[=+@-]|^[\r\n\t]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return (
    "\uFEFF" +
    lines.map((row) => row.map(field).join(",")).join("\r\n") +
    "\r\n"
  );
}
export function sample(today) {
  const db = empty();
  const names = [
    "Ananya Rao",
    "Noah Ellis",
    "Kabir Mehta",
    "Mia Chen",
    "Neha Kulkarni",
    "Dev Joshi",
    "Oliver Hayes",
    "Riya Shah",
    "James Patel",
    "Arjun Kapoor",
    "Leah Kim",
    "Isla Roy",
  ];
  const teams = ["Design", "Engineering", "Marketing", "Operations"];
  const start = monthStart(today, -2);
  db.people = names.map((name, i) => ({
    uid: "demo-" + i,
    name,
    code: "FC-" + (101 + i),
    team: teams[i % 4],
    role: ["Designer", "Developer", "Analyst", "Coordinator"][i % 4],
    email: "",
    phone: "",
    start,
    faces: [],
    avatar: i,
  }));
  for (let d = start; d <= today; d = move(d, 1)) {
    if (d !== today && [6, 0].includes(dateObj(d).getDay())) continue;
    db.people.forEach((p, i) => {
      const n =
        d === today
          ? [1, 2, 11, 3, 4, 5, 6, 7, 8, 9, 10, 12][i]
          : (dateObj(d).getDate() + i * 3) % 15;
      const absent = n === 12 || n === 14,
        late = n >= 10 && !absent;
      db.records[d + "_" + p.uid] = {
        in: absent ? "" : late ? "09:" + pad(31 + n) : "09:" + pad(2 + n * 3),
        out: d === today || absent ? "" : "17:" + pad(21 + n),
        status: absent ? "Absent" : late ? "Late" : "Present",
        method: absent || i === 3 ? "Manual" : "Face",
        outMethod: d === today || absent ? "" : "Face",
        note: "",
      };
    });
  }
  return db;
}
