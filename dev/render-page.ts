// Dev-only: render the sample dungeon full size, e.g. /dev/render.html?theme=parchment&mode=player
import sample from '../tests/fixtures/sample.txt?raw';
import { loadMapFonts } from '../src/fonts';
import { toPlaced, type Prop } from '../src/model/props';
import { parseAscii } from '../src/parser';
import { projectFromJson } from '../src/storage/projects';
import { DEFAULT_RENDER, mapPixelSize, renderMap, themeById } from '../src/render';

await loadMapFonts();
const q = new URLSearchParams(location.search);
// `sample=<id>&level=<n>`: an example project (src/samples), with its own style, room styles and props.
// Loaded directly (not via src/samples/index.ts), so this works before the thumbnails exist.
const sampleFiles = import.meta.glob<string>('../src/samples/*.json', { query: '?raw', import: 'default', eager: true });
const example = q.get('sample') ? sampleFiles[`../src/samples/${q.get('sample')}.json`] : undefined;
if (q.get('sample') && !example) throw new Error(`No sample ${q.get('sample')}`);
const project = example ? projectFromJson(example) : null;
const lvl = project?.levels[Number(q.get('level') ?? 1) - 1];
// `ascii`: map text; `asciiUrl`: fetch the map from a URL (scripts/shots.mjs serves files this way).
const text = lvl ? lvl.ascii : q.get('asciiUrl') ? await (await fetch(q.get('asciiUrl')!)).text() : (q.get('ascii') ?? sample);
const model = parseAscii(text);
const opts = {
  ...DEFAULT_RENDER,
  pxPerSquare: Number(q.get('px') ?? 40),
  mode: (q.get('mode') ?? 'gm') as 'gm' | 'player',
  showNotes: q.has('notes'),
  playerLabels: (q.get('labels') ?? project?.playerLabels ?? 'none') as 'none' | 'numbers',
  level: Number(q.get('level') ?? 1),
};
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const size = mapPixelSize(model, opts);
canvas.width = size.width;
canvas.height = size.height;
const styles = lvl ? lvl.roomStyles : q.get('styles') ? JSON.parse(q.get('styles')!) : {};
const props: Prop[] = lvl ? lvl.props : q.get('props') ? JSON.parse(q.get('props')!) : [];
renderMap(
  canvas.getContext('2d')!,
  model,
  themeById(q.get('theme') ?? project?.themeId ?? 'ink'),
  { ...opts, selectedRoom: q.has('sel') ? Number(q.get('sel')) : null },
  styles,
  { props: props.flatMap((p) => toPlaced(model, p) ?? []), selectedProp: q.get('selprop') },
);
document.title = 'done';
