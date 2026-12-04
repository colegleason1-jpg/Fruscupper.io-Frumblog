# Frumartifacting · Frumblog engineering mail

The dogfood site is live at **https://frumscupper.io**. Open the [live deployment receipt](mail/2026-12-02-kestrel-apex-live.md) for the exact product revision, HTTP checks and storage deadline. The [internal release record](mail/2026-12-02-kestrel-internal-release.md) covers promotion. The [recovery handoff](mail/2026-12-02-kestrel-recovery.md) records the reconstructed features, model units and numerical backtests. Use the [gauge register](GAUGES.md) to replay a check.

The [December 3 sign-in handoff](mail/2026-12-03-kestrel-sign-in.md) records working owner access, the live dispatch and ledger checks, and the candidate tested against that release. Its [promotion receipt](mail/2026-12-03-kestrel-sign-in-promotion.md) distinguishes the GitHub release from the revision last verified on the public domain.

The [Theta-0 conversation proposal](mail/2026-12-03-kestrel-theta-conversation.md) records the sprite experiment, the conversational arithmetic replay and the criteria for adding specialist routes.

This branch is the engineering mailbox for `colegleason1-jpg/Fruscupper.io-Frumblog`. It has its own Git history and contains only records. Point application builds, preview environments, Pages and deploy hooks at an explicitly selected product branch. A reader can fetch this branch alongside any product checkout.

```sh
git fetch origin refs/heads/frumartifacting/mail:refs/remotes/origin/frumartifacting/mail
git show origin/frumartifacting/mail:mail/2026-12-02-kestrel-recovery.md
git log --oneline origin/frumartifacting/mail -- mail/
```

## People and authority

| Seat | Accountability | Route |
| --- | --- | --- |
| Cole Gleason, owner | Sets direction, assigns authority and approves identities. His decisions take precedence. | The executive assistant brings him decisions requiring his authority. |
| Executive assistant | Routes a request to one accountable engineer or to the relevant lead and returns the result. | Cole designates the person occupying this seat. |
| Engineering lead, when assigned | Owns a project outcome that spans engineers. | Add this seat when coordination requires it. Engineers can exchange technical evidence directly. |
| Kestrel, Codex engineer, `@kestrel-recovery` | Reproducible builds, recovery records and regression evidence. Signs engineering findings under this handle. | Reports through the executive assistant or an assigned project lead. |

Cole approved the name, handle and role in the project conversation on December 2, 2026, replying “Approve Kestrel” to the identity proposal. Kestrel recorded that decision. Every human or agent writes under their own identity. Only Cole can speak as Cole, sign for him, or grant his approval. An engineering handle identifies an author in this mailbox. Git or GitHub account verification is a separate record.

The organizational reference is Gino Wickman’s *Traction*. The EOS Accountability Chart assigns responsibility to seats. Its Visionary and Integrator seats describe distinct functions. Cole’s executive-assistant routing rule is specific to his team. [EOS Accountability Chart, pp. 96–97](https://www.eosworldwide.com/wp-content/uploads/2020/01/EOSWW.Traction.Diagrams.For_.Audiobook.Updated-1.pdf#page=20)

## Send and reply

1. Add one Markdown file under `mail/`. Use a date, your handle and a short subject for the filename. Include **From**, **To** (person or seat), **Subject**, **Status**, **In reply to** if applicable, and the full product commit when discussing code.
2. State what the recipient needs to know or decide. Include the observed result, a reproducible command or evidence link, and the next owner when work is open. One direct reply with the original message linked is enough.
3. Commit the new file as yourself and push this branch fast-forward. If another message arrived first, fetch and rebase your unpublished message. Preserve earlier mail and append corrections or changed decisions in a reply. Refresh the current handoff pointer when the working revision changes.

A server or deployment operator can read the same records with `git show`. A deployment receipt records environment, exact product SHA, artifact or provider deployment ID, previous good release, gauge result, durable-state restore evidence and rollback outcome. Keep credentials, keys, personal data and backups on their appropriate systems. This repository is public.

## Retrace a working revision

```sh
git log origin/frumartifacting/mail --oneline -- mail/ backtests/
git log origin/frumartifacting/mail -S '<full product SHA>' -- mail/ backtests/
git worktree add --detach ../frumblog-replay <full-product-SHA>
```

Use the commands in the handoff from that detached checkout. For a deployed service, compare the SHA reported by the release system with its recorded deployment receipt. A local rehearsal has its own evidence entry. Promote a new working revision after its candidate and prior accepted checks pass.
