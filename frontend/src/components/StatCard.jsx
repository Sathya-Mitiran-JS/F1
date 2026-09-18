import { useCountUp } from '../hooks/useCountUp.js';
export default function StatCard({
  label,
  value,
  sub,
  accent,
  animate = false
}) {
  const isNum = typeof value === 'number' && animate;
  const displayed = useCountUp(isNum ? value : 0);
  return <div className="stat-block" style={accent ? {
    '--red': accent,
    borderTopColor: 'transparent'
  } : {}}>
      <div className="stat-block__label">{label}</div>
      <div className="stat-block__value" style={accent ? {
      color: accent
    } : {}}>
        {isNum ? displayed : value ?? '—'}
      </div>
      {sub && <div className="stat-block__sub">{sub}</div>}
    </div>;
}
