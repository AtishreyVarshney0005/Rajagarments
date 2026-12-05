export function Stars({ n }) {
  return (
    <span className="stars" aria-label={`${n} stars`}>
      {"★".repeat(n)}
      {"☆".repeat(5 - n)}
    </span>
  );
}
