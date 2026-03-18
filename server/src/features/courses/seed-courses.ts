/**
 * Seed data for well-known US golf courses.
 * Coordinates are the approximate center of each course.
 */

export interface SeedCourse {
  id: string;
  name: string;
  lat: number;
  lon: number;
  par: number;
  pars: number[];
}

export const SEED_COURSES: SeedCourse[] = [
  {
    id: 'pebble-beach',
    name: 'Pebble Beach Golf Links',
    lat: 36.5683,
    lon: -121.9506,
    par: 72,
    pars: [4, 5, 3, 4, 4, 3, 4, 4, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5],
  },
  {
    id: 'torrey-pines-south',
    name: 'Torrey Pines (South)',
    lat: 32.8998,
    lon: -117.2513,
    par: 72,
    pars: [4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5],
  },
  {
    id: 'pinehurst-no2',
    name: 'Pinehurst No. 2',
    lat: 35.1935,
    lon: -79.4697,
    par: 72,
    pars: [4, 4, 4, 4, 5, 3, 4, 3, 4, 5, 4, 4, 4, 4, 3, 5, 3, 5],
  },
  {
    id: 'bethpage-black',
    name: 'Bethpage Black',
    lat: 40.7444,
    lon: -73.4533,
    par: 71,
    pars: [4, 4, 3, 5, 4, 4, 3, 4, 4, 4, 4, 4, 5, 3, 4, 4, 3, 4],
  },
  {
    id: 'tpc-sawgrass',
    name: 'TPC Sawgrass (Stadium)',
    lat: 30.1975,
    lon: -81.3945,
    par: 72,
    pars: [4, 5, 3, 4, 4, 4, 4, 3, 5, 4, 5, 4, 3, 4, 4, 5, 3, 4],
  },
  {
    id: 'kiawah-ocean',
    name: 'Kiawah Island Ocean Course',
    lat: 32.6087,
    lon: -80.0354,
    par: 72,
    pars: [5, 5, 3, 4, 4, 4, 5, 3, 4, 4, 4, 4, 3, 4, 3, 5, 3, 4],
  },
  {
    id: 'whistling-straits',
    name: 'Whistling Straits (Straits)',
    lat: 43.8501,
    lon: -87.7273,
    par: 72,
    pars: [4, 5, 3, 4, 5, 4, 4, 3, 4, 4, 5, 3, 4, 4, 4, 5, 3, 4],
  },
  {
    id: 'bandon-dunes',
    name: 'Bandon Dunes',
    lat: 43.1871,
    lon: -124.3918,
    par: 72,
    pars: [4, 4, 4, 4, 5, 3, 5, 4, 4, 3, 4, 3, 5, 4, 5, 4, 3, 4],
  },
];
