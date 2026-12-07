// Backstreet Strikers — the two squads.
// Harbor Blues play at home on the left; Ember Reds visit on the right.
// Five a side: a keeper, two backs and two wings. The human plays the
// Harbor left wing, number 7, A. Reyes.

export const SQUADS = {
  home: {
    name: 'Harbor Blues',
    short: 'HAR',
    shirt: '#2b6fd6',
    trim: '#bcd6ff',
    players: [
      { name: 'Marsh', number: 1, role: 'GK' },
      { name: 'Okafor', number: 2, role: 'DF' },
      { name: 'Bell', number: 3, role: 'DF' },
      { name: 'Reyes', number: 7, role: 'FW' },
      { name: 'Doyle', number: 9, role: 'FW' },
    ],
  },
  away: {
    name: 'Ember Reds',
    short: 'EMB',
    shirt: '#d63a2b',
    trim: '#ffc4bc',
    players: [
      { name: 'Voss', number: 1, role: 'GK' },
      { name: 'Adeyemi', number: 4, role: 'DF' },
      { name: 'Fontaine', number: 5, role: 'DF' },
      { name: 'Novak', number: 8, role: 'FW' },
      { name: 'Kane', number: 10, role: 'FW' },
    ],
  },
};

// "Reyes #7", for banners and the ticker.
export function playerLabel(player) {
  return `${player.name} #${player.number}`;
}

// "A. Reyes", the short form the GOAL! banner uses.
export function scorerLabel(player) {
  return `${player.name.charAt(0)}. ${player.name}`;
}
