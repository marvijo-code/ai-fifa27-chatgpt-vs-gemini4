export const PITCH = {
  length: 84,
  width: 54,
  halfLength: 42,
  halfWidth: 27,
  goalWidth: 8.4,
  goalHalfWidth: 4.2,
  goalHeight: 3.1,
  goalDepth: 2.8,
  goalPostRadius: 0.11,
  penaltyDepth: 13.5,
  penaltyHalfWidth: 14.0,
  sixYardDepth: 5.0,
  sixYardHalfWidth: 7.2,
  centerCircleRadius: 7.8,
  penaltySpotDist: 9.8,
  cornerArcRadius: 1.4,
};

export const BALL_CONFIG = {
  radius: 0.34,
  gravity: 22.0,
  groundBounce: 0.56,
  grassFriction: 1.65,
  airDrag: 0.18,
  stopSpeed: 0.08,
  netDamping: 0.22,
};

export const PLAYER_CONFIG = {
  radius: 0.52,
  walkSpeed: 8.4,
  sprintSpeed: 13.8,
  gkSpeed: 8.2,
  acceleration: 34.0,
  turnSpeed: 14.0,
  dribbleReach: 1.38,
  dribbleOffset: 0.92,
  staminaDrain: 28.0,
  staminaRegen: 18.0,
  tackleSpeed: 14.8,
  tackleDuration: 0.42,
  tackleCooldown: 0.95,
  tackleReach: 1.95,
  passSpeedMin: 16.5,
  passSpeedMax: 25.0,
  shotSpeedMin: 21.0,
  shotSpeedMax: 34.0,
};

export const CLUBS = {
  madrid: {
    clubId: 'madrid',
    name: 'MADRID ROYAL',
    displayName: 'Madrid Royal',
    shortName: 'MAD',
    primaryHex: '#f8fafc',
    secondaryHex: '#fef3c7',
    accentHex: '#d4af37',
    stripeHex: '#e2e8f0',
    pattern: 'solid',
    numberHex: '#1e293b',
    shortsHex: '#f1f5f9',
    socksHex: '#f8fafc',
    bootHex: '#d4af37',
    gkPrimaryHex: '#10b981',
    gkAccentHex: '#064e3b',
    badgeBg: '#f8fafc',
    badgeBorder: '#d4af37',
    badgeText: '#0f172a',
    radarHex: '#f8fafc',
  },
  mancity: {
    clubId: 'mancity',
    name: 'MANCHESTER BLUE',
    displayName: 'Manchester Blue',
    shortName: 'MNC',
    primaryHex: '#6cabdd',
    secondaryHex: '#ffffff',
    accentHex: '#1c2c5b',
    stripeHex: '#84bce8',
    pattern: 'solid',
    numberHex: '#ffffff',
    shortsHex: '#ffffff',
    socksHex: '#6cabdd',
    bootHex: '#0f172a',
    gkPrimaryHex: '#f59e0b',
    gkAccentHex: '#1e293b',
    badgeBg: '#6cabdd',
    badgeBorder: '#ffffff',
    badgeText: '#0f172a',
    radarHex: '#38bdf8',
  },
  barca: {
    clubId: 'barca',
    name: 'BARCELONA BLAU',
    displayName: 'Barcelona Blau',
    shortName: 'BAR',
    primaryHex: '#004d98',
    secondaryHex: '#a50044',
    accentHex: '#edbb00',
    stripeHex: '#a50044',
    pattern: 'stripes',
    numberHex: '#fde047',
    shortsHex: '#004d98',
    socksHex: '#a50044',
    bootHex: '#f59e0b',
    gkPrimaryHex: '#84cc16',
    gkAccentHex: '#0f172a',
    badgeBg: '#004d98',
    badgeBorder: '#a50044',
    badgeText: '#fde047',
    radarHex: '#3b82f6',
  },
  bayern: {
    clubId: 'bayern',
    name: 'BAYERN RED',
    displayName: 'Bayern Red',
    shortName: 'BAY',
    primaryHex: '#dc052d',
    secondaryHex: '#ffffff',
    accentHex: '#ffffff',
    stripeHex: '#b91c1c',
    pattern: 'hoops',
    numberHex: '#ffffff',
    shortsHex: '#dc052d',
    socksHex: '#dc052d',
    bootHex: '#f8fafc',
    gkPrimaryHex: '#22d3ee',
    gkAccentHex: '#0f172a',
    badgeBg: '#dc052d',
    badgeBorder: '#ffffff',
    badgeText: '#ffffff',
    radarHex: '#ef4444',
  },
};

export const CLUB_ORDER = ['madrid', 'mancity', 'barca', 'bayern'];

export const TEAMS = {
  home: {
    id: 'home',
    attackDir: 1, // attacks +X
    ...CLUBS.mancity,
  },
  away: {
    id: 'away',
    attackDir: -1, // attacks -X
    ...CLUBS.bayern,
  },
};

export function setTeamClub(side, clubId) {
  const club = CLUBS[clubId];
  if (!club || !TEAMS[side]) return TEAMS[side];
  Object.assign(TEAMS[side], club, {
    id: side,
    attackDir: side === 'home' ? 1 : -1,
  });
  return TEAMS[side];
}

export const FORMATION_NAMES = ['4-3-3', '4-4-2', 'Attacking'];

// Tactical formations for 7v7 (1 GK + 6 outfield), defined for Home side (-X -> +X); Away mirrors X
export const FORMATIONS = {
  '4-3-3': {
    name: '4-3-3',
    attackPush: 1.0,
    defendDrop: 1.0,
    pressBonus: 0,
    slots: [
      { role: 'GK', x: -39.6, z: 0 },
      { role: 'DEF', x: -24.5, z: -10.5 },
      { role: 'DEF', x: -24.5, z: 10.5 },
      { role: 'MID', x: -13.0, z: -11.5 },
      { role: 'MID', x: -14.5, z: 0.5 },
      { role: 'FWD', x: -7.5, z: 13.0 },
      { role: 'FWD', x: -2.2, z: 0 },
    ],
  },
  '4-4-2': {
    name: '4-4-2',
    attackPush: 0.78,
    defendDrop: 1.25,
    pressBonus: -1.5,
    slots: [
      { role: 'GK', x: -39.6, z: 0 },
      { role: 'DEF', x: -27.5, z: -8.5 },
      { role: 'DEF', x: -27.5, z: 8.5 },
      { role: 'MID', x: -16.5, z: -15.0 },
      { role: 'MID', x: -16.5, z: 15.0 },
      { role: 'FWD', x: -5.2, z: -7.0 },
      { role: 'FWD', x: -5.2, z: 7.0 },
    ],
  },
  Attacking: {
    name: 'Attacking',
    attackPush: 1.48,
    defendDrop: 0.58,
    pressBonus: 4.5,
    slots: [
      { role: 'GK', x: -39.2, z: 0 },
      { role: 'DEF', x: -18.5, z: -6.5 },
      { role: 'DEF', x: -18.5, z: 6.5 },
      { role: 'MID', x: -7.5, z: -15.5 },
      { role: 'MID', x: -8.5, z: 0.0 },
      { role: 'FWD', x: -3.2, z: 14.0 },
      { role: 'FWD', x: -1.8, z: -2.5 },
    ],
  },
};

// 7v7 setup: 1 GK + 6 outfield per side = 14 total players (12 outfield + 2 GK)
export const HOME_FORMATION = [
  { num: 1, name: 'K. VANCE', role: 'GK', x: -39.6, z: 0 },
  { num: 4, name: 'M. SILVA', role: 'DEF', x: -24.5, z: -10.5 },
  { num: 5, name: 'R. DIAS', role: 'DEF', x: -24.5, z: 10.5 },
  { num: 8, name: 'L. KROOS', role: 'MID', x: -13.0, z: -11.5 },
  { num: 6, name: 'A. RODRI', role: 'MID', x: -14.5, z: 0.5 },
  { num: 10, name: 'J. BELL', role: 'FWD', x: -7.5, z: 13.0 },
  { num: 9, name: 'E. NOVA', role: 'FWD', x: -2.2, z: 0 },
];

export const AWAY_FORMATION = [
  { num: 1, name: 'T. COURTO', role: 'GK', x: 39.6, z: 0 },
  { num: 2, name: 'D. SALIBA', role: 'DEF', x: 24.5, z: -10.5 },
  { num: 3, name: 'V. DYK', role: 'DEF', x: 24.5, z: 10.5 },
  { num: 7, name: 'B. SAKA', role: 'MID', x: 13.0, z: -11.5 },
  { num: 14, name: 'M. ODEG', role: 'MID', x: 14.5, z: -0.5 },
  { num: 11, name: 'R. LEAO', role: 'FWD', x: 7.5, z: 13.0 },
  { num: 9, name: 'K. STRIK', role: 'FWD', x: 6.8, z: 0 },
];

export const MATCH_CONFIG = {
  goalResetDelaySec: 2.1,
  kickoffFreezeSec: 0.0,
};
