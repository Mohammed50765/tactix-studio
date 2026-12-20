import type { PlayerRole, ScenarioPlayerSpec, TeamSide } from './types';

export const POSITION_BACK_NUMBER_OPTIONS: Readonly<Record<PlayerRole, readonly number[]>> = {
  GK: [1, 12, 13],
  RB: [2, 4, 5],
  LB: [3, 4, 5],
  CB: [4, 5, 6],
  CDM: [6, 8, 14],
  CM: [8, 10, 14],
  RW: [7, 11, 10],
  LW: [7, 11, 10],
  ST: [9, 19, 21],
};

export function isBackNumberValidForRole(role: PlayerRole, number: number): boolean {
  return POSITION_BACK_NUMBER_OPTIONS[role].includes(number);
}

/**
 * Keeps an authored number when valid and unused; otherwise selects the next valid
 * role number. Number uniqueness is per team, so both teams may field a #1 keeper.
 */
export function assignPositionBackNumbers<T extends ScenarioPlayerSpec>(
  players: readonly T[]
): T[] {
  const usedByTeam = new Map<TeamSide, Set<number>>();

  return players.map((player) => {
    let used = usedByTeam.get(player.team);
    if (!used) {
      used = new Set<number>();
      usedByTeam.set(player.team, used);
    }

    const options = POSITION_BACK_NUMBER_OPTIONS[player.role];
    const keepRequested =
      Number.isInteger(player.jerseyNumber) &&
      options.includes(player.jerseyNumber) &&
      !used.has(player.jerseyNumber);
    let assigned = keepRequested
      ? player.jerseyNumber
      : options.find((candidate) => !used.has(candidate));

    if (assigned === undefined) {
      for (let candidate = 1; candidate <= 99; candidate++) {
        if (!used.has(candidate)) {
          assigned = candidate;
          break;
        }
      }
    }

    if (assigned === undefined) {
      throw new Error(`Unable to allocate a unique shirt number for ${player.team} player ${player.id}`);
    }

    used.add(assigned);
    return { ...player, jerseyNumber: assigned };
  });
}
