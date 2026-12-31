import { Player } from 'src/app/shared/player.model';
import { PlayersExport } from 'src/app/nextdraft/export-players';
import { MatchCombosComponent } from './match-combos.component';
import playersInput from './players-input-12.json';

describe('MatchCombosComponent – team balancing from JSON input', () => {
  let component: MatchCombosComponent;
  let players: Player[];

  beforeEach(() => {
    const data = playersInput as PlayersExport;
    players = data.players.map(p => {
      const player = new Player(p.id, p.name);
      player.rating = p.rating;
      player.displayName = p.displayName;
      player.keywords = p.keywords;
      player.affinity = p.affinity;
      player.stars = p.stars;
      player.reserve = p.reserve;
      return player;
    });

    component = new MatchCombosComponent();
    component.playerList = players;
  });

  it('should load the JSON file successfully with players', () => {
    expect(players).toBeTruthy();
    expect(players.length).toBeGreaterThan(0);
  });

  it('should create 2 non-empty teams of equal size', () => {
    component.prepareTeams();

    expect(component.displayedMatchDetails.length).toBeGreaterThan(0);

    const firstOption = component.displayedMatchDetails[0];
    expect(firstOption.team1.length).toBeGreaterThan(0);
    expect(firstOption.team2.length).toBeGreaterThan(0);
    expect(firstOption.team1.length).toBe(firstOption.team2.length);
  });

  it('should generate identical combinations regardless of affinity orientation when top-rated player is assigned to team 1 vs team 2', () => {
    // Identify the highest-rated player (will be index 0 after prepareTeams sorts descending)
    const sorted = [...players].sort((a, b) => b.rating - a.rating);
    const playerA = sorted[0];
    const [playerB, playerC, playerD] = [sorted[1], sorted[2], sorted[3]];

    // Case 1: playerA -> team 1 (affinity 1), playerB/C/D -> team 2 (affinity 2)
    players.forEach(p => p.affinity = 0);
    playerA.affinity = 1;
    playerB.affinity = 2;
    playerC.affinity = 2;
    playerD.affinity = 2;

    component.prepareTeams();
    const combosNormal = component.listOfOptions.map(o => o.mask);

    expect(combosNormal.length).toBeGreaterThan(0);
    component.displayedMatchDetails.forEach(match => {
      const aInTeam1 = match.team1.some(p => p.id === playerA.id);
      const bcdInTeam1 = [playerB, playerC, playerD].every(x => match.team1.some(p => p.id === x.id));
      const bcdInTeam2 = [playerB, playerC, playerD].every(x => match.team2.some(p => p.id === x.id));
      expect((aInTeam1 && bcdInTeam2) || (!aInTeam1 && bcdInTeam1)).toBeTrue();
    });

    // Case 2: reversed — playerA -> team 2 (affinity 2), playerB/C/D -> team 1 (affinity 1)
    players.forEach(p => p.affinity = 0);
    playerA.affinity = 2;
    playerB.affinity = 1;
    playerC.affinity = 1;
    playerD.affinity = 1;

    component.prepareTeams();
    const combosReversed = component.listOfOptions.map(o => o.mask);

    expect(combosReversed).toEqual(combosNormal);
  });

  it('should enumerate all C(11, 6) = 462 unique splits for 12 unconstrained players with accurate rating sums', () => {
    players.forEach(p => p.affinity = 0);
    component.prepareTeams();

    expect(component.listOfOptions.length).toBe(462);
    expect(component.displayedMatchCombos.length).toBe(20);

    // Verify the top displayed option's combination string, teams, and rating sum agree
    const topCombo = component.displayedMatchCombos[0];
    const topDetails = component.displayedMatchDetails[0];
    expect(topCombo.combination.length).toBe(12);
    expect(topDetails.team1.length).toBe(6);
    expect(topDetails.team2.length).toBe(6);

    const team1Sum = topDetails.team1.reduce((acc, p) => acc + p.rating, 0);
    expect(topCombo.value).toBeCloseTo(team1Sum, 10);
  });
});
