/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WicketType, MatchState, BatsmanStats, BowlerStats } from '../types';

/**
 * Converts a total number of legal balls bowled into the cricket standard over notation (e.g., 17 balls -> "2.5")
 */
export function getOversString(balls: number): string {
  const overs = Math.floor(balls / 6);
  const remainingBalls = balls % 6;
  return `${overs}.${remainingBalls}`;
}

/**
 * Calculates Strike Rate: (Runs / Balls) * 100
 */
export function calculateStrikeRate(runs: number, balls: number): number {
  if (balls === 0) return 0;
  return Math.round((runs / balls) * 100 * 10) / 10;
}

/**
 * Calculates Economy: (Runs conceded / Overs bowled)
 * Note: overs bowled is represented by balls/6.
 */
export function calculateEconomy(runs: number, ballsBowled: number): number {
  if (ballsBowled === 0) return 0;
  const overs = ballsBowled / 6;
  return Math.round((runs / overs) * 100) / 100;
}

/**
 * Calculates Run Rate: (Runs / Overs bowled)
 */
export function calculateRunRate(runs: number, ballsBowled: number): number {
  if (ballsBowled === 0) return 0;
  const overs = ballsBowled / 6;
  return Math.round((runs / overs) * 100) / 100;
}

/**
 * Calculates Required Run Rate: (Target - Current Runs) / (Remaining Overs)
 */
export function calculateRequiredRunRate(
  target: number,
  currentRuns: number,
  ballsRemaining: number
): number {
  if (ballsRemaining <= 0) return currentRuns >= target ? 0 : 99.99;
  const runsNeeded = target - currentRuns;
  if (runsNeeded <= 0) return 0;
  const oversRemaining = ballsRemaining / 6;
  return Math.round((runsNeeded / oversRemaining) * 100) / 100;
}

/**
 * Generates automated descriptive text for the live commentary feed based on play action
 */
export function generateCommentaryText(
  bowlerName: string,
  batsmanName: string,
  runs: number,
  extrasType?: 'wide' | 'no_ball' | 'bye' | 'leg_bye',
  extrasRuns: number = 0,
  isWicket: boolean = false,
  wicketType?: WicketType,
  fielderName?: string
): string {
  const deliveryDesc = `${bowlerName} to ${batsmanName}, `;
  
  if (isWicket) {
    switch (wicketType) {
      case WicketType.BOWLED:
        return `${deliveryDesc}OUT! Clean bowled! The middle stump is knocked back. ${batsmanName} has to walk.`;
      case WicketType.CAUGHT:
        return `${deliveryDesc}OUT! Caught! Lifted high in the air, and ${fielderName || 'the fielder'} makes no mistake, taking a comfortable catch.`;
      case WicketType.LBW:
        return `${deliveryDesc}OUT! LBW! Plumb in front. The bowler appeals, and the umpire raises the finger!`;
      case WicketType.RUN_OUT:
        return `${deliveryDesc}OUT! Run out! A direct hit or quick throw, and ${batsmanName} is caught well short of the crease. Brilliant fielding!`;
      case WicketType.STUMPED:
        return `${deliveryDesc}OUT! Stumped! ${batsmanName} steps out, misses the delivery, and the wicketkeeper whips the bails off in a flash.`;
      case WicketType.HIT_WICKET:
        return `${deliveryDesc}OUT! Hit wicket! In trying to play the shot, the batsman has knocked his own stumps. Bizarre dismissal.`;
      case WicketType.RETIRED_OUT:
        return `${batsmanName} has retired out. Leaving the field of play.`;
      case WicketType.TIMED_OUT:
        return `${batsmanName} is timed out. Took too long to arrive at the crease.`;
      default:
        return `${deliveryDesc}OUT! Dismissed.`;
    }
  }

  if (extrasType) {
    const totalRuns = runs + extrasRuns;
    switch (extrasType) {
      case 'wide':
        return `${deliveryDesc}Wide! Sprayed way down the leg/off side. Concedes ${totalRuns} runs in total.`;
      case 'no_ball':
        const hitTxt = runs > 0 ? `Smacked for ${runs} runs!` : '';
        return `${deliveryDesc}No ball! Overstepped the line. ${hitTxt} Extras: ${totalRuns} run(s). Free hit next!`;
      case 'bye':
        return `${deliveryDesc}Bye! Missed by both batsman and wicketkeeper. Batter run through for ${extrasRuns} bye(s).`;
      case 'leg_bye':
        return `${deliveryDesc}Leg bye! Deflected off the pads. Batter sneak through for ${extrasRuns} leg bye(s).`;
    }
  }

  // Legal delivery runs off the bat
  switch (runs) {
    case 0:
      const dotPhrases = [
        "Defended solidly back to the bowler.",
        "Beaten! Beautiful delivery beating the outside edge.",
        "Pushed to mid-on, no run.",
        "Left alone as it sails through to the keeper.",
        "Slashed, but straight to the fielder."
      ];
      return `${deliveryDesc}no run. ${dotPhrases[Math.floor(Math.random() * dotPhrases.length)]}`;
    case 1:
      return `${deliveryDesc}1 run. Driven down to long-on for a single. Rotates the strike.`;
    case 2:
      return `${deliveryDesc}2 runs. Clipped into the gap on the leg side. Excellent running between the wickets.`;
    case 3:
      return `${deliveryDesc}3 runs. Cut hard through backward point. Fielder chases down and saves one run.`;
    case 4:
      return `${deliveryDesc}FOUR! Short and wide, slapped over point for a boundary! What a shot.`;
    case 6:
      return `${deliveryDesc}SIX! Up, up and away! Launched straight over the bowler's head into the crowd! Majestic!`;
    default:
      return `${deliveryDesc}${runs} runs scored. Well run by the batsmen.`;
  }
}

export interface ManOfTheMatchResult {
  name: string;
  team: string;
  reason: string;
}

export function calculateManOfTheMatch(match: MatchState): ManOfTheMatchResult {
  const team1Name = match.settings.team1Name;
  const team2Name = match.settings.team2Name;
  
  const playerScores: {
    [playerId: string]: {
      name: string;
      team: string;
      battingRuns: number;
      battingBalls: number;
      fours: number;
      sixes: number;
      strikeRate: number;
      wickets: number;
      runsConceded: number;
      ballsBowled: number;
      maidens: number;
      economy: number;
      catches: number;
      runOuts: number;
      stumpings: number;
      score: number;
    }
  } = {};

  // Initialize all players from both teams
  const initPlayer = (id: string, name: string, team: string) => {
    playerScores[id] = {
      name,
      team,
      battingRuns: 0,
      battingBalls: 0,
      fours: 0,
      sixes: 0,
      strikeRate: 0,
      wickets: 0,
      runsConceded: 0,
      ballsBowled: 0,
      maidens: 0,
      economy: 0,
      catches: 0,
      runOuts: 0,
      stumpings: 0,
      score: 0,
    };
  };

  match.settings.team1Players.forEach(p => initPlayer(p.id, p.name, team1Name));
  match.settings.team2Players.forEach(p => initPlayer(p.id, p.name, team2Name));

  // Process Innings 1 & 2
  const processInnings = (innings: any) => {
    if (!innings) return;
    
    // Batsmen stats
    if (innings.batsmen) {
      Object.keys(innings.batsmen).forEach(pid => {
        const stats = innings.batsmen[pid] as BatsmanStats;
        if (playerScores[pid]) {
          playerScores[pid].battingRuns = stats.runs;
          playerScores[pid].battingBalls = stats.balls;
          playerScores[pid].fours = stats.fours;
          playerScores[pid].sixes = stats.sixes;
          playerScores[pid].strikeRate = stats.strikeRate;
        }
      });
    }

    // Bowler stats
    if (innings.bowlers) {
      Object.keys(innings.bowlers).forEach(pid => {
        const stats = innings.bowlers[pid] as BowlerStats;
        if (playerScores[pid]) {
          playerScores[pid].wickets = stats.wickets;
          playerScores[pid].runsConceded = stats.runs;
          playerScores[pid].ballsBowled = stats.ballsBowled;
          playerScores[pid].maidens = stats.maidens;
          playerScores[pid].economy = stats.economy;
        }
      });
    }

    // Parse balls for catches, runouts, stumpings
    if (innings.balls && Array.isArray(innings.balls)) {
      innings.balls.forEach((ball: any) => {
        if (ball.isWicket && ball.wicketType) {
          const fielder = ball.fielderName ? ball.fielderName.trim().toLowerCase() : '';
          if (fielder) {
            // Find player ID matching the fielder name
            const foundPlayer = Object.values(playerScores).find(
              p => p.name.trim().toLowerCase() === fielder
            );
            if (foundPlayer) {
              const pid = Object.keys(playerScores).find(k => playerScores[k].name === foundPlayer.name);
              if (pid) {
                if (ball.wicketType === WicketType.CAUGHT) {
                  playerScores[pid].catches += 1;
                } else if (ball.wicketType === WicketType.RUN_OUT) {
                  playerScores[pid].runOuts += 1;
                } else if (ball.wicketType === WicketType.STUMPED) {
                  playerScores[pid].stumpings += 1;
                }
              }
            }
          }
        }
      });
    }
  };

  processInnings(match.innings1);
  if (match.innings2) {
    processInnings(match.innings2);
  }

  // Calculate Impact Score for each player
  let bestPlayerId = '';
  let bestScore = -9999;

  Object.keys(playerScores).forEach(pid => {
    const p = playerScores[pid];
    let score = 0;

    // 1. Batting
    score += p.battingRuns * 1.0;
    score += p.fours * 0.5;
    score += p.sixes * 1.0;
    
    if (p.battingRuns >= 30) score += 5;
    if (p.battingRuns >= 50) score += 10;
    if (p.battingRuns >= 100) score += 20;

    // Strike rate impact for substantial innings (>= 10 runs)
    if (p.battingRuns >= 10 && p.battingBalls > 0) {
      const srDiff = p.strikeRate - 100;
      score += srDiff * 0.05; // 150 SR gets +2.5 points, 70 SR gets -1.5 points
    }

    // 2. Bowling
    score += p.wickets * 20.0;
    score += p.maidens * 8.0;

    if (p.wickets >= 3) score += 10;
    if (p.wickets >= 5) score += 20;

    // Economy impact for bowlers who bowled at least 1 over (6 balls)
    if (p.ballsBowled >= 6) {
      const econDiff = 7.5 - p.economy; // base eco is 7.5
      score += econDiff * 2.0; // 4.5 econ gets +6 points, 10.5 econ gets -6 points
    }

    // 3. Fielding
    score += p.catches * 8.0;
    score += p.stumpings * 10.0;
    score += p.runOuts * 12.0;

    // 4. Match winning bonus
    if (match.winner && p.team === match.winner) {
      score += 5.0;
    }

    p.score = score;

    if (score > bestScore) {
      bestScore = score;
      bestPlayerId = pid;
    }
  });

  // Fallback if no actions occurred
  if (!bestPlayerId) {
    const firstId = Object.keys(playerScores)[0];
    if (firstId) {
      return {
        name: playerScores[firstId].name,
        team: playerScores[firstId].team,
        reason: 'Selected for solid overall participation.'
      };
    }
    return {
      name: 'N/A',
      team: 'N/A',
      reason: 'No players participated.'
    };
  }

  const bp = playerScores[bestPlayerId];
  
  // Format the reason for selection dynamically
  const reasons: string[] = [];
  if (bp.battingRuns > 0) {
    reasons.push(`${bp.battingRuns} runs off ${bp.battingBalls} balls (${bp.fours}x4s, ${bp.sixes}x6s)`);
  }
  if (bp.wickets > 0) {
    const overs = (bp.ballsBowled / 6).toFixed(1).replace('.0', '');
    reasons.push(`${bp.wickets} wicket${bp.wickets > 1 ? 's' : ''} conceding ${bp.runsConceded} runs in ${overs} overs`);
  }
  if (bp.catches > 0) {
    reasons.push(`${bp.catches} catch${bp.catches > 1 ? 'es' : ''}`);
  }
  if (bp.runOuts > 0) {
    reasons.push(`${bp.runOuts} run out${bp.runOuts > 1 ? 's' : ''}`);
  }
  if (bp.stumpings > 0) {
    reasons.push(`${bp.stumpings} stumping${bp.stumpings > 1 ? 's' : ''}`);
  }

  let reasonStr = reasons.join(', ');
  if (!reasonStr) {
    reasonStr = 'Outstanding contribution on the field.';
  }

  return {
    name: bp.name,
    team: bp.team,
    reason: reasonStr
  };
}
