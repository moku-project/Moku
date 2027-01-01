export const REPO = 'moku-project/Moku'
export const REPO_URL = `https://github.com/${REPO}`
export const LOGO_URL = `https://raw.githubusercontent.com/${REPO}/main/static/moku_logo.png`
export const DISCORD_URL = 'https://discord.gg/Jq3pwuNqPp'
export const WEBSITE_URL = 'https://moku-project.github.io'

export const PROJECT_LINKS = [
  { label: 'Website', url: WEBSITE_URL },
  { label: 'GitHub',  url: REPO_URL },
  { label: 'Discord', url: DISCORD_URL },
]

// Discord shows at most two buttons.
export const PRESENCE_LINKS = [
  { label: 'Website', url: WEBSITE_URL },
  { label: 'Discord', url: DISCORD_URL },
]
