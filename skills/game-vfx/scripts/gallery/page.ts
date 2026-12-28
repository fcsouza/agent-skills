/** Markup and styles of the gallery page. The script is client.ts. */

const STYLE = `
:root { color-scheme: dark; --bg:#151619; --raise:#1d1f24; --line:#2b2e36; --text:#e9eaee; --muted:#969cab; --accent:#8b93ff; --impact:#ff6257; --stop:#e6a93c; --ok:#43c67a; }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--text); font:13px/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif; font-variant-numeric: tabular-nums; }
button, select, input { font:inherit; color:inherit; }
button { background:var(--raise); border:1px solid var(--line); border-radius:6px; padding:4px 10px; cursor:pointer; }
button:hover { border-color:#454a57; }
select, input[type=number] { background:var(--raise); border:1px solid var(--line); border-radius:6px; padding:4px 8px; min-width:0; }
:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
[hidden] { display:none !important; }
h1, h2, h3, p { margin:0; }
header { display:flex; flex-wrap:wrap; align-items:center; gap:8px 16px; min-height:53px; padding:10px 20px; border-bottom:1px solid var(--line); }
header h1 { font-size:14px; font-weight:600; }
#folder { color:var(--muted); }
.spacer { flex:1; }
.segmented { display:inline-flex; background:var(--raise); border:1px solid var(--line); border-radius:7px; padding:2px; }
.segmented button { background:none; border:0; border-radius:5px; padding:3px 10px; color:var(--muted); }
.segmented button[aria-pressed=true] { background:#343843; color:var(--text); }
label.check { display:inline-flex; align-items:center; gap:6px; cursor:pointer; }
input[type=checkbox] { accent-color:var(--accent); margin:0; width:14px; height:14px; }
main { display:grid; grid-template-columns:minmax(0,5fr) minmax(0,7fr); align-items:start; }
#grid { display:grid; align-content:start; grid-template-columns:repeat(auto-fill, minmax(250px, 1fr)); gap:16px; padding:20px; }
.card { display:flex; flex-direction:column; padding:0; background:none; border:0; border-radius:8px; text-align:left; min-width:0; }
.screen { display:block; height:272px; border-radius:8px; overflow:hidden; box-shadow:0 0 0 1px var(--line); }
.card:hover .screen { box-shadow:0 0 0 1px #5a6070; }
.card[aria-pressed=true] .screen { box-shadow:0 0 0 2px var(--accent); }
.screen canvas { display:block; width:100%; height:100%; }
.label { display:flex; justify-content:space-between; gap:12px; padding:8px 2px 0; }
.label b { font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.label .meta { color:var(--muted); white-space:nowrap; }
.broken .screen { background:var(--raise); }
.card.broken .meta, #stageError, #spriteError, .error { color:var(--impact); }
.card pre { margin:0; padding:12px; height:100%; overflow:auto; white-space:pre-wrap; overflow-wrap:anywhere; font:12px/1.5 ui-monospace, Menlo, monospace; color:var(--text); }
#empty { padding:40px 20px; color:var(--muted); }
#panel { position:sticky; top:0; max-height:100vh; overflow:auto; border-left:1px solid var(--line); padding:16px 20px 32px; min-width:0; min-height:calc(100vh - 53px); }
.title { display:flex; flex-wrap:wrap; align-items:baseline; gap:4px 14px; margin-bottom:12px; }
h2 { font-size:22px; font-weight:600; letter-spacing:-0.015em; }
#facts, .muted { color:var(--muted); }
#stageError, #spriteError { white-space:pre-wrap; overflow-wrap:anywhere; }
#stageError:not(:empty) { margin-bottom:12px; }
.stagebox { position:relative; border-radius:10px; overflow:hidden; box-shadow:0 0 0 1px var(--line); height:clamp(280px, 56vh, 620px); }
#stage { display:block; width:100%; height:100%; }
#zoom { position:absolute; right:10px; bottom:8px; padding:0 6px; border-radius:4px; background:rgba(21,22,25,0.82); color:var(--text); font-size:12px; }
.transport { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:12px 0 10px; }
.transport .key { min-width:34px; }
#play { min-width:68px; }
#readout { margin-left:auto; color:var(--muted); }
#track { position:relative; height:28px; border-radius:6px; background:var(--raise); margin:0 1px; }
#track i { position:absolute; top:0; bottom:0; pointer-events:none; }
#track .run { top:10px; bottom:10px; background:#444957; border-radius:2px; }
#track .windup, #legend .windup { background:repeating-linear-gradient(135deg, #6d7385 0 2px, transparent 2px 6px); }
#track .stop, #legend .stop { background:rgba(230,169,60,0.45); }
#track .impact { width:2px; margin-left:-1px; background:var(--impact); }
#playhead { position:absolute; top:-4px; bottom:-4px; width:2px; margin-left:-1px; background:var(--text); pointer-events:none; }
#scrub { position:absolute; inset:0; width:100%; height:100%; margin:0; opacity:0; cursor:ew-resize; }
#track:focus-within { outline:2px solid var(--accent); outline-offset:3px; }
#cues { position:relative; margin-top:6px; color:var(--muted); font-size:12px; }
#cues span { position:absolute; white-space:nowrap; line-height:16px; padding-left:5px; border-left:1px solid var(--muted); }
#cues span.end { transform:translateX(-100%); padding:0 5px 0 0; border-left:0; border-right:1px solid var(--muted); }
#legend { display:flex; flex-wrap:wrap; gap:4px 16px; margin-top:10px; color:var(--muted); font-size:12px; }
#legend i { display:inline-block; width:12px; height:10px; margin-right:6px; }
#legend .impact { width:2px; background:var(--impact); }
.settings { display:grid; grid-template-columns:repeat(auto-fit, minmax(250px, 1fr)); gap:24px 32px; margin-top:24px; padding-top:20px; border-top:1px solid var(--line); align-content:start; }
.settings section { display:flex; flex-direction:column; gap:10px; min-width:0; align-self:start; }
h3 { font-size:13px; font-weight:600; }
#layers { align-self:flex-start; }
.row { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.row > span:first-child { color:var(--muted); }
.row select { flex:0 1 180px; }
.row input[type=number] { width:96px; }
.seed { display:flex; gap:8px; }
.checks { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
.ramphead { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:6px; }
.ramphead span { color:var(--muted); }
.swatches { display:flex; }
input[type=color] { flex:1; min-width:0; height:28px; padding:0; border:0; background:none; cursor:pointer; }
input[type=color]::-webkit-color-swatch-wrapper { padding:0; }
input[type=color]::-webkit-color-swatch { border:0; border-radius:0; }
input[type=color]:first-child::-webkit-color-swatch { border-radius:5px 0 0 5px; }
input[type=color]:last-child::-webkit-color-swatch { border-radius:0 5px 5px 0; }
#check { display:flex; flex-direction:column; gap:6px; overflow-wrap:anywhere; }
#check.ok .result { color:var(--ok); }
#check.bad .result { color:var(--impact); }
.warn { color:var(--stop); }
#ramps, #params { display:flex; flex-direction:column; gap:10px; }
#params:empty { display:none; }
#panel.broken .stagebox, #panel.broken .transport, #panel.broken .time, #panel.broken .only { display:none; }
@media (max-width: 999px) {
  main { display:flex; flex-direction:column; align-items:stretch; }
  #panel { position:static; min-height:0; max-height:none; border-left:0; padding:16px 14px 24px; }
  #grid { grid-template-columns:none; grid-auto-flow:column; grid-auto-columns:132px; gap:12px; overflow-x:auto; scroll-snap-type:x proximity; scroll-padding:14px; padding:14px; border-bottom:1px solid var(--line); }
  .card { scroll-snap-align:start; }
  .screen { height:132px; }
  .label { flex-direction:column; gap:0; padding-top:6px; }
  .stagebox { height:clamp(260px, 48vh, 460px); }
  header { padding:10px 14px; }
  header .spacer { display:none; }
}
@media (pointer: coarse) {
  button, select, input[type=number] { min-height:36px; }
  .segmented button { min-height:32px; }
  #track { height:36px; }
}
`;

const BODY = `
<header>
  <h1>VFX gallery</h1>
  <span id="folder"></span>
  <span class="spacer"></span>
  <span class="segmented" id="background" role="group" aria-label="Background">
    <button type="button" value="dark" aria-pressed="true">Dark</button><button type="button" value="mid" aria-pressed="false">Mid</button><button type="button" value="light" aria-pressed="false">Light</button><button type="button" value="checker" aria-pressed="false">Checker</button>
  </span>
  <label class="check"><input type="checkbox" id="calm"> Reduce flashes</label>
  <button type="button" id="previews">Pause previews</button>
</header>
<p id="empty" hidden>No effect files in this folder yet. Save one here and it appears.</p>
<main>
  <nav id="grid" aria-label="Effects"></nav>
  <section id="panel" aria-label="Chosen effect">
    <div class="title"><h2 id="name"></h2><p id="facts"></p></div>
    <p id="stageError" role="alert"></p>
    <div class="stagebox"><canvas id="stage" aria-label="Effect stage"></canvas><span id="zoom" title="Screen pixels per art pixel"></span></div>
    <div class="transport">
      <button type="button" class="key" id="back" aria-label="Back one tick">&#8249;</button>
      <button type="button" id="play">Pause</button>
      <button type="button" class="key" id="next" aria-label="Forward one tick">&#8250;</button>
      <span class="segmented" id="speed" role="group" aria-label="Speed">
        <button type="button" value="1" aria-pressed="true">1x</button><button type="button" value="0.5" aria-pressed="false">0.5x</button><button type="button" value="0.25" aria-pressed="false">0.25x</button>
      </span>
      <span id="readout"></span>
    </div>
    <div class="time">
      <div id="track"><span id="playhead"></span><input type="range" id="scrub" step="1" aria-label="Time in ticks"></div>
      <div id="cues"></div>
      <div id="legend"></div>
    </div>
    <div class="settings">
      <section class="only">
        <h3>View</h3>
        <span class="segmented" id="layers" role="group" aria-label="Layers">
          <button type="button" value="both" aria-pressed="true">Both</button><button type="button" value="colour" aria-pressed="false">Colour only</button><button type="button" value="emission" aria-pressed="false">Emission only</button>
        </span>
        <div class="checks">
          <label class="check"><input type="checkbox" id="mirror"> Mirror</label>
          <label class="check"><input type="checkbox" id="hitStop"> Hit stop</label>
          <label class="check"><input type="checkbox" id="shake"> Shake</label>
        </div>
        <label class="row"><span>Seed</span><span class="seed"><input type="number" id="seed" min="0" step="1" value="1"><button type="button" id="reseed">Next</button></span></label>
        <div id="character" hidden>
          <section>
            <h3>Character</h3>
            <label class="row"><span>Sprite</span><select id="who"></select></label>
            <label class="row"><span>Clip</span><select id="clip"></select></label>
            <label class="row"><span>Fires on</span><select id="event"></select></label>
            <label class="row"><span>Attached to</span><select id="socket"></select></label>
            <p id="spriteError"></p>
          </section>
        </div>
      </section>
      <section class="only">
        <h3>Colours</h3>
        <div id="ramps"></div>
        <div id="params"></div>
      </section>
      <section>
        <h3>Check, with the file's own colours and settings</h3>
        <div id="check" aria-live="polite"></div>
      </section>
    </div>
  </section>
</main>`;

export const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>VFX gallery</title><link rel="icon" href="data:,"><style>${STYLE}</style></head><body>${BODY}<script type="module" src="/app.js"></script></body></html>`;
