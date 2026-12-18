// For a single numeric feature the two groups are contiguous when sorted.
// Evaluate every distinct boundary, using running variance in both directions
// so the fit is deterministic and equal values never land in different groups.
function costs(values, reverse) {
  const sums = new Float64Array(values.length)
  let mean = 0,
    sum = 0
  for (let i = 0; i < values.length; i++) {
    const index = reverse ? values.length - i - 1 : i
    const x = values[index]
    const delta = x - mean
    mean += delta / (i + 1)
    sum += delta * (x - mean)
    sums[index] = sum
  }
  return sums
}

export function fitTwoGroups(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const last = sorted.length - 1
  if (last < 1 || sorted[0] === sorted[last]) return null
  // Normalize to keep squared distances finite, even for very large units.
  const scale = Math.max(Math.abs(sorted[0]), Math.abs(sorted[last]))
  const normalized = sorted.map((x) => x / scale)
  const left = costs(normalized, false),
    right = costs(normalized, true)
  let best = Infinity,
    split = 0
  for (let i = 1; i <= last; i++) {
    if (sorted[i - 1] === sorted[i]) continue
    const loss = left[i - 1] + right[i]
    if (loss < best) {
      best = loss
      split = i
    }
  }
  return { lowMax: sorted[split - 1], highMin: sorted[split] }
}
