type Host = {
  postMessage: (message: unknown) => void
}

let api: Host | null | undefined

export function host() {
  if (api !== undefined) return api
  const acquire = (window as Window & { acquireVsCodeApi?: () => Host }).acquireVsCodeApi
  api = acquire ? acquire() : null
  return api
}

export function tellHost(message: unknown) {
  host()?.postMessage(message)
}
