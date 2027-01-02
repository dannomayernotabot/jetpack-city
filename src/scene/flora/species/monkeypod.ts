/** Samanea saman. Distances from the trunk are horizontal; heights are above ground. */
export const monkeypod = {
  high: 14, // m
  wide: 11, // m, crown radius
  trunk: {
    spine: [[0, -0.5], [0, 0.15], [-0.05, 0.85], [-0.03, 1.68], [0.08, 2.45], [0.16, 3.16]], // m, offset and height
    radius: [0.68, 0.49], // m, foot and head
    girth: 0.62, // m, radius at breast height
    flare: 0.82, // fraction of radius
  },
  limb: {
    count: 5, // limbs
    offset: 0.08, // m
    start: [1.92, 0.28], // m, first limb and rise between limbs
    turn: 4.6, // degrees either way
    twist: 12.6, // degrees either way
    bend: [0.85, 2.34, 1.92, 1.15], // m, reach and rise from start, reach and drop from fork
    reach: [3.1, 3.85], // m to fork
    height: 6.42, // m
    lift: 0.78, // m either way
    radius: [0.44, 0.26], // m
  },
  // The upright fork and the shoots off it. Bends and ends: turn (degrees), reach and height (m).
  upper: {
    bend: [13, 4.45, 1.36], // degrees, m, m above fork
    end: [18, 4.18, 9.52], // degrees, m, m
    radius: [0.18, 0.107], // m
    shoots: [
      { bend: [26, 3.95, 10.92], end: [33, 2.4, 12.86], radius: [0.103, 0.025] }, // degrees, m, m; radii in m
      { bend: [13, 4.78, 10.83], end: [0, 5.57, 11.62], radius: [0.075, 0.024] }, // degrees, m, m; radii in m
      { bend: [29, 4.83, 10.65], end: [38, 5.14, 12.04], radius: [0.068, 0.021] }, // degrees, m, m; radii in m
    ],
    scatter: [5, 0.44, 0.42], // degrees, m out, m up
    inner: [-6, 3.33, 12.11], // degrees, m out, m up
    centre: [0.92, 13.24], // m out, m up
    arch: 0.2, // m above chord
    leaders: 3, // shoots over the trunk
  },
  elbow: {
    turn: [14, 21], // degrees to either side
    bend: [7, 4.85, -0.7], // degrees, m, m from elbow height
    reach: [5.9, 6.55], // m
    height: 8.99, // m
    lift: 0.4, // m either way
    radius: [0.222, 0.134], // m
    shoot: [7, 6.96, 11.08], // degrees, m out, m up
    rise: 0.8, // m to bend
    lower: [[-21, 5.56, 10.49], [6, 6.93, 10.26]], // degrees, m out, m up
    arch: 0.31, // m above chord
    shootRadius: [0.064, 0.019], // m
  },
  rim: {
    turn: 9.2, // degrees to either side
    bend: [3.4, 7.3, 0.07], // degrees, m, m from tip height
    reach: [8.31, 9.12], // m
    height: 9.87, // m
    lift: 0.66, // m either way
    radius: [0.114, 0.027], // m
  },
  pad: {
    width: [2.65, 3.95], // m
    depth: [0.51, 0.73], // m
    tilt: 5, // degrees either way
    twigs: 7, // forks per pad
    turn: 15, // degrees either way
    inset: 0.71, // m back from the leaves
    bend: 0.15, // m either way
    radius: [0.026, 0.007], // m, twig
    clusters: [[43, 55], [22, 29], [8, 11]], // branch ends on narrow and wide pads, near to far
    length: [[0.81, 1.09], [1.19, 1.39], [1.76, 1.89]], // m per branch end, near to far
    fan: 52, // degrees either way
    rise: 16, // degrees either way
    droop: 9, // degrees at the edge
    roll: [21, 46], // degrees either way, flat and steep sprays
  },
  spray: {
    size: 0.9, // m square
    spine: 0.55, // m
    forks: [0.105, 0.27, 0.435], // m along twig
    turn: [37, 46, 34], // degrees to either side
    reach: [0.17, 0.16, 0.125], // m along fork
    tip: [9, 62, 32], // degrees to either side
    lateral: [73, 28], // degrees to either side
    radius: 0.005, // m at base
    leaves: [10, 9, 11], // leaves on each of three branch ends
    leaf: [0.25, 0.3], // m
    pairs: [3, 6], // pairs of pinnae per leaf
    pinna: [0.072, 0.104], // m
    leaflets: [3, 5], // pairs per pinna
    leaflet: [0.02, 0.04], // m
    tilt: 18, // degrees either way
    width: [0.218, 0.306], // half-width as a fraction of leaflet length
    rachis: [0.0017, 0.0011, 0.0006], // m, radii down the leaf
    rib: [0.0009, 0.0004], // m, radii down a pinna
  },
} as const;
