import {
  dateKey,
  timeKey,
  dateObj,
  monthStart,
  monthDays,
  move,
  empty,
  sample,
  states,
  record,
  attendanceChange,
  summary,
  MatchSequence,
  rank,
  distance,
  csv,
} from "./core.js";
import { createKey, seal, openVault, commit, storageKey } from "./vault.js";
import { ready, descriptor, watchFrames, ScanHint } from "./vision.js";

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const icon = (name) =>
  name
    ? '<svg class="icon" aria-hidden="true"><use href="./assets/icons.svg#' +
      name +
      '"></use></svg>'
    : "";
const btn = (act, text, ic = "", cls = "", extra = "") =>
  `<button type="button" class="${cls}" data-act="${act}" ${extra}>${icon(ic)}${text}</button>`;
const small = (act, label, ic, extra = "") =>
  btn(
    act,
    "",
    ic,
    "mini",
    `title="${esc(label)}" aria-label="${esc(label)}" ${extra}`,
  );
const fmt = (day, opts) => dateObj(day).toLocaleDateString("en-US", opts);
const longDate = (d) =>
  fmt(d, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
const monthName = (d) => fmt(d, { month: "long", year: "numeric" });
const clock = (t) =>
  !t
    ? "—"
    : (+t.slice(0, 2) % 12 || 12) +
      t.slice(2) +
      (+t.slice(0, 2) < 12 ? " AM" : " PM");
const options = (list, sel) =>
  list
    .map((s) => `<option ${sel === s ? "selected" : ""}>${esc(s)}</option>`)
    .join("");
const dialog = $("dialog");
let raw = null,
  blocked = false;
try {
  raw = localStorage.getItem(storageKey);
} catch {
  blocked = true;
}
let today = dateKey(),
  day = today,
  month = monthStart(today),
  keys = null,
  db = raw ? null : sample(today),
  page = "Overview",
  q = "",
  filter = "All statuses",
  mode = "Month",
  timer,
  session = 0,
  busy = false,
  activity = Date.now();
const isSample = () => !keys && !raw;
function toast(s) {
  clearTimeout(timer);
  $("toast").textContent = s;
  $("toast").hidden = false;
  timer = setTimeout(() => ($("toast").hidden = true), 4000);
}
function error(e) {
  const text = e?.message || String(e);
  if (dialog.open && $("error")) $("error").textContent = text;
  else toast(text);
}
async function save(next, signal) {
  if (!keys || busy) throw Error("Workspace unavailable. Try again.");
  busy = true;
  try {
    const key = keys,
      prev = raw;
    const data = await seal(next, key);
    if (key !== keys) throw Error("Workspace locked.");
    await commit(data, prev, signal);
    if (key !== keys) return;
    raw = data;
    db = next;
    render();
  } finally {
    busy = false;
  }
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type })),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
let stream, scanController;
function stop() {
  scanController?.abort();
  scanController = null;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  if ($("preview")) $("preview").srcObject = null;
}
function close() {
  stop();
  session++;
  dialog.close();
  dialog.replaceChildren();
}
dialog.addEventListener("cancel", (e) => {
  e.preventDefault();
  close();
});
function modal(title, html, submit) {
  stop();
  const id = ++session;
  dialog.innerHTML = `<div class="line title"><h2 id="modal-title">${title}</h2>${small("close", "Close", "x")}</div><form id="form">${html}<div role="alert" id="error"></div></form>`;
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    if (!submit || e.target.dataset.saving) return;
    e.target.dataset.saving = "1";
    try {
      await submit(new FormData(e.target));
    } catch (err) {
      if (id === session) error(err);
    } finally {
      delete e.target.dataset.saving;
    }
  };
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  return id;
}
const submit = (text) =>
  `<button class="primary wide" type="submit">${text}</button>`;
function field(label, name, val = "", opts = "") {
  return `<label>${label}<input name="${name}" value="${esc(val)}" maxlength="120" ${opts}></label>`;
}
function resetFilters() {
  q = "";
  filter = "All statuses";
}
function go(where) {
  page = where;
  resetFilters();
  render();
  window.scrollTo(0, 0);
}
function person(p) {
  const initials = p.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => Array.from(s)[0])
    .join("")
    .toUpperCase();
  const photo = isSample() && p.avatar < 4;
  return `<div class="person"><span class="avatar ${photo ? "photo a" + p.avatar : "tone" + (p.name.charCodeAt(0) % 4)}">${photo ? "" : esc(initials)}</span><div><strong>${esc(p.name)}</strong><small>${esc(p.code)}</small></div></div>`;
}
const pill = (status) =>
  `<span class="pill s${states.indexOf(status)}"><i></i>${status}</span>`;
function header() {
  const names = ["Overview", "People", "Attendance"];
  $("bar").innerHTML =
    `<a class="brand" href="./" data-act="home"><img src="./assets/mark.svg" width="36" alt="">FrameCheck</a>
 <nav aria-label="Pages">${names.map((n, i) => btn("nav", n, ["layout-dashboard", "users", "calendar-days"][i], page === n ? "selected" : "", `data-page="${n}" ${page === n ? 'aria-current="page"' : ""}`)).join("")}</nav>
 <div class="tools">${small("settings", "Workspace settings", "settings")}<span class="divider"></span>${btn("workspace", (isSample() ? "Sample data" : "My workspace") + icon("chevron-down"), isSample() ? "circle-dashed" : "shield-check", "account")}</div>`;
  $("footer").innerHTML =
    `<span>${icon("hard-drive")}${isSample() ? "Exploring sample data · No real attendance saved" : "Stored in this browser · No cloud sync"}</span>${btn("workspace", isSample() ? "Start my workspace" : "Manage workspace", "", "link")}`;
}
function overview() {
  const t = summary(db, db.people, [today]),
    total = db.people.length;
  const pct = total ? Math.round((100 * (t.Present + t.Late)) / total) : 0;
  let offset = 0;
  const arcs = states
    .map((s, i) => {
      if (!t[s]) return "";
      const part = (100 * t[s]) / total,
        space = part === 100 ? 0 : Math.min(1.15, part * 0.18);
      const arc = `var(--c${i}) ${offset}% ${offset + part - space}%, #fff ${offset + part - space}% ${offset + part}%`;
      offset += part;
      return arc;
    })
    .filter(Boolean)
    .join(",");
  return `<div class="overview">
 <section class="hero"><div class="eyebrow"><i></i>Camera off</div><h2>Face check-in</h2><p>Recognize enrolled faces and <br>check them in automatically.</p>
 <div class="scanner-actions">${btn("scan", "Start camera", "camera", "white")}${!isSample() && db.people.some((a) => a.faces.length && record(db, a, today).in && !record(db, a, today).out) ? btn("depart", "Check out", "", "depart") : ""}</div></section>
 <section class="card stats"><div class="line"><h2>Daily summary</h2><span class="count">${icon("users")}${total} ${total === 1 ? "person" : "people"}</span></div>
 <div class="statbody"><div class="ring" style="background:${arcs ? "conic-gradient(" + arcs + ")" : "#eef1f7"}"><div><b>${pct}%</b><small>Checked in</small></div></div>
 <div class="legend">${states.map((s, i) => `<div><i style="background:var(--c${i})"></i>${s}<b>${t[s]}</b></div>`).join("")}</div></div></section></div>`;
}
function dateControl() {
  const m = mode === "Month",
    value = m ? month : day;
  return `<div class="dates">${small("prev", "Previous " + mode, "chevron-left")}<label class="picker">${icon("calendar-days")}${m ? monthName(month) : fmt(day, { month: "short", day: "numeric", year: "numeric" })}<input type="${m ? "month" : "date"}" id="date" aria-label="Select ${mode}" min="${m ? "1900-01" : "1900-01-01"}" max="${m ? today.slice(0, 7) : today}" value="${m ? month.slice(0, 7) : day}"></label>${small("next", "Next " + mode, "chevron-right", value >= (m ? monthStart(today) : today) ? "disabled" : "")}</div>`;
}
function render() {
  if (!db) return locked();
  header();
  const home = page === "Overview",
    people = page === "People",
    monthly = !home && !people && mode === "Month";
  const title = home ? "Today’s attendance" : page;
  $("app").innerHTML =
    `<div class="line pageTitle"><div><h1>${title}</h1><p>${home ? icon("calendar-days") + longDate(today) : people ? "Manage profiles and face enrollment." : "Review daily records or a full month at a time."}</p></div>
 <div class="actions">${people ? "" : btn("export", "Export CSV", "download")}${btn("add", "Add person", "plus", "primary")}</div></div>
 ${home ? overview() : ""}
 ${!home && !people ? `<div class="line controls"><div class="switch">${["Month", "Day"].map((v) => btn("mode", v, v === "Month" ? "calendar-range" : "list", v === mode ? "active" : "", 'data-mode="' + v + '"')).join("")}</div>${dateControl()}</div>` : ""}
 <section class="card tablecard"><div class="tabletop line"><h2>${home ? "Attendance log" : people ? "Directory" : monthly ? "Monthly register" : "Daily register"} <span class="num" id="num"></span></h2>
 <div class="filters"><label class="search">${icon("search")}<input id="q" type="search" placeholder="Search people..." aria-label="Search people" value="${esc(q)}"></label>
 ${people || monthly ? "" : `<label class="filter">${icon("sliders-horizontal")}<select id="status" aria-label="Filter by status">${options(["All statuses", ...states], filter)}</select>${icon("chevron-down")}</label>`}</div></div>
 ${monthly ? '<div class="help">Select a day cell to view times or correct a record. P = Present · L = Late · A = Absent · – = Unmarked</div>' : ""}
 <div id="rows"></div></section>`;
  $("q").oninput = (e) => {
    q = e.target.value;
    rows();
  };
  if ($("status"))
    $("status").onchange = (e) => {
      filter = e.target.value;
      rows();
    };
  if ($("date"))
    $("date").onchange = (e) => {
      const d = e.target.value;
      if (!d || !e.target.validity.valid) return;
      if (monthly) month = d + "-01";
      else day = d;
      render();
    };
  rows();
}
function dates() {
  return page === "Overview"
    ? [today]
    : mode === "Month"
      ? monthDays(month, today)
      : [day];
}
function peopleFor(days) {
  return db.people.filter(
    (p) =>
      [p.name, p.code, p.team, p.role]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()) &&
      (page === "People" ||
        (p.start <= days.at(-1) &&
          (filter === "All statuses" ||
            record(db, p, days[0]).status === filter))),
  );
}
function rows() {
  const days = dates(),
    people = peopleFor(days),
    directory = page === "People",
    monthly = page === "Attendance" && mode === "Month";
  $("num").textContent = people.length;
  if (!people.length) {
    $("rows").innerHTML =
      `<div class="empty">${icon("users")}<h3>${db.people.length ? "No matching records" : "Add your first person"}</h3><p>${db.people.length ? "Try another date or clear your filters." : "Create a profile and choose whether to enroll a face."}</p>${db.people.length ? btn("clear", "Clear filters", "rotate-ccw") : btn("add", "Add person", "plus", "primary")}</div>`;
    return;
  }
  const cols = directory
    ? ["Person", "Group", "Role", "Face scan", "Joined", ""]
    : monthly
      ? ["Person", "P", "L", "A", ...days.map((d) => Number(d.slice(-2)))]
      : ["Person", "Group", "Check-in", "Check-out", "Status", "Method", ""];
  $("rows").innerHTML =
    `<div class="scroll" tabindex="0" aria-label="Scrollable register"><table class="${monthly ? "grid" : directory ? "directory" : "log"}"><thead><tr>${cols.map((c) => "<th>" + c + "</th>").join("")}</tr></thead><tbody>${people
      .map((p) => {
        const attr = 'data-id="' + p.uid + '"',
          start =
            "<tr><td>" +
            btn("details", person(p), "", "personBtn", attr) +
            "</td>";
        if (monthly) {
          const totals = summary(db, [p], days);
          return (
            start +
            states
              .slice(0, 3)
              .map((s) => "<td><b>" + totals[s] + "</b></td>")
              .join("") +
            days
              .map((d) => {
                const r = record(db, p, d);
                return (
                  "<td>" +
                  (d < p.start
                    ? ""
                    : btn(
                        "entry",
                        r.status === "Unmarked" ? "–" : r.status[0],
                        "",
                        "cell s" + states.indexOf(r.status),
                        attr +
                          ' data-day="' +
                          d +
                          '" aria-label="' +
                          esc(p.name) +
                          " " +
                          d +
                          " " +
                          r.status +
                          '" title="' +
                          d +
                          " · " +
                          r.status +
                          " · " +
                          clock(r.in) +
                          " – " +
                          clock(r.out) +
                          '"',
                      )) +
                  "</td>"
                );
              })
              .join("") +
            "</tr>"
          );
        }
        const more = directory ? "details" : "entry";
        const action =
          "<td>" +
          small(
            more,
            (directory ? "Edit " : "Attendance for ") + p.name,
            directory ? "pencil" : "ellipsis",
            attr + ' data-day="' + days[0] + '"',
          ) +
          "</td></tr>";
        const group = "<td>" + esc(p.team || "—") + "</td>";
        if (directory)
          return (
            start +
            group +
            "<td>" +
            esc(p.role || "—") +
            "</td><td>" +
            (p.faces.length
              ? "Enrolled"
              : isSample()
                ? "Sample"
                : "Manual only") +
            "</td><td>" +
            p.start +
            "</td>" +
            action
          );
        const r = record(db, p, days[0]);
        return (
          start +
          group +
          "<td>" +
          clock(r.in) +
          "</td><td>" +
          clock(r.out) +
          "</td><td>" +
          pill(r.status) +
          '</td><td><span class="method">' +
          icon(r.method === "Face" ? "scan-face" : r.method ? "pencil" : "") +
          (r.method || "—") +
          "</span></td>" +
          action
        );
      })
      .join("")}</tbody></table></div>`;
}

function locked() {
  close();
  $("toast").hidden = true;
  $("toast").textContent = "";
  keys = null;
  db = null;
  raw = localStorage.getItem(storageKey);
  if (!raw) {
    db = sample(today);
    go("Overview");
    return;
  }
  $("bar").innerHTML =
    '<div class="brand"><img src="./assets/mark.svg" width="36" alt="">FrameCheck</div>';
  $("footer").innerHTML = "";
  $("app").innerHTML =
    '<section class="card locked"><img src="./assets/mark.svg" width="52" alt=""><h1>Workspace locked</h1><p>Enter your password to see this browser’s records.</p><form id="unlock">' +
    field(
      "Password",
      "password",
      "",
      'type="password" required autocomplete="current-password"',
    ) +
    submit("Unlock workspace") +
    '<div role="alert" id="error"></div></form>' +
    btn("backup", "Download encrypted backup", "download", "link") +
    "</section>";
  $("unlock").onsubmit = async (e) => {
    e.preventDefault();
    const value = raw;
    try {
      const result = await openVault(
        value,
        new FormData(e.target).get("password"),
      );
      if (raw !== value) return;
      db = result.db;
      keys = result.keys;
      activity = Date.now();
      go("Overview");
    } catch (err) {
      $("error").textContent = err.message;
    }
  };
}
function create(after) {
  if (blocked || !crypto.subtle)
    return modal(
      "Storage unavailable",
      "<p>Open FrameCheck over HTTPS in a browser with local storage enabled.</p>",
    );
  modal(
    "Create your workspace",
    `<p>Start with an empty roster. The sample data stays separate. Profiles, face templates and records are encrypted in this browser.</p>
 ${field("Password · 10 or more characters", "password", "", 'type="password" required minlength="10" autocomplete="new-password"')}
 ${field("Repeat password", "repeat", "", 'type="password" required autocomplete="new-password"')}
 <p class="notice">Keep your password safe. There’s no password recovery. Export an encrypted backup before changing devices or clearing browser data.</p>
 ${submit("Create workspace")}${btn("restore", "Restore from backup", "upload", "link wide")}`,
    async (f) => {
      if (f.get("password") !== f.get("repeat"))
        throw Error("Passwords do not match.");
      const id = session,
        newKeys = await createKey(f.get("password")),
        fresh = empty(),
        data = await seal(fresh, newKeys);
      if (id !== session) return;
      await commit(data, null);
      db = fresh;
      raw = data;
      keys = newKeys;
      close();
      go("Overview");
      if (after) after();
    },
  );
}
function workspace() {
  if (isSample())
    return modal(
      "Sample workspace",
      `<p>You’re viewing fictional profiles and example records. Your own workspace starts empty. Face matching runs on this device and needs camera access.</p>${btn("create", "Start my workspace", "plus", "primary wide")}${btn("restore", "Restore from backup", "upload", "wide")}`,
    );
  modal(
    "My workspace",
    `<p>Records are encrypted in this browser. The workspace locks after 10 minutes of inactivity. Other devices will not sync automatically.</p>
 ${field("Mark arrivals after this time as late", "cutoff", db.cutoff, 'type="time" required')}<small>Applies to future scans. Device local time.</small>${submit("Save settings")}
 <hr>${btn("backup", "Download encrypted backup", "download", "wide")}${btn("restore", "Restore a backup", "upload", "wide")}${btn("lock", "Lock workspace", "lock-keyhole", "wide")}`,
    async (f) => {
      await save({ ...db, cutoff: f.get("cutoff") });
      close();
      toast("Settings saved");
    },
  );
}
function restore() {
  modal(
    "Restore workspace",
    `<p>Choose a FrameCheck backup and enter its original password. The file is decrypted on this device.</p>
 <label>Encrypted backup<input type="file" name="file" accept=".framecheck,application/json" required></label>
 ${field("Backup password", "password", "", 'type="password" required autocomplete="off"')}
 ${raw ? '<p class="notice">Restore replaces all current profiles and attendance. Save a backup first.</p>' + btn("backup", "Back up current workspace", "download", "wide") + '<label class="check"><input type="checkbox" required>I agree to replace this workspace.</label>' : ""}
 ${submit("Restore workspace")}`,
    async (f) => {
      const file = f.get("file"),
        id = session,
        previous = raw;
      if (file.size > 6000000) throw Error("File is too large.");
      const data = await file.text(),
        result = await openVault(data, f.get("password"));
      if (id !== session) return;
      await commit(data, previous);
      keys = result.keys;
      db = result.db;
      raw = data;
      close();
      go("Overview");
      toast("Workspace restored");
    },
  );
}
function profile(p) {
  if (isSample()) return create(() => profile());
  const old = !!p;
  p ??= {
    name: "",
    code: "",
    team: "",
    role: "",
    phone: "",
    email: "",
    start: today,
    uid: crypto.randomUUID(),
    faces: [],
  };
  modal(
    old ? "Edit person" : "Add person",
    `
 ${field("Full name", "name", p.name, 'required autocomplete="off"')}
 <div class="pair">${field("Person ID", "code", p.code, 'required placeholder="FC-101"')}${field("Group", "team", p.team, 'placeholder="Class or team"')}</div>
 <div class="pair">${field("Role", "role", p.role)}${field("Start date", "start", p.start, 'type="date" min="1900-01-01" max="' + today + '" required')}</div>
 ${field("Email", "email", p.email, 'type="email"')}${field("Phone", "phone", p.phone, 'type="tel"')}
 <div class="notice">${p.faces.length ? "Face enrolled on " + p.consent + ". Remove the template at any time." : "Face enrollment is optional. Save the profile first, then enroll with permission or use manual attendance."}</div>
 ${submit(old ? "Save changes" : "Save person")}
 ${old ? btn("enroll", p.faces.length ? "Re-enroll face" : "Enroll face", "scan-face", "wide", 'data-id="' + p.uid + '"') + (p.faces.length ? btn("forget", "Remove face template", "trash-2", "danger wide", 'data-id="' + p.uid + '"') : "") + btn("entry", "Today’s record", "calendar-check", "wide", 'data-id="' + p.uid + '" data-day="' + today + '"') + btn("delete", "Delete person", "trash-2", "link danger wide", 'data-id="' + p.uid + '"') : ""}`,
    async (f) => {
      const data = { ...p };
      for (const [k, v] of f) data[k] = v.trim();
      const next = {
        ...db,
        people: old
          ? db.people.map((a) => (a.uid === p.uid ? data : a))
          : [...db.people, data],
      };
      resetFilters();
      await save(next);
      close();
      if (old) return toast("Profile updated");
      go("People");
      modal(
        "Person added",
        person(data) +
          "<p>Enroll now for face check-in or keep this profile for manual attendance.</p>" +
          btn(
            "enroll",
            "Enroll face",
            "scan-face",
            "primary wide",
            'data-id="' + p.uid + '"',
          ) +
          btn("close", "Skip for now", "", "wide"),
      );
    },
  );
}
function remove(p, whole) {
  const label = whole ? "Delete person" : "Remove face template";
  modal(
    label,
    person(p) +
      "<p>" +
      (whole
        ? "This permanently removes the profile, face template and every attendance record for this person."
        : "Past records and profile details will remain available. Future attendance can be marked manually.") +
      " Existing backup files are unchanged.</p>" +
      submit(label),
    async () => {
      const next = structuredClone(db);
      if (whole) {
        next.people = next.people.filter((a) => a.uid !== p.uid);
        for (const k of Object.keys(next.records))
          if (k.endsWith("_" + p.uid)) delete next.records[k];
      } else {
        const who = next.people.find((a) => a.uid === p.uid);
        who.faces = [];
        delete who.consent;
      }
      await save(next);
      close();
      toast(whole ? "Person removed" : "Face template removed");
    },
  );
}
function entry(p, d) {
  const r = record(db, p, d);
  if (isSample())
    return modal(
      "Sample record",
      person(p) +
        `<p>${longDate(d)}</p>${pill(r.status)}<p>Check-in · ${clock(r.in)}<br>Check-out · ${clock(r.out)}<br>Method · ${r.method || "—"}</p>` +
        btn("create", "Start my workspace", "plus", "primary wide"),
    );
  if (d > dateKey() || d < p.start)
    throw Error("Select a date in the enrollment period.");
  const k = d + "_" + p.uid;
  modal(
    "Attendance details",
    `${person(p)}<p>${longDate(d)} · ${r.method || "No record"}${r.outMethod ? " in / " + r.outMethod + " out" : ""}</p>
 <label>Status<select name="status" aria-label="Status" id="choice">${options(states, r.status)}</select></label>
 <div class="pair" id="times">${field("Check-in", "in", r.in || timeKey(), 'type="time"')}${field("Check-out", "out", r.out, 'type="time"')}</div>
 <label id="note">Note<textarea maxlength="300" name="note" rows="2">${esc(r.note)}</textarea></label>
 <small id="hint"></small>${submit("Save attendance")}`,
    async (f) => {
      const next = structuredClone(db),
        status = f.get("status"),
        present = status === "Present" || status === "Late";
      if (status === "Unmarked") delete next.records[k];
      else {
        const start = present ? f.get("in") : "",
          end = present ? f.get("out") : "";
        next.records[k] = {
          status,
          in: start,
          out: end,
          note: f.get("note").trim(),
          method: r.status === status && r.in === start ? r.method : "Manual",
          outMethod: end ? (end === r.out ? r.outMethod : "Manual") : "",
        };
      }
      await save(next);
      close();
      toast("Attendance updated");
    },
  );
  $("choice").onchange = () => {
    const v = $("choice").value;
    $("times").hidden = ["Unmarked", "Absent"].includes(v);
    $("note").hidden = v === "Unmarked";
    $("hint").textContent =
      v === "Unmarked"
        ? "Saving Unmarked clears this day’s record."
        : "Time changes are recorded as manual edits.";
  };
  $("choice").onchange();
}
function consent(p) {
  modal(
    "Enroll face",
    person(p) +
      `<p>With permission, capture two live samples in good light. Only the numerical face templates and enrollment date are stored. The camera will automatically record attendance when it recognizes this person.</p>
 <p>Templates stay in this browser and any encrypted backups you create. Remove them from the profile at any time. Manual attendance is always available.</p>
 <label class="check"><input type="checkbox" required>I have this person’s permission to enroll their face for automatic attendance.</label>${submit("Open camera")}`,
    () => camera(p),
  );
}
async function camera(p, checkout = false) {
  const enrolled = !isSample() && db.people.some((a) => a.faces.length);
  const previewOnly = !p && !enrolled;
  const id = modal(
    p ? "Enroll face" : checkout ? "Face check-out" : "Face check-in",
    `${p ? person(p) : ""}
 <div class="viewer"><video id="preview" muted autoplay playsinline></video><div></div></div>
 <div id="readout" data-state="loading" role="status" aria-live="polite"><span id="guide">Starting camera…</span></div>
 <div class="actions">
 ${
   p
     ? btn(
         "capture",
         "Capture sample 1",
         "scan-face",
         "primary grow",
         'id="capture" disabled',
       )
     : previewOnly
       ? btn(
           isSample() || !db.people.length ? "add" : "directory",
           isSample() || !db.people.length ? "Add person" : "View people",
           "users",
           "primary grow",
         )
       : btn("close", "Stop camera", "camera", "grow")
 }
 ${btn("flip", "", "switch-camera", "", 'id="flip" aria-label="Switch camera" disabled')}</div>
 ${previewOnly ? "<small>Camera preview only. Enroll a face in People to turn on automatic check-in.</small>" : ""}`,
  );
  const video = $("preview"),
    flip = $("flip"),
    capture = $("capture"),
    guide = $("guide"),
    readout = $("readout");
  let front = true,
    first = null;
  const prompt = () =>
    first ? "Try a slightly different angle." : "Center one face in the frame";
  function show(message, state = "waiting") {
    if (readout.dataset.state !== state) readout.dataset.state = state;
    if (guide.textContent !== message) guide.textContent = message;
  }
  function failed(e) {
    if (id !== session) return;
    stop();
    if (capture) capture.disabled = true;
    show("Camera stopped", "stopped");
    error(
      e.name === "NotAllowedError"
        ? "Camera access was denied. Allow camera access in the browser, then retry."
        : e.name === "NotFoundError"
          ? "No camera found. Connect a camera or use manual attendance."
          : e,
    );
    flip.disabled = false;
    flip.setAttribute("aria-label", "Retry camera");
    flip.innerHTML = icon("refresh-cw");
  }
  function autoScan(signal) {
    const matches = new MatchSequence();
    let lastId = null,
      scanDay = dateKey();
    watchFrames(video, signal, async (time) => {
      try {
        const vector = await descriptor(video, matches.verify);
        if (signal.aborted) return;
        tick();
        if (signal.aborted) return;
        const now = new Date(),
          d = dateKey(now),
          t = timeKey(now);
        if (scanDay !== d) {
          matches.reset();
          lastId = null;
          scanDay = d;
        }
        const match = matches.observe(db.people, vector, time);
        if (!match) {
          if (!matches.candidate) {
            lastId = null;
            show("No close match");
          } else if (matches.candidate !== lastId)
            show("Matching…", "matching");
          return 130;
        }
        const previous = record(db, match, d);
        const change = attendanceChange(previous, t, db.cutoff, checkout);
        if (change) {
          const next = structuredClone(db);
          next.records[d + "_" + match.uid] = change;
          await save(next, signal);
          if (signal.aborted) return;
          activity = Date.now();
        } else if (checkout) {
          show(
            previous.out
              ? "Already checked out"
              : previous.in
                ? "Check-out must be later than check-in"
                : "No check-in today",
          );
          return 1500;
        } else if (!previous.in) {
          show("Outside enrollment period");
          return 1500;
        }
        lastId = match.uid;
        show(match.name, "matched");
        // Departure is an explicit, one-person action. Default arrival mode stays open.
        if (checkout) {
          stop();
          flip.hidden = true;
          readout
            .closest("form")
            .querySelector('[data-act="close"]').textContent = "Done";
        }
        return 1600;
      } catch (err) {
        if (signal.aborted) return;
        if (!(err instanceof ScanHint)) {
          failed(err);
          return;
        }
        matches.reset();
        lastId = null;
        show(err.message);
        return 330;
      }
    });
  }
  async function start() {
    stop();
    const controller = new AbortController();
    scanController = controller;
    const { signal } = controller;
    flip.disabled = true;
    if (capture) capture.disabled = true;
    show("Starting camera…", "loading");
    video.style.transform = front ? "scaleX(-1)" : "none";
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw Error("Camera access requires HTTPS and a compatible browser.");
      const media = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: front ? "user" : "environment" },
          width: { ideal: 720 },
          height: { ideal: 540 },
        },
        audio: false,
      });
      if (signal.aborted) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = media;
      const track = media.getVideoTracks()[0];
      track.addEventListener(
        "ended",
        () => failed(Error("Camera disconnected. Try again.")),
        { signal },
      );
      video.srcObject = media;
      await video.play();
      if (signal.aborted) return;
      if (!previewOnly) {
        show("Loading face models…", "loading");
        await ready();
        if (signal.aborted) return;
      }
      flip.disabled = false;
      show(previewOnly ? "No faces enrolled" : prompt());
      if (capture) capture.disabled = false;
      else if (!previewOnly) autoScan(signal);
    } catch (err) {
      if (!signal.aborted) failed(err);
    }
  }
  flip.onclick = () => {
    if (stream) front = !front;
    $("error").textContent = "";
    flip.innerHTML = icon("switch-camera");
    flip.setAttribute("aria-label", "Switch camera");
    start();
  };
  if (capture)
    capture.onclick = async () => {
      const signal = scanController.signal;
      capture.disabled = flip.disabled = true;
      $("error").textContent = "";
      show("Checking face…", "matching");
      try {
        const vector = await descriptor(video, !!first);
        if (signal.aborted) return;
        const [near] = rank(
          db.people.filter((a) => a.uid !== p.uid),
          vector,
        );
        if (near?.score <= 0.49)
          throw Error(
            "A similar face is already enrolled. Check existing profiles.",
          );
        if (!first) {
          first = vector;
          capture.innerHTML = icon("scan-face") + "Capture sample 2";
          return;
        }
        if (distance(first, vector) > 0.44)
          throw Error("Samples differ too much. Face the camera and retry.");
        const next = structuredClone(db),
          who = next.people.find((a) => a.uid === p.uid);
        who.faces = [first, vector];
        who.consent = dateKey();
        await save(next, signal);
        if (!signal.aborted) {
          close();
          toast("Face enrolled for " + p.name);
        }
      } catch (e) {
        if (!signal.aborted) error(e);
      } finally {
        if (!signal.aborted) {
          show(prompt());
          capture.disabled = flip.disabled = false;
        }
      }
    };
  await start();
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  e.preventDefault();
  const { act, id } = b.dataset,
    p = db?.people.find((a) => a.uid === id);
  try {
    switch (act) {
      case "close":
        close();
        break;
      case "settings":
      case "workspace":
        workspace();
        break;
      case "home":
        go("Overview");
        break;
      case "nav":
        go(b.dataset.page);
        break;
      case "directory":
        close();
        go("People");
        break;
      case "add":
        profile();
        break;
      case "details":
        if (isSample())
          return modal(
            "Sample profile",
            person(p) +
              "<p>" +
              esc(p.team) +
              " · " +
              esc(p.role) +
              "</p><p>Sample profiles are read-only. Start a workspace to add your own people.</p>" +
              btn("create", "Start my workspace", "plus", "primary wide"),
          );
        profile(p);
        break;
      case "enroll":
        consent(p);
        break;
      case "delete":
      case "forget":
        remove(p, act === "delete");
        break;
      case "entry":
        entry(p, b.dataset.day);
        break;
      case "depart":
        camera(null, true);
        break;
      case "scan":
        camera();
        break;
      case "create":
        create();
        break;
      case "restore":
        restore();
        break;
      case "backup":
        download(
          "FrameCheck-" + dateKey() + ".framecheck",
          raw,
          "application/json",
        );
        break;
      case "lock":
        locked();
        break;
      case "mode":
        mode = b.dataset.mode;
        resetFilters();
        render();
        break;
      case "prev":
      case "next": {
        const n = act === "prev" ? -1 : 1;
        if (mode === "Month") month = monthStart(month, n);
        else day = move(day, n);
        render();
        break;
      }
      case "clear":
        resetFilters();
        render();
        break;
      case "export": {
        const days = dates(),
          list = peopleFor(days);
        if (!list.length) return toast("No matching records to export.");
        download(
          "FrameCheck-" +
            (isSample() ? "sample-" : "") +
            days[0] +
            "-to-" +
            days.at(-1) +
            ".csv",
          csv(db, list, days),
          "text/csv;charset=utf-8",
        );
        break;
      }
    }
  } catch (e) {
    error(e);
  }
});
function tick() {
  if (keys && Date.now() - activity >= 600000) {
    locked();
    return;
  }
  const now = dateKey();
  if (now !== today) {
    if (day === today) day = now;
    if (month === monthStart(today)) month = monthStart(now);
    today = now;
    if (isSample()) db = sample(today);
    if (db) render();
  }
}
for (const ev of ["pointerdown", "keydown"])
  document.addEventListener(
    ev,
    () => {
      tick();
      activity = Date.now();
    },
    { capture: true },
  );
setInterval(tick, 15000);
window.addEventListener("storage", (e) => {
  if (e.key === storageKey || e.key === null) locked();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && $("preview")) close();
  tick();
});
window.addEventListener("pagehide", () => {
  if (keys) locked();
  else close();
});
render();
