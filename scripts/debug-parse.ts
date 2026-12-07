import { readFileSync } from 'node:fs';
import { parseAscii, modelToDebugAscii } from '../src/parser';
const m = parseAscii(readFileSync(process.argv[2]!, 'utf8'));
console.log(modelToDebugAscii(m));
console.log('scale', m.scale, 'size', m.width, 'x', m.height);
for (const r of m.rooms) console.log(r.key.padEnd(18), '|', r.number, '|', r.name, '|', r.notes.join(' / '), '|', r.cellCount, JSON.stringify(r.bounds));
console.log('features', m.features.map(f => `${f.kind}@${f.x},${f.y}${f.roomId!=null?' r'+m.rooms[f.roomId]!.key:''}`).join('; '));
console.log(m.warnings.length ? 'warnings:\n- ' + m.warnings.join('\n- ') : 'warnings: none');
