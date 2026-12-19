// kNN distance in one dimension. A sorted point's three nearest neighbours
// must be among the three points on either side, including equal values.
export function flagOutliers(values) {
  if (values.length < 6 || !values.every(Number.isFinite)) return null
  const sorted = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value)
  const scores = new Array(values.length)
  for (let i = 0; i < sorted.length; i++) {
    const { value, index } = sorted[i]
    const distances = []
    for (let j = Math.max(0, i - 3); j <= Math.min(sorted.length - 1, i + 3); j++) {
      if (j !== i) distances.push(Math.abs(value - sorted[j].value))
    }
    scores[index] = distances.sort((a, b) => a - b)[2]
  }
  // A Tukey fence on distances accounts for the spread of this particular batch.
  const ordered = [...scores].sort((a, b) => a - b)
  function quantile(q) {
    const at = (ordered.length - 1) * q
    const i = Math.floor(at)
    return ordered[i] + (ordered[i + 1] - ordered[i]) * (at - i)
  }
  const q3 = quantile(0.75)
  const fence = q3 + 1.5 * (q3 - quantile(0.25))
  if (!Number.isFinite(fence) || !Number.isFinite(ordered.at(-1))) return null
  return scores.map((score) => score > fence)
}
