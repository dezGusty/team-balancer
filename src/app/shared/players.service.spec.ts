import { PlayersService } from './players.service';
import { Player } from './player.model';
import { CustomPrevGame } from './custom-prev-game.model';
import { MatchStatus } from '../matchesnew/match-status';
import { Subject } from 'rxjs';

describe('PlayersService – balanced match rating updates', () => {
  let service: PlayersService;

  const makePlayer = (id: number, name: string, rating: number): Player => {
    const p = new Player(id, name);
    p.rating = rating;
    return p;
  };

  beforeEach(() => {
    const mockAuthSvc = {
      isAuthenticated: () => false,
      onSignInOut$: new Subject<string>(),
    };

    service = new PlayersService(
      {} as any,
      mockAuthSvc as any,
      { getAppStorageItem: () => null, setAppStorageItem: () => {} } as any,
      { getMaxStoredRecentMatchesCount: () => 8 } as any,
      { setLoadingFlag: () => {} } as any,
      { emitMessage: () => {} } as any,
      {} as any
    );
  });

  it('should halve rating gains and losses in getAllPlayersUpdatedRatingsForGame when status is Balanced', () => {
    const p1 = makePlayer(1, 'Alice', 7.0);
    const p2 = makePlayer(2, 'Bob', 6.5);
    const allPlayers = [p1, p2];

    const validGame: CustomPrevGame = {
      team1: [p1],
      team2: [p2],
      scoreTeam1: 6,
      scoreTeam2: 4,
      savedResult: false,
      appliedResults: false,
      postResults: [],
      status: MatchStatus.Valid,
    };

    const balancedGame: CustomPrevGame = {
      ...validGame,
      status: MatchStatus.Balanced,
    };

    const updatedValid = service.getAllPlayersUpdatedRatingsForGame(allPlayers, validGame);
    const updatedBalanced = service.getAllPlayersUpdatedRatingsForGame(allPlayers, balancedGame);

    const validWinDiff = updatedValid[0].rating - p1.rating;
    const balancedWinDiff = updatedBalanced[0].rating - p1.rating;
    expect(validWinDiff).toBeGreaterThan(0);
    expect(balancedWinDiff).toBeCloseTo(validWinDiff * 0.5, 10);

    const validLossDiff = updatedValid[1].rating - p2.rating;
    const balancedLossDiff = updatedBalanced[1].rating - p2.rating;
    expect(validLossDiff).toBeLessThan(0);
    expect(balancedLossDiff).toBeCloseTo(validLossDiff * 0.5, 10);
  });

  it('should halve rating gains and losses in getPlayersWithUpdatedRatingsForGame when status is Balanced', () => {
    const p1 = makePlayer(1, 'Alice', 7.0);
    const p2 = makePlayer(2, 'Bob', 6.5);

    const validGame: CustomPrevGame = {
      team1: [p1],
      team2: [p2],
      scoreTeam1: 5,
      scoreTeam2: 4,
      savedResult: false,
      appliedResults: false,
      postResults: [],
      status: MatchStatus.Valid,
    };

    const balancedGame: CustomPrevGame = {
      ...validGame,
      status: MatchStatus.Balanced,
    };

    const updatedValid = service.getPlayersWithUpdatedRatingsForGame(validGame, true);
    const updatedBalanced = service.getPlayersWithUpdatedRatingsForGame(balancedGame, true);

    expect(updatedBalanced[0].rating - p1.rating).toBeCloseTo((updatedValid[0].rating - p1.rating) * 0.5, 10);
    expect(updatedBalanced[1].rating - p2.rating).toBeCloseTo((updatedValid[1].rating - p2.rating) * 0.5, 10);
  });

  it('should reduce rating changes when the favored team wins and boost them on an upset (Elo logistic curve)', () => {
    const baseEvenGame: CustomPrevGame = {
      team1: [makePlayer(1, 'A', 7.0)],
      team2: [makePlayer(2, 'B', 7.0)],
      scoreTeam1: 6,
      scoreTeam2: 4,
      savedResult: false,
      appliedResults: false,
      postResults: [],
      status: MatchStatus.Valid,
    };

    // Favored team wins by 2.0 rating gap
    const favoredWinsGame: CustomPrevGame = {
      ...baseEvenGame,
      team1: [makePlayer(1, 'A', 8.0)],
      team2: [makePlayer(2, 'B', 6.0)],
    };

    // Underdog wins by -2.0 rating gap
    const upsetGame: CustomPrevGame = {
      ...baseEvenGame,
      team1: [makePlayer(1, 'A', 6.0)],
      team2: [makePlayer(2, 'B', 8.0)],
    };

    const evenResult = service.getPlayersWithUpdatedRatingsForGame(baseEvenGame, true);
    const favoredResult = service.getPlayersWithUpdatedRatingsForGame(favoredWinsGame, true);
    const upsetResult = service.getPlayersWithUpdatedRatingsForGame(upsetGame, true);

    const evenWinDiff = evenResult[0].rating - 7.0;
    const favoredWinDiff = favoredResult[0].rating - 8.0;
    const favoredLossDiff = favoredResult[1].rating - 6.0;
    const upsetWinDiff = upsetResult[0].rating - 6.0;
    const upsetLossDiff = upsetResult[1].rating - 8.0;

    // Favored win: smaller positive gain for winner and smaller negative penalty for loser (~0.48x for gap=2, scale=4)
    expect(favoredWinDiff).toBeGreaterThan(0);
    expect(favoredWinDiff).toBeLessThan(evenWinDiff * 0.6);
    expect(favoredLossDiff).toBeCloseTo(-favoredWinDiff, 10);

    // Upset win: larger positive gain for underdog and larger negative penalty for favored loser (~1.52x for gap=-2, scale=4)
    expect(upsetWinDiff).toBeGreaterThan(evenWinDiff * 1.4);
    expect(upsetLossDiff).toBeCloseTo(-upsetWinDiff, 10);
  });

  it('should respect the minimum 0.2x multiplier floor for very large favored gaps', () => {
    const evenGame: CustomPrevGame = {
      team1: [makePlayer(1, 'A', 7.0)],
      team2: [makePlayer(2, 'B', 7.0)],
      scoreTeam1: 6,
      scoreTeam2: 4,
      savedResult: false,
      appliedResults: false,
      postResults: [],
      status: MatchStatus.Valid,
    };

    const hugeFavoredGame: CustomPrevGame = {
      ...evenGame,
      team1: [makePlayer(1, 'A', 15.0)],
      team2: [makePlayer(2, 'B', 5.0)],
    };

    const evenResult = service.getPlayersWithUpdatedRatingsForGame(evenGame, true);
    const hugeFavoredResult = service.getPlayersWithUpdatedRatingsForGame(hugeFavoredGame, true);

    const evenDiff = evenResult[0].rating - 7.0;
    const hugeFavoredDiff = hugeFavoredResult[0].rating - 15.0;

    expect(hugeFavoredDiff).toBeCloseTo(evenDiff * 0.2, 10);
  });
});
