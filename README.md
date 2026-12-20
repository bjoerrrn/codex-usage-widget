# Codex Usage for Scriptable

An unofficial small iPhone and iPad Home Screen widget for checking your ChatGPT Codex quotas at a glance. It runs in [Scriptable](https://scriptable.app/) as a single JavaScript file. Once set up, it fetches directly from ChatGPT without a Mac running in the background, a CodexBar installation, or a relay.

<img src="preview.png" width="220" alt="Small Codex widget showing session and weekly quota, reset countdowns, and reset-credit status">

*Layout preview based on a recorded widget display. Numbers are from that snapshot.*

## What it shows

- **Session and weekly quota** with the percent left and the time until each reset. Other window lengths are shown when ChatGPT reports them.
- **Session pace** with a marker for even usage and an estimated time to empty when current usage projects to run out before reset.
- **Weekly windows** counts how many full session-length intervals fit before the weekly reset. Estimating how many session quotas the weekly allowance can cover requires historical samples. This widget keeps no usage history.
- **Reset credit** shows the next saved reset-credit expiry. These credits are separate from regular quota resets and paid usage credits.
- **Plan and update time**, with an optional label for your account.

## Install

You need Scriptable and a Codex CLI login made with **Sign in with ChatGPT**. Setup uses an access token from that login. When the token expires, replace it manually. The widget uses internal ChatGPT endpoints, so availability can change.

1. Open [CodexUsage.js](CodexUsage.js) and copy the entire file into a new Scriptable script named **Codex Usage**.
2. Run the script in the app. Enter your **Codex access token** and, if available, its matching **ChatGPT account ID**. The account ID comes from the same login and the optional widget label is for display.
3. Add a **small** Scriptable widget to your Home Screen, edit it and choose **Codex Usage** as the script.

Tap **↻ Refresh** next to the update time to fetch current quota and reset-credit data. On hosts that support Scriptable widget actions, the control refreshes in place. Otherwise, a tap opens a fresh preview in Scriptable. Run the script from the app to manage credentials or choose **Open usage dashboard**. [Scriptable widget actions](https://scriptable.app/docs/reference/widgetstack/#setactiontitle-options)

The widget uses a clear background. Native wallpaper transparency requires iOS or iPadOS 27.2 or newer and a Scriptable version that supports it. The Home Screen may still draw a glass outline based on its appearance settings. [Scriptable background options](https://scriptable.app/docs/reference/listwidget/#backgroundstyle)

## Find the Codex access token

On the computer where you use Codex CLI, run `codex login` and choose **Sign in with ChatGPT** if you have yet to sign in. The widget uses the subscription login. An OpenAI Platform API key is for usage-based access. [Codex authentication](https://learn.chatgpt.com/docs/auth)

For a file-backed login, open `auth.json` in your Codex home directory, normally `~/.codex/auth.json`. If you set `CODEX_HOME`, use the file in that directory.

| Scriptable field | Where to find it |
| --- | --- |
| Codex access token | `tokens.access_token` |
| ChatGPT account ID | `tokens.account_id` from the same file. Leave it blank if absent. |
| Widget label | Optional display name. Leave it blank if you want to keep account details off your Home Screen. |

On macOS with `jq` installed, you can copy just the access token to the clipboard without printing it:

```sh
jq -erj '.tokens.access_token | strings | select(length > 0)' "${CODEX_HOME:-$HOME/.codex}/auth.json" | pbcopy
```

Paste the token into the secure field in Scriptable. Use a password manager if you need to move the token between devices. Keep the refresh token and full `auth.json` out of Scriptable, chat, and issue reports. If the file is absent after sign-in, Codex may be using the system credential store. The clipboard command applies to file-backed logins. [Codex credential storage](https://learn.chatgpt.com/docs/auth#credential-storage)

## Troubleshooting

| Widget shows | What to check |
| --- | --- |
| **Access expired** | Get a current token from the intended Codex CLI login, then run the script in Scriptable and choose **Replace credentials**. Use the same option after changing workspaces. |
| **Access denied** | Check that the token and account ID come from the same ChatGPT login and that the workspace grants access. |
| **Reset credit · None** | ChatGPT reported zero saved reset credits. The quota reset timers still apply. |
| **Reset credit · Unavailable** | The widget could not load reset-credit inventory. It can still show quota data. |
| **Old countdowns** | Tap **Refresh** in the widget or use **Preview** in Scriptable to fetch a fresh reading. The widget requests an automatic refresh after 30 minutes. iOS determines the actual schedule. |

## Privacy

The widget stores the access token, account ID, and optional label using Scriptable Keychain. It makes read-only HTTPS requests to fixed ChatGPT URLs, blocks redirects, and does not print the token or raw responses. The OAuth token retains the permissions of your Codex CLI login. **Remove credentials** clears the Scriptable Keychain entry. It does not revoke the Codex CLI login. [Scriptable Keychain](https://scriptable.app/docs/reference/keychain/)

## Credits and license

The requests and response fields follow [CodexBar's Codex fetcher](https://github.com/steipete/CodexBar/blob/main/Sources/CodexBarCore/Providers/Codex/CodexOAuth/CodexOAuthUsageFetcher.swift) and [Codex provider notes](https://github.com/steipete/CodexBar/blob/main/docs/codex.md). This standalone widget is independent of OpenAI, Scriptable, and CodexBar.

The widget files in this folder are available under the [MIT License](LICENSE).
