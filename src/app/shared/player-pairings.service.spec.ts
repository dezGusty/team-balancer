import { TestBed } from '@angular/core/testing';
import { PlayerPairingsService } from './player-pairings.service';
import { MatchService } from './match.service';
import { Player } from './player.model';
import { CustomPrevGame } from './custom-prev-game.model';
import { MatchStatus } from '../matchesnew/match-status';

describe('PlayerPairingsService', () => {
  const makePlayer = (id: number, name = `P${id}`): Player => new Player(id, name);

  const makeGame = (team1Ids: number[], team2Ids: number[], status = MatchStatus.Valid): CustomPrevGame => ({
    team1: team1Ids.map(id => makePlayer(id)),
    team2: team2Ids.map(id => makePlayer(id)),
    savedResult: true,
    appliedResults: true,
    scoreTeam1: 5,
    scoreTeam2: 4,
    postResults: [],
    status,
  });

  it('should aggregate withCount and againstCount across matches and ignore NotPlayed matches', () => {
    const games: CustomPrevGame[] = [
      makeGame([1, 2], [3, 4]),
      makeGame([1, 2], [3, 4]),
      makeGame([1, 3], [2, 4]),
      makeGame([1, 4], [2, 3], MatchStatus.NotPlayed),
    ];

    const summary = PlayerPairingsService.computePairingsFromGames(games);
    expect(summary.matchCount).toBe(3);

    // 1 & 2 played together twice, against once
    expect(PlayerPairingsService.getPairStats(summary, 1, 2)).toEqual({ withCount: 2, againstCount: 1 });
    expect(PlayerPairingsService.getPairStats(summary, 2, 1)).toEqual({ withCount: 2, againstCount: 1 });

    // 1 & 3 played together once, against twice
    expect(PlayerPairingsService.getPairStats(summary, 1, 3)).toEqual({ withCount: 1, againstCount: 2 });

    // 1 & 4 never played together (NotPlayed ignored), against 3 times
    expect(PlayerPairingsService.getPairStats(summary, 1, 4)).toEqual({ withCount: 0, againstCount: 3 });
  });

  it('should compute accurate combo repeat scores from the Uint16Array withMatrix', () => {
    const players = [makePlayer(1), makePlayer(2), makePlayer(3), makePlayer(4)];
    const summary = PlayerPairingsService.computePairingsFromGames([
      makeGame([1, 2], [3, 4]),
      makeGame([1, 2], [3, 4]),
    ]);
    const matrix = PlayerPairingsService.buildWithMatrix(players, summary);

    // Split {1, 2} vs {3, 4}: mask = 0b0011 (team1 = indices 2,3 = players 3,4; team2 = indices 0,1 = players 1,2)
    // Overlap = with(3,4)=2 + with(1,2)=2 = 4
    expect(PlayerPairingsService.computeComboRepeatScore(0b0011, 4, matrix)).toBe(4);

    // Split {1, 3} vs {2, 4}: mask = 0b0101 (team1 = indices 1,3 = players 2,4; team2 = indices 0,2 = players 1,3)
    // Overlap = with(2,4)=0 + with(1,3)=0 = 0 (fresh!)
    expect(PlayerPairingsService.computeComboRepeatScore(0b0101, 4, matrix)).toBe(0);
  });

  it('should cache fetched matches per session and avoid duplicate Firebase reads', async () => {
    const mockMatchService = {
      getRecentMatchListCached: jasmine.createSpy('getRecentMatchListCached').and.returnValue(['2026-12-15', '2026-12-22']),
      getStatusForMatch: jasmine.createSpy('getStatusForMatch').and.returnValue(MatchStatus.Valid),
      getMatchForDateAsync: jasmine.createSpy('getMatchForDateAsync').and.callFake(async (name: string) =>
        name === '2026-12-15' ? makeGame([1, 2], [3, 4]) : makeGame([1, 3], [2, 4])
      ),
    };

    TestBed.configureTestingModule({
      providers: [
        PlayerPairingsService,
        { provide: MatchService, useValue: mockMatchService },
      ],
    });

    const service = TestBed.inject(PlayerPairingsService);

    const first = await service.getRecentPairingsAsync();
    const second = await service.getRecentPairingsAsync();

    expect(first).toBe(second);
    expect(first.matchCount).toBe(2);
    expect(mockMatchService.getMatchForDateAsync).toHaveBeenCalledTimes(2);
  });
});
