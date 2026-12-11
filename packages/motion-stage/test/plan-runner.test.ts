import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLAN_RUNNER_NAMES, installPlanRunner, keyedValue, planEase } from '../src/runtime/plan.ts';
import type { PlanDeps, PlanGround, ThingPlace } from '../src/runtime/plan.ts';

const near = (a: number, b: number, within = 1e-9): void => assert.ok(Math.abs(a - b) <= within, `${a} is not ${b}`);

interface FakeCanvas {
  scaled: number[];
  canvas: { id: number };
  scale(x: number, y: number): void;
}

function setUp(scenes: unknown[] = []): { global: Record<string, unknown>; painted: FakeCanvas[]; deps: PlanDeps } {
  const painted: FakeCanvas[] = [];
  const deps: PlanDeps = {
    hex: (css) => (css === 'var(--main)' ? '#112233' : css === 'var(--sky)' ? '#000000' : '#ffffff'),
    mix: (a, b, k) => `mix(${String(a)},${String(b)},${k.toFixed(2)})`,
    canvas: () => {
      const made: FakeCanvas = {
        scaled: [],
        canvas: { id: painted.length },
        scale(x) {
          this.scaled.push(x);
        },
      };
      painted.push(made);
      return made as unknown as CanvasRenderingContext2D;
    },
    kit: () => ({ W: 1920, H: 1080, json: (name) => (name === 'scenes.json' ? { scenes } : null) }),
  };
  const global: Record<string, unknown> = {};
  installPlanRunner(global, deps);
  return { global, painted, deps };
}

type Runner = Record<string, (...args: unknown[]) => unknown> & { plan?: unknown };

test('eases: hold, linear, unknown names, and in/out/inOut curves', () => {
  assert.equal(planEase('hold', 0.7), 0);
  assert.equal(planEase('linear', 0.3), 0.3);
  assert.equal(planEase('wobble', 0.3), 0.3);
  near(planEase('inQuad', 0.5), 0.25);
  near(planEase('outQuad', 0.5), 0.75);
  near(planEase('inOutCubic', 0.25), 0.0625);
  near(planEase('inOutCubic', 0.75), 0.9375);
  near(planEase('inSine', 1), 1);
  near(planEase('inExpo', 0), 0);
  assert.ok(planEase('inBack', 0.2) < 0, 'Back pulls back first');
});

test('a keyed track is read between keys and held at its ends', () => {
  const via = { ease: planEase, col: (v: unknown) => v };
  const mix: PlanDeps['mix'] = (a, b, k) => `${String(a)}>${String(b)}@${k}`;
  assert.equal(keyedValue(5, 3, via, mix), 5);
  const track = [[0, 10, 'linear'], [2, 30]] as const;
  assert.equal(keyedValue(track, -1, via, mix), 10);
  assert.equal(keyedValue(track, 1, via, mix), 20);
  assert.equal(keyedValue(track, 2, via, mix), 30);
  assert.equal(keyedValue(track, 9, via, mix), 30);
  assert.equal(keyedValue([[0, 'a', 'linear'], [4, 'b']], 1, via, mix), 'a>b@0.25');
});

test('a plain object set on W inherits the runner, unlisted, and keeps what it holds', () => {
  const { global } = setUp();
  assert.equal(global.W, undefined);
  global.W ||= { beat: 0.5 };
  const W = global.W as Runner;
  assert.equal(W.beat, 0.5);
  for (const name of PLAN_RUNNER_NAMES) assert.equal(typeof W[name], 'function', name);
  assert.deepEqual(Object.keys(W), ['beat']);
  global.W ||= { other: 1 };
  assert.equal(global.W, W, 'W ||= {} leaves a W that is set');
});

test('anything but a plain extensible object is kept as it is', () => {
  const { global } = setUp();
  class Own {}
  const own = new Own();
  global.W = own;
  assert.equal(Object.getPrototypeOf(global.W), Own.prototype);
  const frozen = Object.freeze({});
  global.W = frozen;
  assert.equal(Object.getPrototypeOf(global.W), Object.prototype);
  global.W = 3;
  assert.equal(global.W, 3);
});

test('a film’s own W.ease shapes W.key; palette names become colors', () => {
  const { global } = setUp();
  global.W = {};
  const W = global.W as Runner;
  assert.equal(W.key?.([[0, 0, 'inQuad'], [1, 10]], 0.5), 2.5);
  assert.equal(W.col?.('main'), '#112233');
  assert.equal(W.col?.('#abcdef'), '#abcdef');
  assert.equal(W.key?.([[0, 'main', 'linear'], [2, 'sky']], 1), 'mix(#112233,#000000,0.50)');
  W.ease = () => 1;
  assert.equal(W.key?.([[0, 0, 'inQuad'], [1, 10]], 0.5), 10);
});

test('the camera settles a small jump from the scene before on the same set', () => {
  const { global } = setUp([{ id: 'a', dur: 4 }, { id: 'b', dur: 5 }, { id: 'c', dur: 5 }]);
  global.W = {
    plan: {
      scenes: [
        { id: 'a', set: 'room', cam: { x: [[0, 0], [4, 100]] } },
        { id: 'b', set: 'room', cam: { x: 60 } },
        { id: 'c', set: 'yard', cam: { x: 0 } },
      ],
    },
  };
  const W = global.W as Runner;
  const cam = (id: string, t: number): { x: number; zoom: number } => W.cam?.(id, t) as { x: number; zoom: number };
  near(cam('b', 0).x, 100);
  near(cam('b', 1.5).x, 80);
  near(cam('b', 3).x, 60);
  near(cam('c', 0).x, 0);
  assert.throws(() => cam('gone', 0), { name: 'TypeError', message: /W\.cam: W\.plan\.scenes has no scene with the id gone, so its entry is undefined/ });
});

test('W.run makes a row per thing and draws each in its place, camera and depth applied', () => {
  const { global } = setUp([{ id: 'field', dur: 6 }]);
  global.W = {
    plan: {
      scenes: [
        {
          id: 'field',
          cam: { x: 100, zoom: 2 },
          things: [
            { id: 'mill', label: 'Windmill', on: 'ground', at: [960, 540, 100, 200], depth: 1, color: 'main' },
            { id: 'late', at: [0, 0, 10, 10], in: 3 },
          ],
        },
      ],
    },
  };
  const made: Array<{ name: string; how: unknown; drawn: ThingPlace[] }> = [];
  const bg: PlanGround = {
    thing(name, how) {
      const row = { name, how, drawn: [] as ThingPlace[] };
      made.push(row);
      return (place) => row.drawn.push(place);
    },
  };
  const W = global.W as Runner;
  const render = W.run?.({ W: 1920, H: 1080, json: () => null }, 'field', bg, {}) as (t: number) => void;
  assert.deepEqual(
    made.map((row) => [row.name, row.how]),
    [
      ['field-mill', { label: 'Windmill', on: 'ground' }],
      ['field-late', { label: undefined, on: undefined }],
    ],
  );
  render(1);
  const mill = made[0]?.drawn[0];
  assert.ok(mill);
  // depth 1 follows the camera by half: zoom 1.5, moved left by 50.
  near(mill.x, 960 - 50 * 1.5);
  near(mill.w, 150);
  near(mill.h, 300);
  assert.equal(mill.color, '#112233');
  assert.equal(mill.t, 1);
  assert.equal(made[1]?.drawn.length, 0, 'not drawn before its in');
  render(4);
  assert.equal(made[1]?.drawn[0]?.t, 1);
});

test('a thing with no at list says what is missing', () => {
  const { global } = setUp([{ id: 's', dur: 2 }]);
  global.W = { plan: { scenes: [{ id: 's', things: [{ id: 'kite' }] }] } };
  const W = global.W as Runner;
  const render = W.run?.({ W: 1920, H: 1080, json: () => null }, 's', { thing: () => () => undefined }) as (t: number) => void;
  assert.throws(() => render(0), { message: 'W.run: the thing kite of the scene s has no at list, so its place is undefined' });
});

test('W.layer paints once per pixel scale and keeps it on W.painted', () => {
  const { global, painted } = setUp();
  global.W = {};
  const W = global.W as Runner;
  let draws = 0;
  const draw = (): void => {
    draws++;
  };
  const a = W.layer?.('sky', { px: 1 }, 100, 50, draw);
  const b = W.layer?.('sky', { px: 1 }, 100, 50, draw);
  assert.equal(a, b);
  assert.equal(draws, 1);
  W.layer?.('sky', { px: 2 }, 100, 50, draw);
  assert.equal(draws, 2);
  assert.deepEqual(
    painted.map((c) => c.scaled),
    [[1], [2]],
  );
  assert.ok((W as { painted?: unknown }).painted instanceof Map);
});
