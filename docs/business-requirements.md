# Swim USA Tech Crew: Business Requirements

Dec 28, 2026 · @Dave Christy

## Goal and scope

All Swim USA IT staff will manage tickets in one new front-end system named Swim USA Tech Crew, called “the desk” in this document. It replaces ClickUp, Power Automate, and the Chime pilot for IT tickets. NinjaOne stays for device management and remote monitoring (RMM).

Dave Christy approved these requirements on December 31, 2026. Each requirement shows its basis:

- **Stated:** Dave Christy gave it for this project.
- **Existing rule:** it is in the NinjaOne triage monitor, the Power Automate flows, or the ClickUp agent.
- **Proposed:** it is a suggestion that needs a decision.

**Assumed in scope:** ticket intake, triage, routing, technician and supervisor work, SLAs, notifications, escalations, and reporting.

**Out of scope:** customer service for shoppers or wholesale accounts, device management, which stays in NinjaOne, and project management, which stays in ClickUp. IT creates ClickUp projects by hand.

## Problems to solve

The problems below are as reported by IT. The next section shows which causes appear in the email flow and the live ClickUp data.

| Problem today | What the new desk must change |
| --- | --- |
| No AI decision engine decides where tickets go | Route each ticket automatically and show why |
| IT support is split between ClickUp and NinjaOne | Keep one queue and one record per request |
| Attachments on an email are not added to the ticket | Save every permitted attachment on the ticket |
| People on CC are dropped from email threads | Keep CC recipients on the ticket and on replies |
| Technician screens for triage, priority, and ticket work are clunky | Give technicians one fast work queue |
| Supervisor views are clunky | Show team load, risk, and unassigned work in one place |

Swim USA also runs a separate monitor that reads NinjaOne every 15 minutes and posts alerts to Teams. The new desk should include that function, so the monitor can be retired.

## How email tickets move today

1. The Power Automate flow signs in as it\_support\_email@swimusa.com and reads that mailbox’s Inbox. Employees write to it\_support\_email@swimusa.com . It skips automatic replies and its own messages.
2. The flow copies every remaining email to a Chime pilot, before any sorting. This copy ends when the flow is retired.
3. Azure OpenAI labels the email IT-HELPDESK or INTERNAL.
4. IT-HELPDESK emails with confidence of 0.7 or higher become NinjaOne tickets. Everything else goes to ClickUp.
5. The ClickUp agent sets the area, category, business unit, priority, dates, owner, and SLA date.

### What the live data shows

ClickUp’s IT Requests list received 919 top-level tasks in the 90 days to December 28, 2026, or about 306 per month. Of these, 894 were support requests.

| Finding | Evidence | Effect |
| --- | --- | --- |
| Senders are missing from NinjaOne | 273 tasks say the requester was not found | No NinjaOne ticket was created, and staff must handle each one by hand |
| The flow falls back on errors | 83 tasks say triage failed | The email goes to ClickUp without its AI result |
| AI reads only the email preview | The flow sends the preview field, not the full text it prepares | Details later in the email cannot affect routing |
| Every NinjaOne ticket starts as Medium | The priority is fixed in the flow | Urgent requests start with Medium SLA targets |
| CC recipients are not sent to NinjaOne | The ticket request has no CC field | Copied people are lost at intake |
| Attachments are not sent to NinjaOne | The flow adds a note asking for a resend | Technicians must chase files |
| Replies are not matched to tickets | The flow has no check for an existing ticket | A reply to the IT address can open a duplicate |
| Low-confidence emails are not logged as such | The status check looks for an old route name | The decision log cannot show how often AI was unsure |

## Users and volume

The desk must serve 11 IT staff and up to 435 employees, at about 500 tickets per month. That averages about 45 tickets per IT staff member each month.

| Role | What they need to do |
| --- | --- |
| Employee | Submit a request, reply by email, add files, and see its status by sending an email, no front-end app access needed |
| Technician | Triage, prioritize, work, and resolve assigned tickets |
| Supervisor | Rebalance work, handle escalations, and track SLA results |
| Administrator | Change routing, SLA, area, and notification rules without code |

The roles are proposed. Peak-day volume is unknown until ticket exports are available.

## Functional requirements

### Intake and email

| ID | Requirement | Basis |
| --- | --- | --- |
| IN-1 | An email to it\_support\_email@swimusa.com creates a ticket | Existing rule |
| IN-2 | Attachments on the first email and on replies are saved to the ticket | Stated |
| IN-3 | CC recipients are added to the ticket’s CC line and stay on later replies | Stated |
| IN-4 | A reply joins its existing ticket and does not open a duplicate | Proposed |
| IN-6 | Automatic replies, Out of Office Responses, Undeliverable Emails and mail loops do not create tickets | Existing rule |
| IN-7 | A ticket is created even when the sender is not a known user, everthing is email address based | Proposed |
| IN-8 | Vendor, marketing, and automated emails are kept apart from support requests | Proposed |
| IN-11 | The desk reads the same mailbox the Power Automate flow reads today | Stated |
| IN-12 | The desk’s access is limited to it\_support\_email@swimusa.com and msp-incoming@swimusa.com, and does not depend on a person’s account | Proposed |
| IN-13 | The desk and the flow never process the same email at launch, because the flow moves each email to a Processed folder | Proposed |

### AI triage and routing

| ID | Requirement | Basis |
| --- | --- | --- |
| AI-1 | AI decides which team or technician receives each ticket | Stated |
| AI-2 | AI sets an area and priority | Existing rule |
| AI-3 | Each decision shows its reason and confidence | Existing rule |
| AI-4 | Tickets below a set confidence go to a person for triage | Proposed |
| AI-5 | Staff can override any decision, the change is recorded, and AI does not undo it | Proposed |
| AI-6 | If AI is unavailable, fixed rules or a triage queue take over | Proposed |
| AI-7 | AI reads the full email, not only the preview | Proposed |
| AI-9 | A sender’s title or seniority never changes routing | Existing rule |

### Self-help and knowledge base

| ID | Requirement | Basis |
| --- | --- | --- |
| KB-1 | Before a technician is assigned, AI answers commonly requested items with steps the employee can follow to solve them | Stated |
| KB-2 | Each automatic answer points to a knowledge base article. The articles stay in NinjaOne Docs, which is part of the RMM module and does not end with ticketing | Stated |
| KB-3 | Past tickets are brought into the desk as a reference and to build the knowledge base | Stated |
| KB-4 | The ticket is created first, and its response clock keeps running while the employee tries the steps | Proposed |
| KB-5 | A self-help ticket goes to a technician after 1 business hour without an answer from the employee | Stated |
| KB-6 | Urgent and High tickets go to a technician at once, and any self-help steps are sent at the same time | Proposed |
| KB-7 | AI answers only from approved articles, and sends no steps when none fits | Proposed |
| KB-8 | A person approves each article drafted from past tickets, after passwords and personal details are removed | Proposed |
| KB-9 | A report shows how many tickets self-help resolved | Proposed |
| KB-10 | The ticket is resolved if the employee says the steps worked, and goes to a technician at once if they did not | Proposed |
| KB-11 | Tickets are kept for 13 months | Stated |
| KB-12 | The 13 months count from the date a ticket closes. Older past tickets are not brought in, and approved articles are kept longer | Proposed |

### Technician and supervisor work

| ID | Requirement | Basis |
| --- | --- | --- |
| WK-1 | Technicians can triage, prioritize, and manage tickets from one screen | Stated |
| WK-2 | The queue sorts by breach, then priority, then time left | Existing rule |
| WK-3 | Public replies and internal notes are clearly separate | Proposed |
| WK-4 | Supervisors see workload, unassigned, at-risk, breached, waiting, and stale tickets | Proposed |
| WK-5 | Supervisors can reassign or reprioritize several tickets at once | Proposed |
| WK-6 | Every change records who made it and when | Proposed |
| WK-7 | Each technician has an easy-to-find view of all their open tickets | Stated |
| WK-8 | Each request area has its own view | Stated |
| WK-9 | A technician can choose to message the employee in Teams or by email | Stated |
| WK-10 | Messages and replies from both channels are saved on the ticket | Proposed |

### Live chat

Dave Christy decided on December 29, 2026, to end the Chime pilot and build a Swim USA app for live chat.

| ID | Requirement | Basis |
| --- | --- | --- |
| LC-1 | Employees chat with IT in the Swim USA Tech Crew app, which Swim USA builds for Teams | Stated |
| LC-2 | Each chat creates or links to a ticket, and its transcript is saved there | Proposed |
| LC-3 | A chat goes to an available technician for its request area, who answers it from the desk | Proposed |
| LC-4 | Chat is open during business hours. If nobody is available, the chat becomes a ticket and the employee is told | Proposed |
| LC-5 | The same app carries the Teams messages that technicians send employees (WK-9) | Proposed |
| LC-6 | IT installs the app for all employees centrally | Proposed |

A Teams app can message an employee first only after it is installed for them, and IT can install it centrally. This rests on one source, [Microsoft Learn](https://learn.microsoft.com/microsoftteams/platform/graph-api/proactive-bots-and-messages/graph-proactive-bots-and-messages).

### Notifications and reporting

| ID | Requirement | Basis |
| --- | --- | --- |
| NT-1 | Teams alerts announce newly arrived tickets | Existing rule |
| NT-2 | An hourly Teams recap covers breached, at-risk, and stale tickets in business hours | Existing rule |
| NT-3 | Employees are told when a ticket is received, answered, and resolved | Proposed |
| NT-4 | Employees and CC recipients get ticket updates by email without a paid license or an account | Stated |
| RP-1 | A weekly report shows tickets opened, closed, met, and breached | Existing rule |
| RP-2 | Reports filter by technician, team, area, priority, and date | Proposed |
| RP-3 | Reports show how often staff override AI routing | Proposed |

### NinjaOne device link

| ID | Requirement | Basis |
| --- | --- | --- |
| DV-1 | NinjaOne remains the system for device management and RMM | Stated |
| DV-2 | A ticket shows the requester’s NinjaOne devices and links to them | Proposed |
| DV-3 | Chosen NinjaOne device alerts can open a ticket | Proposed |

### Netrio handoff by email

Netrio receives its tickets by email and does not sign in to the desk. The desk stays the record for every ticket.

Two Power Automate flows handle this today, and the new desk replaces both:

- Outbound: every 15 minutes, new NinjaOne tickets assigned to Netrio are emailed to Support@netrionow.com from dchristy@swimusa.com. Only the requester is copied. The ticket’s other CC recipients and its attachments are not sent.
- Inbound: Netrio’s ServiceNow notices arrive in the dchristy@swimusa.com Inbox. The flow matches them by the ticket number in the subject and adds internal comments. A “Case Resolved” or “Case Closed” notice completes the ticket at once, without a message from the flow to the requester.
- Known gaps: a notice without the ticket number is ignored without an alert, notices that arrive while the mailbox sign-in is down are not picked up later, and an update after completion does not reopen the ticket.

| ID | Requirement | Basis |
| --- | --- | --- |
| NE-1 | Tickets assigned to Netrio are forwarded to its email address (Support@netrionow.com today) | Stated |
| NE-2 | The forwarded email includes all attachments and all CC recipients | Stated |
| NE-3 | The email carries the ticket number and a desk reply address, so Netrio’s replies attach to the original ticket | Proposed |
| NE-4 | Netrio’s first reply stops the response clock, but an automatic reply does not | Proposed |
| NE-5 | Netrio’s tickets close automatically | Stated |
| NE-6 | Alerts that name Netrio as owner or backup go to its email address, and are also posted to the Internal IT Chat | Proposed |
| NE-7 | A failed forward, or an attachment too large to send, alerts the Internal IT Chat | Proposed |
| NE-8 | A ticket marked sensitive is not forwarded until a Swim USA person approves it | Proposed |
| NE-9 | Netrio’s “Case Resolved” or “Case Closed” notice marks the ticket Resolved, saves the resolution notes, and notifies the requester | Proposed |
| NE-10 | A Resolved ticket closes after 3 business days without a reply, and a requester’s reply before or after that reopens it | Proposed |
| NE-11 | Any Netrio email the desk cannot recognize or match to a ticket changes no status and alerts the Internal IT Chat | Proposed |
| NE-12 | The email gives the requester’s name, email, phone, and device, and asks Netrio to contact the requester directly | Existing rule |
| NE-13 | Netrio’s case number and updates are saved on the ticket as internal comments, and the first update from a Netrio person moves the ticket to In Progress | Existing rule |
| NE-14 | After an outage, the desk picks up the Netrio emails that arrived while it was down | Proposed |
| NE-15 | The desk sends Netrio’s tickets from msp-incoming@swimusa.com, a new shared mailbox, and reads Netrio’s emails there | Stated |
| NE-16 | Before launch, Netrio confirms that it accepts tickets from the new address and sends its notices there | Proposed |

## Service rules

### SLA targets

Dave Christy set these targets on December 29, 2026, and confirmed that they match Netrio’s. Medium, Low, and None set are the current NinjaOne targets. High is now 2 and 8 hours, where NinjaOne uses 1 and 4 today, and Urgent takes the 1 and 4.

| Priority | Response (business hours) | Resolution (business hours) | At risk when time left is under |
| --- | --- | --- | --- |
| Urgent | 1 | 4 | 15 minutes |
| High | 2 | 8 | 30 minutes |
| Medium | 4 | 16 | 2 hours |
| Low | 8 | 32 | 4 hours |
| None set | 4 | 16 | 2 hours |

- **Business hours:** Monday to Friday, 8:00 AM to 5:00 PM Eastern, excluding Swim USA holidays.
- Presidents’ Day is a working day for IT support, so SLA clocks run.
- After hours: the desk is not staffed. Employees call the Netrio Help Line.
- **Response clock:** runs from creation until the ticket leaves New or Requested. It never pauses.
- **Resolution clock:** runs from creation until Resolved or Completed. It pauses while a ticket is waiting, paused, or blocked.
- **Stale:** no technician comment or status change for one business day. Waiting tickets where we are awaiting a response from the submitter, if no response in 2 business days, auto-close and send a message.

The ClickUp response dates, due dates, 8:30 AM to 5:30 PM clock, and federal holiday calendar do not carry over.

### Priority rules

The ClickUp agent uses these rules, and the first match wins. They are the proposed starting point.

| Priority | When it applies |
| --- | --- |
| Urgent | The word “urgent” appears, or a system is completely down for one or more users |
| High | A person cannot do their main job or reach a critical tool |
| Normal | A workaround exists, or there is not enough detail to decide |
| Low | The request is cosmetic, optional, or not time-sensitive |

In the 90-day sample, 8% of support tasks were Urgent and 25% were High. The word “urgent” alone should not set the priority, because any sender can use it to jump the queue.

### Routing owners

Each request area has one owner, and a ticket that matches no area goes to Joseph Rivera. Dave Christy set the backups and owner changes on December 29, 2026. “None” means the area has no backup. Counts are ClickUp tasks created in the 90 days to December 28, 2026.

| Request area | Owner | Backup | Tasks |
| --- | --- | --- | --- |
| BlueCherry ERP | Jesse Behnke | Alex Pino | 181, including integrations |
| BlueCherry integrations: NuOrder and Shopify | Mike Klus | Siva Dattatreya | Included above |
| Other IT Supported Apps | Joseph Rivera | Netrio | 79 |
| EDI | Sheela Menon | Alex Pino | 76 |
| Qlik | Belen Pastorino | None | 64 |
| FileCloud | Joseph Rivera | Netrio | 38 |
| YPLM | Eden Chen | Joseph Rivera | 29 |
| ClickUp | Joseph Rivera | Netrio | 26 |
| Enterprise Apps & Integrations | Mike Klus | Siva Dattatreya | 17 |
| NuOrder | Jesse Behnke | Alex Pino | 15 |
| IT Service Desk | Joseph Rivera (default) | Netrio | 356, including the former IT Support Desk and General IT Support |
| DNS Updates | Netrio | Dave Christy | 8 |
| Databricks | Ankit Yadav | Dave Christy | 7 |
| SPS Reports | To be decided | To be decided | 7 |
| New Hardware Request | Joseph Rivera | Netrio | 5 |
| New Software Request | Joseph Rivera (default) | Netrio | 5 |
| IT Data/Voice Connections | Netrio | Joseph Rivera | 4 |
| IT Security | Netrio | Dave Christy | 2 |
| Accumark | Eden Chen | Joseph Rivera | 0 |
| Browzwear | Eden Chen | Joseph Rivera | 0 |
| Shopify | Alex Pino | Mike Klus | 0 |
| AI | Dave Christy | None | 0 |
| Claude | Dave Christy | None | 0 |
| ChatGPT | Dave Christy | None | 0 |

- **Netrio backs up Joseph Rivera** and shares the work in Joseph’s areas.
- **SPS Reports:** Owner to be decided.
- **PowerBI is removed as a request area.** A PowerBI request that fits no other area goes to the default owner.

### Escalation alerts

ES-1 to ES-3 alert the assigned technician and post to the Internal IT Chat in Teams. ES-4 emails Dave Christy. Dave set these rules on December 29, 2026.

| ID | Event | People alerted | Also posted to |
| --- | --- | --- | --- |
| ES-1 | SLA at risk | Assigned technician | Teams Internal IT Chat |
| ES-2 | SLA breached | Assigned technician and their backup | Teams Internal IT Chat |
| ES-3 | Urgent ticket arrives | Assigned technician and their backup | Teams Internal IT Chat |
| ES-4 | Nobody acts within 1 business hour of a breach alert | Dave Christy, by email | None |

Where an area has no backup, ES-2 and ES-3 alert the owner and the chat only. Netrio’s alerts are proposed to go by email (NE-6).

## Security and reliability

All of these are proposed.

| ID | Requirement |
| --- | --- |
| SR-1 | IT staff sign in with their Swim USA Microsoft account. Employees use email or Teams and do not sign in to the desk |
| SR-2 | Access follows role, and sensitive tickets can be restricted |
| SR-3 | Attachments are scanned, and file type and size limits apply |
| SR-4 | AI receives only the ticket data it needs, and passwords or keys are masked |
| SR-5 | No incoming email is lost during an outage |
| SR-6 | Data is backed up, and a restore is tested before launch |
| SR-7 | IT App Support supports the system after launch |

## Platform decision

Dave Christy decided on December 29, 2026, to build the desk as a Databricks App, with ticket data in Lakebase Postgres. NinjaOne and Chime are ruled out for tickets. NinjaOne stays for device management and the knowledge base.

| Part | Choice | Basis |
| --- | --- | --- |
| Hosting | Databricks Apps, in Azure East US | Stated |
| Ticket data | Lakebase Postgres | Stated |
| Front end | React with TypeScript on Node.js, using Databricks’ AppKit | Proposed |
| Attachments | Unity Catalog volumes | Proposed |
| Mail checks and SLA timers | Databricks scheduled jobs or a background worker, to be settled in the technical requirements | Proposed |

### Why React with TypeScript

- [Databricks Apps](https://docs.databricks.com/aws/en/dev-tools/databricks-apps/) runs Python and Node.js apps, and names React as a supported framework.
- [AppKit](https://github.com/databricks/appkit) is a TypeScript kit for Node.js and React that Databricks maintains, and it lists Lakebase support. Its documentation is labeled v0, so the build should lock its version and keep ticket rules outside it.
- React suits the fast queues, filters, and live updates that technicians need. Streamlit, Dash, and Gradio are also supported, but they suit dashboards and simple tools better.

### Platform points to plan for

- **Teams chat needs a small relay.** Teams sends messages with a Microsoft token, while a Databricks App accepts calls with a Databricks token. A small service, such as an Azure Function, would pass messages between them. This is a conclusion from both vendors’ documentation and should be tested early.
- **IT staff need Databricks access.** Every person who signs in to the desk must belong to the Swim USA Databricks account. Employees do not sign in, so they are not affected.
- **The app runs all day and is billed by the hour.** Swim USA pays $274 per month per app, with Postgres included. AI and the live chat relay are extra. Databricks recommends at least two instances for availability, and each one adds to the cost.
- **Backups need a setting.** Lakebase can restore to a point in time over the past 7 days by default, and up to 30 days if configured.
- **Lakebase is generally available** on AWS and Azure. Google Cloud was not confirmed.

These points rest on vendor documentation from [Databricks](https://docs.databricks.com/aws/en/dev-tools/databricks-apps/compute-size) and [Microsoft](https://learn.microsoft.com/en-us/azure/bot-service/rest-api/bot-framework-rest-connector-authentication), read on December 29, 2026. Nothing was tested.

### Current costs and renewals

| System | Cost per year | Renewal | Effect of the new desk |
| --- | --- | --- | --- |
| NinjaOne ticketing | $7,500 | June | Ends by the June renewal, after past tickets are exported |
| ClickUp | $52,000 now, $15,000 after the renewal | April 15, 2027 | Stays for project management without employee licenses, which saves $37,000 per year |

Together, the ClickUp cut and the end of NinjaOne ticketing save $44,500 per year. Not moving forward with Chime, which is only a pilot, also avoids a new cost of $7,200 per year. Hosting the new desk costs $3,288 per year, so the net saving is $41,212 per year. That is before AI, the live chat relay, any second instance or test app, and the work to build and support the desk.

The ClickUp saving comes from employee licenses. Today an employee needs a license just to receive email updates on a ticket. IT staff keep their licenses.

The April 15, 2027, renewal is still a deadline. If the new desk is not sending updates by then, employees who lose their licenses stop getting ticket updates from ClickUp.

The [technical requirements](https://claude.ai/artifact/PsWewpHULKSaomLqzHhTtT) estimate the hosting, AI, and relay costs. They also set an early test of reading NinjaOne Docs articles through NinjaOne’s API.

## Open questions

- [ ] SPS Reports: Owner to be decided.
