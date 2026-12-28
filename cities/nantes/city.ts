import type { City } from '../../src/city';

export default {
  state: 'soon',
  author: 'TODO', // Public name. Ask for it at the very end.
  start: { name: 'Nantes', cc: 'fr', lat: 47.21492, lon: -1.54895, look: 0, exact: true },
  stops: [
    { name: 'Château des ducs de Bretagne', kind: 'Castle', lat: 47.21610, lon: -1.55060, look: 85, exact: true, up: 6 },
    { name: 'Cathédrale Saint-Pierre-et-Saint-Paul', kind: 'Church', lat: 47.21820, lon: -1.55150, look: 76, exact: true, up: 25 },
    { name: 'Place Royale', kind: 'Square', lat: 47.21418, lon: -1.55835, look: 5, exact: true, up: 6 },
    { name: 'Basilique Saint-Nicolas', kind: 'Church', lat: 47.21490, lon: -1.55783, look: 5, exact: true, up: 34 },
    { name: 'Théâtre Graslin', kind: 'Stage', lat: 47.21305, lon: -1.56223, look: 0, exact: true, up: 8 },
    { name: 'Tour LU', kind: 'Tower', lat: 47.21596, lon: -1.54684, look: 140, exact: true, up: 15 },
    { name: "Grand Éléphant · Machines de l'île", kind: 'Landmark', lat: 47.20628, lon: -1.56572, look: 55, exact: true, up: 6 },
    { name: 'Carrousel des Mondes Marins', kind: 'Landmark', lat: 47.20545, lon: -1.56790, look: 10, exact: true, up: 12 },
    { name: 'Grue Titan jaune', kind: 'Landmark', lat: 47.20465, lon: -1.56990, look: 12, exact: true, up: 20 },
    { name: 'Les Anneaux de Buren', kind: 'Water', lat: 47.20075, lon: -1.57385, look: 24, exact: true },
    { name: 'Tour Bretagne', kind: 'Tower', lat: 47.21660, lon: -1.55760, look: 335, exact: true, up: 26 },
    { name: 'Butte Sainte-Anne', kind: 'Viewpoint', lat: 47.20180, lon: -1.57715, look: 136, exact: true, up: 2 },
    { name: 'Trentemoult', kind: 'Neighborhood', lat: 47.19488, lon: -1.58150, look: 57, exact: true, up: 5 },
  ],
} satisfies City;
