# League accounting

Open **Commissioner → Members & dues** as the signed-in Draft Lab administrator. The accounting ledger spans every league season in the account. The current league selector supplies a league profile and team names when mapping teams. Previous per-league dues totals remain visible under membership because they contain aggregate amounts without payment dates or allocations.

## Record a balance or payment

1. Add participants individually or use **Quick-add people** (paste one person per line as `Name` or `Name, aliases, contact` — tab-separated paste from Google Sheets works too). Matching names are flagged for review and never merged automatically. Use aliases and a separately identified collection contact when needed.
2. Add the league season with a commissioner, personal, or both role. Link the existing Draft Lab profile if available. In Team mappings, load names from the selected profile or its saved Yahoo snapshot, then choose the participant. Use the full platform league and team key where available.
3. Record each gross amount as an obligation — individually or with **Quick-add league dues** (pick a league, set a default dollar amount, check participants with **Select missing** / **Select all**, tweak any exceptions, and save in one batch). Use Review when the participant, league, amount, or source needs confirmation. Confirm the obligation before posting a settlement.
4. Record one transaction for each transfer or settlement. Allocate it to one or more obligations. Cash may stay partially or fully unallocated. Give the allocation context in Notes when somebody pays or receives cash for another participant.
5. For a reciprocal offset, use equal incoming and outgoing allocations. Use Withholding for league dues deducted from a winner’s award in the same league, and record the reason. Use Proposed while approval is pending.

Balances show known amounts and proposed reductions alongside outstanding amounts. Commissioner payouts show the target pool, awards, cash, withholding, other offsets and open dues. The personal portfolio uses confirmed personal entry fees and winnings. Net profit is winnings minus fees, and ROI is net profit divided by fees. Season and sport filters recalculate the weighted total.

Record corrections by voiding the original posted transaction with a reason, then entering the correction. Open obligations reflect only active posted allocations. History retains record revisions, the application time and any correction reason.

## Spreadsheet transfer

Download CSV files for Participants, Leagues, Team mappings, Dues and obligations, Transactions, and Allocations from the accounting workbook. Select the source files together in **Import and export**. The preview validates IDs, references, amounts and allocation totals. It reports new record counts before the import commits. Repeating the same import skips exact matches. Conflicting IDs require review in Draft Lab.

The import contract is defined by FINANCE_TABLES in public/finance-ledger.js. Money fields with a Cents suffix contain whole USD cents. Dates use ISO calendar format. The importer finds the header row by its id field and reads the recognized fields. Consolidated balances, payouts and portfolio are calculated views. The app also exports one CSV at a time or one versioned JSON file containing source records. History remains in Draft Lab.

## Runtime

The finance API requires the administrator’s Google sign-in session. Each administrator ID resolves to its own Durable Object instance. The SQLite transaction commits the ledger revision and audit event together and rejects writes based on a stale revision. This feature uses the FINANCE_LEDGER binding and SQLite migration in wrangler.toml.

Run npm test with Node 22 or later. The finance tests use synthetic identities and data. Live participant records and payment data belong in private storage.
