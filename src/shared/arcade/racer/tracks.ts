// Four original MUDLINE circuits followed by four Bayhaven courses.
import type { TrackDef } from './track';

export const TRACKS: TrackDef[] = [
  {
    id: 'rookie', name: 'ROOKIE BOWL', theme: 'stadium', laps: 3, half: 15,
    points: [[240, 236], [70, 228], [45, 150], [70, 70], [160, 62], [240, 105], [320, 62], [410, 70], [435, 150], [410, 228]],
    features: [{ type: 'jump', at: 0.1 }, { type: 'mud', at: 0.3 }, { type: 'whoops', at: 0.88, len: 50 }],
  },
  {
    id: 'doubledip', name: 'DOUBLE DIP', theme: 'clay', laps: 3, half: 15,
    points: [[240, 238], [60, 225], [50, 140], [65, 62], [130, 55], [195, 70], [200, 120], [215, 165], [240, 172], [265, 165], [280, 120], [285, 70], [350, 55], [415, 62], [430, 140], [420, 225]],
    features: [{ type: 'jump', at: 0.08 }, { type: 'water', at: 0.2 }, { type: 'mud', at: 0.72 }, { type: 'jump', at: 0.9 }],
  },
  {
    id: 'rattler', name: 'RATTLER', theme: 'dusk', laps: 3, half: 15,
    points: [[240, 58], [400, 62], [432, 88], [400, 116], [240, 116], [140, 116], [108, 144], [140, 172], [240, 172], [400, 172], [432, 200], [400, 230], [240, 234], [80, 230], [48, 200], [46, 130], [48, 84], [72, 60]],
    features: [{ type: 'whoops', at: 0.24, len: 56 }, { type: 'jump', at: 0.46 }, { type: 'mud', at: 0.68 }, { type: 'water', at: 0.87, len: 26 }],
  },
  {
    id: 'horseshoe', name: 'HORSESHOE FLATS', theme: 'clay', laps: 3, half: 15,
    points: [[240, 242], [370, 236], [432, 190], [432, 110], [404, 70], [376, 110], [372, 150], [320, 182], [240, 188], [160, 182], [108, 150], [104, 110], [76, 70], [48, 110], [48, 190], [110, 236]],
    features: [{ type: 'jump', at: 0.17 }, { type: 'mud', at: 0.47 }, { type: 'whoops', at: 0.82, len: 50 }],
  },
  {
    id: 'levee', name: 'LEVEE RUN', theme: 'dusk', laps: 3, half: 16,
    points: [[240, 232], [88, 230], [44, 179], [68, 92], [155, 57], [314, 59], [425, 100], [418, 169], [352, 148], [297, 194]],
    features: [{ type: 'water', at: 0.24, len: 52 }, { type: 'jump', at: 0.5 }, { type: 'mud', at: 0.8 }],
  },
  {
    id: 'quarry', name: 'QUARRY CUT', theme: 'clay', laps: 3, half: 15,
    points: [[240, 58], [400, 60], [434, 118], [400, 225], [307, 231], [258, 156], [177, 155], [136, 225], [62, 217], [49, 110], [107, 60]],
    features: [{ type: 'whoops', at: 0.09, len: 64 }, { type: 'jump', at: 0.38 }, { type: 'jump', at: 0.62 }, { type: 'mud', at: 0.89 }],
  },
  {
    id: 'pier', name: 'PIER PRESSURE', theme: 'stadium', laps: 3, half: 14,
    points: [[240, 238], [72, 232], [48, 150], [61, 62], [121, 64], [162, 150], [226, 150], [262, 65], [399, 58], [431, 117], [381, 151], [414, 217]],
    features: [{ type: 'jump', at: 0.13 }, { type: 'water', at: 0.37 }, { type: 'water', at: 0.64 }, { type: 'whoops', at: 0.91, len: 50 }],
  },
  {
    id: 'switchyard', name: 'SWITCHYARD', theme: 'dusk', laps: 3, half: 14,
    points: [[240, 235], [50, 219], [62, 160], [254, 157], [306, 109], [225, 100], [102, 105], [69, 62], [245, 48], [413, 62], [434, 149], [394, 223]],
    features: [{ type: 'mud', at: 0.16 }, { type: 'jump', at: 0.31 }, { type: 'whoops', at: 0.54 }, { type: 'jump', at: 0.7 }, { type: 'water', at: 0.9 }],
  }
];
