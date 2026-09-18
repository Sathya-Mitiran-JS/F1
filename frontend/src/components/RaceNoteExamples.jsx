const examples = [['Time penalty', 'Lando crossed the line P2 but was classified P5 after a 10-second penalty.', 'Enter P5 as the race result.'], ['Final-lap mechanical retirement', 'Lando crashed on the final lap while running P1 due to a wing failure.', 'Tick DNF and enter the race length in laps.'], ['Crash and retirement', 'Lando crashed on lap 46 while running P2 and retired.', 'Tick DNF.'], ['Crash, lost positions, continued', 'Lando crashed on lap 20 while running P2, dropped to P8, and continued.', 'Leave DNF off and enter the eventual finishing position.'], ['Winning margin', 'Lando finished P1 on track, 40 seconds ahead of P2.', 'The gap chart ends with P2 at +40s. This is a finishing gap, before penalties.'], ['Gap behind the winner', 'Lando finished P2 on track, 40 seconds behind P1.', 'The gap chart ends with Lando at +40s. Decimals such as 40.125 also work.']];
export default function RaceNoteExamples() {
  return <details className="card"><summary>Race notes: phrases you can use</summary><p>Replace the driver name, positions, lap and seconds. Put each incident in its own sentence. Enter the official finishing positions in the results table.</p>{examples.map(([label, text, hint]) => <div key={label} style={{
      margin: '16px 0'
    }}><strong>{label}</strong><p style={{
        userSelect: 'all',
        margin: '6px 0'
      }}>{text}</p><small>{hint}</small></div>)}<p>Notes anchor the stated events and finishing gaps. Other lap positions, gaps and times remain estimates. Use the best-race-lap field for a fastest lap time.</p></details>;
}
