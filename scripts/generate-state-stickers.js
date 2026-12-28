#!/usr/bin/env node
/* Vintage national-park-poster state stickers for My Visited Map. */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const OUT = path.join(__dirname, "..", "assets", "state-stickers");

const C = {
  ink: "#2a2118",
  cream: "#f4e6c4",
  paper: "#efe0bc",
  sun: "#f0c14a",
  gold: "#d9a441",
  rust: "#c4532a",
  clay: "#a33b28",
  teal: "#2c6d68",
  navy: "#1c3a4a",
  pine: "#2a4a36",
  pine2: "#3d6848",
  sand: "#d7b07a",
  rock: "#8a4a30",
  snow: "#f7f1e6",
  water: "#3a7480",
  water2: "#245860",
  dusk: "#c46a48",
  rose: "#d9896a",
  skyHi: "#f7ebc8",
  skyMid: "#e8b57a",
  skyLo: "#c96a48",
};

function svg(code, title, body, sky) {
  const s = sky || [C.skyHi, C.skyMid, C.skyLo];
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" role="img" aria-label="${title}">
  <title>${title}</title>
  <defs>
    <linearGradient id="sky-${code}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${s[0]}"/>
      <stop offset="0.48" stop-color="${s[1]}"/>
      <stop offset="1" stop-color="${s[2]}"/>
    </linearGradient>
    <linearGradient id="sea-${code}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${C.water}"/>
      <stop offset="1" stop-color="${C.water2}"/>
    </linearGradient>
  </defs>
  <rect width="400" height="400" fill="url(#sky-${code})"/>
  ${body}
  <rect x="10" y="10" width="380" height="380" fill="none" stroke="${C.ink}" stroke-width="8"/>
  <rect x="20" y="20" width="360" height="360" fill="none" stroke="${C.cream}" stroke-width="3"/>
</svg>
`;
}

function sun(cx, cy, r) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.sun}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.62}" fill="${C.gold}"/>`;
}

function pine(x, y, s, fill) {
  const f = fill || C.pine;
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <polygon points="0,-46 16,-18 -16,-18" fill="${f}"/>
    <polygon points="0,-30 20,-2 -20,-2" fill="${f}"/>
    <polygon points="0,-14 24,16 -24,16" fill="${f}"/>
    <rect x="-4" y="16" width="8" height="14" fill="${C.ink}"/>
  </g>`;
}

function hills(y, fill) {
  return `<path d="M0 ${y} C 70 ${y - 40}, 130 ${y + 10}, 200 ${y - 18} C 270 ${y - 46}, 330 ${y + 8}, 400 ${y - 8} L400 400 L0 400 Z" fill="${fill}"/>`;
}

function water(y) {
  return `<rect x="0" y="${y}" width="400" height="${400 - y}" fill="url(#sea-XX)"/>`.replace("sea-XX", "sea-PLACEHOLDER");
}

function waves(y, fill) {
  return `<path d="M0 ${y} Q 40 ${y - 12} 80 ${y} T 160 ${y} T 240 ${y} T 320 ${y} T 400 ${y} L400 400 L0 400 Z" fill="${fill || C.water}"/>`;
}

function lighthouse(x, y, s) {
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <polygon points="0,-78 18,-58 -18,-58" fill="${C.clay}"/>
    <rect x="-12" y="-58" width="24" height="78" fill="${C.cream}"/>
    <rect x="-12" y="-40" width="24" height="10" fill="${C.clay}"/>
    <rect x="-12" y="-18" width="24" height="10" fill="${C.clay}"/>
    <rect x="-16" y="18" width="32" height="10" fill="${C.ink}"/>
    <rect x="-6" y="-52" width="12" height="12" fill="${C.sun}"/>
  </g>`;
}

function mountain(pts, fill) {
  return `<polygon points="${pts}" fill="${fill}"/>`;
}

const SCENES = {
  AL: {
    title: "Alabama — Saturn V and live oaks",
    body: () => `${sun(300, 78, 36)}
      ${hills(250, C.pine2)}
      ${hills(290, C.pine)}
      <rect x="168" y="92" width="28" height="168" rx="6" fill="${C.cream}"/>
      <rect x="168" y="118" width="28" height="12" fill="${C.clay}"/>
      <rect x="168" y="168" width="28" height="12" fill="${C.clay}"/>
      <polygon points="182,62 196,96 168,96" fill="${C.navy}"/>
      <rect x="176" y="248" width="12" height="28" fill="${C.ink}"/>
      <polygon points="150,276 214,276 198,300 166,300" fill="${C.rust}"/>
      ${pine(70, 300, 1.3)} ${pine(320, 292, 1.5)} ${pine(40, 330, 1.1, C.pine2)}`,
  },
  AK: {
    title: "Alaska — Denali, glaciers, and northern lights",
    sky: ["#1c3a4a", "#2c5a68", "#c46a48"],
    body: () => `<path d="M20 70 C 80 30, 140 90, 200 50 C 260 16, 320 80, 380 40" fill="none" stroke="#7dcea0" stroke-width="10" opacity=".85"/>
      <path d="M10 100 C 90 60, 150 120, 230 78 C 300 46, 340 110, 400 70" fill="none" stroke="#d9a441" stroke-width="7" opacity=".7"/>
      ${mountain("40,250 130,92 210,250", C.navy)}
      ${mountain("130,92 168,150 108,150", C.snow)}
      ${mountain("170,250 250,120 340,250", "#2a4a5a")}
      ${mountain("250,120 278,168 226,168", C.snow)}
      <path d="M0 250 L400 250 L400 400 L0 400 Z" fill="#d9e6ea"/>
      <path d="M0 280 Q 80 260 160 286 T 320 276 T 400 290 L400 400 L0 400 Z" fill="#b7cdd4"/>
      ${pine(50, 330, 1.2, C.navy)} ${pine(340, 324, 1.3, C.navy)}`,
  },
  AZ: {
    title: "Arizona — Grand Canyon and saguaro sunset",
    body: () => `${sun(200, 86, 48)}
      <path d="M0 170 L70 150 L110 188 L160 132 L210 176 L260 120 L320 170 L400 140 L400 400 L0 400 Z" fill="${C.rust}"/>
      <path d="M0 220 L80 200 L140 240 L200 188 L270 236 L340 198 L400 230 L400 400 L0 400 Z" fill="${C.clay}"/>
      <path d="M0 280 L90 262 L160 300 L230 250 L310 296 L400 268 L400 400 L0 400 Z" fill="#6e2e22"/>
      <g fill="${C.pine}">
        <rect x="62" y="214" width="14" height="92" rx="6"/>
        <rect x="40" y="246" width="28" height="12" rx="6"/>
        <rect x="70" y="236" width="26" height="12" rx="6"/>
        <rect x="318" y="228" width="14" height="86" rx="6"/>
        <rect x="300" y="258" width="24" height="12" rx="6"/>
        <rect x="326" y="248" width="24" height="12" rx="6"/>
      </g>`,
  },
  AR: {
    title: "Arkansas — Ozark hills and a diamond",
    body: () => `${sun(86, 80, 34)}
      ${hills(210, C.pine2)} ${hills(260, C.pine)}
      <polygon points="200,118 248,168 200,268 152,168" fill="${C.cream}" stroke="${C.ink}" stroke-width="6"/>
      <polygon points="200,118 248,168 200,168" fill="#d9e6ea"/>
      <polygon points="200,168 248,168 200,268" fill="#9ec4cc"/>
      <polygon points="152,168 200,168 200,268" fill="${C.teal}"/>
      ${pine(48, 318, 1.2)} ${pine(340, 310, 1.3)}`,
  },
  CA: {
    title: "California — Golden Gate Bridge and redwoods",
    body: () => `${sun(322, 70, 28)}
      ${waves(278, C.water)}
      <path d="M0 248 C 36 206, 78 268, 118 232 L118 400 L0 400 Z" fill="${C.rock}"/>
      <g fill="#c0362c" stroke="#8a241c" stroke-width="2">
        <rect x="126" y="108" width="18" height="176"/>
        <rect x="256" y="108" width="18" height="176"/>
        <rect x="122" y="108" width="26" height="14"/>
        <rect x="252" y="108" width="26" height="14"/>
        <rect x="130" y="148" width="10" height="18" fill="#f4e6c4"/>
        <rect x="260" y="148" width="10" height="18" fill="#f4e6c4"/>
      </g>
      <path d="M135 122 C 168 188, 232 188, 265 122" fill="none" stroke="#c0362c" stroke-width="7"/>
      <path d="M135 168 L135 214 M165 150 L165 214 M200 142 L200 214 M235 150 L235 214 M265 168 L265 214" stroke="#c0362c" stroke-width="3"/>
      <rect x="118" y="210" width="164" height="12" fill="#c0362c"/>
      <g fill="#6b2e1c">
        <rect x="40" y="292" width="14" height="52"/>
        <polygon points="47,214 78,292 16,292"/>
        <polygon points="47,246 84,318 10,318"/>
        <rect x="82" y="308" width="12" height="40"/>
        <polygon points="88,246 114,308 62,308"/>
      </g>`,
  },
  CO: {
    title: "Colorado — Rocky Mountain peaks and pines",
    body: () => `${sun(78, 72, 30)}
      ${mountain("20,250 110,78 200,250", C.navy)}
      ${mountain("110,78 142,140 82,140", C.snow)}
      ${mountain("150,250 240,96 340,250", "#2a4a5a")}
      ${mountain("240,96 268,150 214,150", C.snow)}
      ${mountain("250,260 320,150 400,260", C.teal)}
      ${hills(268, C.pine)}
      ${pine(46, 318, 1.3)} ${pine(90, 330, 1.1, C.pine2)} ${pine(330, 322, 1.4)} ${pine(370, 336, 1)}`,
  },
  CT: {
    title: "Connecticut — coastal lighthouse and autumn hills",
    body: () => `${sun(300, 78, 32)}
      ${hills(230, "#b86a32")} ${hills(270, C.rust)}
      ${waves(300, C.water)}
      ${lighthouse(118, 250, 1.15)}
      ${pine(300, 300, 1.1, "#8a3a22")} ${pine(340, 312, 1.2, C.clay)}`,
  },
  DE: {
    title: "Delaware — Rehoboth beach and horseshoe crab",
    body: () => `${sun(200, 78, 40)}
      ${waves(230, C.water)}
      <path d="M0 300 Q 100 270 200 304 T 400 292 L400 400 L0 400 Z" fill="${C.sand}"/>
      <ellipse cx="200" cy="318" rx="62" ry="36" fill="${C.rock}"/>
      <ellipse cx="200" cy="318" rx="40" ry="22" fill="${C.clay}"/>
      <polygon points="200,282 214,250 186,250" fill="${C.ink}"/>
      <circle cx="176" cy="312" r="5" fill="${C.ink}"/><circle cx="224" cy="312" r="5" fill="${C.ink}"/>`,
  },
  FL: {
    title: "Florida — palms, ocean wave, and sunshine",
    body: () => `${sun(200, 86, 50)}
      ${waves(228, C.water)}
      <path d="M40 268 Q 90 236 140 268 T 240 260 T 340 276" fill="none" stroke="${C.cream}" stroke-width="8"/>
      <path d="M0 300 Q 80 268 160 308 T 320 292 T 400 318 L400 400 L0 400 Z" fill="${C.sand}"/>
      <g fill="${C.pine}">
        <path d="M86 214 C 78 250, 82 292, 96 332 L110 332 C 96 292, 98 250, 104 214 Z"/>
        <path d="M98 214 C 40 176, 18 214, 92 226 C 28 236, 36 278, 98 240"/>
        <path d="M98 214 C 156 170, 184 214, 104 226 C 176 238, 168 280, 104 240"/>
        <path d="M98 214 C 70 168, 118 150, 108 214"/>
        <path d="M292 230 C 286 262, 290 300, 302 336 L314 336 C 304 300, 304 262, 308 230 Z"/>
        <path d="M302 230 C 250 196, 232 232, 298 242 C 240 252, 248 290, 302 256"/>
        <path d="M302 230 C 354 192, 378 232, 308 242 C 372 254, 364 292, 308 256"/>
        <path d="M302 230 C 278 188, 322 172, 312 230"/>
      </g>`,
  },
  GA: {
    title: "Georgia — peach, live oaks, and red clay",
    body: () => `${sun(86, 78, 32)}
      ${hills(240, "#b85a32")} ${hills(286, C.clay)}
      <circle cx="214" cy="196" r="62" fill="${C.rust}"/>
      <circle cx="214" cy="196" r="62" fill="${C.gold}" opacity=".35"/>
      <path d="M214 134 C 230 150, 236 176, 214 196" fill="none" stroke="${C.pine}" stroke-width="8"/>
      <ellipse cx="236" cy="142" rx="22" ry="10" fill="${C.pine2}" transform="rotate(24 236 142)"/>
      ${pine(50, 318, 1.3)} ${pine(340, 312, 1.4)}`,
  },
  HI: {
    title: "Hawaii — Diamond Head, hibiscus, and waves",
    body: () => `${sun(86, 78, 34)}
      ${mountain("90,250 200,118 330,250", C.rock)}
      ${mountain("200,118 236,168 168,168", C.sand)}
      ${waves(250, C.water)}
      <g transform="translate(300 300)">
        <circle r="28" fill="${C.clay}"/>
        <circle r="10" fill="${C.sun}"/>
        <ellipse cx="0" cy="-26" rx="12" ry="20" fill="${C.rust}"/>
        <ellipse cx="24" cy="-8" rx="20" ry="12" fill="${C.rust}"/>
        <ellipse cx="-24" cy="-8" rx="20" ry="12" fill="${C.rust}"/>
        <ellipse cx="16" cy="22" rx="12" ry="20" fill="${C.rust}"/>
        <ellipse cx="-16" cy="22" rx="12" ry="20" fill="${C.rust}"/>
      </g>`,
  },
  ID: {
    title: "Idaho — Sawtooth peaks and Shoshone Falls",
    body: () => `${sun(310, 72, 28)}
      ${mountain("10,230 70,90 130,230", C.navy)}
      ${mountain("90,230 160,70 230,230", "#2a4a5a")}
      ${mountain("190,230 270,100 350,230", C.teal)}
      <path d="M0 230 L400 230 L400 400 L0 400 Z" fill="${C.pine}"/>
      <path d="M150 230 L170 230 L186 330 L134 330 Z" fill="${C.snow}"/>
      <path d="M120 330 Q 200 360 280 330 L300 400 L100 400 Z" fill="${C.water}"/>`,
  },
  IL: {
    title: "Illinois — Chicago skyline on the lake",
    body: () => `${sun(78, 76, 30)}
      ${waves(268, C.water)}
      <rect x="70" y="150" width="36" height="130" fill="${C.navy}"/>
      <rect x="114" y="118" width="42" height="162" fill="${C.ink}"/>
      <rect x="164" y="86" width="28" height="194" fill="${C.navy}"/>
      <rect x="200" y="132" width="50" height="148" fill="${C.teal}"/>
      <rect x="258" y="108" width="34" height="172" fill="${C.ink}"/>
      <rect x="300" y="160" width="40" height="120" fill="${C.navy}"/>
      <rect x="172" y="70" width="12" height="20" fill="${C.gold}"/>`,
  },
  IN: {
    title: "Indiana — covered bridge and cornfields",
    body: () => `${sun(310, 76, 32)}
      ${hills(230, C.gold)} ${hills(280, "#c4923a")}
      <rect x="96" y="188" width="208" height="78" fill="${C.clay}"/>
      <polygon points="86,188 200,128 314,188" fill="${C.rust}"/>
      <rect x="176" y="214" width="48" height="52" fill="${C.ink}"/>
      <g fill="${C.pine2}">
        <rect x="48" y="250" width="8" height="70"/><ellipse cx="52" cy="248" rx="16" ry="28"/>
        <rect x="340" y="246" width="8" height="74"/><ellipse cx="344" cy="244" rx="16" ry="28"/>
      </g>`,
  },
  IA: {
    title: "Iowa — capitol dome and cornfields",
    body: () => `${sun(86, 76, 30)}
      ${hills(268, C.gold)} ${hills(312, "#c4923a")}
      <rect x="108" y="196" width="184" height="86" fill="${C.cream}"/>
      <rect x="96" y="184" width="208" height="16" fill="${C.sand}"/>
      <rect x="168" y="150" width="64" height="36" fill="${C.cream}"/>
      <path d="M168 150 A32 40 0 0 1 232 150 Z" fill="${C.gold}"/>
      <rect x="194" y="108" width="12" height="28" fill="${C.ink}"/>
      <rect x="188" y="228" width="24" height="54" fill="${C.navy}"/>
      <g fill="${C.pine2}">
        <rect x="52" y="278" width="8" height="62"/><ellipse cx="56" cy="276" rx="14" ry="26"/>
        <rect x="332" y="272" width="8" height="68"/><ellipse cx="336" cy="270" rx="14" ry="26"/>
      </g>`,
  },
  KS: {
    title: "Kansas — sunflowers and prairie sky",
    body: () => `${sun(200, 88, 50)}
      ${hills(250, C.gold)} ${hills(300, "#c4923a")}
      <g transform="translate(118 250)">
        <rect x="-5" y="0" width="10" height="80" fill="${C.pine}"/>
        <circle r="34" fill="${C.sun}"/><circle r="14" fill="${C.clay}"/>
      </g>
      <g transform="translate(210 236)">
        <rect x="-5" y="0" width="10" height="96" fill="${C.pine}"/>
        <circle r="40" fill="${C.gold}"/><circle r="16" fill="${C.rust}"/>
      </g>
      <g transform="translate(300 258)">
        <rect x="-5" y="0" width="10" height="74" fill="${C.pine}"/>
        <circle r="30" fill="${C.sun}"/><circle r="12" fill="${C.clay}"/>
      </g>`,
  },
  KY: {
    title: "Kentucky — bluegrass, horse, and bourbon barrel",
    body: () => `${sun(86, 76, 30)}
      ${hills(236, C.pine2)} ${hills(286, C.pine)}
      <g fill="${C.ink}" transform="translate(78 168)">
        <path d="M46 86 C 70 70, 128 68, 156 86 C 150 112, 70 118, 48 104 Z"/>
        <path d="M150 78 C 176 52, 188 78, 168 96 C 186 92, 196 118, 170 112"/>
        <path d="M52 86 C 28 70, 18 96, 40 108 C 22 118, 34 78, 58 92"/>
        <path d="M58 104 L50 156 L66 156 L70 108 Z"/>
        <path d="M86 108 L82 158 L98 158 L100 110 Z"/>
        <path d="M124 106 L128 158 L144 158 L140 106 Z"/>
        <path d="M46 92 L28 78 L40 70 L58 86 Z"/>
      </g>
      <ellipse cx="308" cy="286" rx="38" ry="20" fill="${C.rock}"/>
      <rect x="270" y="286" width="76" height="40" fill="${C.clay}"/>
      <ellipse cx="308" cy="326" rx="38" ry="20" fill="${C.rock}"/>
      <path d="M278 306 H338" stroke="${C.gold}" stroke-width="4"/>`,
  },
  LA: {
    title: "Louisiana — bayou steamboat and fleur-de-lis",
    body: () => `${sun(310, 74, 30)}
      ${waves(230, C.water2)}
      <path d="M0 270 Q 80 240 160 276 T 320 260 T 400 280 L400 400 L0 400 Z" fill="${C.pine}"/>
      <rect x="96" y="214" width="150" height="36" fill="${C.cream}"/>
      <rect x="118" y="178" width="70" height="36" fill="${C.sand}"/>
      <rect x="196" y="150" width="16" height="64" fill="${C.ink}"/>
      <circle cx="128" cy="258" r="16" fill="${C.clay}"/><circle cx="214" cy="258" r="16" fill="${C.clay}"/>
      <g transform="translate(300 168) scale(1.1)" fill="${C.gold}">
        <path d="M0,-36 C 10,-10 10,8 0,28 C -10,8 -10,-10 0,-36"/>
        <path d="M0,0 C 18,-18 34,-8 28,10 C 16,6 8,4 0,0"/>
        <path d="M0,0 C -18,-18 -34,-8 -28,10 C -16,6 -8,4 0,0"/>
      </g>`,
  },
  ME: {
    title: "Maine — coastal lighthouse and pine cliffs",
    body: () => `${sun(86, 74, 30)}
      <path d="M0 210 L90 170 L150 230 L150 400 L0 400 Z" fill="${C.rock}"/>
      ${waves(250, C.water)}
      ${lighthouse(248, 236, 1.35)}
      ${pine(48, 250, 1.2)} ${pine(86, 268, 1.4)} ${pine(330, 300, 1.3)} ${pine(368, 318, 1.1)}`,
  },
  MD: {
    title: "Maryland — Chesapeake crab and sail",
    body: () => `${sun(86, 76, 30)}
      ${waves(214, C.water)}
      <g transform="translate(196 262)" fill="${C.clay}" stroke="${C.ink}" stroke-width="3">
        <ellipse rx="62" ry="38"/>
        <circle cx="-22" cy="-10" r="6" fill="${C.ink}"/><circle cx="22" cy="-10" r="6" fill="${C.ink}"/>
        <path d="M-58 -6 L-108 -36 L-92 4 Z"/>
        <path d="M58 -6 L108 -36 L92 4 Z"/>
        <path d="M-54 16 L-112 8 L-96 28 Z"/>
        <path d="M54 16 L112 8 L96 28 Z"/>
        <path d="M-46 30 L-96 52 L-70 28 Z"/>
        <path d="M46 30 L96 52 L70 28 Z"/>
        <path d="M-18 34 L-28 62 L-6 36 Z"/>
        <path d="M18 34 L28 62 L6 36 Z"/>
      </g>
      <polygon points="318,118 318,214 362,214" fill="${C.cream}"/>
      <rect x="314" y="116" width="6" height="108" fill="${C.ink}"/>`,
  },
  MA: {
    title: "Massachusetts — lighthouse and fall harbor",
    body: () => `${sun(310, 74, 30)}
      ${waves(250, C.water)}
      ${lighthouse(120, 236, 1.3)}
      <polygon points="250,210 250,268 310,268" fill="${C.cream}"/>
      <rect x="246" y="168" width="6" height="100" fill="${C.ink}"/>
      ${pine(330, 292, 1.2, C.rust)} ${pine(364, 308, 1, C.clay)}
      <path d="M0 300 L400 300 L400 400 L0 400 Z" fill="${C.sand}"/>`,
  },
  MI: {
    title: "Michigan — Mackinac Bridge and Great Lakes pines",
    body: () => `${sun(78, 72, 28)}
      ${waves(250, C.water)}
      <rect x="40" y="168" width="12" height="100" fill="${C.navy}"/>
      <rect x="348" y="168" width="12" height="100" fill="${C.navy}"/>
      <path d="M46 176 Q 200 250 354 176" fill="none" stroke="${C.navy}" stroke-width="8"/>
      <rect x="40" y="214" width="320" height="8" fill="${C.ink}"/>
      ${pine(70, 320, 1.3)} ${pine(120, 334, 1.1)} ${pine(300, 326, 1.3)} ${pine(350, 338, 1)}`,
  },
  MN: {
    title: "Minnesota — north woods loon and lake",
    body: () => `${sun(86, 74, 28)}
      ${pine(50, 200, 1.5)} ${pine(100, 214, 1.3)} ${pine(320, 206, 1.5)} ${pine(360, 220, 1.2)}
      ${waves(240, C.water)}
      <g transform="translate(118 250)">
        <ellipse cx="78" cy="48" rx="70" ry="22" fill="${C.ink}"/>
        <path d="M20 48 Q 8 78 48 58" fill="${C.ink}"/>
        <circle cx="138" cy="28" r="18" fill="${C.ink}"/>
        <polygon points="154,28 188,34 154,40" fill="${C.gold}"/>
        <circle cx="144" cy="24" r="3" fill="${C.cream}"/>
        <path d="M70 40 Q 96 18 128 36" fill="none" stroke="${C.cream}" stroke-width="5"/>
        <ellipse cx="86" cy="50" rx="18" ry="8" fill="${C.cream}"/>
      </g>`,
  },
  MS: {
    title: "Mississippi — magnolia and river steamboat",
    body: () => `${sun(310, 74, 30)}
      ${waves(250, C.water)}
      <g transform="translate(150 168)">
        <circle r="54" fill="${C.cream}"/>
        <circle r="18" fill="${C.gold}"/>
        <ellipse cx="0" cy="-48" rx="18" ry="28" fill="${C.snow}"/>
        <ellipse cx="42" cy="-16" rx="28" ry="18" fill="${C.snow}"/>
        <ellipse cx="-42" cy="-16" rx="28" ry="18" fill="${C.snow}"/>
        <ellipse cx="28" cy="40" rx="18" ry="28" fill="${C.snow}"/>
        <ellipse cx="-28" cy="40" rx="18" ry="28" fill="${C.snow}"/>
      </g>
      <rect x="230" y="236" width="110" height="28" fill="${C.clay}"/>
      <rect x="268" y="206" width="16" height="30" fill="${C.ink}"/>`,
  },
  MO: {
    title: "Missouri — Gateway Arch",
    body: () => `${sun(86, 76, 30)}
      ${hills(280, C.pine2)}
      <path d="M92 320 C 92 120, 308 120, 308 320" fill="none" stroke="${C.navy}" stroke-width="22"/>
      <path d="M112 320 C 112 148, 288 148, 288 320" fill="none" stroke="${C.cream}" stroke-width="8"/>
      <rect x="0" y="320" width="400" height="80" fill="${C.teal}"/>`,
  },
  MT: {
    title: "Montana — Glacier peaks, pines, and grizzly",
    body: () => `${sun(78, 70, 28)}
      ${mountain("10,240 90,86 180,240", C.navy)}
      ${mountain("90,86 118,140 64,140", C.snow)}
      ${mountain("150,240 250,100 360,240", "#2a4a5a")}
      ${mountain("250,100 278,150 224,150", C.snow)}
      ${hills(250, C.pine)}
      ${pine(40, 310, 1.2)} ${pine(80, 326, 1)}
      <g transform="translate(230 268)" fill="${C.rock}">
        <ellipse cx="50" cy="40" rx="52" ry="28"/>
        <circle cx="96" cy="22" r="18"/>
        <circle cx="108" cy="8" r="8"/>
        <rect x="18" y="58" width="12" height="28"/><rect x="70" y="58" width="12" height="28"/>
      </g>`,
  },
  NE: {
    title: "Nebraska — Chimney Rock and prairie",
    body: () => `${sun(86, 78, 34)}
      ${hills(260, C.gold)} ${hills(310, "#c4923a")}
      <polygon points="168,268 188,150 200,118 212,150 232,268" fill="${C.rock}"/>
      <rect x="194" y="96" width="12" height="40" fill="${C.clay}"/>
      <ellipse cx="300" cy="292" rx="40" ry="16" fill="${C.sand}"/>`,
  },
  NV: {
    title: "Nevada — desert mesas and Valley of Fire",
    body: () => `${sun(200, 84, 46)}
      <path d="M0 200 L60 200 L80 160 L150 160 L170 210 L250 210 L270 150 L340 150 L360 206 L400 206 L400 400 L0 400 Z" fill="${C.rust}"/>
      <path d="M0 260 L90 240 L150 280 L230 230 L310 276 L400 248 L400 400 L0 400 Z" fill="${C.clay}"/>
      <path d="M0 320 L400 300 L400 400 L0 400 Z" fill="#6e2e22"/>
      <rect x="48" y="248" width="10" height="50" fill="${C.pine}"/>
      <rect x="36" y="262" width="34" height="8" fill="${C.pine}"/>`,
  },
  NH: {
    title: "New Hampshire — Mount Washington and fall hills",
    body: () => `${sun(86, 74, 28)}
      ${mountain("40,260 180,78 330,260", C.navy)}
      ${mountain("180,78 214,140 148,140", C.snow)}
      ${hills(260, C.rust)} ${hills(310, C.clay)}
      ${pine(48, 330, 1.2, "#8a3a22")} ${pine(340, 324, 1.3, C.rust)}`,
  },
  NJ: {
    title: "New Jersey — boardwalk lighthouse and shore",
    body: () => `${sun(300, 76, 32)}
      ${waves(230, C.water)}
      ${lighthouse(110, 220, 1.25)}
      <path d="M0 300 L400 286 L400 400 L0 400 Z" fill="${C.sand}"/>
      <rect x="180" y="292" width="180" height="14" fill="${C.rock}"/>
      <rect x="196" y="306" width="8" height="28" fill="${C.ink}"/>
      <rect x="250" y="306" width="8" height="28" fill="${C.ink}"/>
      <rect x="304" y="306" width="8" height="28" fill="${C.ink}"/>`,
  },
  NM: {
    title: "New Mexico — adobe pueblo and hot-air balloon",
    body: () => `${sun(78, 74, 28)}
      ${hills(250, C.sand)} ${hills(300, C.rock)}
      <rect x="70" y="214" width="150" height="86" fill="${C.sand}"/>
      <rect x="96" y="176" width="70" height="40" fill="${C.clay}"/>
      <rect x="128" y="250" width="28" height="50" fill="${C.ink}"/>
      <g transform="translate(280 150)">
        <ellipse rx="42" ry="52" fill="${C.clay}"/>
        <path d="M-42 0 Q 0 18 42 0" fill="${C.gold}"/>
        <path d="M-16 50 L-10 78 L10 78 L16 50" fill="none" stroke="${C.ink}" stroke-width="3"/>
        <rect x="-12" y="78" width="24" height="16" fill="${C.rock}"/>
      </g>`,
  },
  NY: {
    title: "New York — Statue of Liberty and skyline",
    body: () => `${sun(78, 70, 26)}
      ${waves(292, C.water)}
      <rect x="188" y="168" width="26" height="124" fill="${C.navy}"/>
      <rect x="220" y="128" width="34" height="164" fill="${C.ink}"/>
      <rect x="260" y="176" width="28" height="116" fill="${C.teal}"/>
      <rect x="294" y="148" width="42" height="144" fill="${C.navy}"/>
      <rect x="228" y="112" width="8" height="18" fill="${C.gold}"/>
      <g fill="${C.teal}">
        <rect x="78" y="268" width="70" height="24"/>
        <path d="M96 268 L104 168 L128 168 L136 268 Z"/>
        <circle cx="116" cy="154" r="16"/>
        <path d="M100 146 L92 118 L104 142 L108 112 L116 140 L124 112 L128 142 L140 118 L132 146 Z"/>
        <path d="M128 176 L168 118 L176 126 L138 184 Z"/>
        <rect x="164" y="96" width="10" height="28"/>
        <polygon points="169,78 178,98 160,98" fill="${C.sun}"/>
        <rect x="96" y="188" width="16" height="28"/>
      </g>`,
  },
  NC: {
    title: "North Carolina — Outer Banks lighthouse and Blue Ridge",
    body: () => `${sun(86, 74, 28)}
      ${mountain("180,250 280,120 400,250", C.navy)}
      ${hills(250, C.pine2)}
      ${waves(286, C.water)}
      ${lighthouse(108, 250, 1.3)}
      <path d="M0 330 L400 318 L400 400 L0 400 Z" fill="${C.sand}"/>`,
  },
  ND: {
    title: "North Dakota — badlands bison and prairie",
    body: () => `${sun(310, 76, 32)}
      <path d="M0 200 L50 170 L90 210 L140 150 L190 206 L250 160 L310 208 L400 176 L400 400 L0 400 Z" fill="${C.rock}"/>
      ${hills(270, C.gold)}
      <g transform="translate(120 250)" fill="${C.ink}">
        <ellipse cx="70" cy="40" rx="62" ry="28"/>
        <circle cx="124" cy="22" r="18"/>
        <path d="M136 10 L150 0 L140 18"/>
        <rect x="28" y="60" width="12" height="32"/><rect x="96" y="60" width="12" height="32"/>
      </g>`,
  },
  OH: {
    title: "Ohio — Lake Erie lighthouse and rolling hills",
    body: () => `${sun(86, 74, 30)}
      ${hills(230, C.pine2)} ${hills(276, C.pine)}
      ${waves(300, C.water)}
      ${lighthouse(250, 248, 1.25)}
      ${pine(48, 300, 1.2)} ${pine(90, 316, 1)}`,
  },
  OK: {
    title: "Oklahoma — red dirt, bison, and prairie sky",
    body: () => `${sun(200, 86, 46)}
      ${hills(240, C.rust)} ${hills(290, C.clay)}
      <g transform="translate(118 248)" fill="${C.ink}">
        <ellipse cx="70" cy="40" rx="62" ry="28"/>
        <circle cx="124" cy="22" r="18"/>
        <rect x="28" y="60" width="12" height="32"/><rect x="96" y="60" width="12" height="32"/>
      </g>
      <rect x="312" y="214" width="10" height="86" fill="${C.navy}"/>
      <polygon points="292,214 342,214 317,186" fill="${C.navy}"/>`,
  },
  OR: {
    title: "Oregon — Haystack Rock and evergreen coast",
    body: () => `${sun(310, 74, 30)}
      ${waves(240, C.water)}
      <polygon points="168,268 200,118 236,268" fill="${C.navy}"/>
      <polygon points="200,118 214,168 186,168" fill="${C.snow}"/>
      <path d="M0 300 L400 286 L400 400 L0 400 Z" fill="${C.sand}"/>
      ${pine(48, 300, 1.4)} ${pine(92, 318, 1.2)} ${pine(330, 308, 1.3)}`,
  },
  PA: {
    title: "Pennsylvania — Liberty Bell and rolling hills",
    body: () => `${sun(86, 74, 28)}
      ${hills(268, C.pine2)} ${hills(312, C.pine)}
      <g transform="translate(200 128)">
        <rect x="-18" y="0" width="36" height="22" rx="4" fill="${C.rock}"/>
        <path d="M-78 86 C -78 28, -40 18, 0 18 C 40 18, 78 28, 78 86 L58 86 C 58 48, 32 40, 0 40 C -32 40, -58 48, -58 86 Z" fill="${C.gold}"/>
        <rect x="-86" y="86" width="172" height="20" fill="${C.rock}"/>
        <path d="M0 48 L0 118" stroke="${C.ink}" stroke-width="7"/>
        <path d="M-8 118 L8 150" stroke="${C.ink}" stroke-width="6"/>
        <rect x="-70" y="150" width="28" height="70" fill="${C.ink}"/>
        <rect x="42" y="150" width="28" height="70" fill="${C.ink}"/>
      </g>`,
  },
  RI: {
    title: "Rhode Island — Newport sail and coastal cliffs",
    body: () => `${sun(86, 74, 30)}
      <path d="M0 230 L80 190 L130 250 L130 400 L0 400 Z" fill="${C.rock}"/>
      ${waves(250, C.water)}
      <polygon points="230,140 230,268 310,268" fill="${C.cream}"/>
      <polygon points="230,140 230,268 168,268" fill="${C.sand}"/>
      <rect x="226" y="136" width="8" height="140" fill="${C.ink}"/>
      <path d="M0 320 L400 308 L400 400 L0 400 Z" fill="${C.sand}"/>`,
  },
  SC: {
    title: "South Carolina — palmetto, moon, and shore",
    sky: ["#1c3a4a", "#3a5a68", "#c46a48"],
    body: () => `<circle cx="300" cy="86" r="34" fill="${C.cream}"/>
      ${waves(240, C.water)}
      <path d="M0 300 L400 286 L400 400 L0 400 Z" fill="${C.sand}"/>
      <g fill="${C.pine}">
        <path d="M150 176 C 144 230, 150 286, 164 336 L178 336 C 166 286, 168 230, 172 176 Z"/>
        <path d="M164 176 C 96 132, 70 176, 158 190 C 78 204, 90 252, 164 206"/>
        <path d="M164 176 C 232 128, 262 176, 170 190 C 254 206, 244 254, 170 206"/>
        <path d="M164 176 C 130 124, 186 108, 176 176"/>
      </g>`,
  },
  SD: {
    title: "South Dakota — Mount Rushmore",
    body: () => `${sun(70, 68, 26)}
      ${mountain("8,300 200,58 392,300", "#7a4630")}
      ${mountain("200,58 268,150 132,150", "#a56a48")}
      <g fill="${C.cream}" stroke="${C.ink}" stroke-width="2">
        <path d="M96 214 C 96 150, 128 138, 142 168 C 150 150, 156 176, 148 214 Z"/>
        <path d="M148 220 C 146 142, 186 124, 204 162 C 214 140, 222 176, 210 222 Z"/>
        <path d="M208 222 C 206 146, 246 128, 264 166 C 274 146, 282 180, 270 224 Z"/>
        <path d="M268 220 C 268 156, 304 146, 318 176 C 326 160, 332 186, 322 222 Z"/>
      </g>
      <g fill="${C.ink}">
        <circle cx="118" cy="176" r="2.4"/><circle cx="132" cy="176" r="2.4"/>
        <path d="M118 190 Q 128 198 138 190" fill="none" stroke="${C.ink}" stroke-width="2"/>
        <circle cx="172" cy="168" r="2.6"/><circle cx="190" cy="168" r="2.6"/>
        <path d="M170 186 Q 182 196 196 186" fill="none" stroke="${C.ink}" stroke-width="2"/>
        <circle cx="232" cy="172" r="2.6"/><circle cx="250" cy="172" r="2.6"/>
        <path d="M230 190 Q 242 200 256 190" fill="none" stroke="${C.ink}" stroke-width="2"/>
        <circle cx="292" cy="184" r="2.4"/><circle cx="306" cy="184" r="2.4"/>
        <path d="M292 198 Q 300 206 310 198" fill="none" stroke="${C.ink}" stroke-width="2"/>
      </g>
      ${hills(292, C.pine)}
      ${pine(42, 324, 1.2)} ${pine(348, 318, 1.3)}`,
  },
  TN: {
    title: "Tennessee — Smoky Mountains and guitar",
    body: () => `${sun(86, 74, 28)}
      ${mountain("10,250 120,110 230,250", "#3a5a68")}
      ${mountain("140,250 250,96 370,250", C.navy)}
      ${hills(260, C.pine)}
      <g transform="translate(250 230) rotate(-18)" fill="${C.gold}">
        <ellipse cx="0" cy="40" rx="28" ry="36"/>
        <rect x="-8" y="-50" width="16" height="70"/>
        <rect x="-16" y="-62" width="32" height="16" rx="3"/>
        <circle cx="0" cy="40" r="10" fill="${C.ink}"/>
      </g>`,
  },
  TX: {
    title: "Texas — Alamo, Lone Star, bluebonnets, and longhorn",
    body: () => `${sun(322, 70, 28)}
      ${hills(258, "#6b8f3a")}
      <g fill="#d8c39a" stroke="${C.ink}" stroke-width="3">
        <path d="M58 268 L58 176 L86 176 L86 156 Q 145 108 204 156 L204 176 L232 176 L232 268 Z"/>
        <rect x="128" y="206" width="36" height="62" fill="${C.ink}"/>
        <rect x="86" y="196" width="18" height="22" fill="${C.navy}"/>
        <rect x="186" y="196" width="18" height="22" fill="${C.navy}"/>
      </g>
      <polygon points="312,108 324,140 358,140 330,160 340,194 312,174 284,194 294,160 266,140 300,140" fill="${C.gold}" stroke="${C.ink}" stroke-width="3"/>
      <g fill="${C.ink}" transform="translate(214 286)">
        <ellipse cx="58" cy="28" rx="46" ry="16"/>
        <path d="M18 22 C -18 -8, -28 18, 8 28 C -6 18, 8 8, 22 20"/>
        <path d="M98 22 C 134 -8, 144 18, 108 28 C 122 18, 108 8, 94 20"/>
        <circle cx="96" cy="22" r="10"/>
        <rect x="30" y="40" width="8" height="30"/><rect x="78" y="40" width="8" height="30"/>
      </g>
      <g fill="#4a5cb8">
        <circle cx="46" cy="332" r="9"/><circle cx="66" cy="346" r="8"/><circle cx="38" cy="354" r="7"/>
        <circle cx="338" cy="338" r="9"/><circle cx="358" cy="350" r="8"/>
      </g>`,
  },
  UT: {
    title: "Utah — Delicate Arch red rocks",
    body: () => `${sun(86, 76, 32)}
      <path d="M0 250 L400 230 L400 400 L0 400 Z" fill="${C.rust}"/>
      <path d="M0 310 L400 292 L400 400 L0 400 Z" fill="${C.clay}"/>
      <path d="M118 300 C 118 150, 282 150, 282 300 L246 300 C 246 188, 154 188, 154 300 Z" fill="${C.rock}"/>
      <path d="M154 300 C 154 210, 246 210, 246 300" fill="url(#sky-UT)"/>`,
  },
  VT: {
    title: "Vermont — fall foliage and covered bridge",
    body: () => `${sun(310, 74, 28)}
      ${hills(220, C.rust)} ${hills(268, C.clay)}
      <rect x="96" y="214" width="208" height="70" fill="#8a3a22"/>
      <polygon points="86,214 200,160 314,214" fill="${C.clay}"/>
      <rect x="176" y="236" width="48" height="48" fill="${C.ink}"/>
      ${pine(48, 310, 1.2, C.rust)} ${pine(340, 304, 1.3, "#b86a32")}`,
  },
  VA: {
    title: "Virginia — Blue Ridge and cardinal",
    body: () => `${sun(86, 74, 28)}
      ${mountain("0,250 90,140 190,250", "#3a5a68")}
      ${mountain("120,250 230,110 360,250", C.navy)}
      ${hills(268, C.pine2)}
      <g transform="translate(286 248)">
        <ellipse cx="0" cy="28" rx="30" ry="22" fill="${C.clay}"/>
        <polygon points="26,22 62,30 26,38" fill="${C.gold}"/>
        <polygon points="-6,8 10,-22 22,10" fill="${C.clay}"/>
        <circle cx="12" cy="22" r="3.5" fill="${C.ink}"/>
        <path d="M-18 40 Q -8 62 8 44" fill="${C.clay}"/>
      </g>`,
  },
  WA: {
    title: "Washington — Mount Rainier and evergreens",
    body: () => `${sun(78, 70, 28)}
      ${mountain("40,270 200,62 360,270", C.navy)}
      ${mountain("200,62 248,140 152,140", C.snow)}
      ${hills(270, C.pine)}
      ${pine(40, 318, 1.4)} ${pine(86, 334, 1.2)} ${pine(310, 322, 1.5)} ${pine(356, 338, 1.1)}`,
  },
  WV: {
    title: "West Virginia — New River Gorge Bridge",
    body: () => `${sun(86, 72, 28)}
      ${mountain("0,250 80,140 170,250", C.pine)}
      ${mountain("230,250 320,130 400,250", C.pine2)}
      <path d="M40 210 Q 200 300 360 210" fill="none" stroke="${C.navy}" stroke-width="10"/>
      <rect x="36" y="168" width="12" height="90" fill="${C.ink}"/>
      <rect x="352" y="168" width="12" height="90" fill="${C.ink}"/>
      <rect x="40" y="206" width="320" height="8" fill="${C.navy}"/>
      <path d="M0 300 L400 286 L400 400 L0 400 Z" fill="${C.water}"/>`,
  },
  WI: {
    title: "Wisconsin — Door County lighthouse and north woods",
    body: () => `${sun(310, 74, 30)}
      ${waves(240, C.water)}
      ${lighthouse(130, 230, 1.3)}
      ${pine(48, 300, 1.3)} ${pine(300, 292, 1.4)} ${pine(346, 310, 1.2)}
      <path d="M0 320 L400 308 L400 400 L0 400 Z" fill="${C.sand}"/>`,
  },
  WY: {
    title: "Wyoming — Tetons, Old Faithful, and bison",
    body: () => `${sun(70, 66, 24)}
      ${mountain("8,236 78,70 150,236", C.navy)}
      ${mountain("78,70 102,122 56,122", C.snow)}
      ${mountain("108,236 188,58 272,236", "#2a4a5a")}
      ${mountain("188,58 216,118 162,118", C.snow)}
      ${mountain("236,236 318,92 400,236", C.teal)}
      <path d="M176 248 C 186 168, 214 168, 224 248" fill="${C.snow}"/>
      <path d="M186 248 C 192 196, 208 196, 214 248" fill="${C.cream}"/>
      <ellipse cx="200" cy="252" rx="36" ry="10" fill="#d9e6ea"/>
      ${hills(268, C.pine)}
      <g transform="translate(58 292)" fill="${C.ink}">
        <path d="M18 36 C 28 10, 86 8, 108 32 C 100 52, 36 56, 18 44 Z"/>
        <circle cx="112" cy="22" r="16"/>
        <path d="M122 10 L136 2 L126 18"/>
        <rect x="32" y="48" width="10" height="28"/><rect x="78" y="48" width="10" height="28"/>
      </g>`,
  },
  DC: {
    title: "District of Columbia — Capitol, monument, and cherry blossoms",
    body: () => `${sun(78, 70, 26)}
      ${hills(292, C.pine2)}
      <rect x="58" y="196" width="176" height="96" fill="${C.cream}"/>
      <rect x="48" y="184" width="196" height="16" fill="${C.sand}"/>
      <rect x="118" y="150" width="56" height="36" fill="${C.cream}"/>
      <path d="M118 150 A28 36 0 0 1 174 150 Z" fill="${C.gold}"/>
      <rect x="140" y="112" width="12" height="24" fill="${C.ink}"/>
      <rect x="128" y="228" width="28" height="64" fill="${C.navy}"/>
      <polygon points="300,108 318,292 282,292" fill="${C.snow}" stroke="${C.ink}" stroke-width="4"/>
      <g fill="#e8a0b0">
        <circle cx="42" cy="312" r="16"/><circle cx="68" cy="328" r="14"/><circle cx="34" cy="338" r="12"/>
        <circle cx="348" cy="318" r="16"/><circle cx="372" cy="334" r="13"/>
      </g>`,
  },
};

function render(code) {
  const scene = SCENES[code];
  if (!scene) throw new Error("missing scene " + code);
  let body = scene.body();
  body = body.replace(/url\(#sea-PLACEHOLDER\)/g, "url(#sea-" + code + ")");
  return svg(code, scene.title, body, scene.sky);
}

fs.mkdirSync(OUT, { recursive: true });
const codes = Object.keys(SCENES);
codes.forEach((code) => {
  fs.writeFileSync(path.join(OUT, code + ".svg"), render(code));
});
console.log("wrote", codes.length, "stickers to", OUT);
