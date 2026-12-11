// Playable inner board dimensions: width = 9.0 (x in [-4.5, 4.5]), height = 15.0 (z in [-7.5, 7.5])
// Marble radius = 0.36, Hole radius = 0.48, Wall thickness = 0.28

export const BOARD = {
  width: 9.0,
  height: 15.0,
  thickness: 0.75,
  frameWidth: 0.55,
  frameHeight: 0.95,
  wallHeight: 0.72,
  wallThickness: 0.28,
  marbleRadius: 0.36,
  holeRadius: 0.48,
};

// Wall format: { x, z, w, d } centered at (x, z)
// Hole format: { x, z }
export const LEVELS = [
  {
    name: 'Maze 1',
    subtitle: 'Classic Winding Board',
    start: { x: -3.55, z: -6.55 },
    goal: { x: 3.55, z: 6.55 },
    walls: [
      // Upper S-curve
      { x: -1.1, z: -5.3, w: 6.8, d: 0.28 },
      { x: 1.1, z: -3.1, w: 6.8, d: 0.28 },
      // Mid divider with side passage
      { x: -1.4, z: -0.9, w: 6.2, d: 0.28 },
      { x: 0.8, z: 1.3, w: 7.4, d: 0.28 },
      // Vertical baffles
      { x: -2.0, z: 3.3, w: 0.28, d: 3.8 },
      { x: 1.8, z: 4.5, w: 0.28, d: 3.6 },
      // Lower lip before goal
      { x: -0.2, z: 5.5, w: 3.6, d: 0.28 },
    ],
    holes: [
      { x: 0.2, z: -6.35 },
      { x: 3.55, z: -4.2 },
      { x: -3.55, z: -2.0 },
      { x: 0.4, z: -2.0 },
      { x: 3.55, z: 0.2 },
      { x: -3.55, z: 2.35 },
      { x: 0.0, z: 3.55 },
      { x: -3.4, z: 6.35 },
      { x: 0.65, z: 6.6 },
    ],
  },
  {
    name: 'Maze 2',
    subtitle: 'Twin Corridors',
    start: { x: -3.55, z: -6.55 },
    goal: { x: 3.55, z: 6.55 },
    walls: [
      // Top box & vertical channel
      { x: -2.1, z: -5.2, w: 0.28, d: 4.6 },
      { x: 1.1, z: -5.3, w: 4.4, d: 0.28 },
      { x: 2.2, z: -2.7, w: 0.28, d: 5.2 },
      // Central island
      { x: -0.4, z: -2.2, w: 3.6, d: 0.28 },
      { x: -1.9, z: 0.4, w: 5.2, d: 0.28 },
      { x: 1.9, z: 2.5, w: 5.2, d: 0.28 },
      // Bottom chicane
      { x: -1.7, z: 4.7, w: 5.6, d: 0.28 },
      { x: 1.1, z: 5.8, w: 0.28, d: 2.2 },
    ],
    holes: [
      { x: -3.45, z: -3.9 },
      { x: 0.0, z: -6.45 },
      { x: 3.55, z: -4.1 },
      { x: 0.2, z: -3.55 },
      { x: -3.55, z: -0.95 },
      { x: 1.1, z: -0.8 },
      { x: 3.55, z: 1.1 },
      { x: -1.2, z: 1.65 },
      { x: -3.55, z: 3.5 },
      { x: 0.0, z: 3.6 },
      { x: -2.2, z: 6.35 },
      { x: 2.35, z: 4.55 },
    ],
  },
  {
    name: 'Maze 3',
    subtitle: 'Master Labyrinth',
    start: { x: -3.55, z: -6.55 },
    goal: { x: 3.55, z: 6.55 },
    walls: [
      { x: -0.9, z: -5.4, w: 7.2, d: 0.28 },
      { x: 2.7, z: -3.5, w: 0.28, d: 3.8 },
      { x: -1.6, z: -3.4, w: 5.8, d: 0.28 },
      { x: 0.6, z: -1.5, w: 4.2, d: 0.28 },
      { x: -2.4, z: 0.6, w: 0.28, d: 4.2 },
      { x: 1.6, z: 0.5, w: 5.8, d: 0.28 },
      { x: -0.6, z: 2.7, w: 3.8, d: 0.28 },
      { x: 2.3, z: 4.4, w: 0.28, d: 3.4 },
      { x: -1.6, z: 5.1, w: 5.8, d: 0.28 },
    ],
    holes: [
      { x: -1.4, z: -6.45 },
      { x: 2.2, z: -6.45 },
      { x: 3.65, z: -3.6 },
      { x: 0.4, z: -4.4 },
      { x: -3.55, z: -4.4 },
      { x: -0.8, z: -2.45 },
      { x: -3.55, z: -1.1 },
      { x: 3.55, z: -0.85 },
      { x: -1.45, z: -0.45 },
      { x: 0.2, z: 1.6 },
      { x: 3.55, z: 2.6 },
      { x: -3.55, z: 3.85 },
      { x: 0.9, z: 3.95 },
      { x: -2.4, z: 6.35 },
      { x: 0.9, z: 6.45 },
    ],
  },
];
