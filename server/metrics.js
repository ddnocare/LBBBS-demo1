const config = require('./config.js')

const buckets = [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]
const requests = new Map()
const errors = new Map()
const latency = new Map()

function keyOf(method, route, status) {
  return `${method}|${route}|${status}`
}

function observe(method, route, status, seconds) {
  const key = keyOf(method, route, status)
  requests.set(key, (requests.get(key) || 0) + 1)
  if (status >= 400) errors.set(key, (errors.get(key) || 0) + 1)
  const histKey = `${method}|${route}`
  if (!latency.has(histKey)) latency.set(histKey, buckets.map(() => 0).concat([0, 0]))
  const hist = latency.get(histKey)
  hist[hist.length - 2] += seconds
  hist[hist.length - 1] += 1
  const idx = buckets.findIndex(b => seconds <= b)
  if (idx >= 0) hist[idx] += 1
}

function label(str) { return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"') }

function render(inFlight) {
  const lines = [
    '# HELP lbbbs_http_requests_total HTTP requests total',
    '# TYPE lbbbs_http_requests_total counter'
  ]
  for (const [key, value] of requests) {
    const [method, route, status] = key.split('|')
    lines.push(`lbbbs_http_requests_total{method="${label(method)}",route="${label(route)}",status="${status}"} ${value}`)
  }
  lines.push('# HELP lbbbs_http_errors_total HTTP error responses', '# TYPE lbbbs_http_errors_total counter')
  for (const [key, value] of errors) {
    const [method, route, status] = key.split('|')
    lines.push(`lbbbs_http_errors_total{method="${label(method)}",route="${label(route)}",status="${status}"} ${value}`)
  }
  lines.push('# HELP lbbbs_http_request_duration_seconds Request latency', '# TYPE lbbbs_http_request_duration_seconds histogram')
  for (const [key, hist] of latency) {
    const [method, route] = key.split('|')
    let cumulative = 0
    buckets.forEach((b, i) => {
      cumulative += hist[i]
      lines.push(`lbbbs_http_request_duration_seconds_bucket{method="${label(method)}",route="${label(route)}",le="${b}"} ${cumulative}`)
    })
    lines.push(`lbbbs_http_request_duration_seconds_bucket{method="${label(method)}",route="${label(route)}",le="+Inf"} ${hist[hist.length - 1]}`)
    lines.push(`lbbbs_http_request_duration_seconds_sum{method="${label(method)}",route="${label(route)}"} ${hist[hist.length - 2]}`)
    lines.push(`lbbbs_http_request_duration_seconds_count{method="${label(method)}",route="${label(route)}"} ${hist[hist.length - 1]}`)
  }
  lines.push('# HELP lbbbs_in_flight_requests Current in-flight requests', '# TYPE lbbbs_in_flight_requests gauge')
  lines.push(`lbbbs_in_flight_requests ${inFlight}`)
  return lines.join('\n') + '\n'
}

module.exports = { observe, render, enabled: () => config.metricsEnabled }
