/** Mangifera indica. Reach is measured from the trunk, height from the ground. */
export const mango = {
  high: 15, // m
  wide: 8.5, // m, crown radius
  trunk: {
    spine: [[0, -0.4], [0, 0.18], [0.06, 1.1], [-0.05, 1.86], [-0.08, 2.65]], // m, offset and height
    radius: [0.47, 0.31], // m, foot and head
    girth: 0.45, // m, radius at breast height
    flare: 0.64, // fraction of radius
  },
  limb: {
    count: 7,
    turn: 10, // degrees either way
    start: [1.45, 0.17], // m, first limb and rise between limbs
    bends: [[-4.6, 1.2, 1], [6.9, 2.9, 1.7]], // degrees, reach and rise (m)
    forks: [[0, 3.45, 6.1], [-8, 3.6, 9.6]], // degrees, reach and height (m)
    radius: [0.26, 0.07], // m
    bend: 0.52, // m either way
    arch: 0.39, // m
    shoot: [0.103, 0.024], // m, radii
  },
  dome: {
    count: 78, // outer bunches
    reach: 6.28, // m
    height: 8.64, // m at widest
    rise: 4.27, // m above widest
    skirt: 4.02, // m below widest
    spread: 4.56, // m out at the skirt
    turn: 4.2, // degrees either way
    scatter: [-0.92, 0.36], // m out
    lift: 0.43, // m either way
    inner: [5.7, 8.15, 10.6], // m, shaded forks
    inset: 2.7, // m from trunk
  },
  bunch: {
    reach: [1.2, 2.15], // m from fork to leaf tip
    twigs: 9,
    radius: [0.016, 0.005], // m, twig
    stagger: 0.64, // m along the shoot
    scatter: 0.15, // m
    fan: [15, 57], // degrees off the twig
    twist: 80, // degrees either way
    drop: 18, // degrees below twig
    clusters: [[29, 59], [14, 29], [7, 11]], // sprays on short and long branches, near to far
    length: [[0.8, 1.08], [1.19, 1.44], [1.8, 1.94]], // m per spray, near to far
  },
  spray: {
    size: 0.89, // m square
    radius: 0.006, // m at base
    // Each row is one twig. Distance to fork, tip across and up (m), angle of rosette (degrees).
    forks: [
      [[0.09, 0.21, 0.15, 47], [0.14, 0.24, -0.17, -61], [0.22, 0.33, 0.01, 4],
        [0.3, 0.46, 0.19, 37], [0.37, 0.5, -0.18, -32], [0, 0.65, 0.04, 8]],
      [[0.06, 0.22, -0.14, -48], [0.12, 0.24, 0.19, 53], [0.19, 0.31, 0.01, -28],
        [0.24, 0.41, -0.22, -56], [0.36, 0.51, 0.2, 41], [0.42, 0.6, -0.12, -18], [0, 0.64, 0.03, 17]],
      [[0.09, 0.18, 0.14, 16], [0.12, 0.23, -0.17, -55], [0.18, 0.38, 0.21, 45],
        [0.25, 0.45, -0.17, -43], [0.32, 0.4, 0.02, -11], [0.4, 0.6, 0.13, 30], [0, 0.63, -0.09, -7]],
    ],
    bronze: {
      at: [2, 0], // twig and fork
      leaves: 10,
      length: 0.19, // m at most
      width: 0.034, // m at most
    },
    leaves: [12, 16], // per rosette
    length: [0.16, 0.28], // m
    width: [0.03, 0.05], // m
    fan: [149, 95], // degrees either way, mature and young
    tilt: 58, // degrees either way
    arc: [22, 83], // degrees
    nodes: 0.037, // m along each tip
  },
} as const;
