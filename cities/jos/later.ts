import type { Landmark } from '../../src/landmarks';
import airforce from './places/airforce';
import roundabouts from './places/roundabouts';
import sights from './places/sights';
import shere from './places/shere';
import terminus from './places/terminus';

export default [...terminus, ...airforce, ...shere, ...roundabouts, ...sights] satisfies Landmark[];
