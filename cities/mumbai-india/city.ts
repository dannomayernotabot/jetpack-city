import type { City } from '../../src/city';

export default {
  state: 'soon',
  author: 'TODO', // Public name. Ask for it at the very end.
  start: { name: 'Mumbai', lat: 18.93965, lon: 72.83445, cc: 'in', look: 84, exact: true },
  stops: [
    { name: 'Chhatrapati Shivaji Maharaj Terminus', kind: 'Landmark', lat: 18.93965, lon: 72.83445, look: 84, exact: true, up: 12 },
    { name: 'BMC Building', kind: 'Landmark', lat: 18.93960, lon: 72.83475, look: 335, exact: true, up: 20 },
    { name: 'Crawford Market', kind: 'Market', lat: 18.94704, lon: 72.833446, look: 48, exact: true, up: 14 },
    { name: 'Flora Fountain', kind: 'Monument', lat: 18.932309, lon: 72.831346, look: 39, exact: true, up: 3 },
    { name: 'Rajabai Clock Tower', kind: 'Tower', lat: 18.92975, lon: 72.82925, look: 95, exact: true, up: 20 },
    { name: 'Chhatrapati Shivaji Maharaj Vastu Sangrahalaya', kind: 'Museum', lat: 18.92639, lon: 72.832164, look: 44, exact: true, up: 9 },
    { name: 'Gateway of India', kind: 'Monument', lat: 18.922431, lon: 72.834235, look: 147, exact: true, up: 9 },
    { name: 'Taj Mahal Palace', kind: 'Landmark', lat: 18.921849, lon: 72.834262, look: 266, exact: true, up: 12 },
    { name: 'Asiatic Society Town Hall', kind: 'Library', lat: 18.931842, lon: 72.835640, look: 90, exact: true, up: 12 },
    { name: 'Marine Drive', kind: 'Water', lat: 18.9405, lon: 72.8237, look: 350, exact: true, up: 2 },
    { name: 'Mahalaxmi Dhobi Ghat', kind: 'Neighborhood', lat: 18.98200, lon: 72.82480, look: 30, exact: true, up: -14, lift: 10 },
    { name: 'Haji Ali Dargah', kind: 'Mosque', lat: 18.98185, lon: 72.80910, look: 345, exact: true, up: 5, lift: 2 },
    { name: 'Siddhivinayak Temple', kind: 'Temple', lat: 19.01665, lon: 72.829847, look: 67, exact: true, up: 15 },
    { name: 'Bandra–Worli Sea Link', kind: 'Bridge', lat: 19.0417, lon: 72.8186, look: 197, exact: true, up: 5, lift: 5 },
    { name: 'Mount Mary Basilica', kind: 'Church', lat: 19.04650, lon: 72.82209, look: 83, exact: true, up: 17 },
  ],
} satisfies City;
