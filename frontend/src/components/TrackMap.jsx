function mulberry32(a) {
  return function () {
    a |= 0;
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const CX = 200,
  CY = 130,
  RX = 150,
  RY = 88;
function circuitShape(seed) {
  const rnd = mulberry32(seed || 1);
  const harm = [{
    k: 2,
    a: 0.10 + rnd() * 0.10,
    p: rnd() * Math.PI * 2
  }, {
    k: 3,
    a: 0.10 + rnd() * 0.12,
    p: rnd() * Math.PI * 2
  }, {
    k: 5,
    a: 0.05 + rnd() * 0.08,
    p: rnd() * Math.PI * 2
  }];
  return t => {
    const th = t * Math.PI * 2;
    let r = 1;
    for (const h of harm) r += Math.sin(th * h.k + h.p) * h.a;
    return {
      x: CX + Math.cos(th) * RX * r,
      y: CY + Math.sin(th) * RY * r
    };
  };
}
const MOMENT = {
  start: {
    icon: '🚦'
  },
  overtake: {
    icon: '⚔️'
  },
  dnf: {
    icon: '💥'
  },
  fastest_lap: {
    icon: '⚡'
  },
  drop: {
    icon: '📉'
  },
  flag: {
    icon: '🏁'
  }
};
export default function TrackMap({
  telemetry
}) {
  if (!telemetry) return null;
  const at = circuitShape(telemetry.track.seed);
  const N = 160;
  const seg = (from, to) => {
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = from + (to - from) * (i / N);
      const p = at(t);
      pts.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
    }
    return pts.join(' ');
  };
  const sectorColors = telemetry.sectors.map(s => s.color || '#888');
  const sf = at(0);
  const moments = telemetry.moments ?? [];
  return <div className="trackmap">
      <svg viewBox="0 0 400 260" className="trackmap__svg" role="img" aria-label={`${telemetry.track.name} circuit map`}>
        {}
        <polyline points={`${seg(0, 1)}`} fill="none" stroke="rgba(0,0,0,.45)" strokeWidth="11" strokeLinejoin="round" strokeLinecap="round" />
        {}
        <polyline points={seg(0, 1 / 3)} fill="none" stroke={sectorColors[0]} strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
        <polyline points={seg(1 / 3, 2 / 3)} fill="none" stroke={sectorColors[1]} strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
        <polyline points={seg(2 / 3, 1)} fill="none" stroke={sectorColors[2]} strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
        {}
        <circle cx={sf.x} cy={sf.y} r="7" fill="#fff" stroke="#111" strokeWidth="2" />
        <text x={sf.x} y={sf.y + 3.5} textAnchor="middle" fontSize="8" fontWeight="800" fill="#111">S/F</text>
        {}
        {moments.map((m, i) => {
        const p = at(m.t);
        return <g key={i}>
              <circle cx={p.x} cy={p.y} r="9" fill={m.color || '#222'} stroke="#0b0b0f" strokeWidth="1.5" />
              <text x={p.x} y={p.y + 3.4} textAnchor="middle" fontSize="9">{MOMENT[m.type]?.icon ?? '•'}</text>
            </g>;
      })}
      </svg>

      {}
      <div className="trackmap__sectors">
        {telemetry.sectors.map((s, i) => <div key={s.id} className="trackmap__sector">
            <span className="trackmap__dot" style={{
          background: sectorColors[i]
        }} />
            <div>
              <div className="trackmap__sname">{s.name}</div>
              <div className="trackmap__snote">{s.note}</div>
            </div>
          </div>)}
      </div>

      {}
      <div className="trackmap__moments">
        {moments.map((m, i) => <div key={i} className="trackmap__moment">
            <span>{MOMENT[m.type]?.icon ?? '•'}</span>
            <span className="trackmap__mlabel">{m.label}</span>
          </div>)}
      </div>
    </div>;
}
