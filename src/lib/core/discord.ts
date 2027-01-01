import { platformService }  from '#lib/platform-service/index.ts'
import { settingsState }    from '#lib/state/settings.svelte.ts'
import type { Manga }       from '#lib/types/manga.ts'
import { t }              from '#lib/i18n/index.svelte.ts'
import type { Chapter }     from '#lib/types/chapter.ts'
import { mediaMode }        from '#lib/core/mediaUnits.ts'
import { LOGO_URL, WEBSITE_URL, PRESENCE_LINKS } from '#lib/core/projectLinks.ts'


const FALLBACK_IMAGE = 'moku_logo'

const ACTIVITY_TYPE          = 3

const STATUS_DISPLAY_DETAILS = 2

let sessionStart: number | null = null

let presenceEpoch = 0
const supersede = () => ++presenceEpoch


function trunc(s: string, max = 128): string {
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`
}

function formatChapter(manga: Manga, chapter: Chapter): string {
  const n = chapter.chapterNumber
  const num = Number.isInteger(n) ? n : n.toFixed(1)
  return t(`media.${mediaMode(manga.contentType)}.unit`, { num })
}

async function resolveCover(manga: Manga): Promise<string> {
  return manga.metadata?.coverUrl || FALLBACK_IMAGE
}

function buildReadingPresence(manga: Manga, chapter: Chapter, cover: string) {
  return {
    details:    trunc(manga.title),
    state:      t(`media.${mediaMode(manga.contentType)}.state`, { chapter: formatChapter(manga, chapter) }),
    timestamps: { start: sessionStart ?? Date.now() },
    assets: {
      largeImage: cover,
      largeText:  trunc(manga.title),
      smallImage: LOGO_URL,
      smallText:  'Moku',
      smallUrl:   WEBSITE_URL,
    },
    buttons: PRESENCE_LINKS,
    activityType:      ACTIVITY_TYPE,
    statusDisplayType: STATUS_DISPLAY_DETAILS,
  }
}

export async function initRpc(): Promise<void> {
  if (!platformService.isSupported('discord-rpc')) return
  if (!settingsState.settings.discordRpc) return
  sessionStart = Date.now()
}

export async function destroyRpc(): Promise<void> {
  if (!platformService.isSupported('discord-rpc')) return
  sessionStart = null
  supersede()
  await platformService.clearDiscordPresence()
}

export async function setReading(manga: Manga, chapter: Chapter): Promise<void> {
  if (!platformService.isSupported('discord-rpc')) return
  if (!settingsState.settings.discordRpc) return
  const epoch = supersede()

  const cover = await resolveCover(manga)
  if (epoch !== presenceEpoch) return

  await platformService.setDiscordPresence(buildReadingPresence(manga, chapter, cover))
}

export async function setIdle(): Promise<void> {
  if (!platformService.isSupported('discord-rpc')) return
  if (!settingsState.settings.discordRpc) return
  supersede()
  await platformService.setDiscordPresence({
    details:    t('notices.discord.browsing'),
    timestamps: { start: sessionStart ?? Date.now() },
    assets: { largeImage: FALLBACK_IMAGE, largeText: 'Moku' },
    buttons: PRESENCE_LINKS,
    activityType: ACTIVITY_TYPE,
  })
}

export async function clearReading(): Promise<void> {
  if (!platformService.isSupported('discord-rpc')) return
  if (!settingsState.settings.discordRpc) return
  supersede()
  await platformService.clearDiscordPresence()
}
