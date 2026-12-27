import type { City } from '../../src/city';

export default {
  state: 'soon',
  author: 'mubbie',
  start: { name: 'Jos', lat: 9.92092, lon: 8.88957, cc: 'ng', look: 6, exact: true },
  stops: [
    { name: 'Terminus Roundabout', kind: 'Landmark', lat: 9.92115, lon: 8.889672, look: 357, exact: true, up: 5 },
    { name: 'Terminus Market', kind: 'Market', lat: 9.92098, lon: 8.8919, look: 135, exact: true, up: 3 },
    { name: 'Old Main Market', kind: 'Market', lat: 9.91962, lon: 8.89222, look: 15, exact: true, up: 3 },
    { name: 'Old Bukuru Park', kind: 'Monument', lat: 9.92460, lon: 8.88818, look: 0, exact: true, up: 3 },
    { name: 'Ali Kazaure Mosque', kind: 'Mosque', lat: 9.92907, lon: 8.88800, look: 8, exact: true, up: 5 },
    { name: 'Jos Museum', kind: 'Museum', lat: 9.913677, lon: 8.886261, look: 94, exact: true, up: 3 },
    { name: 'Farin Gada Market', kind: 'Market', lat: 9.958704, lon: 8.866956, look: 69, exact: true, up: 2 },
    { name: 'University of Jos Library', kind: 'Library', lat: 9.965137, lon: 8.882188, look: 5, exact: true, up: 4 },
    { name: 'Old Airport Roundabout', kind: 'Monument', lat: 9.87625, lon: 8.87358, look: 18, exact: true, up: 4 },
    { name: 'Air Force Roundabout', kind: 'Monument', lat: 9.87121, lon: 8.88670, look: 176, exact: true, up: 10 },
    { name: 'Rayfield Resort', kind: 'Water', lat: 9.840897, lon: 8.913729, look: 112, exact: true, up: 2 },
    { name: 'Shere Hills', kind: 'Viewpoint', lat: 9.92290, lon: 8.93715, look: 88, exact: true, up: 6 },
  ],
} satisfies City;
