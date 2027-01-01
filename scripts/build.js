import {
  cpSync,
  copyFileSync as copy,
  mkdirSync,
  rmSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
rmSync("dist", { recursive: true, force: true });
cpSync("site", "dist", { recursive: true });
const lib = "node_modules/@vladmandic/face-api";
const dir = "dist/assets/";
mkdirSync(dir + "models", { recursive: true });
for (const model of [
  "tiny_face_detector",
  "ssd_mobilenetv1",
  "face_landmark_68",
  "face_recognition",
]) {
  for (const ext of ["_model.bin", "_model-weights_manifest.json"])
    copy(lib + "/model/" + model + ext, dir + "models/" + model + ext);
}
copy(lib + "/dist/face-api.js", dir + "face-api.js");
copy(
  "node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2",
  dir + "dm.woff2",
);
for (const pkg of [
  "@vladmandic/face-api",
  "lucide-static",
  "@fontsource-variable/dm-sans",
])
  copy(
    "node_modules/" + pkg + "/LICENSE",
    dir + pkg.split("/").at(-1) + "-LICENSE.txt",
  );
const icons =
  "scan-face layout-dashboard users calendar-days settings chevron-down chevron-up chevron-right chevron-left download user-plus camera clock-3 search sliders-horizontal ellipsis check plus x shield-check lock-keyhole pencil trash-2 circle-help upload file-down log-out rotate-ccw arrow-right switch-camera info circle-check user-round calendar-check list calendar-range triangle-alert arrow-left fingerprint hard-drive key-round refresh-cw circle-dashed menu lock clock arrow-up-right".split(
    " ",
  );
const shapes = icons.map((id) => {
  const svg = readFileSync(
    "node_modules/lucide-static/icons/" + id + ".svg",
    "utf8",
  );
  return (
    '<symbol id="' +
    id +
    '" viewBox="0 0 24 24">' +
    svg.split(/<svg[^>]+>/)[1].split("</svg>")[0] +
    "</symbol>"
  );
});
writeFileSync(
  dir + "icons.svg",
  '<svg xmlns="http://www.w3.org/2000/svg">' + shapes.join("\n") + "</svg>",
);
writeFileSync("dist/.nojekyll", "");
