'use client'

/**
 * Mail templates (decision 8.138 e), for admins: every mail the catalog
 * sends, rendered with invented sample data. The HTML is shown in a sandboxed
 * frame (no scripts, no access to this page), light or in the dark colours,
 * at a desktop or a phone width; the plain text is the fallback a client
 * without HTML shows. "Send me a test" mails the chosen one to your own
 * address through the normal send path, and shows the reason when that fails.
 * The frame has no origin of its own and the site's content policy lets it load
 * only `data:` images, so the two logos of the mails (light and dark) are
 * fetched once from the site and put into the preview as `data:` URLs (a real
 * mail client loads them from the site).
 */
import { useEffect, useState } from 'react'
import { Loader2, Send } from 'lucide-react'
import { toast } from 'sonner'

import { WriteButton } from '@/components/ui/write-button'
import { Card } from '@/components/ui/card'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { backendJson } from '@/lib/backend'
import {
  PREVIEW_WIDTHS,
  previewHtml,
  testFailure,
  type MailLogos,
  type MailPreviews,
  type PreviewScheme,
  type PreviewWidth,
} from '@/lib/mailPreview'
import { LoadingBlock } from '@/components/brand/DiceLoader'
import { resolveStatic } from '@/lib/utils'

export default function MailTemplatesPage() {
  const [data, setData] = useState<MailPreviews | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [kind, setKind] = useState<string | null>(null)
  const [scheme, setScheme] = useState<PreviewScheme>('light')
  const [width, setWidth] = useState<PreviewWidth>('desktop')
  const [format, setFormat] = useState<'html' | 'text'>('html')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [logos, setLogos] = useState<MailLogos | null>(null)

  useEffect(() => {
    let cancelled = false
    const dataUrl = (name: string) => fetch(resolveStatic(`/logo/${name}`))
      .then((response) => response.blob())
      .then((blob) => new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
      }))
      .catch(() => null) // the preview then shows the image as a mail client would when it is blocked
    Promise.all([dataUrl('csc-mail-light.png'), dataUrl('csc-mail-dark.png')])
      .then(([light, dark]) => { if (!cancelled) setLogos({ light, dark }) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false
    backendJson<MailPreviews>('/admin/mail-templates')
      .then((body) => {
        if (cancelled) return
        setData(body)
        setKind((current) => current ?? body.mails[0]?.kind ?? null)
      })
      .catch((err) => { if (!cancelled) setError(testFailure(err)) })
    return () => { cancelled = true }
  }, [])

  const mail = data?.mails.find((m) => m.kind === kind) ?? null

  const sendTest = async () => {
    if (!mail) return
    setSending(true)
    setSendError(null)
    try {
      const sent = await backendJson<{ to: string }>(
        `/admin/mail-templates/${encodeURIComponent(mail.kind)}/test`, { method: 'POST' })
      toast.success(`Test mail sent to ${sent.to}`)
    } catch (err) {
      const reason = testFailure(err)
      setSendError(reason)
      toast.error('The test mail was not sent')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-3 sm:p-5">
      <div className="space-y-1">
        <h1 className="flex items-center gap-2 text-xl font-bold sm:text-2xl">
          Mail templates
        </h1>
        <p className="text-sm text-muted-foreground">
          Every mail the catalog sends, with invented sample data. The words are in{' '}
          <code className="rounded bg-muted px-1 text-xs">src/backend/templates/mail/</code>.
        </p>
      </div>

      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      {!data && !error && (
        <LoadingBlock />
      )}

      {data && (
        <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <nav aria-label="Mails">
            <ul className="space-y-1.5">
              {data.mails.map((entry) => (
                <li key={entry.kind}>
                  <button
                    type="button"
                    onClick={() => { setKind(entry.kind); setSendError(null) }}
                    aria-current={entry.kind === kind}
                    className={`w-full rounded-md px-3 py-2 text-left text-sm transition-colors ${
                      entry.kind === kind
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-card hover:bg-muted/40'}`}
                  >
                    <span className="block font-medium">{entry.label}</span>
                    <span className={`block text-xs ${entry.kind === kind ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}>{entry.when}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          {mail && (
            <Card className="min-w-0 space-y-3 p-3 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <dl className="min-w-0 space-y-0.5 text-sm">
                  <div className="flex gap-2"><dt className="w-16 shrink-0 text-muted-foreground">Subject</dt><dd className="min-w-0 break-words font-medium">{mail.subject}</dd></div>
                  <div className="flex gap-2"><dt className="w-16 shrink-0 text-muted-foreground">Reply-To</dt><dd className="min-w-0 break-words">{mail.reply_to || 'none'}</dd></div>
                </dl>
                <WriteButton type="button" size="sm" onClick={() => void sendTest()} disabled={sending || !data.to}
                  title={data.to ? `Sends to ${data.to}` : 'Your account has no e-mail address'}>
                  {sending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
                  Send me a test
                </WriteButton>
              </div>
              {data.to && <p className="text-xs text-muted-foreground">The test goes to {data.to}.</p>}
              {sendError && <p className="text-sm text-destructive" role="alert">{sendError}</p>}

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SegmentedControl label="Format" className="w-auto" value={format} onValueChange={(next) => setFormat(next as 'html' | 'text')}
                    options={[{ value: 'html', label: 'HTML' }, { value: 'text', label: 'Plain text' }]} />
                  {format === 'html' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <SegmentedControl label="Colour scheme" className="w-auto" value={scheme} onValueChange={(next) => setScheme(next as PreviewScheme)}
                        options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
                      <SegmentedControl label="Width" className="w-auto" value={width} onValueChange={(next) => setWidth(next as PreviewWidth)}
                        options={[{ value: 'desktop', label: 'Desktop' }, { value: 'phone', label: 'Phone' }]} />
                    </div>
                  )}
                </div>
                {format === 'html' ? (
                  <div className="overflow-x-auto rounded-md bg-muted/40 p-2">
                    <iframe
                      key={`${mail.kind}-${scheme}`}
                      title={`Preview of the mail: ${mail.label}`}
                      sandbox=""
                      srcDoc={previewHtml(mail.html, scheme, logos)}
                      className="mx-auto block h-[42rem] max-w-full rounded border-0 bg-white"
                      style={{ width: PREVIEW_WIDTHS[width] }}
                    />
                  </div>
                ) : (
                  <pre className="max-h-[42rem] overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/40 p-3 font-mono text-xs leading-relaxed">{mail.text}</pre>
                )}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}
