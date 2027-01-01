import { Injectable, inject } from '@angular/core';
import { MatchService } from './match.service';
import { CustomPrevGame } from './custom-prev-game.model';
import { Player } from './player.model';
import { MatchStatus } from '../matchesnew/match-status';

export interface PairStats {
  withCount: number;
  againstCount: number;
}

export interface PairingsSummary {
  matchCount: number;
  /** Keyed by canonical "minId_maxId" */
  pairs: Map<string, PairStats>;
}

@Injectable({
  providedIn: 'root'
})
export class PlayerPairingsService {
  private readonly matchService = inject(MatchService);

  private cachedKey: string | null = null;
  private cachedPromise: Promise<PairingsSummary> | null = null;

  public static pairKey(idA: number, idB: number): string {
    return idA < idB ? `${idA}_${idB}` : `${idB}_${idA}`;
  }

  public static getPairStats(summary: PairingsSummary, idA: number, idB: number): PairStats {
    if (idA === idB) {
      return { withCount: 0, againstCount: 0 };
    }
    return summary.pairs.get(PlayerPairingsService.pairKey(idA, idB)) ?? { withCount: 0, againstCount: 0 };
  }

  public static computePairingsFromGames(games: CustomPrevGame[]): PairingsSummary {
    const pairs = new Map<string, PairStats>();
    let matchCount = 0;

    const getOrCreate = (idA: number, idB: number): PairStats => {
      const key = PlayerPairingsService.pairKey(idA, idB);
      let entry = pairs.get(key);
      if (!entry) {
        entry = { withCount: 0, againstCount: 0 };
        pairs.set(key, entry);
      }
      return entry;
    };

    for (const game of games) {
      if (!game || game.status === MatchStatus.NotPlayed) {
        continue;
      }

      const team1Ids = [...new Set((game.team1 ?? []).map(p => p.id))];
      const team2Ids = [...new Set((game.team2 ?? []).map(p => p.id))];
      if (team1Ids.length === 0 && team2Ids.length === 0) {
        continue;
      }

      matchCount++;

      // Teammates in team1
      for (let i = 0; i < team1Ids.length; i++) {
        for (let j = i + 1; j < team1Ids.length; j++) {
          getOrCreate(team1Ids[i], team1Ids[j]).withCount++;
        }
      }

      // Teammates in team2
      for (let i = 0; i < team2Ids.length; i++) {
        for (let j = i + 1; j < team2Ids.length; j++) {
          getOrCreate(team2Ids[i], team2Ids[j]).withCount++;
        }
      }

      // Opponents (team1 vs team2)
      for (const id1 of team1Ids) {
        for (const id2 of team2Ids) {
          if (id1 !== id2) {
            getOrCreate(id1, id2).againstCount++;
          }
        }
      }
    }

    return { matchCount, pairs };
  }

  /**
   * Builds a flat n x n Uint16Array where matrix[i * n + j] is the number of recent
   * matches in which players[i] and players[j] were on the same team.
   */
  public static buildWithMatrix(players: Player[], summary: PairingsSummary): Uint16Array {
    const n = players.length;
    const matrix = new Uint16Array(n * n);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const count = PlayerPairingsService.getPairStats(summary, players[i].id, players[j].id).withCount;
        matrix[i * n + j] = count;
        matrix[j * n + i] = count;
      }
    }
    return matrix;
  }

  /**
   * Computes total recent teammate overlap across all teammate pairs in a given team split mask.
   * Lower score = fresher teams (fewer repeated teammate pairings).
   */
  public static computeComboRepeatScore(mask: number, totalPlayers: number, withMatrix: Uint16Array): number {
    const team1: number[] = [];
    const team2: number[] = [];

    for (let i = 0; i < totalPlayers; i++) {
      if ((mask & (1 << (totalPlayers - 1 - i))) !== 0) {
        team1.push(i);
      } else {
        team2.push(i);
      }
    }

    let score = 0;
    for (let a = 0; a < team1.length; a++) {
      const rowOffset = team1[a] * totalPlayers;
      for (let b = a + 1; b < team1.length; b++) {
        score += withMatrix[rowOffset + team1[b]];
      }
    }
    for (let a = 0; a < team2.length; a++) {
      const rowOffset = team2[a] * totalPlayers;
      for (let b = a + 1; b < team2.length; b++) {
        score += withMatrix[rowOffset + team2[b]];
      }
    }
    return score;
  }

  /**
   * Lazy-loads and caches recent match pairings from `matches/recent` for the session.
   * Automatically refreshes only if the list of recent match names changes.
   */
  public getRecentPairingsAsync(): Promise<PairingsSummary> {
    const recentMatchNames = (this.matchService.getRecentMatchListCached() ?? []).filter(name => {
      if (!name) return false;
      const status = this.matchService.getStatusForMatch(name.substring(0, 10));
      return status !== MatchStatus.NotPlayed;
    });

    const key = recentMatchNames.join('|');
    if (this.cachedKey === key && this.cachedPromise) {
      return this.cachedPromise;
    }

    this.cachedKey = key;
    if (recentMatchNames.length === 0) {
      this.cachedPromise = Promise.resolve({ matchCount: 0, pairs: new Map() });
      return this.cachedPromise;
    }

    this.cachedPromise = Promise.all(
      recentMatchNames.map(name => this.matchService.getMatchForDateAsync(name).catch(() => undefined))
    ).then(games => {
      const validGames = games.filter((g): g is CustomPrevGame => g !== undefined);
      return PlayerPairingsService.computePairingsFromGames(validGames);
    });

    return this.cachedPromise;
  }

  public clearCache(): void {
    this.cachedKey = null;
    this.cachedPromise = null;
  }
}
