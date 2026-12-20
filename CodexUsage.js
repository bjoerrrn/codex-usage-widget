// Paste this entire file into a new Scriptable script.
const key = "codex-usage-widget.credentials.v1"
const api = "https://chatgpt.com/backend-api/wham/"
const dashboard = "https://chatgpt.com/codex/cloud/settings/analytics#usage"
const minute = 60_000
const hour = 60 * minute

class WidgetError extends Error {}

function credentials(token, accountId, label) {
  if (typeof token !== "string" || !/^[A-Za-z0-9._~+\/=-]+$/.test(token) ||
      typeof accountId !== "string" || !/^[A-Za-z0-9_-]*$/.test(accountId) ||
      typeof label !== "string" || label.length > 80) {
    throw new WidgetError("Check the access token, account ID, and label.")
  }
  return { token, accountId, label }
}

function savedCredentials() {
  if (!Keychain.contains(key)) return null
  const { token, accountId, label } = JSON.parse(Keychain.get(key))
  return credentials(token, accountId, label)
}

async function getJSON(path, auth, extraHeaders = {}) {
  const request = new Request(api + path)
  request.method = "GET"
  request.allowInsecureRequest = false
  request.onRedirect = () => null
  request.timeoutInterval = 5
  const headers = {
    Authorization: `Bearer ${auth.token}`,
    Accept: "application/json",
    "Cache-Control": "no-cache, no-store",
    ...extraHeaders,
  }
  if (auth.accountId) headers["ChatGPT-Account-Id"] = auth.accountId
  request.headers = headers

  let body
  try {
    body = await request.loadString()
  } catch {
    // Scriptable may throw before populating the response.
  }
  const status = request.response?.statusCode
  if (status === 401) throw new WidgetError("Access expired. Open Scriptable to replace the token.")
  if (status === 403) throw new WidgetError("Access denied. Check the token and workspace.")
  if (status === 429) throw new WidgetError("Rate limited. Try again later.")
  if (status && (status < 200 || status >= 300)) {
    throw new WidgetError("ChatGPT usage request failed.")
  }
  if (body === undefined || !status) throw new WidgetError("Could not reach ChatGPT.")
  try {
    return JSON.parse(body)
  } catch {
    throw new WidgetError("ChatGPT returned an unreadable response.")
  }
}

function readWindow(raw, fallbackName) {
  if (!Number.isFinite(raw?.used_percent) || raw.used_percent < 0) return null
  const duration = Number.isFinite(raw.limit_window_seconds) && raw.limit_window_seconds > 0
    ? raw.limit_window_seconds * 1000 : null
  const name = ({
    [5 * hour]: "Session",
    [7 * 24 * hour]: "Weekly",
    [30 * 24 * hour]: "30-day",
  })[duration] ?? fallbackName
  return {
    name,
    duration,
    left: Math.max(0, 100 - raw.used_percent),
    reset: Number.isFinite(raw.reset_at) && raw.reset_at > 0 ? raw.reset_at * 1000 : null,
  }
}

function readCredits(raw, now) {
  if (!Number.isInteger(raw?.available_count) || raw.available_count < 0 ||
      !Array.isArray(raw.credits)) return null
  const expiry = raw.credits
    .filter(credit => credit?.status === "available" && typeof credit.expires_at === "string")
    .map(credit => Date.parse(credit.expires_at))
    .filter(date => date > now)
    .sort((a, b) => a - b)[0] ?? null
  return { expiry, count: raw.available_count }
}

async function fetchCodex(auth) {
  const [usage, inventory] = await Promise.all([
    getJSON("usage", auth),
    getJSON("rate-limit-reset-credits", auth, {
      "OpenAI-Beta": "codex-1",
      originator: "Codex Desktop",
    }).catch(() => null),
  ])
  const now = Date.now()
  const windows = [
    readWindow(usage?.rate_limit?.primary_window, "Primary"),
    readWindow(usage?.rate_limit?.secondary_window, "Secondary"),
  ].filter(Boolean)
  const plan = typeof usage?.plan_type === "string" ? usage.plan_type.slice(0, 32) : ""
  if (!windows.length && !plan) throw new WidgetError("ChatGPT returned no usage information.")
  return { provider: "Codex", plan, label: auth.label, windows, credits: readCredits(inventory, now), now }
}

function countdown(ms) {
  if (ms < minute) return "<1m"
  const minutes = Math.floor(ms / minute)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor(minutes / 60) % 24
  if (days) return hours ? `${days}d ${hours}h` : `${days}d`
  const remainder = minutes % 60
  if (hours) return remainder ? `${hours}h ${remainder}m` : `${hours}h`
  return `${remainder}m`
}

function sessionPace(window, now) {
  if (!window.duration || !window.reset) return null
  const timeLeft = window.reset - now
  if (timeLeft <= 0 || timeLeft >= window.duration) return null
  const target = 100 * timeLeft / window.duration
  const used = 100 - window.left
  const untilEmpty = used > 0 ? window.left * (window.duration - timeLeft) / used : Infinity
  const depletion = window.left > 0 && untilEmpty < timeLeft ? countdown(untilEmpty) : null
  return { target, depletion }
}

function creditText(credits, now) {
  if (!credits) return "Unavailable"
  if (credits.expiry) return `Exp. ${countdown(credits.expiry - now)}`
  return credits.count ? `${credits.count} saved` : "None"
}

function line(parent, value, size, color, bold = false) {
  const text = parent.addText(value)
  text.font = bold ? Font.semiboldSystemFont(size) : Font.systemFont(size)
  text.textColor = new Color(color)
  text.shadowColor = new Color("000000", 0.8)
  text.shadowRadius = 2
  text.lineLimit = 1
  text.minimumScaleFactor = 0.75
}

function addRefreshControl(parent) {
  const control = parent.addStack()
  control.setPadding(2, 4, 2, 4)
  line(control, "↻ Refresh", 9, "D4DCFF", true)
  if (typeof control.setAction === "function") {
    control.setAction("Refresh", { id: "refresh" })
  }
}

function row(parent, left, right, leftSize, rightSize, rightColor = "B6C2D8") {
  const stack = parent.addStack()
  stack.centerAlignContent()
  line(stack, left, leftSize, "F1F4FC", true)
  stack.addSpacer()
  if (right) {
    stack.addSpacer(4)
    line(stack, right, rightSize, rightColor, true)
  }
}

function bar(parent, width, percent, marker, accent) {
  const height = 4
  const draw = new DrawContext()
  draw.size = new Size(width, height)
  draw.opaque = false
  draw.respectScreenScale = true
  const fill = (length, color) => {
    const radius = Math.min(height / 2, length / 2)
    const path = new Path()
    path.addRoundedRect(new Rect(0, 0, length, height), radius, radius)
    draw.setFillColor(new Color(color))
    draw.addPath(path)
    draw.fillPath()
  }
  fill(width, "42516A")
  if (percent > 0) fill(width * percent / 100, accent)
  if (marker !== null) {
    draw.setFillColor(new Color("F1F4FC"))
    const x = Math.max(0, Math.min(width - 1, width * marker / 100))
    draw.fillRect(new Rect(x, 0, 1, height))
  }
  parent.addImage(draw.getImage())
}

function render(snapshot, error, retry = false) {
  const wide = config.runsInWidget && ["medium", "large", "extraLarge"].includes(config.widgetFamily)
  const widget = new ListWidget()
  widget.backgroundColor = Color.clear()
  if (typeof widget.backgroundStyle === "string") widget.backgroundStyle = "transparent"
  const sideInset = wide ? 16 : 12
  widget.setPadding(11, sideInset, 11, sideInset)
  widget.spacing = 0
  widget.refreshAfterDate = new Date(Date.now() + 30 * minute)
  const runURL = URLScheme.forRunningScript()
  const separator = runURL.includes("?") ? "&" : "?"
  widget.url = snapshot || retry ? `${runURL}${separator}refresh=1` : runURL
  const plan = snapshot?.plan ? snapshot.plan[0].toUpperCase() + snapshot.plan.slice(1) : ""
  row(widget, snapshot?.provider ?? "Codex", plan, 16, 11)

  if (!snapshot) {
    widget.addSpacer(5)
    const message = widget.addText(error)
    message.font = Font.systemFont(12)
    message.textColor = new Color("B6C2D8")
    message.shadowColor = new Color("000000", 0.8)
    message.shadowRadius = 2
    if (retry) {
      widget.addSpacer(5)
      addRefreshControl(widget)
    }
    return widget
  }

  if (!snapshot.windows.length) {
    widget.addSpacer(6)
    line(widget, "No quota windows reported", 11, "B6C2D8")
  }
  const session = snapshot.windows.find(window => window.name === "Session")
  for (const window of snapshot.windows) {
    widget.addSpacer()
    const reset = window.reset === null ? "Reset unknown" : window.reset <= snapshot.now
      ? "Reset due" : `↻ ${countdown(window.reset - snapshot.now)}`
    const pace = window.name === "Session" ? sessionPace(window, snapshot.now) : null
    const accent = window.left <= 25 ? "F8C48B" : window.name === "Weekly" ? "85DECC" : "B0BBFF"
    row(widget, window.name, `${Math.round(window.left)}% left`, 11, 14, accent)
    widget.addSpacer(2)
    bar(widget, wide ? 320 : 140, window.left, pace?.target ?? null, accent)
    widget.addSpacer(2)
    let detail = reset
    if (pace?.depletion) detail += ` · ~${pace.depletion} to empty`
    if (window.name === "Weekly" && session?.duration && window.reset > snapshot.now) {
      const windowsLeft = Math.floor((window.reset - snapshot.now) / session.duration)
      if (windowsLeft > 0) detail += ` · ${windowsLeft} window${windowsLeft === 1 ? "" : "s"}`
    }
    line(widget, detail, 9, "B6C2D8")
  }

  widget.addSpacer()
  row(widget, "Reset credit", creditText(snapshot.credits, snapshot.now), 10, 10, "D4DCFF")
  const clock = new DateFormatter()
  clock.useNoDateStyle()
  clock.useShortTimeStyle()
  const time = clock.string(new Date(snapshot.now))
  const label = snapshot.label ? ` · ${snapshot.label}` : ""
  const footer = widget.addStack()
  footer.centerAlignContent()
  line(footer, `Updated ${time}${label}`, 9, "B6C2D8")
  footer.addSpacer()
  addRefreshControl(footer)
  return widget
}

async function editCredentials(previous) {
  const prompt = new Alert()
  prompt.title = "Connect Codex"
  prompt.message = "Enter the Codex access token. Use the account ID from the same login for workspace routing."
  prompt.addSecureTextField("Codex access token", "")
  prompt.addTextField("ChatGPT account ID", previous?.accountId ?? "")
  prompt.addTextField("Widget label (optional)", previous?.label ?? "")
  prompt.addAction("Connect")
  prompt.addCancelAction("Cancel")
  if (await prompt.presentAlert() !== 0) return null
  const auth = credentials(
    prompt.textFieldValue(0).trim(), prompt.textFieldValue(1).trim(), prompt.textFieldValue(2).trim(),
  )
  const snapshot = await fetchCodex(auth)
  Keychain.set(key, JSON.stringify(auth))
  return snapshot
}

async function run() {
  try {
    const auth = savedCredentials()
    if (config.runsInWidget) {
      if (!auth) return render(null, "Open Scriptable to connect Codex.")
      return render(await fetchCodex(auth))
    }

    if (!config.runsInApp) return null
    if (!auth) {
      const snapshot = await editCredentials(null)
      return snapshot ? render(snapshot) : null
    }
    if (URLScheme.parameter("refresh") === "1") {
      return render(await fetchCodex(auth))
    }

    const menu = new Alert()
    menu.title = "Codex Usage"
    menu.addAction("Preview")
    menu.addAction("Replace credentials")
    menu.addDestructiveAction("Remove credentials")
    menu.addAction("Open usage dashboard")
    menu.addCancelAction("Cancel")
    switch (await menu.presentSheet()) {
      case 0:
        return render(await fetchCodex(auth))
      case 1: {
        const snapshot = await editCredentials(auth)
        return snapshot ? render(snapshot) : null
      }
      case 2:
        Keychain.remove(key)
        return null
      case 3:
        Safari.open(dashboard)
        return null
      default:
        return null
    }
  } catch (error) {
    const message = error instanceof WidgetError ? error.message : "Could not load Codex usage."
    return render(null, message, config.runsInWidget)
  }
}

const widget = await run()
if (widget && config.runsInWidget) Script.setWidget(widget)
if (widget && config.runsInApp && !config.runsInWidget) await widget.presentSmall()
Script.complete()
