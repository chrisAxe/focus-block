export function Toggle({ checked, onChange, id }) {
  return (
    <label class="toggle">
      <input
        type="checkbox"
        id={id}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span class="toggle-slider" />
    </label>
  );
}
