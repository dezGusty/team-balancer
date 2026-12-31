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
});
