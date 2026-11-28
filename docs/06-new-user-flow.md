# New-user flow — widget to first project

This is the end-to-end flow for a new user who has just created an account and
completed their first payment. It covers the live Spec Studio on the home page,
the Stripe builder-pass checkout, the server-side claim, and the creation of the
first project.

- Price/limit source: `convex/lib/access.ts` — **$3 one-time Builder pass, 3
  project builds**.
- Start state: the visitor is signed in and has paid (or is on the paywall).
- End state: a project row exists and the user sees it in `/dashboard/projects`.

## 1. Entry states

| State | What the widget shows | Save / Download does |
| --- | --- | --- |
| Anonymous | Free preview + `$3` note | Inline sign-up form (`gate = auth`) |
| Signed up, no pass | Free preview + `$3` note | Paywall (`gate = paywall`) |
| Signed up, pass active | `N of 3 builds left` | Saves or downloads immediately |
| Signed up, pass used up | `All 3 builds used` | Paywall to buy another pass |
| Demo / fixtures | `Demo access` | Download works; save is explained as Convex-only |
| Unconfigured | Preview only | Explains `Auth is not configured` |

Only two actions are gated: **Save project** and **Download ZIP**. Previewing,
editing the spec, presets, sharing, and the plan/YAML view are always free.

## 2. Sequence

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Widget as Widget (/)
    participant Convex
    participant Stripe

    User->>Widget: preview + edit spec
    User->>Widget: Save project
    alt no session
        Widget->>Widget: open inline sign-up gate
        User->>Convex: username + password
        Convex-->>Widget: auth session + users row
    end
    Convex-->>Widget: accessStatus: no pass
    Widget-->>User: paywall: $3 / 3 builds
    User->>Widget: Get the pass
    Widget->>Convex: createAccessCheckout
    Convex->>Stripe: POST checkout/sessions
    Stripe-->>User: redirect to session.url
    User->>Stripe: pays by card on Stripe Checkout
    Stripe-->>User: redirect to /?claim={CHECKOUT_SESSION_ID} (studio in view)
    Widget->>Convex: claimAccessPass(sessionId)
    Convex->>Stripe: GET sessions/{id}
    Stripe-->>Convex: paid, status=complete, client_reference_id=me
    Convex->>Convex: insert accessPasses + audit event
    Convex-->>Widget: pass granted
    Widget->>Widget: read draft {spec, intent}
    Widget->>Convex: saveProject(spec)
    Convex->>Convex: projects + specs + audit, projectsUsed += 1
    Convex-->>User: /dashboard/projects?created=<slug>
    User->>User: success banner + highlighted project card
```

The `#studio` anchor on the success URL is described in §3.1.

## 3. The flow, step by step

### 3.1 Return from Stripe

- `createAccessCheckout` builds the session with:
  - `client_reference_id = <Convex user id>`
  - `metadata.ownerId = <Convex user id>`
  - `success_url = ${SITE_URL}/?claim={CHECKOUT_SESSION_ID}#studio`
  - `mode = payment`, inline `price_data` at `$3`.
- Stripe appends the session id to the success URL and returns the browser to the
  home page with the studio in view.
- `SITE_URL` is a **Convex deployment** env var, not `.env.local`.

### 3.2 Session check

- The studio only renders `ConnectedStudio` when auth resolves to `real` (an
  explicit `NEXT_PUBLIC_AUTH_MODE=real` or a configured `NEXT_PUBLIC_CONVEX_URL`).
- If the user is signed out (cookie lost, different browser), the studio detects
  the pending `claim` and opens the inline sign-up/sign-in gate, whose heading is
  “… to activate your pass.”
- The claim waits until Convex Auth reports `authenticated`.

### 3.3 Claim and grant

`api.users.claimAccessPass({ sessionId })`:

1. Resolves the user from the Convex Auth session (the JWT subject is the
   *session* id; it is resolved through `components.auth.public.getSession`).
2. Returns early if a pass for that Stripe session already exists (idempotent).
   If the existing pass belongs to another user, it throws `PAYMENT_MISMATCH`.
3. Fetches the session from Stripe with `STRIPE_SECRET_KEY`.
4. Requires `payment_status = paid`, `status = complete`, and
   `client_reference_id = current user`.
5. Inserts an `accessPasses` row through `grantAccessPass` (internal mutation)
   with `projectLimit = 3`, `projectsUsed = 0`, the session id, amount, and
   currency; writes `billing.pass.granted` to `auditEvents`.

The reactive `api.users.accessStatus` query then reports `paid: true`,
`remainingProjects: 3`, and the studio summary changes from the price note to
“3 of 3 builds left”.

### 3.4 Resume the original intent

Before leaving for Stripe, the studio writes `{ spec, intent }` to
`sessionStorage` under `new-saas:studio-draft`. After the claim:

- `intent = save` → `projects.createFromSpec` runs automatically, the draft is
  cleared, and the browser moves to
  `/dashboard/projects?created=<slug>`.
- `intent = download` → `/api/scaffold` is called and the ZIP downloads; the
  draft is cleared.
- No draft (new tab/device) → a notice says “Pass active. Click Save project or
  Download ZIP to finish.”

If the resumed action fails (for example, the slug already exists), the pass
stays active, the draft stays, and the error is shown in the studio. The user
renames and retries without paying again.

### 3.5 Project creation and slot accounting

`projects.createFromSpec`:

1. Requires auth and a valid slug.
2. Rejects a duplicate slug for the same owner.
3. Finds a pass with `projectsUsed < projectLimit`; otherwise throws
   `PAYMENT_REQUIRED` (no pass) or `PROJECT_LIMIT_REACHED` (all slots used).
4. Inserts the project (`status = scaffolded`), an immutable `specs` snapshot,
   and a `project.created` audit event.
5. Increments `projectsUsed` on the pass — in the same transaction.

Each saved project consumes one build. After 3 saves the next action opens the
paywall again, which is how a repeat purchase is offered.

### 3.6 Dashboard handoff

`/dashboard/projects?created=<slug>` reads the query param in a client effect,
renders a “Project created” banner, highlights the matching card, and removes
`created` from the URL. The project card shows the name, slug, structure, auth,
template version, status, and relative update time.

### 3.7 Download path

`POST /api/scaffold` (used by the studio and the intake) now requires, in real
auth mode:

1. A valid Convex auth token (`convexAuthNextjsAccessToken`).
2. `api.users.accessStatus` with `active: true` (a pass with an unused slot).

It returns `401` for no session, `402` with `PAYMENT_REQUIRED` or
`PROJECT_LIMIT_REACHED`, and `503` if access cannot be verified. In demo and
unconfigured modes the gate is skipped so the app stays explorable.

## 4. Gate state machine

```mermaid
stateDiagram-v2
    state "no gate" as idle
    state "auth check" as authCheck
    state "inline auth form" as inlineAuth
    state "pass check" as passCheck
    state "paywall ($3 / 3 builds)" as paywall
    state "claim + resume" as claim
    state "gated action runs" as acting

    [*] --> idle: studio rendered
    idle --> authCheck: click Save / Download
    authCheck --> inlineAuth: signed out
    inlineAuth --> passCheck: credentials accepted
    authCheck --> passCheck: signed in
    passCheck --> acting: access active, remaining > 0
    passCheck --> paywall: no active pass
    paywall --> claim: payment complete, back on ?claim
    claim --> acting: pass granted, draft intent resumed
    claim --> idle: no draft in this browser
    acting --> idle: project saved / ZIP downloaded
    acting --> paywall: 3 of 3 builds used
```

The paywall closes automatically whenever `access.paid && remaining > 0`, so a
payment that arrives after the UI rendered does not leave the paywall stuck.

## 5. Edge cases and failure modes

| Case | Current behaviour | Risk |
| --- | --- | --- |
| User closes the tab after paying | Pass is granted only when they return to the `?claim=` URL. | **High:** a later “Get the pass” click creates a second paid session. See P0-1. |
| Claim fails after payment (network, Stripe error) | Error text, session id kept in `sessionStorage`, “Refresh to retry.” | Medium |
| Paid in a different browser or cleared storage | Pass is granted, but the spec draft is gone; the studio shows the default spec. | Medium |
| User signs in with a different account than the payer | `claimAccessPass` throws `PAYMENT_MISMATCH`; no pass is granted. | Safe |
| Repeated claim calls | Idempotent by `stripeSessionId`; no double grant. | Safe |
| Duplicate project slug on auto-resume | Pass remains active; error shown; rename and retry. | Low |
| Pass exhausted | Paywall offers another pass. Downloads through `/api/scaffold` also stop. | Low, but see P0-5 |
| Checkout created twice by double click | Two Stripe sessions; only the paid one is claimable. | Low |
| Demo / unconfigured modes | No Stripe call; preview and local downloads only; explicit notices. | Safe |
| Test vs live Stripe keys | Keys live on the Convex deployment. Test card `4242 4242 4242 4242` works. | Operational |

## 6. What is already optimal

- **Free preview, paid completion.** The top of the funnel has no friction;
  payment is requested only when the user asks for the output.
- **Inline account creation.** The user never leaves the widget, so the spec and
  context are preserved.
- **One-time low price.** A single `$3` decision is easier than a subscription
  and filters bots and drive-by signups.
- **Server-authoritative limit.** The paywall is not just UI: `createFromSpec`
  and `/api/scaffold` both enforce the pass.
- **Idempotent, verified claim.** The pass is tied to the paying account and
  cannot be claimed by someone else.
- **Automatic resume.** After payment, the original Save/Download intent runs
  without another click (implemented in this change).
- **Explicit states.** Every gate has a visible reason and the demo/unsupported
  states explain themselves instead of failing silently.

## 7. Recommended improvements

### P0 — before charging real money

1. **Add the Stripe webhook as the source of truth.**
   Handle `checkout.session.completed` (and `checkout.session.async_payment_succeeded`)
   and grant the pass there, keyed by session id. Keep `claimAccessPass` as the
   fast path. This fixes the lost-tab case and prevents a second charge.
2. **Reconcile before creating a new session.** Before
   `POST /checkout/sessions`, list recent paid sessions with
   `client_reference_id = userId`. If one is unclaimed, grant it instead of
   charging again. (The webhook makes this mostly unnecessary, but it is a cheap
   belt-and-braces guard.)
3. **Persist the draft server-side.** Create a `studioDrafts` row (owner, spec,
   intent, created/expires) before redirecting, put `draftId` in the session
   metadata, and include it in `success_url`. Then payment on another device
   resumes the same spec. This also removes the `sessionStorage` single-tab
   dependency.
4. **Collect an email and send a receipt.** Paying users need a record and a
   recovery path. Add `customer_email` / `customer_creation` to the session and
   surface a support link. The current username+password auth has no password
   reset, which is a serious support gap for paying customers.
5. **Fix the slot model.** A pass is “3 project builds”, but downloads do not
   consume a slot while the scaffold endpoint only requires an *unused* slot.
   A user can download the raw spec repeatedly before saving. Decide and enforce
   one rule:
   - slots count **saved projects**, and downloads of a saved project are free
     and unlimited via a project-scoped endpoint; or
   - downloads consume a slot and saving after a download is deduplicated by
     spec hash.
   The project-scoped endpoint is the cleaner model.

### P1 — flow and conversion

6. **Add a project detail page** at `/dashboard/projects/[slug]` using the
   existing `api.specs.latestForProject`. It should show the saved YAML, the
   resolved plan, and a Download ZIP button. Today the flow ends at the list and
   a saved project's ZIP cannot be retrieved without re-entering the spec.
7. **Instrument the funnel.** Emit events for `studio_view`, `studio_edit`,
   `preset_click`, `share_copy`, `auth_start`, `signup_complete`, `paywall_view`,
   `checkout_start`, `checkout_complete`, `pass_granted`, `project_saved`,
   `zip_download`, and `time_to_save`. Without this, “engagement” cannot be
   tuned.
8. **Make the post-save step explicit.** The dashboard banner confirms creation
   but offers no next action. Link to the future project detail page (or offer
   “Download ZIP” there) as soon as it exists.
9. **Offer an explicit “I only need the ZIP” path.** Download-only users should
   not be forced to consume a saved-project slot. Either make download a
   first-class pass product or let the pass meter downloads only.
10. **Show the price earlier.** The studio summary mentions `$3` before signup;
    consider putting it in the hero CTA subcopy (“Free preview · $3 to build”) so
    the paywall never feels like a surprise.
11. **Reduce the spec surface.** Name, description, and audience are a good
    minimum. Consider deriving the slug and name from the description, and
    moving payments/email/analytics to “advanced” defaults.

### P2 — polish

12. Stripe Customer Portal for invoices, receipts, and subscription changes.
13. Promo codes or a referral pass.
14. Rate-limit `createAccessCheckout` and `/api/scaffold` per user/IP.
15. A “resume your purchase” banner for users with a paid but unclaimed session.
16. Team/seat passes if the audience expands beyond individuals.

## 8. Metrics to watch

| Metric | Definition | Target direction |
| --- | --- | --- |
| Preview → signup | `signup_complete / studio_edit` | Up |
| Signup → paywall | `paywall_view / signup_complete` | Up |
| Paywall → paid | `checkout_complete / paywall_view` | Up |
| Paid → project saved | `project_saved / pass_granted` | Up |
| Time to first project | `project_saved - studio_view` | Down |
| ZIP downloads per pass | `zip_download / pass_granted` | Around 1–3 |
| Duplicate charges | unclaimed paid sessions | 0 |

## 9. Acceptance checklist

- [ ] Anonymous user edits a spec, clicks Save, creates an account inline, sees
      the `$3` paywall, pays with a Stripe test card, returns, and lands on
      `/dashboard/projects?created=<slug>` without another click.
- [ ] The dashboard shows the success banner, highlights the card, and the
      studio reports `2 of 3 builds left`.
- [ ] Returning signed out with `?claim=` opens the sign-in gate, and the pass is
      granted after sign-in.
- [ ] Replaying the same claim does not create a second pass.
- [ ] Claiming another user's session is rejected.
- [ ] A fourth save opens the paywall; a second pass can be purchased.
- [ ] Download intent after payment produces a ZIP and does not save a project.
- [ ] Demo mode and unconfigured mode never call Stripe and never crash.
- [ ] `npm run typecheck`, `npm run test`, and `npm run build` pass.

## 10. File map

| Concern | File |
| --- | --- |
| Studio UI, gates, claim/resume | `src/components/landing/spec-studio.tsx` |
| Share links, drafts, price formatting, ZIP download | `src/lib/studio.ts` |
| Pricing display and purchase CTA | `src/components/pricing/pass-card.tsx` |
| Pass constants and summary | `convex/lib/access.ts` |
| Checkout, claim, access queries | `convex/users.ts` |
| Slot enforcement on save | `convex/projects.ts` |
| ZIP endpoint access check | `src/app/api/scaffold/route.ts` |
| Post-save banner | `src/components/projects-list.tsx` |
| Pass schema | `convex/schema.ts` (`accessPasses`) |
