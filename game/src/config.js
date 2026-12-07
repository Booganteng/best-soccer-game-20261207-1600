// config.js — every tunable number of Garuda vs Samudra lives here.
// One clear job: constants. No DOM, no logic, so tests and the game share it.
export const CANVAS = { width: 1280, height: 720 };

// World coordinates: the pitch itself. The renderer maps this box onto the
// canvas with a crowd band around it and a scoreboard strip on top.
export const PITCH = {
  left: 0,
  top: 0,
  width: 1050,
  height: 680,
  cx: 525,
  cy: 340,
  goalWidth: 176, // height of the goal mouth
  goalDepth: 38, // how deep the net sticks out past the line
  lineWidth: 3,
};

export const TEAMS = {
  home: {
    key: 'home',
    name: 'Garuda FC',
    short: 'GAR',
    color: '#d92b2b', // red shirts
    trim: '#ffffff',
    socks: '#d92b2b',
    defends: 'left', // home defends the left goal, attacks right
    attacks: 1, // +x
  },
  away: {
    key: 'away',
    name: 'Samudra FC',
    short: 'SAM',
    color: '#2456d6', // blue shirts
    trim: '#ffffff',
    socks: '#2456d6',
    defends: 'right',
    attacks: -1, // -x
  },
};

export const MATCH_SECONDS = 120; // a 2-minute match, clock counts down
export const KICKOFF_SECONDS = 1.0; // pause on the whistle before play
export const GOAL_SECONDS = 3.0; // celebration before the next kickoff

export const PLAYER = {
  radius: 13,
  walkSpeed: 205, // px per second
  sprintSpeed: 298,
  aiSpeed: 228,
  keeperSpeed: 245,
  accel: 12, // velocity lerp per second (snappy but smooth)
  staminaMax: 100,
  sprintDrain: 26, // stamina per second while sprinting
  staminaRegen: 17, // stamina per second while not sprinting
  tiredBelow: 20, // under this, no sprint and 15% slower
  tackleRange: 30, // steal when this close to the carrier (past the 26px body gap)
  tackleTime: 0.35, // seconds of contact before the steal lands
  trapSpeed: 340, // ball slower than this can be trapped
  controlRadius: 20, // ball sticks to its owner within this range
};

export const BALL = {
  radius: 9, // reads at speed and at screenshot scale
  // Rolling friction: velocity *= exp(-friction * dt). 1.15 stops a hard pass
  // in ~2.5s and a shot in ~4s, so the ball keeps travelling (criterion 3:
  // "a pass that travels") without rolling forever.
  friction: 1.15,
  stopSpeed: 6,
  passSpeed: 540,
  shotMinSpeed: 560,
  shotMaxSpeed: 860,
  shotLoft: 160, // vertical speed of a full-power shot (ball rises)
  dribbleOffset: 16, // ball sits this far ahead of its owner
};

export const AI = {
  shootRange: 380, // shoot when closer than this to the goal
  shootAngle: 0.62, // cos of max angle off the goal centre line
  passPressure: 32, // pass or sidestep when an opponent is closer than this
  pressCount: 2, // how many defenders chase the carrier
  keeperRush: 170, // keeper rushes out when the ball is this close
  keeperLine: 34, // keeper's base distance off the goal line
  reaction: 0.12, // AI re-decides this often (seconds)
};

export const CROWD = {
  rows: 3, // rings of dots around the pitch
  gap: 15, // spacing between crowd dots
  excitementDecay: 0.55, // crowd energy fades this fast per second
};

export const SCOREBOARD = {
  font: 'Times New Roman',
};
