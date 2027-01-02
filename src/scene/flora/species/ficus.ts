/** Ficus microcarpa. Reach from the trunk, height above ground. */
export const ficus = {
  high: 11, // m
  wide: 4.7, // m, crown radius
  trunk: {
    spine: [[0, -0.4], [0, 0.16], [0.045, 0.9], [0.02, 1.55], [-0.06, 2.37]], // m, offset and height
    radius: [0.44, 0.29], // m, foot and head
    girth: 0.35, // m at breast height
    flare: 0.76,
  },
  limb: {
    count: 6,
    start: [1.38, 0.18], // m, lowest fork and step up
    turn: 11, // degrees either way
    bends: [[6, 0.72, 0.89], [-4, 1.49, 1.68]], // degrees, reach and rise (m)
    forks: [[-9, 1.96, 5.61], [5, 1.35, 7.94]], // degrees, reach and height (m)
    radius: [0.235, 0.055], // m
    shoot: [0.081, 0.017], // m, radii
    bend: 0.32, // m either way
    arch: 0.24, // m
  },
  dome: {
    count: 52,
    reach: 3.37, // m
    height: 6.74, // m at widest
    rise: 3.07, // m
    skirt: 2.87, // m below widest
    spread: 2.32, // m out at the skirt
    turn: 5, // degrees either way
    scatter: [-0.61, 0.26], // m out
    lift: 0.34, // m either way
    inner: [4.86, 6.28, 7.75], // m, shaded forks
    inset: 1.18, // m from trunk
  },
  bunch: {
    twigs: 8,
    radius: [0.014, 0.004], // m
    reach: [0.39, 0.78], // m of bare twig
    stagger: 0.42, // m back along shoot
    fan: [22, 66], // degrees off the twig
    twist: 86, // degrees either way
    drop: 15, // degrees
    clusters: [[28, 44], [12, 19], [5, 7]], // sprays on short and long shoots, near to far
    length: [[0.57, 0.76], [0.91, 1.2], [1.15, 1.51]], // m per spray
  },
  spray: {
    size: 0.68, // m square
    radius: 0.0045, // m at base
    // Distance to fork, tip across and up, then tip of a side twig if any (m). Leader last.
    forks: [
      [[0.048, 0.16, 0.13, 0.19, 0.04], [0.083, 0.17, -0.15, 0.245, -0.081],
        [0.146, 0.29, 0.203, 0.327, 0.105], [0.218, 0.33, -0.196],
        [0.27, 0.421, 0.178, 0.48, 0.098], [0.321, 0.478, -0.157, 0.42, -0.071],
        [0.452, 0.55, -0.058], [0, 0.575, 0.021]],
      [[0.046, 0.145, -0.109], [0.089, 0.233, 0.152, 0.177, 0.19],
        [0.12, 0.283, -0.194, 0.307, -0.094], [0.186, 0.339, 0.068],
        [0.243, 0.389, 0.216, 0.467, 0.139], [0.295, 0.421, -0.168, 0.46, -0.099],
        [0.38, 0.547, 0.083], [0.454, 0.534, -0.124], [0, 0.58, -0.031]],
      [[0.051, 0.168, 0.16], [0.072, 0.218, -0.181, 0.211, -0.073],
        [0.136, 0.31, 0.104, 0.295, 0.188], [0.207, 0.37, -0.168, 0.332, -0.058],
        [0.279, 0.441, 0.207, 0.47, 0.118], [0.344, 0.513, -0.119, 0.448, -0.194],
        [0.408, 0.544, 0.062], [0, 0.573, -0.016]],
    ],
    leaves: [6, 9], // alternate on each tip
    length: [0.05, 0.09], // m
    young: 0.067, // m at most
    width: [0.03, 0.045], // m
    stalk: [0.008, 0.015], // m
    fan: [74, 17], // degrees, oldest and youngest
    tilt: 51, // degrees either way
  },
} as const;
