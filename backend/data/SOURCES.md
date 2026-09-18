# Historical data and definitions

The historical ledger is frozen after the 2026 Italian Grand Prix, held at Monza on **6 September 2026**. It contains 1,162 World Championship Grands Prix from 1950 through that event. Modern season pages cover 2021–2025 in full and the first 13 rounds of 2026.

## Sources

- [F1DB v2026.13.0](https://github.com/f1db/f1db/releases/tag/v2026.13.0), the complete event ledger, driver totals, constructor identities and standings. The data is redistributed under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). `history.json` is an adapted extract, not an unmodified release.
- [Formula 1 results archive](https://www.formula1.com/en/results), used to cross-check every 2021–2026 race winner, final/at-cutoff driver and constructor standings, and available pole and fastest-lap award summaries.
- [Jolpica](https://api.jolpi.ca/ergast/f1/), used for a second classification-level comparison of 2021–2026 race and sprint results, points, grid slots and fastest-lap flags.

## Adjudicated differences

- **2022 São Paulo:** official pole credit belongs to Kevin Magnussen. George Russell started the Grand Prix first after winning the sprint. The F1 season awards summary lists Russell; the [official qualifying classification](https://www.formula1.com/en/results/2022/races/1137/brazil/qualifying) and [F1 pole report](https://www.formula1.com/en/latest/article/magnussen-masters-timing-at-interlagos-to-claim-sensational-maiden-pole.5Ll7fEBykiPZyl7O3sTlT1) resolve this. Qualifying position, grid slot and official pole credit remain separate fields.
- **2023 Qatar:** Hülkenberg's legal starting-grid slot is 14, per the [official grid](https://www.formula1.com/en/results/2023/races/1221/qatar/starting-grid). F1DB recorded 12; the extract corrects this. The [final sprint classification](https://www.formula1.com/en/results/2023/races/1221/qatar/sprint-results) confirms Magnussen 13, Zhou 14 and Stroll 15 after penalties; Jolpica's differing order is not used.
- **2022 Japan:** the [official grid](https://www.formula1.com/en/results/2022/races/1134/japan/starting-grid) confirms Magnussen 17, Stroll 18 and Latifi 19.
- **2021 Azerbaijan:** Russell and Verstappen are classified 17th and 18th despite retiring. A retirement is not automatically an unclassified result.
- **2023 United States / 2024 Belgium:** Hamilton and Leclerc / Russell remain disqualified, not numeric finishers.
- Null awarded points in F1DB mean zero; this is normalized explicitly. A pit-lane start has no numeric grid slot. Assigned but unused grid positions for DNS entries do not count as starts.
- F1's fastest-lap season summary omits some events; missing summary rows do not imply no fastest lap. The event ledger and Jolpica provide the classifications.
- The Turkish GP date in 2021 is corrected to **10 October** from F1's results archive. Las Vegas 2023–2025 uses the official local Saturday race date, rather than the source's Sunday UTC date.

## Record conventions

- Real-history totals never include a post-Monza simulation. Combined totals add only saved results from 2026 round 14 onward and later seasons. Locking or manually entering a result does not make it real history.
- Full driver/constructor fields include retired competitors. Ten **ranked places** are shown, retaining all ties at tenth; equal values receive competition ranks such as 1, 1, 3. Fewer eligible subjects are shown without placeholders.
- Grand Prix victories, podiums, starts and poles are separate from sprint achievements. Championship points include sprints and the era's scoring rules. Career points and championship points can differ in earlier dropped-score eras; the individual board states which is used.
- Historical data uses official pole attribution rather than treating every qualifying P1 as a pole. The fastest-lap bonus is absent from 2025 onward. Saved simulation points are retained as originally entered; newly generated and entered races follow the current rule.
- Age boards use exact calendar arithmetic. Pole age uses the qualifying date where available and otherwise explicitly uses race-day age. Winner and podium ages use race day.
- Streaks across **entries** and streaks across **championship rounds** are distinct. Hamilton's 54 successive points-scoring entries and 48 consecutive points-scoring rounds are both shown with their definitions; missing Sakhir 2020 breaks the latter.
- Rates state their minimum sample size. Points and points-per-start comparisons are not normalized for changes in scoring systems.
- Constructor identities follow the source, including distinct RB and Racing Bulls identities. Historical constructors are not additional current-season entrants. Race-level constructor attribution handles mid-season driver transfers.
- The 1950–1960 Indianapolis 500 belongs to the World Championship ledger and is included. Classified shared drives follow source classifications.

The migration is transactional, repeatable, and protects real classifications against subsequent simulation/result edits. Existing simulated race and calendar fields after the cutoff are preserved. Historical estimates in `historical_records` are superseded by the sourced record engine.
