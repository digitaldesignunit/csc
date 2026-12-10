/**
 * The admin page "Mail templates" (decision 8.138 e): what the page needs
 * from a preview. The response of `GET /admin/mail-templates` lists every
 * mail with its rendered HTML and plain text.
 */
export type MailPreview = {
  kind: string
  label: string
  when: string
  subject: string
  reply_to?: string | null
  html: string
  text: string
}

export type MailPreviews = { to?: string | null; mails: MailPreview[] }

const DARK_QUERY = '@media (prefers-color-scheme: dark)'

/**
 * The HTML as a client in dark mode shows it: the mail carries its dark colours
 * in a `prefers-color-scheme: dark` block, and an iframe follows the browser's
 * setting, not the page's. The block is made unconditional for the preview.
 */
export function forcedDark(html: string): string {
  return html.split(DARK_QUERY).join('@media all')
}

export type PreviewScheme = 'light' | 'dark'
export type PreviewWidth = 'desktop' | 'phone'

/** The logos of the mail as `data:` URLs, the light and the dark one. */
export type MailLogos = { light?: string | null; dark?: string | null }

const LOGO_SRC = {
  light: /src="[^"]*\/logo\/csc-mail-light\.png"/,
  dark: /src="[^"]*\/logo\/csc-mail-dark\.png"/,
}

/**
 * The HTML for the chosen scheme. `logos` are the two logos of the mail as
 * `data:` URLs: the sandboxed frame has no origin of its own, so the site's
 * content policy does not let it load them from the site (a real mail client
 * loads them from there). A logo that is not given is left as it is.
 */
export function previewHtml(html: string, scheme: PreviewScheme, logos?: MailLogos | null): string {
  let shown = html
  for (const theme of ['light', 'dark'] as const) {
    const url = logos?.[theme]
    if (url) shown = shown.replace(LOGO_SRC[theme], () => `src="${url}"`)
  }
  return scheme === 'dark' ? forcedDark(shown) : shown
}

/** The width of the frame: a phone is 375 px, a desktop mail client about 680. */
export const PREVIEW_WIDTHS: Record<PreviewWidth, number> = { desktop: 680, phone: 375 }

/** Why a test send failed, for the page: the backend's reason, else a general one. */
export function testFailure(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return 'The test mail could not be sent'
}
