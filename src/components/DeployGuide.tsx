import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

function Command({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="border-b border-slate-200 py-3 last:border-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-1 flex items-center justify-between gap-2 text-slate-950">
        <code className="min-w-0 break-words font-mono text-sm">{value}</code>
        <button type="button" aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
          className="rounded p-2 text-slate-600 hover:bg-slate-100"
          onClick={async () => {
            try { await navigator.clipboard.writeText(value); setCopied(true); }
            catch { setCopied(false); }
          }}>
          {copied ? <Check aria-hidden="true" size={15} /> : <Copy aria-hidden="true" size={15} />}
        </button>
      </dd>
    </div>
  );
}

export function DeployGuide() {
  const row = 'grid gap-4 border-b border-slate-200 py-8 md:grid-cols-3 md:gap-8';
  const heading = 'font-serif text-2xl font-semibold tracking-tight text-slate-950';
  const link = 'font-medium text-[#1E3A8A] underline underline-offset-4';
  return (
    <article className="mx-auto max-w-5xl px-6 py-12 text-sm leading-relaxed text-slate-700 md:py-16">
      <header className="border-b border-slate-300 pb-9">
        <p className="text-xs font-medium tracking-widest text-slate-500 uppercase">Deploy guide</p>
        <h1 className="mt-3 font-serif text-4xl font-semibold tracking-tight text-slate-950">Hosting Frumscupper on Render and Cloudflare</h1>
        <p className="mt-4 max-w-2xl text-base">Render runs the application and keeps its ledger. Cloudflare handles DNS and can proxy requests once the origin certificate is ready.</p>
      </header>
      <section className={row}>
        <h2 className={heading}>Build the origin</h2>
        <div className="space-y-3 md:col-span-2">
          <p>Create a Node web service from the repository. These commands build the React site and the Express server. The repository includes the Bun dependency lock. Node 24 and Bun 1.4.5 were used for the recovery build.</p>
          <dl className="rounded-lg border border-slate-200 bg-white px-4">
            <Command label="Build command" value="NODE_ENV=development bun install --frozen-lockfile && npm run build" />
            <Command label="Start command" value="npm start" />
            <Command label="Health check path" value="/api/health" />
          </dl>
        </div>
      </section>
      <section className={row}>
        <h2 className={heading}>Preserve the ledger</h2>
        <div className="space-y-3 md:col-span-2">
          <p>Use one service instance with a persistent disk. Mount it at <code>/var/data/frumscupper</code> and set <code>DATA_DIR</code> to that exact path. Custom dispatches, accounts, the ledger and the validator identity all live there. Render offers persistent disks on paid services.</p>
          <p>Set <code>ADMIN_USERNAME</code>, <code>ADMIN_PASSCODE</code>, a random <code>SESSION_SECRET</code>, and the public <code>APP_URL</code> in the service environment. Configure optional connectors there as needed. For a first staging deployment, leave payment credentials unset. The production build displays purchases as offline.</p>
          <p>Save a staging backup. Restore it into a fresh service and verify that the article, wallet balance, chain head and validator fingerprint still match.</p>
          <a className={link} href="https://render.com/docs/disks" target="_blank" rel="noreferrer">Render persistent disks</a>
        </div>
      </section>
      <section className={row}>
        <h2 className={heading}>Connect the domain</h2>
        <div className="space-y-3 md:col-span-2">
          <p>Add the custom domain on Render. In Cloudflare DNS, use the target Render supplies and select <strong>DNS only</strong>. Verify the domain in Render and wait for the origin TLS certificate. You can then enable the proxy and use <strong>Full (strict)</strong> encryption.</p>
          <p>Keep authenticated API responses out of shared caches. If you enable the included scheduled Worker, point <code>ORIGIN_WATCHDOG_URL</code> at the origin’s <code>/api/watchdog</code> and configure the same <code>WATCHDOG_SECRET</code> on both services. The response reports the published corpus fingerprint and storage permissions.</p>
          <p>For the optional Drive import, add the production hostname to the authorized domains in Firebase Authentication.</p>
          <a className={link} href="https://render.com/docs/configure-cloudflare-dns" target="_blank" rel="noreferrer">Cloudflare DNS for Render custom domains</a>
        </div>
      </section>
    </article>
  );
}
