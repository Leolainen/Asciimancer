// Dev-only: render the sample dungeon full size, e.g. /dev/render.html?theme=parchment&mode=player
import sample from '../tests/fixtures/sample.txt?raw';
import { loadMapFonts } from '../src/fonts';
import { toPlaced, type Prop } from '../src/model/props';
import { parseAscii } from '../src/parser';
import { DEFAULT_RENDER, mapPixelSize, renderMap, themeById } from '../src/render';

await loadMapFonts();
const q = new URLSearchParams(location.search);
const model = parseAscii(q.get('ascii') ?? sample);
const opts = {
  ...DEFAULT_RENDER,
  pxPerSquare: Number(q.get('px') ?? 40),
  mode: (q.get('mode') ?? 'gm') as 'gm' | 'player',
  playerLabels: (q.get('labels') ?? 'none') as 'none' | 'numbers',
  showNotes: q.has('notes'),
};
const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const size = mapPixelSize(model, opts);
canvas.width = size.width;
canvas.height = size.height;
const styles = q.get('styles') ? JSON.parse(q.get('styles')!) : {};
const props: Prop[] = q.get('props') ? JSON.parse(q.get('props')!) : [];
renderMap(
  canvas.getContext('2d')!,
  model,
  themeById(q.get('theme') ?? 'ink'),
  { ...opts, selectedRoom: q.has('sel') ? Number(q.get('sel')) : null },
  styles,
  { props: props.flatMap((p) => toPlaced(model, p) ?? []), selectedProp: q.get('selprop') },
);
document.title = 'done';
