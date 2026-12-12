import { describe, expect, it } from 'vitest';
import { stairWarnings } from '../src/model/project';
import { parseAscii } from '../src/parser';
import { THEMES } from '../src/render/themes';
import { SAMPLES } from '../src/samples';
import { projectFromJson } from '../src/storage/projects';

describe('example projects', () => {
  it('has the five agreed examples', () => {
    expect(SAMPLES.map((s) => s.id)).toEqual(['abbey', 'cave', 'tower', 'tavern', 'boss']);
  });

  for (const s of SAMPLES) {
    describe(s.id, () => {
      const project = projectFromJson(s.json);
      const models = project.levels.map((l) => parseAscii(l.ascii));

      it('loads, with a known style and a thumbnail', () => {
        expect(project.name.length).toBeGreaterThan(0);
        expect(THEMES.map((t) => t.id)).toContain(project.themeId);
        expect(s.thumb).toMatch(/\.webp/);
      });

      it('parses every level without warnings', () => {
        models.forEach((m, i) => {
          expect(m.warnings.map((w) => w.message), `level ${i + 1}`).toEqual([]);
          expect(stairWarnings(models, i + 1).map((w) => w.message), `level ${i + 1} stairs`).toEqual([]);
        });
      });

      it('styles and props only rooms that exist, with props inside their room', () => {
        project.levels.forEach((l, i) => {
          const rooms = new Map(models[i]!.rooms.map((r) => [r.key, r]));
          for (const key of Object.keys(l.roomStyles)) expect(rooms.has(key), `style for ${key}`).toBe(true);
          for (const p of l.props) {
            const r = p.room == null ? undefined : rooms.get(p.room);
            expect(r, `prop ${p.id} (${p.kind}) room ${p.room}`).toBeDefined();
            expect(p.x).toBeGreaterThan(0);
            expect(p.y).toBeGreaterThan(0);
            expect(p.x, `${p.id} x`).toBeLessThan(r!.bounds.w);
            expect(p.y, `${p.id} y`).toBeLessThan(r!.bounds.h);
          }
        });
      });
    });
  }

  it('includes a battle-map room in the boss example', () => {
    const boss = projectFromJson(SAMPLES.find((s) => s.id === 'boss')!.json);
    expect(Object.values(boss.levels[0]!.roomStyles).some((st) => st.battleMap)).toBe(true);
  });
});
