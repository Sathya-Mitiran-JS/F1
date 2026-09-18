export default function TeamBadge({
  color,
  name,
  size = 'md'
}) {
  const dotSize = size === 'sm' ? 8 : size === 'lg' ? 14 : 10;
  return <span style={{
    display: 'inline-flex',
    alignItems: 'center',
    gap: 7,
    fontSize: size === 'sm' ? 12 : 13
  }}>
      <span style={{
      display: 'inline-block',
      width: dotSize,
      height: dotSize,
      borderRadius: 2,
      background: color || '#666',
      flexShrink: 0,
      boxShadow: `0 0 6px ${color || '#666'}55`
    }} />
      {name}
    </span>;
}
