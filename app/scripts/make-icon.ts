/**
 * # App icon - Development script
 *
 * **What it does:** draws `app-icon.png` (1024 x 1024): a white sheet with form
 * lines and a green tick on dark blue. `npm run icons` then makes every
 * size each operating system needs, into `src-tauri/icons/`.
 *
 * @packageDocumentation
 */
import { writeFileSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";

const S = 1024;
const c = createCanvas(S, S);
const g = c.getContext("2d");
g.fillStyle = "#1F3A5F";
g.beginPath();
g.roundRect(64, 64, S - 128, S - 128, 180);
g.fill();
// a sheet of paper
g.fillStyle = "#FFFFFF";
g.fillRect(300, 210, 424, 560);
// form lines
g.fillStyle = "#B0B8C8";
for (let i = 0; i < 4; i++) g.fillRect(350, 300 + i * 90, 324, 34);
// a tick
g.strokeStyle = "#2E7D32";
g.lineWidth = 46;
g.lineCap = "round";
g.beginPath();
g.moveTo(560, 690);
g.lineTo(640, 770);
g.lineTo(800, 580);
g.stroke();
writeFileSync("app-icon.png", c.toBuffer("image/png"));
