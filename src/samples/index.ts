/**
 * Example projects for "New from example…". Each is a normal project .json (edit it in the app and
 * export it to change one), with a thumbnail made by `npm run samples`.
 */

import abbey from './abbey.json?raw';
import boss from './boss.json?raw';
import cave from './cave.json?raw';
import tavern from './tavern.json?raw';
import tower from './tower.json?raw';
import abbeyThumb from './thumbs/abbey.webp';
import bossThumb from './thumbs/boss.webp';
import caveThumb from './thumbs/cave.webp';
import tavernThumb from './thumbs/tavern.webp';
import towerThumb from './thumbs/tower.webp';

export interface Sample {
  id: string;
  /** What the example shows off, in a few words. */
  description: string;
  /** The project file's text (`projectFromJson` reads it). */
  json: string;
  /** Thumbnail image URL. */
  thumb: string;
}

export const SAMPLES: readonly Sample[] = [
  { id: 'abbey', description: 'A walled abbey with a garden cloister: room styles and props.', json: abbey, thumb: abbeyThumb },
  { id: 'cave', description: 'Natural caves with uneven walls, a pool and a bandit camp.', json: cave, thumb: caveThumb },
  { id: 'tower', description: 'Three floors linked by stairs: levels and a library of shelves.', json: tower, thumb: towerThumb },
  { id: 'tavern', description: 'An inn with a yard: furniture, wooden walls and floors.', json: tavern, thumb: tavernThumb },
  {
    id: 'boss',
    description: 'One big encounter room, made for printing as a battle map.',
    json: boss,
    thumb: bossThumb,
  },
];
