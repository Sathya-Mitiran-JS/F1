const BANDS = [{
  test: p => p === 1,
  bg: '#E4C24A',
  fg: '#1a1a1a',
  label: 'Win'
}, {
  test: p => p === 2 || p === 3,
  bg: '#B9C2CE',
  fg: '#1a1a1a',
  label: 'Podium'
}, {
  test: p => p <= 6,
  bg: '#4A77C4',
  fg: '#fff',
  label: 'P4–P6'
}, {
  test: p => p <= 10,
  bg: '#2C4E86',
  fg: '#cfd8ea',
  label: 'P7–P10'
}, {
  test: p => p <= 15,
  bg: '#2a2f3d',
  fg: '#8b93a5',
  label: 'P11–P15'
}, {
  test: () => true,
  bg: '#20242c',
  fg: '#6b7280',
  label: 'P16+'
}];
const DNF_CELL = {
  bg: 'rgba(214,69,80,0.25)',
  fg: '#e06c75',
  label: 'DNF'
};
function cellStyle(pos, dnf) {
  if (dnf) return DNF_CELL;
  if (pos == null) return null;
  return BANDS.find(b => b.test(pos));
}
export default function ResultsHeatmap({
  data,
  drivers
}) {
  if (!data?.length || !drivers?.length) return null;
  const rounds = data.filter(r => r.has_results);
  if (!rounds.length) return null;
  const last = rounds[rounds.length - 1];
  const sorted = [...drivers].sort((a, b) => (last[b.id] ?? 0) - (last[a.id] ?? 0));
  return <div>
      <div style={{
      overflowX: 'auto',
      paddingBottom: 6
    }}>
        <div style={{
        display: 'grid',
        gridTemplateColumns: `130px repeat(${rounds.length}, 27px)`,
        gap: 3,
        alignItems: 'center',
        minWidth: 130 + rounds.length * 30
      }}>
          {}
          <div />
          {rounds.map(r => <div key={r.round} title={r.race_name} style={{
          fontSize: 9,
          color: 'var(--text-2)',
          textAlign: 'center'
        }}>
              R{r.round}
            </div>)}

          {sorted.map(d => [<div key={`n${d.id}`} style={{
          fontSize: 11,
          color: '#ccc',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          paddingRight: 6,
          display: 'flex',
          alignItems: 'center',
          gap: 6
        }}>
                <span style={{
            width: 8,
            height: 8,
            borderRadius: 2,
            background: d.team_color || '#888',
            flexShrink: 0
          }} />
                {d.short_name || d.name.split(' ').pop()}
              </div>, ...rounds.map(r => {
          const pos = r[`pos_${d.id}`];
          const dnf = r[`dnf_${d.id}`];
          const s = cellStyle(pos, dnf);
          return <div key={`${d.id}-${r.round}`} title={`R${r.round} ${r.race_name} — ${d.name}: ${dnf ? 'DNF' : pos != null ? 'P' + pos : 'no result'}`} style={{
            height: 22,
            borderRadius: 3,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 9.5,
            fontWeight: pos != null && pos <= 3 ? 700 : 400,
            background: s ? s.bg : 'rgba(255,255,255,0.03)',
            color: s ? s.fg : 'transparent'
          }}>
                    {dnf ? '✕' : pos ?? ''}
                  </div>;
        })])}
        </div>
      </div>

      {}
      <div style={{
      display: 'flex',
      gap: 12,
      flexWrap: 'wrap',
      marginTop: 10
    }}>
        {[...BANDS, DNF_CELL].map(b => <span key={b.label} style={{
        fontSize: 10,
        color: 'var(--text-2)',
        display: 'flex',
        alignItems: 'center',
        gap: 5
      }}>
            <span style={{
          width: 12,
          height: 12,
          borderRadius: 3,
          background: b.bg,
          display: 'inline-block'
        }} />
            {b.label}
          </span>)}
      </div>
    </div>;
}
