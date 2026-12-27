// Keeper price + value-vs-price review: pure arithmetic over a roster's
// prior auction history and a caller-supplied personal-value map. Where
// auction-review.js looks back at an auction that already happened, this
// looks forward -- what would keeping each player cost, and is it worth it
// -- before a keeper deadline. Reuses AuctionReview's surplus math directly
// (a keeper is just a purchase whose price the league's own rule computes),
// so load auction-review.js first. Matches the Game of Zones 2026 keeper
// rule (docs/GAME_OF_ZONES_2026.md): "Historical costs are user-supplied
// 2025 Drafted Value + $1; blank values provisionally mean undrafted
// ($1 prior, $2 keeper)" -- verified exactly against all 8 of Ball Don't
// Lie's real declared keepers in tests/keeper-analysis.test.mjs.
(function(root){
  'use strict';
  const AR=root.AuctionReview;

  // priorValue: the player's prior drafted/kept dollar value, or null/
  // undefined if never drafted (an undrafted free-agent pickup).
  // opts.increment: dollars added per year kept (default 1).
  // opts.undraftedPrior: the prior value an undrafted player is treated as
  // having (default 1, per the $1-prior/$2-first-keeper convention; AEOK's
  // undrafted-QB exception is a different undraftedPrior the caller passes,
  // not something this module hardcodes).
  // opts.costType: pass 'round' for a round-cost keeper league (e.g.
  // AEO-Keepers NFL's "one round earlier than last year's draft round") --
  // that formula isn't built yet, so this returns null rather than silently
  // applying the dollar formula to the wrong league type.
  function keeperPrice(priorValue,opts={}){
    if(opts.costType==='round')return null;
    const increment=opts.increment??1,undraftedPrior=opts.undraftedPrior??1;
    const base=Number.isFinite(priorValue)?priorValue:undraftedPrior;
    return base+increment;
  }

  // roster: [{player, priorValue}]. valuesByPlayer: same shape
  // AuctionReview.reviewAuction takes (object or Map of player->value).
  // opts: forwarded to keeperPrice, plus borderlineBand (default 2) -- a
  // surplus within +/-borderlineBand of zero is a close call, not a clear
  // keep or release. The caller sets this; no threshold is guessed here.
  function analyzeKeepers(roster,valuesByPlayer,opts={}){
    const band=opts.borderlineBand??2;
    const purchases=roster.map(r=>({team:opts.team||'',player:r.player,cost:keeperPrice(r.priorValue,opts)}));
    if(purchases.some(p=>p.cost==null))return null; // costType not supported for this roster
    const review=AR.reviewAuction(purchases,valuesByPlayer,{topN:purchases.length});
    const rows=review.rows.map(r=>{
      let verdict;
      if(r.value==null)verdict='unknown';
      else if(r.surplus>band)verdict='keep';
      else if(r.surplus<-band)verdict='release';
      else verdict='borderline';
      return {...r,verdict};
    });
    return {
      rows,totals:review.totals,
      keep:rows.filter(r=>r.verdict==='keep'),
      borderline:rows.filter(r=>r.verdict==='borderline'),
      release:rows.filter(r=>r.verdict==='release'),
      unknown:rows.filter(r=>r.verdict==='unknown'),
    };
  }

  root.KeeperAnalysis={keeperPrice,analyzeKeepers};
})(typeof globalThis==='object'?globalThis:this);
