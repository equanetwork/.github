// Time-based motion state. Controllers write; renderers only read.
export function createDirector() {
  return {
  time: 0, intro: 0, mouseX: 0, mouseY: 0, reduced: false,
  heroTickerVisible: false,
  globeLongitude: -25, globeLatitude: 12, globeRoll: -23.5,
  globeConnectionTime: 0, globeConnections: null,
  issuerEntered: false, issuerReveal: 0, issuerBrand: 0, issuerCopy: 0,
  pair: 0, fromPair: 0, toPair: 0, turn: 1,
  routeEntered: false, routePair: 0, route: 0,
  issuerFlight: null, routeFlight: null,
  governanceEntered: false, governanceTime: 0, governanceFlight: null,
  governanceOption: 'civic', governanceArtTime: 0,
  };
}

export const director = createDirector();
