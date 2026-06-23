export function Chip({ label, onRemove, className = '' }) {
  return (
    <span class={`chip ${className}`}>
      {label}
      {onRemove && (
        <button class="chip-remove" onClick={onRemove}>&times;</button>
      )}
    </span>
  );
}
