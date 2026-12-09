import "server-only"
import { unstable_cache, updateTag } from "next/cache"
import { SiteContentModel, SitePageModel } from "@/lib/db-models"
import { connectDB } from "@/lib/mongoose"
import { EVENT, formatNaira, ADDITIONAL_SERVICES } from "@/lib/constants"
import { BLOCK_SPECS, toSections, type Block, type Section } from "@/lib/cms-blocks"
import { defaultSectionStyle, type SectionStyle } from "@/lib/cms-style"

const CACHE_TAG = "site-content"
const PAGES_TAG = "site-pages"

/**
 * What each section shows before anyone edits it — the copy that was
 * hard-coded into the pages before the CMS existed. Kept as the fallback so a
 * section that has never been touched still renders, and so "reset to
 * default" has something to reset to.
 */
export const DEFAULT_CONTENT: Record<string, Block[]> = {
  "register.welcome": [
    // No leading "Welcome" heading here — the stepper already shows the step
    // title above this content, and the two used to render on top of each
    // other with identical text.
    {
      id: "d2",
      type: "paragraph",
      visible: true,
      props: {
        text: `Welcome to the official registration and accommodation booking portal for the **${EVENT.shortName}** — a life-transforming spiritual encounter you don't want to miss.`,
        size: "base",
        align: "left",
        muted: false,
      },
    },
    {
      id: "d3",
      type: "factGrid",
      visible: true,
      props: {
        columns: 2,
        items: [
          { label: "Date", value: EVENT.dateLabel },
          { label: "Venue", value: EVENT.venue },
          { label: "Host", value: EVENT.host },
          { label: "Starts", value: EVENT.startTimeLabel },
        ],
      },
    },
    { id: "d4", type: "heading", visible: true, props: { text: "Arrival and departure", level: "h4", align: "left" } },
    {
      id: "d5",
      type: "paragraph",
      visible: true,
      props: {
        text: "Participants travelling from distant locations may arrive from Friday, 22nd January 2027. The retreat concludes on Sunday, 24th January 2027.",
        size: "sm",
        align: "left",
        muted: true,
      },
    },
    { id: "d6", type: "heading", visible: true, props: { text: "Who can register?", level: "h4", align: "left" } },
    {
      id: "d7",
      type: "paragraph",
      visible: true,
      props: {
        text: "Everyone is welcome — whether it is your first time or you have attended before. Come expecting divine encounters and lasting transformation.",
        size: "sm",
        align: "left",
        muted: true,
      },
    },
    {
      id: "d8",
      type: "notice",
      visible: true,
      props: {
        tone: "warning",
        text: "Fill each section carefully and submit only once. Once submitted, our team receives your details for processing.",
      },
    },
  ],

  "register.fees": [
    // No leading "Fees" heading — see the note on "register.welcome" above.
    {
      id: "d2",
      type: "paragraph",
      visible: true,
      props: {
        text: "Every option below covers registration, feeding and accommodation for the full duration of the retreat.",
        size: "sm",
        align: "left",
        muted: true,
      },
    },
    { id: "d3", type: "pricingTable", visible: true, props: { showDescription: true, showSoldOut: true } },
    {
      id: "d4",
      type: "notice",
      visible: true,
      props: {
        tone: "info",
        text: "Installment payments are accepted, but the full amount must be paid before the retreat begins.",
      },
    },
  ],

  "register.feeding": [
    // No leading "Feeding" heading — see the note on "register.welcome" above.
    {
      id: "d2",
      type: "notice",
      visible: true,
      props: {
        tone: "info",
        text: "Feeding is once daily, as delegates are expected to be on a fast. If a medical condition prevents you from fasting, please say so below and bring along your own snacks.",
      },
    },
  ],

  "register.payment": [
    { id: "d1", type: "heading", visible: true, props: { text: "Payment", level: "h2", align: "left" } },
    {
      id: "d2",
      type: "paragraph",
      visible: true,
      props: {
        text: "Transfer the total below, then send your receipt. Your place is reserved once a sub-admin confirms the payment.",
        size: "sm",
        align: "left",
        muted: true,
      },
    },
  ],

  "register.submitted": [
    { id: "d1", type: "heading", visible: true, props: { text: "Registration received", level: "h2", align: "left" } },
    {
      id: "d2",
      type: "paragraph",
      visible: true,
      props: {
        text: "Thank you. We have your details. Once your payment is confirmed you will receive an email with your LFF ID and accommodation code.",
        size: "base",
        align: "left",
        muted: false,
      },
    },
  ],

  "status.intro": [],
}

/** A section with the landing page's rhythm: generous, centred, roomy. */
function landingSection(
  id: string,
  name: string,
  blocks: Block[],
  options: {
    visible?: boolean
    /** A full-bleed band colour behind the content column. */
    band?: string
    style?: Partial<SectionStyle>
  } = {}
): Section {
  const base = defaultSectionStyle()

  return {
    id,
    name,
    blocks,
    visible: options.visible !== false,
    style: {
      ...base,
      padding: {
        desktop: { top: 48, right: 24, bottom: 48, left: 24 },
        tablet: { top: 40, right: 24, bottom: 40, left: 24 },
        mobile: { top: 32, right: 20, bottom: 32, left: 20 },
      },
      maxWidth: 1100,
      align: "center",
      ...(options.band
        ? { background: { ...base.background, kind: "color" as const, color: options.band } }
        : {}),
      ...options.style,
    },
  }
}

/** Lay the section's widgets out in equal columns on wide screens. */
function columns(desktop: number, gap = 24) {
  return {
    layout: {
      direction: "column" as const,
      gap: { desktop: gap, tablet: gap, mobile: 16 },
      justify: "start" as const,
      alignItems: "stretch" as const,
      wrap: false,
      columns: { desktop, tablet: desktop, mobile: 1 },
    },
  }
}

/**
 * The landing page ships as one complete, reorderable funnel, in the order the
 * best-converting registration pages use: the promise and a single call to
 * action, live proof, the problem it solves, what the retreat will do, how
 * registration works, the offer with live prices, the risk reversal, the
 * objections, and a closing call with urgency. Every section and every widget
 * can be dragged, edited or deleted from the dashboard.
 *
 * Testimonials are switched off on purpose. Inventing quotes for a real event
 * would be dishonest, so the section is there and ready — the admin only has
 * to tick it visible once they have real words from real delegates.
 */
const DEFAULT_SECTIONS: Record<string, Section[]> = {
  "home.landing": [
    landingSection(
      "landing-hero",
      "Hero and video",
      [
        {
          id: "landing-hero-block",
          type: "hero",
          visible: true,
          props: {
            ...structuredClone(BLOCK_SPECS.hero.defaults),
            eyebrow: "22–24 January 2027 · Kaduna · Registration is open",
            heading: "Three days that will reorder your walk with God.",
            subheading:
              "The January 2027 Kaduna Mega Sorting Out is three days set apart for worship, the Word taught plainly and personal prayer at Alheri Prayer Village — for anyone tired of a faith that has drifted into routine.",
            primaryLabel: "Reserve your place",
            primaryHref: "/register",
            secondaryLabel: "Already registered? Check status",
            secondaryHref: "/status",
            mediaCaption: "Watch: what to expect at Sorting Out",
            note: "One fee — from ₦35,000 — covers registration, feeding and your room for all three days. The form takes about five minutes, and the room you choose is held while you pay.",
          },
        },
      ],
      {
        style: {
          padding: {
            desktop: { top: 40, right: 24, bottom: 24, left: 24 },
            tablet: { top: 32, right: 24, bottom: 20, left: 24 },
            mobile: { top: 24, right: 16, bottom: 16, left: 16 },
          },
        },
      }
    ),

    landingSection(
      "landing-stats",
      "Live proof",
      [
        {
          id: "landing-stats-fee",
          type: "stat",
          visible: true,
          props: {
            value: "From ₦35,000",
            label: "One fee — nothing extra on arrival",
            caption: "Registration, feeding and your room for all three days.",
            align: "center",
          },
        },
        {
          id: "landing-stats-days",
          type: "stat",
          visible: true,
          props: {
            value: "3 days",
            label: EVENT.dateLabel,
            caption: "Arrive on Friday; the retreat closes after Sunday service.",
            align: "center",
          },
        },
        {
          id: "landing-stats-time",
          type: "stat",
          visible: true,
          props: {
            value: "5 min",
            label: "To reserve your place",
            caption: "Pay online now or later — your status page shows everything.",
            align: "center",
          },
        },
      ],
      {
        band: "#fdf8f3",
        style: {
          padding: {
            desktop: { top: 36, right: 24, bottom: 36, left: 24 },
            tablet: { top: 28, right: 24, bottom: 28, left: 24 },
            mobile: { top: 24, right: 20, bottom: 24, left: 20 },
          },
          ...columns(3),
        },
      }
    ),

    landingSection("landing-problem", "The problem", [
      {
        id: "landing-problem-heading",
        type: "heading",
        visible: true,
        props: { text: "Does this sound like your walk right now?", level: "h2", align: "center" },
      },
      {
        id: "landing-problem-intro",
        type: "paragraph",
        visible: true,
        props: {
          text: "Nobody drifts from God on purpose. It happens quietly — through a crowded week, a hurried prayer life, a fire that slowly cools.",
          size: "lg",
          align: "center",
          muted: true,
        },
      },
      {
        id: "landing-problem-list",
        type: "list",
        visible: true,
        props: {
          ordered: false,
          items: [
            "**The high fades by Wednesday.** The worship on Sunday was real, but by midweek the routine is back and nothing has changed.",
            "**Prayer has become a list.** The words are there, but the hearing and the fire are not what they used to be.",
            "**You pour out; nobody pours in.** Family, work, church — you carry everyone, and no one is carrying you.",
          ],
        },
      },
      {
        id: "landing-problem-bridge",
        type: "paragraph",
        visible: true,
        props: {
          text: "Sorting Out is three days set apart to interrupt that drift — not another event on the calendar, but time in God's presence with space to listen.",
          size: "base",
          align: "center",
          muted: false,
        },
      },
      {
        id: "landing-problem-cta",
        type: "button",
        visible: true,
        props: { label: "Reserve my place", href: "/register", variant: "default", align: "center" },
      },
    ]),

    landingSection(
      "landing-solution",
      "What three days will do",
      [
        {
          id: "landing-solution-heading",
          type: "heading",
          visible: true,
          props: { text: "What three days with God will do", level: "h2", align: "center" },
        },
        {
          id: "landing-solution-intro",
          type: "paragraph",
          visible: true,
          props: {
            text: "This is not a conference you watch from the back row. First-timers and returning delegates, couples and families — everyone comes to the same place: worship, the Word taught plainly and personal prayer, away from the noise that usually drowns both out.",
            size: "lg",
            align: "center",
            muted: true,
          },
        },
        {
          id: "landing-solution-grid",
          type: "featureGrid",
          visible: true,
          props: {
            columns: 3,
            items: [
              "**Worship that lifts your eyes** — extended sessions of praise and adoration, not a rushed set before the sermon.",
              "**The Word taught plainly** — practical teaching you can carry back to work, family and church.",
              "**Prayer and impartation** — time to be prayed for personally, not only preached at.",
              "**Space to be honest with God** — step away from routine and let Him reorder what has drifted.",
              "**A community to walk with** — meet believers from other churches and cities who take God as seriously as you do.",
              "**Room and board sorted** — one fee covers your bed and feeding, so you travel light.",
            ],
          },
        },
        {
          id: "landing-solution-cta",
          type: "button",
          visible: true,
          props: { label: "Reserve my place", href: "/register", variant: "default", align: "center" },
        },
      ],
      { band: "#fdf8f3" }
    ),

    landingSection("landing-steps", "How registration works", [
      {
        id: "landing-steps-heading",
        type: "heading",
        visible: true,
        props: { text: "From here to your room in four steps", level: "h2", align: "center" },
      },
      {
        id: "landing-steps-intro",
        type: "paragraph",
        visible: true,
        props: {
          text: "No printing, no queuing and no separate accommodation form. Everything happens on one page.",
          size: "base",
          align: "center",
          muted: true,
        },
      },
      {
        id: "landing-steps-list",
        type: "steps",
        visible: true,
        props: {
          items: [
            {
              label: "Register in the form",
              value:
                "Your details, who you are coming with, and the room you want — all on one page. About five minutes.",
            },
            {
              label: "Pay your fee",
              value:
                "Pay online with Paystack in the same flow, or transfer to the account shown and upload your receipt.",
            },
            {
              label: "Get confirmed",
              value:
                "The team confirms your payment and emails your LFF ID and accommodation code. Track it any time on your status page.",
            },
            {
              label: "Complete your counselling",
              value:
                "After confirmation you go straight to the counselling page — or we email you the link to finish later.",
            },
          ],
        },
      },
      {
        id: "landing-steps-cta",
        type: "button",
        visible: true,
        props: {
          label: "Start my registration",
          href: "/register",
          variant: "default",
          align: "center",
        },
      },
    ]),

    landingSection(
      "landing-fees",
      "Accommodation and fees",
      [
        {
          id: "landing-fees-heading",
          type: "heading",
          visible: true,
          props: { text: "One fee. Everything covered.", level: "h2", align: "center" },
        },
        {
          id: "landing-fees-intro",
          type: "paragraph",
          visible: true,
          props: {
            text: "Choose the room that fits you and pay once. Every option covers registration, feeding and accommodation for the full duration — from ₦35,000 for a shared hostel bed to ₦150,000 for a VIP lodge that sleeps four.",
            size: "lg",
            align: "center",
            muted: true,
          },
        },
        {
          id: "landing-fees-cards",
          type: "pricingCards",
          visible: true,
          props: {
            heading: "",
            intro:
              "These are live prices and live availability, not an estimate. The room you choose is held when you register and confirmed once your payment clears.",
            ctaLabel: "Register & choose your room",
            ctaHref: "/register",
            note: "Prices are for the whole retreat. Rooms are allocated first-pay, first-serve — the earlier your payment clears, the safer your choice.",
            showDescription: true,
            showSoldOut: true,
          },
        },
        {
          id: "landing-fees-included-heading",
          type: "heading",
          visible: true,
          props: { text: "Every registration includes", level: "h3", align: "center" },
        },
        {
          id: "landing-fees-included",
          type: "list",
          visible: true,
          props: {
            ordered: false,
            items: [
              "Registration and entry to every session, Friday to Sunday.",
              "Accommodation for the full duration, in the room you choose.",
              "Feeding once daily — delegates are expected to fast.",
              `Optional add-ons at registration: an aide or assistant (${formatNaira(ADDITIONAL_SERVICES[0].price)}), and unlimited high-speed internet for the whole period (${formatNaira(ADDITIONAL_SERVICES[1].price)}).`,
            ],
          },
        },
        {
          id: "landing-fees-cta",
          type: "button",
          visible: true,
          props: { label: "Reserve my place", href: "/register", variant: "default", align: "center" },
        },
      ],
      {
        band: "#fdf8f3",
        style: {
          padding: {
            desktop: { top: 56, right: 24, bottom: 56, left: 24 },
            tablet: { top: 44, right: 24, bottom: 44, left: 24 },
            mobile: { top: 32, right: 20, bottom: 32, left: 20 },
          },
        },
      }
    ),

    landingSection("landing-reassurance", "Registering is low-risk", [
      {
        id: "landing-reassurance-grid",
        type: "featureGrid",
        visible: true,
        props: {
          heading: "Nothing to lose. Everything to settle.",
          intro:
            "Sorting Out is not a gamble on a big payment. Three promises make registering low-risk.",
          columns: 3,
          items: [
            "**Your bed is held while you pay** — register today, then complete payment online or by bank transfer when you are ready.",
            "**You can see everything yourself** — a private status page shows your payment, your LFF ID and your accommodation code.",
            "**A real person answers** — message the team on WhatsApp about anything, before or after you register.",
          ],
        },
      },
      {
        id: "landing-reassurance-cta",
        type: "button",
        visible: true,
        props: { label: "Reserve my place", href: "/register", variant: "default", align: "center" },
      },
    ]),

    landingSection(
      "landing-testimonials",
      "Testimonials (add real quotes, then publish)",
      [
        {
          id: "landing-testimonials-heading",
          type: "heading",
          visible: true,
          props: { text: "What delegates say", level: "h2", align: "center" },
        },
        {
          id: "landing-testimonials-intro",
          type: "paragraph",
          visible: true,
          props: {
            text: "Replace these with real words from past delegates, then switch this section on.",
            size: "base",
            align: "center",
            muted: true,
          },
        },
        {
          id: "landing-testimonials-grid",
          type: "testimonials",
          visible: true,
          props: {
            rating: 5,
            items: [
              { label: "Delegate name", value: "Quote from a past delegate goes here." },
              { label: "Delegate name", value: "Quote from a past delegate goes here." },
              { label: "Delegate name", value: "Quote from a past delegate goes here." },
            ],
          },
        },
      ],
      { visible: false }
    ),

    landingSection("landing-faq", "Questions before you register", [
      {
        id: "landing-faq-heading",
        type: "heading",
        visible: true,
        props: { text: "Questions before you register", level: "h2", align: "center" },
      },
      {
        id: "landing-faq-list",
        type: "faq",
        visible: true,
        props: {
          items: [
            {
              label: "Who can attend Sorting Out?",
              value:
                "Everyone is welcome — whether this is your first time or you have attended before. Come expecting a divine encounter and lasting transformation.",
            },
            {
              label: "How much does it cost?",
              value: `Your registration covers registration, feeding and accommodation for the full duration of the retreat. General registration, which includes hostel accommodation, is ${formatNaira(35_000)}; the other room options and their live prices are shown in the section above and during registration.`,
            },
            {
              label: "Can I pay in instalments?",
              value:
                "Yes. Instalments are accepted, but the full amount must be paid before the retreat begins.",
            },
            {
              label: "Is my room held once I register?",
              value:
                "Yes. The room you choose is held for you when you register, and confirmed once your payment clears — that is when your accommodation code is issued. Popular rooms go quickly, so pay early.",
            },
            {
              label: "Can I register now and pay later?",
              value:
                "Yes. Complete the form now and pay when you are ready, online with Paystack or by bank transfer. Open your private status link at any time to pay or upload a receipt.",
            },
            {
              label: "What happens after I pay?",
              value:
                "Once your payment is confirmed you see a congratulations page with your LFF ID and accommodation code, and a button to continue to the counselling page. If you would rather continue later, we email you the counselling link.",
            },
            {
              label: "What about feeding?",
              value:
                "Feeding is once daily, as delegates are expected to be on a fast. If a medical condition prevents you from fasting, say so in the comments when you register and bring your own snacks.",
            },
            {
              label: "I am travelling from far away. Can I arrive on Friday?",
              value:
                "Yes. Participants travelling from distant locations may arrive from Friday, 22nd January 2027. The retreat concludes on Sunday, 24th January 2027.",
            },
            {
              label: "How do I know my registration went through?",
              value:
                "You will see a confirmation immediately after submitting, and you can check your status at any time with the email address or phone number you registered with.",
            },
            {
              label: "Who do I contact if something goes wrong?",
              value: `Call or message the support line on ${EVENT.supportPhone}. The WhatsApp button on this page opens a chat with the team.`,
            },
          ],
        },
      },
      {
        id: "landing-faq-contact-heading",
        type: "heading",
        visible: true,
        props: { text: "Still have a question?", level: "h3", align: "center" },
      },
      {
        id: "landing-faq-contact",
        type: "contact",
        visible: true,
        props: {
          heading: "",
          phone: EVENT.supportPhone,
          email: "",
          whatsapp: true,
          align: "center",
        },
      },
    ]),

    landingSection("landing-closing", "Final call to action", [
      {
        id: "landing-closing-countdown",
        type: "countdown",
        visible: true,
        props: { heading: "Until we gather in Kaduna", target: EVENT.startsOn, align: "center" },
      },
      {
        id: "landing-closing-cta",
        type: "cta",
        visible: true,
        props: {
          heading: "Your place is waiting.",
          text: "Three days of worship, the Word and impartation at Alheri Prayer Village — Friday 22nd to Sunday 24th January 2027. Registration takes about five minutes, and you choose your room in the same form.",
          label: "Reserve your place",
          href: "/register",
          secondaryLabel: "Check my registration",
          secondaryHref: "/status",
          note: "Rooms go quickly. The room you choose is held when you register and confirmed once your payment clears.",
          align: "center",
        },
      },
      {
        id: "landing-closing-sticky",
        type: "stickyCta",
        visible: true,
        props: {
          text: `${EVENT.shortName} · 22–24 January 2027 · Rooms go quickly`,
          label: "Reserve your place",
          href: "/register",
          secondaryLabel: "My status",
          secondaryHref: "/status",
          showAfter: 700,
        },
      },
    ]),
  ],
}

export function defaultBlocksFor(slug: string): Block[] {
  return structuredClone(DEFAULT_CONTENT[slug] ?? [])
}

/** The shipped copy as a single unstyled section. */
export function defaultSectionsFor(slug: string): Section[] {
  const designed = DEFAULT_SECTIONS[slug]
  if (designed) return structuredClone(designed)

  return toSections({ blocks: defaultBlocksFor(slug) })
}

async function loadPublished(slug: string): Promise<Section[]> {
  await connectDB()

  const doc = await SiteContentModel.findOne({ slug }).lean()

  // A slot that has never been saved falls back to the shipped copy, so the
  // site is never blank just because nobody has opened the editor.
  if (!doc) return defaultSectionsFor(slug)

  return toSections({ sections: doc.sections, blocks: doc.blocks })
}

/**
 * Published content for a section, cached until something is published.
 * The public pages call this on every render, so it must not hit Mongo each
 * time — `revalidateTag` in the publish action is what refreshes it.
 */
export const getSection = (slug: string) =>
  unstable_cache(() => loadPublished(slug), ["site-content", slug], {
    revalidate: 300,
    tags: [CACHE_TAG],
  })()

/** Several slots at once, for a page that renders more than one. */
export async function getSections(slugs: string[]) {
  const entries = await Promise.all(slugs.map(async (slug) => [slug, await getSection(slug)] as const))
  return Object.fromEntries(entries) as Record<string, Section[]>
}

/** Editor view: the draft if one exists, otherwise what is published. */
export async function getEditableSection(slug: string) {
  await connectDB()

  const doc = await SiteContentModel.findOne({ slug }).lean()

  if (!doc) {
    return { sections: defaultSectionsFor(slug), hasDraft: false, publishedAt: null }
  }

  // A draft can be either shape: `draftSections` once the section editor has
  // saved it, `draftBlocks` if it was left over from the flat-list editor.
  const hasDraft = Array.isArray(doc.draftSections) || Array.isArray(doc.draftBlocks)

  const sections = hasDraft
    ? toSections({ sections: doc.draftSections, blocks: doc.draftBlocks })
    : toSections({ sections: doc.sections, blocks: doc.blocks })

  return {
    sections,
    hasDraft,
    publishedAt: doc.publishedAt ? doc.publishedAt.toISOString() : null,
  }
}

/**
 * Expire the content cache immediately.
 *
 * Next 16 split these: `revalidateTag` now takes a cache-life profile and
 * expires lazily, while `updateTag` gives read-your-own-writes inside a Server
 * Action. Publishing must be visible on the very next render, so this is
 * `updateTag` and may only be called from an action.
 */
export function invalidateSiteContent() {
  updateTag(CACHE_TAG)
}

// ── Custom pages ─────────────────────────────────────────────────────

export type PublicPage = {
  id: string
  slug: string
  title: string
  navLabel: string
  showInNav: boolean
  navOrder: number
  seoDescription: string
  sections: Section[]
}

async function loadPage(slug: string): Promise<PublicPage | null> {
  await connectDB()

  const doc = await SitePageModel.findOne({ slug, isPublished: true }).lean()
  if (!doc) return null

  return {
    id: String(doc._id),
    slug: doc.slug,
    title: doc.title,
    navLabel: doc.navLabel || doc.title,
    showInNav: doc.showInNav,
    navOrder: doc.navOrder,
    seoDescription: doc.seoDescription,
    sections: toSections({ sections: doc.sections }),
  }
}

/** A published page by its address. Cached until a page is published. */
export const getPublishedPage = (slug: string) =>
  unstable_cache(() => loadPage(slug), ["site-page", slug], {
    revalidate: 300,
    tags: [PAGES_TAG],
  })()

async function loadNavPages() {
  await connectDB()

  const docs = await SitePageModel.find({ isPublished: true, showInNav: true })
    .select("slug title navLabel navOrder")
    .sort({ navOrder: 1, title: 1 })
    .lean()

  return docs.map((doc) => ({
    slug: doc.slug,
    label: doc.navLabel || doc.title,
  }))
}

/** Published pages that asked to appear in the site header. */
export const getNavPages = () =>
  unstable_cache(loadNavPages, ["site-nav"], { revalidate: 300, tags: [PAGES_TAG] })()

/** Editor view of one page: the draft if there is one, otherwise what is live. */
export async function getEditablePage(pageId: string) {
  await connectDB()

  const doc = await SitePageModel.findById(pageId).lean()
  if (!doc) return null

  const hasDraft = Array.isArray(doc.draftSections)

  return {
    id: String(doc._id),
    slug: doc.slug,
    title: doc.title,
    navLabel: doc.navLabel,
    showInNav: doc.showInNav,
    navOrder: doc.navOrder,
    seoDescription: doc.seoDescription,
    isPublished: doc.isPublished,
    hasDraft,
    publishedAt: doc.publishedAt ? doc.publishedAt.toISOString() : null,
    sections: toSections({ sections: hasDraft ? doc.draftSections : doc.sections }),
  }
}

/** Every page, for the dashboard list. */
export async function listPages() {
  await connectDB()

  const docs = await SitePageModel.find()
    .select("slug title isPublished showInNav navOrder publishedAt draftSections updatedAt")
    .sort({ navOrder: 1, title: 1 })
    .lean()

  return docs.map((doc) => ({
    id: String(doc._id),
    slug: doc.slug,
    title: doc.title,
    isPublished: doc.isPublished,
    showInNav: doc.showInNav,
    hasDraft: Array.isArray(doc.draftSections),
    publishedAt: doc.publishedAt ? doc.publishedAt.toISOString() : null,
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  }))
}

export function invalidateSitePages() {
  updateTag(PAGES_TAG)
}
