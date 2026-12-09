// Convert the provider's interval total to its equivalent hourly rate.
// Read-only until the operator explicitly applies a sample to the exercise.
export async function observe(fetcher = fetch, now = Date.now()) {
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=17.385&longitude=78.487&current=precipitation,temperature_2m&timeformat=unixtime';
  const response = await fetcher(url, {
    signal: AbortSignal.timeout(7000),
    credentials: 'omit'
  });
  if (!response.ok) throw Error('Weather provider unavailable');
  const {
    current: c
  } = await response.json();
  if (!c || ![c.precipitation, c.temperature_2m, c.interval, c.time].every(Number.isFinite) || c.interval <= 0 || c.precipitation < 0 || Math.abs(now - c.time * 1000) > 3600000) throw Error('Invalid or stale observation');
  return {
    value: Math.round(c.precipitation * 36000 / c.interval) / 10,
    temp: c.temperature_2m,
    time: c.time * 1000
  };
}
