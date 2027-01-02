/** Ficus benghalensis and old F. microcarpa. Reach from the trunk, height above ground. */
export const banyan = {
  high: 17, // m
  wide: 14, // m, crown radius
  trunk: {
    girth: 1.46, // m, radius across the fused stems at breast height
    spine: [[0, -0.6], [0, 0.4], [0.08, 2.3], [-0.18, 4.6], [0.42, 8.4], [-0.23, 12.9], [0.26, 14.9]], // m, offset and height
    radius: [1.21, 0.07], // m
    // Reach, height and radius (m), from surface root up to the first fork.
    stem: [[4.2, -0.18, 0.05], [2.75, 0.06, 0.17], [1.61, 0.28, 0.41],
      [0.99, 1.26, 0.57], [0.91, 2.8, 0.61], [1.47, 4.13, 0.57]],
    fold: [0.14, 0.32], // m, radius of smaller roots
    twist: 16, // degrees
  },
  limb: {
    // Direction (degrees), bend to the side (m), lift (m), reach of the prop roots (m).
    arms: [[4, 0.93, -0.31, 5.1, 5.88], [52, -0.62, 0.68, 8.8, 9.47], [112, 1.08, 0.21, 5.9],
      [157, -0.75, -0.52, 7.65, 8.42], [216, -1.12, 0.44, 5.15], [272, 0.71, -0.12, 9.24], [311, -0.94, 0.83, 3.81]],
    path: [[3.05, 5.36, 0.51], [5.56, 5.89, 0.39], [7.92, 5.66, 0.29], [10.46, 6.39, 0.16]], // reach, height, radius (m)
    lift: 0.36, // m either way
    fork: [0.26, 0.084], // m, radii
    shoot: [0.068, 0.013], // m, radii
    bend: 0.54, // m either way
  },
  pillar: {
    radius: [0.18, 0.248], // m
    second: [0.085, 0.14], // m, thinner companion
    lean: 0.36, // m either way at the foot
    flare: 0.92, // fraction of radius
    foot: -0.65, // m
  },
  curtain: {
    strands: [11, 18], // roots in one bundle
    drop: [0.5, 5], // m
    spread: [0.79, 2.11], // m along a bough
    width: [0.04, 0.116], // m
    drift: 0.085, // m either way
  },
  crown: {
    // Joint on the limb, turn (degrees), reach and height of fork, spread across, rise and skirt (m), shoots.
    forks: [[0, -12, 3.84, 12.94, 3.34, 2.23, 1.76, 7], [1, 7, 7.44, 11.35, 3.42, 2.61, 1.54, 7],
      [2, -19, 9.42, 9.28, 2.97, 2.69, 2.32, 6], [3, 5, 10.58, 8.81, 3.21, 2.76, 2.16, 8]],
    reach: 1.9, // m out from fork
    lift: 0.65, // m either way
    turn: 8, // degrees either way
    height: 10.7, // m at mid crown
  },
  bunch: {
    twigs: 6,
    radius: [0.019, 0.006], // m
    reach: [0.46, 0.83], // m of bare twig
    stagger: 0.72, // m back along shoot
    fan: [19, 69], // degrees off the twig
    twist: 86, // degrees either way
    drop: 18, // degrees
    clusters: [[23, 33], [11, 15], [4, 6]], // sprays, near to far
    length: [[0.76, 0.948], [1.15, 1.348], [1.6, 1.86]], // m per spray
  },
} as const;
