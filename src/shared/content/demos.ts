// Exercise demos: one rep of each starter exercise, as a start and an end position, plus the few things worth knowing.
// Kept apart from the app's code so the wording can be edited on its own (and, one day, from a content editor).
import type { Pose, Pt, View } from './figure.ts';

type Part = 'hand' | 'hand2' | 'foot' | 'foot2' | 'hip' | 'shoulder';
export type Prop =
  /** Something that stays put: a bench, seat or pad. */
  | { k: 'box'; x: number; y: number; w: number; h: number }
  /** A weight held or resting on a part of the body. */
  | { k: 'weight'; at: Part; r: number; off?: Pt }
  /** A cable from a fixed pulley to a hand or foot. */
  | { k: 'cable'; from: Pt; to: Part }
  /** A bar across both hands (front view). */
  | { k: 'bar'; from: Part; to: Part }
  /** A flat plate or handle centred on a part of the body (a footplate, say). */
  | { k: 'pad'; at: Part; w: number; h: number };

export interface Demo {
  view: View;
  /** Start and end of one rep. */
  a: Pose;
  b: Pose;
  props: Prop[];
  /** Where you should feel it. */
  feel: string;
  /** A position held rather than moved through (the plank). */
  hold?: boolean;
  /** Always shown as its start and end pictures, never played (Team and Racket sport's outward turns, 22 Dec): a turn
   *  of the forearm passes end-on mid-rep, which the figure can't draw without the forearm shrinking. The side-lying
   *  one is drawn lying from the side, the shoulders and hips one behind the other (the figure has no side-lying view). */
  still?: true;
  /** Two or three points that matter most. */
  points: string[];
}

const DEMOS: Record<string, Demo> = {
  hipthrust: {
    view: 'side',
    a: { hip: [40, 84], t: -55, hand: [20, 14], foot: [64, 90], elbowDir: [0, -1] },
    b: { hip: [44, 69], t: -92, hand: [24, -1], foot: [64, 90], elbowDir: [0, -1] },
    props: [
      { k: 'box', x: 4, y: 70, w: 20, h: 20 },
      { k: 'weight', at: 'hip', r: 5, off: [0, -5] },
    ],
    feel: 'Your glutes, at the top of each rep.',
    points: [
      'Upper back on the bench edge, feet flat, shins upright at the top.',
      'Tuck your chin and push through your heels until your body is flat from knees to shoulders.',
      'Squeeze for a second at the top; don’t arch your lower back to get higher.',
    ],
  },
  rdl: {
    view: 'side',
    a: { hip: [50, 52.5], t: 0, hand: [2, 26], foot: [53, 90] },
    b: { hip: [34, 58], t: 70, hand: [0, 26], foot: [53, 90] },
    props: [{ k: 'weight', at: 'hand', r: 5 }],
    feel: 'The backs of your legs (hamstrings) and glutes.',
    points: [
      'Push your hips back with soft knees; the bar slides down close to your legs.',
      'Keep your back flat. Stop when your hamstrings feel tight, usually around mid-shin.',
      'Stand up by driving your hips forward.',
    ],
  },
  legpress: {
    view: 'side',
    a: { hip: [36, 66], t: -60, hand: [16, 20], foot: [57, 49], kneeDir: [0, -1] },
    b: { hip: [36, 66], t: -60, hand: [16, 20], foot: [65, 43], kneeDir: [0, -1] },
    props: [
      { k: 'box', x: 8, y: 66, w: 36, h: 8 },
      { k: 'pad', at: 'foot', w: 4, h: 18 },
    ],
    feel: 'The fronts of your thighs and your glutes.',
    points: [
      'Feet flat, shoulder-width and high on the plate.',
      'Lower until your knees reach about 90 degrees, without your lower back lifting off the seat.',
      'Push through your whole foot; stop just short of locking your knees.',
    ],
  },
  abduction: {
    view: 'front',
    a: {
      hip: [50, 66],
      t: 0,
      hand: [-3, 23],
      hand2: [3, 23],
      foot: [42, 90],
      foot2: [58, 90],
      knee: [42, 72],
      knee2: [58, 72],
      elbowDir: [-1, 0.6],
      elbowDir2: [1, 0.6],
    },
    b: {
      hip: [50, 66],
      t: 0,
      hand: [-3, 23],
      hand2: [3, 23],
      foot: [32, 90],
      foot2: [68, 90],
      knee: [30, 72],
      knee2: [70, 72],
      elbowDir: [-1, 0.6],
      elbowDir2: [1, 0.6],
    },
    props: [{ k: 'box', x: 34, y: 64, w: 32, h: 8 }],
    feel: 'The outsides of your hips.',
    points: [
      'Lean slightly forward and hold the handles.',
      'Push your knees out smoothly, pause, then let them come back slowly.',
      'Don’t let the weights slam between reps.',
    ],
  },
  adduction: {
    view: 'front',
    a: {
      hip: [50, 66],
      t: 0,
      hand: [-3, 23],
      hand2: [3, 23],
      foot: [32, 90],
      foot2: [68, 90],
      knee: [30, 72],
      knee2: [70, 72],
      elbowDir: [-1, 0.6],
      elbowDir2: [1, 0.6],
    },
    b: {
      hip: [50, 66],
      t: 0,
      hand: [-3, 23],
      hand2: [3, 23],
      foot: [42, 90],
      foot2: [58, 90],
      knee: [42, 72],
      knee2: [58, 72],
      elbowDir: [-1, 0.6],
      elbowDir2: [1, 0.6],
    },
    props: [{ k: 'box', x: 34, y: 64, w: 32, h: 8 }],
    feel: 'The insides of your thighs.',
    points: [
      'Sit tall with your back against the pad.',
      'Squeeze your knees together, pause, then open slowly under control.',
      'Only go as wide as feels comfortable.',
    ],
  },
  kickback: {
    view: 'side',
    a: { hip: [48, 53], t: 35, hand: [12, 14], foot: [46, 88], foot2: [54, 90], elbowDir: [0, 1] },
    b: { hip: [48, 53], t: 35, hand: [12, 14], foot: [18, 76], foot2: [54, 90], elbowDir: [0, 1] },
    props: [{ k: 'cable', from: [94, 88], to: 'foot' }],
    feel: 'The glute of the leg that moves.',
    points: [
      'Hold the machine, lean forward a little and brace your stomach.',
      'Kick the leg back and slightly up, leading with your heel.',
      'Stop before your lower back arches; the hips stay square.',
    ],
  },
  facepull: {
    view: 'side',
    a: { hip: [42, 53], t: -5, hand: [26, -2], elbowDir: [-1, -0.4], foot: [46, 90], foot2: [36, 90] },
    b: { hip: [42, 53], t: -5, hand: [8, -8], elbowDir: [-1, -0.4], foot: [46, 90], foot2: [36, 90] },
    props: [{ k: 'cable', from: [96, 24], to: 'hand' }],
    feel: 'The backs of your shoulders and upper back.',
    points: [
      'Set the rope at face height; hold it with thumbs pointing back.',
      'Pull towards your face with your elbows high and wide.',
      'Squeeze your shoulder blades together, then return slowly.',
    ],
  },
  latpull: {
    view: 'side',
    a: { hip: [44, 64], t: -12, hand: [4, -26], foot: [66, 90], elbowDir: [1, 0] },
    b: { hip: [44, 64], t: -12, hand: [8, 2], foot: [66, 90], elbowDir: [-0.4, 1] },
    props: [
      { k: 'box', x: 32, y: 64, w: 24, h: 6 },
      { k: 'cable', from: [50, 2], to: 'hand' },
      { k: 'weight', at: 'hand', r: 2.5 },
    ],
    feel: 'The sides of your back (lats).',
    points: [
      'Grip a little wider than your shoulders and lean back slightly.',
      'Pull the bar to your upper chest, driving your elbows down.',
      'Let it rise slowly until your arms are straight.',
    ],
  },
  bbrow: {
    view: 'side',
    a: { hip: [34, 57], t: 45, hand: [0, 26], foot: [50, 90], foot2: [44, 90] },
    b: { hip: [34, 57], t: 45, hand: [-6, 8], foot: [50, 90], foot2: [44, 90], elbowDir: [-0.5, -1] },
    props: [{ k: 'weight', at: 'hand', r: 5 }],
    feel: 'Your upper and middle back.',
    points: [
      'Hinge forward to about 45 degrees with a flat back and soft knees.',
      'Pull the bar to your lower ribs, elbows going back.',
      'Lower slowly without letting your back round.',
    ],
  },
  seatedrow: {
    view: 'side',
    a: { hip: [36, 68], t: 0, hand: [26, 6], foot: [72, 76], elbowDir: [0, 1] },
    b: { hip: [36, 68], t: 0, hand: [7, 11], foot: [72, 76], elbowDir: [-1, 0.3] },
    props: [
      { k: 'box', x: 18, y: 68, w: 34, h: 8 },
      { k: 'cable', from: [96, 64], to: 'hand' },
      { k: 'pad', at: 'foot', w: 3, h: 14 },
    ],
    feel: 'Your middle back, between the shoulder blades.',
    points: [
      'Sit tall with a slight bend in your knees.',
      'Pull the handle to your lower ribs, squeezing your shoulder blades together.',
      'Reach forward slowly without rounding your back.',
    ],
  },
  shoulderpress: {
    view: 'front',
    a: {
      hip: [50, 64],
      t: 0,
      hand: [-4, -4],
      hand2: [4, -4],
      elbowDir: [-1, 0.3],
      elbowDir2: [1, 0.3],
      foot: [42, 90],
      foot2: [58, 90],
      knee: [43, 70],
      knee2: [57, 70],
    },
    b: {
      hip: [50, 64],
      t: 0,
      hand: [-2, -26],
      hand2: [2, -26],
      elbowDir: [-1, 0.3],
      elbowDir2: [1, 0.3],
      foot: [42, 90],
      foot2: [58, 90],
      knee: [43, 70],
      knee2: [57, 70],
    },
    props: [
      { k: 'box', x: 36, y: 64, w: 28, h: 8 },
      { k: 'weight', at: 'hand', r: 3.5 },
      { k: 'weight', at: 'hand2', r: 3.5 },
    ],
    feel: 'Your shoulders and the backs of your arms.',
    points: [
      'Sit tall, dumbbells at shoulder height, wrists over elbows.',
      'Press up until your arms are nearly straight; don’t lean back.',
      'Lower to shoulder height under control.',
    ],
  },
  chestpress: {
    view: 'side',
    a: { hip: [34, 66], t: -10, hand: [6, 6], foot: [56, 90], elbowDir: [-1, 0.5] },
    b: { hip: [34, 66], t: -10, hand: [25, 4], foot: [56, 90], elbowDir: [0, 1] },
    props: [
      { k: 'box', x: 20, y: 66, w: 26, h: 8 },
      { k: 'box', x: 22, y: 34, w: 6, h: 32 },
      { k: 'weight', at: 'hand', r: 2.5 },
    ],
    feel: 'Your chest and the backs of your arms.',
    points: [
      'Handles level with the middle of your chest; back against the pad.',
      'Push forward until your arms are nearly straight.',
      'Return slowly until you feel a light stretch across your chest.',
    ],
  },
  latraise: {
    view: 'front',
    a: {
      hip: [50, 52],
      t: 0,
      hand: [-3, 26],
      hand2: [3, 26],
      foot: [44, 90],
      foot2: [56, 90],
      elbowDir: [-1, 0],
      elbowDir2: [1, 0],
    },
    b: {
      hip: [50, 52],
      t: 0,
      hand: [-26, 3],
      hand2: [26, 3],
      foot: [44, 90],
      foot2: [56, 90],
      elbowDir: [0, -1],
      elbowDir2: [0, -1],
    },
    props: [
      { k: 'weight', at: 'hand', r: 3 },
      { k: 'weight', at: 'hand2', r: 3 },
    ],
    feel: 'The sides of your shoulders.',
    points: [
      'Slight bend in the elbows; lead with your elbows, not your hands.',
      'Raise out to the sides until your arms are level with your shoulders.',
      'Lower slowly; light weights done well beat heavy ones swung.',
    ],
  },
  plank: {
    view: 'side',
    a: { hip: [44.6, 81], t: 78, hand: [12, 12], elbow: [68, 88], foot: [7.7, 89.4], kneeDir: [0, -1] },
    b: { hip: [44.6, 80.6], t: 78, hand: [12, 12], elbow: [68, 88], foot: [7.7, 89.4], kneeDir: [0, -1] },
    hold: true,
    props: [],
    feel: 'Your whole middle: stomach, sides and lower back.',
    points: [
      'Elbows under your shoulders, body in a straight line from head to heels.',
      'Squeeze your glutes and brace as if about to be poked in the stomach.',
      'Breathe steadily. Stop when your hips start to sag.',
    ],
  },
  curl: {
    view: 'side',
    a: { hip: [48, 53], t: 0, hand: [3, 26], foot: [50, 90], foot2: [44, 90], elbowDir: [-0.2, 1] },
    b: { hip: [48, 53], t: 0, hand: [9, 2], foot: [50, 90], foot2: [44, 90], elbowDir: [-0.2, 1] },
    props: [{ k: 'weight', at: 'hand', r: 3 }],
    feel: 'The fronts of your upper arms (biceps).',
    points: [
      'Elbows stay by your sides the whole time.',
      'Curl up without swinging your body.',
      'Lower all the way down, slowly.',
    ],
  },
  bulgarian: {
    view: 'side',
    a: { hip: [48, 55], t: 8, hand: [2, 26], foot: [62, 90], foot2: [16, 68], kneeDir: [1, 0] },
    b: { hip: [44, 68], t: 15, hand: [2, 26], foot: [62, 90], foot2: [16, 68], kneeDir: [1, 0.2] },
    props: [
      { k: 'box', x: 2, y: 70, w: 16, h: 20 },
      { k: 'weight', at: 'hand', r: 3 },
    ],
    feel: 'The front leg: thigh and glute.',
    points: [
      'Back foot laces-down on the bench; most of your weight on the front foot.',
      'Lower straight down until your back knee is close to the floor.',
      'Push up through the front heel.',
    ],
  },
  squat: {
    view: 'side',
    a: { hip: [48, 53], t: 0, hand: [-6, -2], foot: [52, 90], elbowDir: [-1, 1] },
    b: { hip: [40, 70], t: 40, hand: [-6, -2], foot: [52, 90], elbowDir: [-1, 1] },
    props: [{ k: 'weight', at: 'shoulder', r: 4.5, off: [-4, 1] }],
    feel: 'Your thighs and glutes.',
    points: [
      'Feet about shoulder-width, toes turned out a little.',
      'Sit down between your hips, knees in line with your toes, chest up.',
      'Go as low as you can with a flat back, then stand up through your whole foot.',
    ],
  },
  // Calf raises (owner, 17 Dec): the toes stay where they are while the heels lift.
  calf: {
    view: 'side',
    a: { hip: [50, 52.5], t: 0, hand: [0, 26], foot: [50, 90], toe: [56.5, 90], toe2: [56.5, 90] },
    b: { hip: [51.7, 48], t: 0, hand: [0, 26], foot: [51.7, 85.6], toe: [56.5, 90], toe2: [56.5, 90] },
    props: [{ k: 'weight', at: 'hand', r: 4.5 }],
    feel: 'Your calves.',
    points: [
      'A dumbbell in each hand, feet hip-width, weight through the balls of your feet.',
      'Rise as high as you can and pause for a second at the top.',
      'Lower slowly until your heels are back on the floor.',
    ],
  },
  slcalf: {
    view: 'side',
    a: {
      hip: [50, 52.5],
      t: 0,
      hand: [0, 26],
      hand2: [24, 6],
      foot: [50, 90],
      toe: [56.5, 90],
      foot2: [44, 79],
      elbowDir2: [0, 1],
    },
    b: {
      hip: [51.7, 48],
      t: 0,
      hand: [0, 26],
      hand2: [22.3, 10.5],
      foot: [51.7, 85.6],
      toe: [56.5, 90],
      foot2: [45.5, 74.5],
      elbowDir2: [0, 1],
    },
    props: [
      { k: 'box', x: 74, y: 14, w: 4, h: 76 },
      { k: 'weight', at: 'hand', r: 4.5 },
    ],
    feel: 'The calf of the leg you stand on.',
    points: [
      'Hold a wall or rail with your free hand and the dumbbell in the other.',
      'Rise as high as you can on one foot and pause at the top.',
      'Lower slowly all the way, do all your reps, then swap legs.',
    ],
  },
  // Bent-knee calf raises (19 Dec): seated, thighs level, the hips stay on the seat; the toes stay put while the heels
  // lift and the knees rise with them.
  seatedcalf: {
    view: 'side',
    a: { hip: [33, 70], t: 15, hand: [9.8, 22], foot: [52, 90], toe: [58.5, 90], toe2: [58.5, 90], kneeDir: [1, -1] },
    b: {
      hip: [33, 70],
      t: 15,
      hand: [9.55, 18.4],
      foot: [53.7, 85.6],
      toe: [58.5, 90],
      toe2: [58.5, 90],
      kneeDir: [1, -1],
    },
    props: [
      { k: 'box', x: 14, y: 70, w: 24, h: 20 },
      { k: 'pad', at: 'hand', w: 10, h: 3 },
    ],
    feel: 'Your calves, low down near the heel.',
    points: [
      'Sit with the pad snug on your thighs and the balls of your feet on the step.',
      'Lower your heels as far as they go, then rise as high as you can.',
      'Pause at the top; no bouncing at the bottom.',
    ],
  },
  bentcalf: {
    view: 'side',
    a: { hip: [33, 70], t: 15, hand: [9.8, 19.5], foot: [52, 90], toe: [58.5, 90], toe2: [58.5, 90], kneeDir: [1, -1] },
    b: {
      hip: [33, 70],
      t: 15,
      hand: [9.55, 15.9],
      foot: [53.7, 85.6],
      toe: [58.5, 90],
      toe2: [58.5, 90],
      kneeDir: [1, -1],
    },
    props: [
      { k: 'box', x: 14, y: 70, w: 24, h: 20 },
      { k: 'weight', at: 'hand', r: 4 },
    ],
    feel: 'Your calves, low down near the heel.',
    points: [
      'Sit on a bench with your knees bent and a dumbbell resting on each knee.',
      'Rise onto the balls of your feet as high as you can and pause.',
      'Lower slowly until your heels are back on the floor.',
    ],
  },
  // Home-kit plan PR 5 (mockups 7 and 8): the bodyweight demos the figure can draw. Form points only.
  wallpush: {
    view: 'side',
    a: { hip: [41, 54], t: 22, hand: [25, 2.25], foot: [30, 90], elbowDir: [0, 1] },
    b: { hip: [44, 55], t: 32, hand: [18.3, -0.65], foot: [30, 90], elbowDir: [0, 1] },
    props: [{ k: 'box', x: 76, y: 14, w: 3, h: 76 }],
    feel: 'Your chest, shoulders and the backs of your arms.',
    points: [
      'Hands on the wall at shoulder height, a little wider than your shoulders.',
      'Keep your body in one line and lower your chest towards the wall.',
      'Press back to straight arms.',
    ],
  },
  kneepush: {
    view: 'side',
    a: {
      hip: [46.5, 78.25],
      t: 53.5,
      hand: [0, 26],
      knee: [30, 88],
      foot: [11.3, 84],
      toe: [5.2, 81.5],
      toe2: [5.2, 81.5],
      elbowDir: [-0.4, -1],
    },
    b: {
      hip: [48.7, 84.9],
      t: 80.6,
      hand: [-6.7, 9],
      knee: [30, 88],
      foot: [11.3, 84],
      toe: [5.2, 81.5],
      toe2: [5.2, 81.5],
      elbowDir: [-1, -0.6],
    },
    props: [],
    feel: 'Your chest, shoulders and the backs of your arms.',
    points: [
      'Knees on the floor, hands a little wider than your shoulders.',
      'Keep a straight line from head to knees as you lower.',
      'Press back up without letting your hips sag.',
    ],
  },
  pushup: {
    view: 'side',
    a: {
      hip: [44.7, 72.3],
      t: 69.2,
      hand: [0.2, 26],
      foot: [9.2, 85.9],
      toe: [13.5, 90],
      toe2: [13.5, 90],
      elbowDir: [-0.4, -1],
    },
    b: {
      hip: [46.9, 83.5],
      t: 86.3,
      hand: [-3.7, 8],
      foot: [9, 86],
      toe: [13.5, 90],
      toe2: [13.5, 90],
      elbowDir: [-1, -0.6],
    },
    props: [],
    feel: 'Your chest, shoulders and the backs of your arms.',
    points: [
      'Hands a little wider than your shoulders, body in one line from head to heels.',
      'Lower until your chest is a fist’s height from the floor, elbows at about 45 degrees.',
      'Press back up without letting your hips sag.',
    ],
  },
  bwsquat: {
    view: 'side',
    a: { hip: [48, 53], t: 0, hand: [22, 4], foot: [52, 90], elbowDir: [0, 1] },
    b: { hip: [40, 70], t: 40, hand: [22, 0], foot: [52, 90], elbowDir: [0, 1] },
    props: [],
    feel: 'The fronts of your thighs and your glutes.',
    points: [
      'Feet about shoulder-width, toes turned out a little.',
      'Sit down between your hips with a tall chest, knees in line with your toes.',
      'Stand up by pushing through your whole foot.',
    ],
  },
  sitstand: {
    view: 'side',
    a: { hip: [36, 68], t: 30, hand: [10, 18], foot: [56, 90], elbowDir: [0, 1] },
    b: { hip: [50, 53], t: 0, hand: [10, 22], foot: [56, 90], elbowDir: [0, 1] },
    props: [{ k: 'box', x: 18, y: 70, w: 22, h: 20 }],
    feel: 'The fronts of your thighs and your glutes.',
    points: [
      'Sit on a solid chair with no wheels or arms, its back against a wall.',
      'Lean forward a little and stand up, without using your hands if you can.',
      'Sit back down slowly.',
    ],
  },
  bwsplit: {
    view: 'side',
    a: { hip: [46, 55], t: 0, hand: [0, 26], foot: [60, 90], foot2: [28.6, 88.8], toe2: [34, 90], toe: [66.5, 90] },
    b: {
      hip: [45, 69],
      t: 4,
      hand: [0, 26],
      foot: [60, 90],
      foot2: [28, 86],
      toe2: [34, 90],
      toe: [66.5, 90],
      kneeDir2: [0, 1],
    },
    props: [],
    feel: 'The front thigh and its glute.',
    points: [
      'Take a long step, back heel up.',
      'Lower the back knee towards the floor, front shin near upright.',
      'Push through the front foot to come up.',
    ],
  },
  bridge: {
    view: 'side',
    a: { hip: [40, 87], t: -78, hand: [26.5, 1], foot: [62, 90], kneeDir: [0, -1], elbowDir: [0, -1] },
    b: { hip: [44, 74], t: -94, hand: [26.5, 1], foot: [62, 90], kneeDir: [0, -1], elbowDir: [0, -1] },
    props: [],
    feel: 'Your glutes, at the top of each rep.',
    points: [
      'Lie on your back, knees bent, feet flat and hip-width apart.',
      'Push through your heels until your hips are level with your knees and shoulders.',
      'Lower slowly.',
    ],
  },
  towelrow: {
    view: 'side',
    a: { hip: [46, 56], t: 45, hand: [-5, 23], foot: [52, 90], elbowDir: [-1, -0.3] },
    b: { hip: [46, 56], t: 45, hand: [-5, 23], foot: [52, 90], elbowDir: [-1, -0.3] },
    props: [{ k: 'bar', from: 'hand', to: 'foot' }],
    hold: true,
    feel: 'Your upper back and the backs of your shoulders.',
    points: [
      'Stand on the middle of a towel, feet hip-width.',
      'Hinge forward with a flat back and hold both ends.',
      'Pull up hard, elbows back, and hold.',
    ],
  },
  calf2: {
    view: 'side',
    a: { hip: [50, 52.5], t: 0, hand: [0, 26], foot: [50, 90], toe: [56.5, 90], toe2: [56.5, 90] },
    b: { hip: [51.7, 48], t: 0, hand: [0, 26], foot: [51.7, 85.6], toe: [56.5, 90], toe2: [56.5, 90] },
    props: [],
    feel: 'Your calves.',
    points: [
      'Stand tall, a hand on a wall if you need it.',
      'Rise onto the balls of your feet as high as you can and pause.',
      'Lower slowly.',
    ],
  },
  bwslrdl: {
    view: 'side',
    a: { hip: [50, 52.5], t: 0, hand: [0, 26], foot: [53, 90], foot2: [44, 89] },
    b: { hip: [44, 55], t: 78, hand: [0, 26], foot: [53, 90], foot2: [8, 50], kneeDir2: [0, 1] },
    props: [],
    feel: 'The back of the standing leg and its glute.',
    points: [
      'Stand on one leg, a hand near a wall if you need it.',
      'Push your hips back and let the other leg go behind you, back flat.',
      'Stand tall by driving your hips forward.',
    ],
  },
  // Team and Racket sport (22 Dec, the team-racket plan 2.3): the side lunge from the front, feet fixed wide, the hips
  // going down and to one side; the outward shoulder turns as start and end only (`still`), the elbows set directly
  // (the turning one pinned at the side). No drawing for the Pallof press (the cable crosses the line of sight), the side
  // plank or the side-lying raise (seen from the front, the stacked shoulders and hips don't read).
  gobletside: {
    view: 'front',
    a: {
      hip: [50, 56],
      t: 0,
      hand: [8, 10],
      hand2: [-8, 10],
      foot: [30, 90],
      foot2: [70, 90],
      elbowDir: [-1, 1],
      elbowDir2: [1, 1],
      kneeDir: [-1, 0],
      kneeDir2: [1, 0],
    },
    b: {
      hip: [37, 68],
      t: 4,
      hand: [8, 10],
      hand2: [-8, 10],
      foot: [30, 90],
      foot2: [70, 90],
      elbowDir: [-1, 1],
      elbowDir2: [1, 1],
      kneeDir: [-1, 0],
      kneeDir2: [1, 0],
    },
    props: [{ k: 'weight', at: 'hand', r: 4, off: [-1, -1] }],
    feel: 'The thigh and glute of the bent leg, and the inside of the straight one.',
    points: [
      'Feet wide, toes forward, the weight held at your chest.',
      'Sit back and down over one foot, that knee in line with your toes; the other leg stays straight.',
      'Push through the bent leg to come back to the middle.',
    ],
  },
  bwside: {
    view: 'front',
    a: {
      hip: [50, 56],
      t: 0,
      hand: [8, 10],
      hand2: [-8, 10],
      foot: [30, 90],
      foot2: [70, 90],
      elbowDir: [-1, 1],
      elbowDir2: [1, 1],
      kneeDir: [-1, 0],
      kneeDir2: [1, 0],
    },
    b: {
      hip: [37, 68],
      t: 4,
      hand: [8, 10],
      hand2: [-8, 10],
      foot: [30, 90],
      foot2: [70, 90],
      elbowDir: [-1, 1],
      elbowDir2: [1, 1],
      kneeDir: [-1, 0],
      kneeDir2: [1, 0],
    },
    props: [],
    feel: 'The thigh and glute of the bent leg, and the inside of the straight one.',
    points: [
      'Feet wide, toes forward, hands together at your chest.',
      'Sit back and down over one foot, that knee in line with your toes; the other leg stays straight.',
      'Push through the bent leg to come back to the middle.',
    ],
  },
  // Holding a support (review, 22 Dec): its own demo, so it says what its cue says. Both hands rest on a chair back drawn
  // in front, start and end.
  sidesup: {
    view: 'front',
    a: {
      hip: [50, 56],
      t: 0,
      hand: [2, 26],
      hand2: [-2, 26],
      foot: [30, 90],
      foot2: [70, 90],
      elbowDir: [-1, 0],
      elbowDir2: [1, 0],
      kneeDir: [-1, 0],
      kneeDir2: [1, 0],
    },
    b: {
      hip: [37, 68],
      t: 4,
      hand: [13.31, 14.43],
      hand2: [9.35, 13.45],
      foot: [30, 90],
      foot2: [70, 90],
      elbowDir: [-1, 0],
      elbowDir2: [1, 0],
      kneeDir: [-1, 0],
      kneeDir2: [1, 0],
    },
    props: [{ k: 'box', x: 42, y: 58, w: 16, h: 32 }],
    feel: 'The thigh and glute of the bent leg, and the inside of the straight one.',
    points: [
      'Feet wide, toes forward. Hold a sturdy chair or a wall in front of you.',
      'Sit back and down over one foot, that knee in line with your toes; the other leg stays straight.',
      'Push through the bent leg to come back to the middle.',
    ],
  },
  cableer: {
    view: 'front',
    still: true,
    a: {
      hip: [50, 53],
      t: 0,
      elbow: [43, 43],
      elbow2: [57.5, 43],
      hand: [13, 15],
      hand2: [1, 26],
      foot: [44, 90],
      foot2: [56, 90],
    },
    b: {
      hip: [50, 53],
      t: 0,
      elbow: [43, 43],
      elbow2: [57.5, 43],
      hand: [-13, 15],
      hand2: [1, 26],
      foot: [44, 90],
      foot2: [56, 90],
    },
    props: [{ k: 'cable', from: [96, 44], to: 'hand' }],
    feel: 'The back of the shoulder.',
    points: [
      'Stand side-on to the cable, handle at elbow height, elbow at your side.',
      'Turn your forearm out, keeping the elbow where it is.',
      'Use a light weight and come back slowly.',
    ],
  },
  bander: {
    view: 'front',
    still: true,
    a: {
      hip: [50, 53],
      t: 0,
      elbow: [43, 43],
      elbow2: [57, 43],
      hand: [3, 15],
      hand2: [-3, 15],
      foot: [44, 90],
      foot2: [56, 90],
    },
    b: {
      hip: [50, 53],
      t: 0,
      elbow: [43, 43],
      elbow2: [57, 43],
      hand: [-13, 15],
      hand2: [13, 15],
      foot: [44, 90],
      foot2: [56, 90],
    },
    props: [{ k: 'bar', from: 'hand', to: 'hand2' }],
    feel: 'The backs of your shoulders.',
    points: [
      'Band in both hands, elbows at your sides and bent to a right angle.',
      'Turn your forearms out, keeping the elbows where they are.',
      'Come back slowly.',
    ],
  },
  // Side-lying (review, 22 Dec: the owner approved start and end pictures for the turns): lying from the side, head to the
  // right on the lower arm; the top elbow rests on the side, the forearm down across the front at the start and up at the end.
  dber: {
    view: 'side',
    still: true,
    a: {
      hip: [42, 84],
      t: 90,
      elbow: [52, 84],
      hand: [-14, 5],
      hand2: [22, 4],
      elbowDir2: [0, -1],
      foot: [4.5, 87.5],
      kneeDir: [0, -1],
    },
    b: {
      hip: [42, 84],
      t: 90,
      elbow: [52, 84],
      hand: [-14, -13],
      hand2: [22, 4],
      elbowDir2: [0, -1],
      foot: [4.5, 87.5],
      kneeDir: [0, -1],
    },
    props: [{ k: 'weight', at: 'hand', r: 3 }],
    feel: 'The back of the shoulder.',
    points: [
      'Lie on your side, top elbow bent to a right angle and resting on your side.',
      'Turn your forearm up, keeping the elbow where it is.',
      'Use a light weight and lower slowly.',
    ],
  },
};
/** Exercises that use another's demo. Home-kit plan: a supported version shares its demo (the side lunge holding a
 *  support has its own, as the bodyweight one's hands are at the chest). */
const SAME: Record<string, string> = {
  hipthrustlight: 'hipthrust',
  splitsup: 'bwsplit',
  calf2sup: 'calf2',
};

/** The demo for an exercise, or null when there is none (for example, an exercise you added yourself). */
export function demoFor(id: string): Demo | null {
  const k = Object.hasOwn(SAME, id) ? (SAME[id] ?? id) : id;
  return Object.hasOwn(DEMOS, k) ? (DEMOS[k] ?? null) : null;
}
/** Every demo, for tests and the contact sheet. */
export const ALL_DEMOS: Readonly<Record<string, Demo>> = DEMOS;
export const DEMO_ALIASES: Readonly<Record<string, string>> = SAME;

/** A YouTube search for the exercise, opened as an ordinary link (nothing is loaded into the app). */
export const videoUrl = (name: string): string =>
  `https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} exercise how to`)}`;
