# Swim USA Tech Crew: Phase 0 plan and results

Updated December 31, 2026. Phase 1 does not start until Dave Christy confirms these results.

## Checks

Each check has a "Run check" button on the Phase 0 page of the deployed test app. A run stores its result,
who ran it, and when. Only the people listed in `phase0_operators` can run a check.

| # | Check | How it is proven | Status |
| --- | --- | --- | --- |
| 1 | Sample React app deploys from the repository, signs in a Swim USA user, and reads and writes Lakebase | Deploy the bundle to the test target. The page shows the signed-in email from Databricks, writes a row to Lakebase, and reads it back | **Passed** on the test target, January 2, 2027, 10:51 AM Eastern. Signed in as `david-admin@swimusa.com`, wrote and read row 1 |
| 2 | The app's identity reads and sends from both test mailboxes, and is refused on any other mailbox | Reads each Inbox, sends A to B and B to A and waits for both to arrive, then tries to read and to create a draft in a third mailbox and expects HTTP 403 on both | **Passed** on the test target, January 2, 2027, 10:51 AM Eastern. Read and sent from both test mailboxes, refused with HTTP 403 on the other mailbox |
| 3 | A 20 MB file sends from a shared mailbox and arrives intact | Sends 20 MB of random bytes from the shared test mailbox with an upload session, downloads it at the other mailbox, and compares SHA-256 hashes | **Passed** on the test target, January 2, 2027, 10:52 AM Eastern. The 20 MB file arrived with a matching SHA-256 hash |
| 4 | A Teams message reaches the app through the relay, and the app replies in the same chat | A person messages the app in Teams. The relay checks Microsoft's token and the tenant, queues the message, and passes it to the app, which replies in the same chat and records the result | Built. Waiting on Azure and Teams setup |
| 5 | The app posts a test alert to a group chat without a person's account | The app is added to the test chat, then posts with its own identity | Built. Waiting on Azure and Teams setup |
| 6 | One NinjaOne Docs article and one ticket attachment download through the API | Signs in with the read-only client and downloads both paths. If either fails, the fallback is recorded here | Built. Waiting on NinjaOne client and the two API paths |
| 7 | A model endpoint in East US returns valid JSON for ten sample emails | Sends the ten emails in `samples/emails` with the app's own identity and checks each reply against the fixed format and the allowed areas and priorities | **Passed** on the test target, January 2, 2027, after the fix: 10 of 10 on two runs in a row, as reported by Dave Christy. The first run, before the fix, was 9 of 10. See the note below the results |
| 8 | Two running copies of the app process 100 queued jobs, each exactly once | Local proof: two worker processes, 100 jobs, the lease holder stopped part way through. Repeated on Lakebase with two copies running | **Passed** on the test target, January 2, 2027, 11:33 AM Eastern: 100 jobs, 100 effects, no duplicates, no retries, with 2 copies of the app running. See the note below the results |

## Results so far

Check 8, local Postgres 16, December 31, 2026 (`npm run phase0:jobs`, also in `tests/worker.test.ts`):

| Run | Jobs | Effects | Duplicates | Split between copies | Extra attempts |
| --- | --- | --- | --- | --- | --- |
| Lease holder stopped cleanly at 40 jobs | 100 | 100 | 0 | 42 and 58 | 0 |
| Lease holder killed at 40 jobs | 100 | 100 | 0 | 40 and 60 | 1 |

After a hard kill, the one job that was in flight runs a second time. Its first run never committed, so
its effect still happens once. This is why every job's database work commits in the same transaction that
marks the job done, and why outside effects such as email will need the outbox and a unique key in Phase 1.

Local Postgres is version 16 and Lakebase is version 18, so the Lakebase run is still needed.

Nothing else has been run against a real service yet. The code for checks 1 to 7 passes type checks and
tests with the outside services absent, which proves the wiring and the refusals, not the connections.

## Choices made in Phase 0, for review

- **Teams toolkit.** The Phase 0 probes call the Teams service directly over HTTPS instead of using
  Microsoft's Teams SDK for TypeScript. The SDK expects to receive Teams calls itself, and here the relay
  receives them. Whether the SDK fits behind the relay is a Phase 6 decision.
- **Relay signature.** The relay signs each message it passes on with a shared secret from the secret scope,
  in addition to the Databricks token. The app rejects unsigned, changed, or old messages.
- **Phase 0 operators.** Until the staff table exists in Phase 1, a short list of emails in the bundle
  controls who can run checks.
- **Sample emails.** The ten emails are written for the test and contain no real ticket text.

## Setup items

Never paste a key or secret into a chat, a ticket, or this repository. Put each one straight into the
secret scope with `databricks secrets put-secret`, which prompts for the value.

| # | Item | What to provide to the bundle | Needed for checks |
| --- | --- | --- | --- |
| 1 | Databricks workspace in Azure East US, with permission to create apps, a Lakebase project, a secret scope, and a model endpoint | Workspace URL | 1, 7, 8 |
| 2 | Lakebase Autoscaling project (Postgres 18) with a test branch and database | Branch and database resource names | 1, 8 |
| 3 | Secret scope `swim-usa-tech-crew-test`, used only by this app | Keys: `graph-client-secret`, `teams-bot-secret`, `relay-hmac-secret`, `ninjaone-client-secret` | 2 to 6 |
| 4 | Model serving endpoint in East US | Endpoint name | 7 |
| 5 | Entra app registration for mail, with Exchange Online application RBAC scoped to the two test mailboxes, and no mail permissions granted in Entra | Tenant ID, client ID | 2, 3 |
| 6 | Two test mailboxes, one of them a shared mailbox, plus the address of one mailbox the app must not reach | Three addresses | 2, 3 |
| 7 | Azure subscription for the relay Function and its storage queue | Subscription and resource group | 4, 5 |
| 8 | Entra app registration and Azure Bot resource for the Teams app, permission to upload the Swim USA Tech Crew app, and a test group chat | Bot app ID | 4, 5 |
| 9 | Databricks service principal for the relay, with permission to use the app | Client ID (secret goes to the Function's Key Vault) | 4 |
| 10 | NinjaOne API client, machine-to-machine, monitoring scope, read-only, plus access to the full API reference | Instance URL, client ID, and the two API paths once known | 6 |
| 11 | A way to deploy and to reach these services, see below | Decision | all |

## Setup progress

| Item | Result | Date |
| --- | --- | --- |
| 1. Databricks workspace | Done. `https://adb-4067540067618844.4.azuredatabricks.net`, East US, CLI 1.34.0, signed in as a workspace admin | January 2, 2027 |
| 2. Lakebase project | Done. Project `swim-usa-tech-crew`, Postgres 18, 0.5 to 1 CU. Branches `production` (default) and `test` (no expiry). Test database `databricks-postgres`, read-write endpoint `primary` | January 2, 2027 |
| 3. Secret scope | Done. `swim-usa-tech-crew-test` exists and is empty | January 2, 2027 |
| 4. Model endpoint | Done. `databricks-claude-haiku-5-5` returned one valid JSON object for a test email once `temperature` was removed. The endpoint is routed globally (its error named `global.anthropic.claude-haiku-5-5`). Dave Christy accepted this: Anthropic models may be routed globally, and open-source models must be US-hosted | January 2, 2027 |
| 5. Mail identity | Done. Entra app `Swim USA Tech Crew Test` (client ID `60fb592f-825e-4dfe-95b9-8ff72499b2c8`), with no mail permissions granted in Entra. Exchange scope `Tech Crew Test Mailboxes` (custom attribute 9 equals `TechCrewTest`) and role assignment `Tech Crew Test Mail` (`Application Mail Full Access`: read, write, and send mail). Exchange's own test shows both test mailboxes in scope and `dchristy@swimusa.com` out of scope. Client secret stored as `graph-client-secret` (reported by Dave Christy; key listing not yet seen). It expires about July 1, 2027 and must be replaced before then | January 2, 2027 |
| 6. Test mailboxes | Done. Shared mailboxes `techcrew-test-a@swimusa.com` and `techcrew-test-b@swimusa.com`, both tagged `TechCrewTest` in custom attribute 9 (empty before this). The mailbox the app must not reach is `dchristy@swimusa.com`. Done before item 5 because the access scope needs the mailboxes to exist | January 2, 2027 |

Deployment: Dave Christy runs `databricks bundle deploy` from a Swim USA machine (decided January 2, 2027).
Operators for the Phase 0 checks: `david-admin@swimusa.com` and `dchristy@swimusa.com`.
The test target first deploys with the mail secret only. Teams and NinjaOne settings join the bundle when setup items 7 to 10 are done.

First deploy: January 2, 2027, by Dave Christy with `databricks bundle deploy` and `databricks bundle run tech_crew`.
App `swim-usa-tech-crew-test` at `https://swim-usa-tech-crew-test-4067540067618844.4.azure.databricksapps.com`.
Checks 1, 2, and 3 passed on it. Email access and Lakebase both work, so the Phase 0 stop point is cleared.

Check 7, first run on the test target: nine replies were valid and sensible, including the email that tried to give the
model instructions (filed as FileCloud, Medium) and the one with a password (IT Security, High, sensitive). Replies took
1.2 to 2.3 seconds. Sample `s10` came back as invalid JSON. Sent again by hand, the same request returned a list of two
parts, a reasoning part and a text part holding correct JSON, and used 256 of the 300 tokens allowed. The likely cause is
that the model reasons before harder emails and the reasoning used up the token limit, cutting the answer short. This is
likely, not confirmed, because the app does not store reply text. The fix reads only the text parts of a reply, raises the
limit to 2,000 tokens, reports a cut-off reply as such, and records the shape of any bad reply without its words.
For Phase 2: reasoning adds cost and time per email, so measure it when the model is chosen.

Check 8 on the test target: the app ran with two instances for this one run (`--var="app_instances=2"`, approved by
Dave Christy). One copy did all 100 jobs and the other stood by. That is the design working: the database lease lets one
copy run the worker at a time (requirement "One worker at a time"), so the second copy did not touch the jobs. What this
run did not exercise is the hand-over of the lease from one copy to the other part way through a batch. That is proven
on local Postgres only, with both a clean stop and a hard kill of the lease holder (table above).

To do before launch (Phase 4): the project keeps 7 days of restore history. Raise it to 30 days (SR-6).

## How deployment and live checks will run

The Claude Code cloud session that wrote this code cannot reach Databricks, Microsoft Graph, Teams, or
NinjaOne. Its network allows only package registries and GitHub. The live checks do not need it to: they
run inside the deployed app, with the app's own identity, which is the identity the requirements ask to
prove. What still needs a path is the deployment itself. The options are in the pull request description.
