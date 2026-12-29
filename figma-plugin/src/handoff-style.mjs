// This stylesheet also travels in the standalone file. Keep the controls native
// so the document stays useful with JavaScript disabled and when printed.
export const reportStyles = `
* { box-sizing:border-box }
:root {
  color-scheme:light;
  --bg:#fff;--wash:#f6f6fb;--line:#dedee9;--ink:#1b192d;--muted:#555469;
  --accent:#613bce;--tint:#ede8ff;--alert:#994508;--soft:#fff0da;
  font:15px/1.55 "Segoe UI",-apple-system,BlinkMacSystemFont,Arial,sans-serif;
  color:var(--ink);background:var(--bg);font-variant-numeric:tabular-nums;
}
body,h1,h2,p,ol,fieldset {margin:0;padding:0}
header {background:#1d1e25;color:#ddddea}
.bound {width:min(1232px,91%); margin-inline:auto}
header .bound,.brand,.intro,.toolbar,.switches,.facts,footer,.toggle{display:flex;align-items:center}
header .bound,.intro,.toolbar,.facts,footer {justify-content:space-between;gap:16px}
header .bound{min-height:58px;font-size:14px}
.brand{gap:8px;font-size:22px;font-weight:750;letter-spacing:-.035em;color:#fff}
.intro {padding:clamp(24px,4vw,48px) 0 24px;flex-wrap:wrap;gap:6px 22px}
h1 {font-size:clamp(30px,3.2vw,46px);line-height:1.1;letter-spacing:-.035em;overflow-wrap:anywhere;text-wrap:balance}
h2 {font-size:21px;line-height:1.3;letter-spacing:-.03em}
p,.facts,td,th,footer {color:var(--muted)}
.intro span {margin-inline:4px}
fieldset {border:0;min-inline-size:0;position:relative}
.choice,legend,caption {position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.toolbar {border-bottom:1px solid var(--line);padding-bottom:14px;margin-bottom:20px}
.switches{gap:4px;flex-wrap:wrap}
label {font-size:14px;font-weight:600;cursor:pointer;user-select:none;line-height:1.35}
.switches label {display:flex;align-items:center;gap:6px;min-height:38px;padding:7px 16px;border-radius:7px;color:var(--muted)}
.switches label:hover{background:var(--wash);color:var(--ink)}
.toggle {gap:9px;min-height:34px;color:var(--muted);border-radius:4px}
.toggle:hover {color:var(--ink)}
.toggle svg {display:block}
.toggle span {width:18px;height:18px;border:1px solid var(--muted);border-radius:4px;font-size:13px;line-height:16px;text-align:center;color:transparent}
#show-targets:checked ~ .toolbar .toggle span {background:var(--accent);border-color:var(--accent);color:white}
#show-targets:focus-visible ~ .toolbar .toggle {outline:3px solid var(--accent);outline-offset:3px}
.dot {width:7px;height:7px;border-radius:100%;background:#e58822}
.layout {display:grid;grid-template-columns:minmax(0,1fr) minmax(245px,26%);gap:clamp(20px,3.2vw,48px)}
.variant {display:none}
.stage {background:radial-gradient(#343542 1px,transparent 1px) center / 16px 16px,#121319;padding:clamp(25px,3.2vw,48px);border-radius:13px;display:grid;grid-template-columns:minmax(0,1fr);place-items:center;min-height:clamp(335px,39vw,532px)}
.viewport {position:relative;width:min(100%,calc(62vh * var(--ratio)));aspect-ratio:var(--ratio);overflow:hidden;background:#1c1d25;outline:1px solid #706d88}
.artwork,.target,.zone,.target span {position:absolute;display:block}
.artwork {object-fit:fill}
.zone {color:#fff;background:#15131a77;box-shadow:inset 0 0 0 1px #fff9;border-radius:50%}
.zone svg {width:100%;height:100%;fill:#ffffffb3;display:block}
.target {display:none;outline:2px solid #77e9d3;box-shadow:0 0 0 3px #12131999,inset 0 0 0 1px #12131999}
.target.flagged {outline-color:#ffb84c}
.target span {background:#77e9d3;color:#172a2f;font-size:12px;font-weight:700;line-height:18px;min-width:18px;padding:0 3px;top:50%;right:100%;transform:translate(-4px,-50%);text-align:center;border-radius:4px;box-shadow:0 0 0 1px #12131999}
.target.inset span {right:auto;left:0;transform:translateY(-50%)}
.target.flagged span {background:#ffb84c}
#show-targets:checked ~ .layout .target {display:block}
.facts {font-size:13px;flex-wrap:wrap;gap:4px 12px;padding:12px 1px}
.facts span:first-child {font-weight:600;color:var(--ink)}
.assessment {padding-top:4px;min-width:0;overflow-wrap:anywhere}
.size {font-size:15px;margin:3px 0 20px}
.status {font-size:14px;font-weight:600;line-height:1.4;padding:10px 12px;background:var(--tint);color:var(--accent);border-radius:7px}
.status.warn,.marked {background:var(--soft)}
.warn,.index.marked {color:var(--alert)}
p.warn {margin-bottom:12px}
ol {list-style:none}
li {display:flex;align-items:start;gap:12px;border-bottom:1px solid var(--line);padding:14px 0;break-inside:avoid}
li span,li strong{display:block;font-size:14px;font-weight:400;color:var(--muted)}
li b {font-weight:600}
li .index{color:var(--accent);background:var(--tint);font-size:13px;line-height:24px;font-weight:650;min-width:24px;border-radius:5px;text-align:center;flex-shrink:0;padding:0 4px}
li .marked{background:var(--soft)}
ol+p {margin-top:14px;font-size:14px}
.notes {display:grid;grid-template-columns:1fr minmax(348px,42%);gap:clamp(30px,6vw,86px);margin-top:32px;padding:28px 0;border-top:1px solid var(--line);break-inside:avoid}
.notes p {margin-top:9px;max-width:63ch}
table {border-collapse:collapse;text-align:right;width:100%;font-size:14px;align-self:start}
th,td{border-bottom:1px solid var(--line);padding:9px 0}
thead th{padding-top:0;font-weight:600;color:var(--muted)}
th:first-child{text-align:left}
tbody th{color:var(--ink);font-weight:600}
td.warn {font-weight:700}
footer {border-top:1px solid var(--line);padding:16px 0 24px;font-size:13px}
@media screen and (min-width:901px) {
 .drawing {align-self:start;position:sticky;top:18px}
}
@media screen and (max-width:900px) {
 .layout,.notes {grid-template-columns:minmax(0,1fr);gap:16px}
 .stage{min-height:0}
 .notes {gap:26px}
 .toolbar {flex-wrap:wrap;gap:8px 18px}
 .switches label {padding:7px 12px}
 .assessment h2,.size {display:inline-block;margin:0 14px 12px 0}
}
@media screen and (max-width:620px) {
 .bound {width:92%}
 .switches {display:grid;width:100%;grid-template-columns:auto auto auto auto auto;gap:0}
 .switches.extended {grid-template-columns:repeat(3,1fr)}
 .switches label {text-align:center;justify-content:center;min-height:44px;padding:5px 4px;font-size:13px;gap:3px}
 .dot {width:5px;height:5px;flex-shrink:0}
 .stage{padding:5vw;border-radius:9px}
 .toolbar {margin-bottom:12px;padding-bottom:8px}
 .intro {display:block;padding:22px 0 16px}
 .intro p {margin-top:7px;font-size:14px}
 .brand {font-size:19px}
 header .bound {font-size:12px;min-height:48px}
 .notes{margin-top:24px;padding:22px 0}
 footer,.facts {font-size:12px}
 .target span {font-size:10px;min-width:14px;line-height:14px}
}
@media screen and (max-width:360px) {
 .switches{grid-template-columns:repeat(3,1fr)}
 table{font-size:13px}
}
@media print {
 @page {margin:12mm}
 :root {font-size:11pt}
 .bound{width:100%}
 header {background:#fff;color:var(--muted);border-bottom:1px solid var(--line)}
 header .bound{min-height:34px}
 .brand {color:var(--ink);font-size:18px}
 .intro {padding:12px 0 16px}
 h1 {font-size:23pt}
 .toolbar {display:none}
 .stage {padding:14px;min-height:0;print-color-adjust:exact}
 .viewport {width:min(100%,calc(95mm * var(--ratio)))}
 .layout {display:block}
 .drawing,.assessment h2 {break-inside:avoid}
 .facts {padding-block:8px}
 .assessment h2,.size {display:inline-block;margin:0 12px 6px 0}
 .status {padding:3px 0}
 ol {display:grid;grid-template-columns:1fr 1fr 1fr;gap:0 14px}
 li {padding:8px 0;gap:7px;font-size:10pt}
 li span,li strong {font-size:9pt}
 .notes {gap:20px;grid-template-columns:1fr 45%;margin-top:16px;padding-block:16px;font-size:10pt}
 td,th {font-size:9pt;padding:6px 0}
 footer {padding-block:9px}
}
`;
