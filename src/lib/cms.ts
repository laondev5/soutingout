import "server-only"
import { unstable_cache, updateTag } from "next/cache"
import { SiteContentModel, SitePageModel } from "@/lib/db-models"
import { connectDB } from "@/lib/mongoose"
import { EVENT, formatNaira } from "@/lib/constants"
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
        text: "Participants travelling from distant locations may arrive from Friday, 2nd October 2026. The retreat concludes on Sunday, 4th October 2026.",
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
 * The landing page ships as one complete, reorderable funnel: promise and
 * video, proof, benefits, the four steps, live prices, FAQs and a closing
 * call to action. Every section and every widget can be dragged, edited or
 * deleted from the dashboard.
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
          props: structuredClone(BLOCK_SPECS.hero.defaults),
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
      "landing-proof",
      "Key facts",
      [
        {
          id: "landing-proof-days",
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
          id: "landing-proof-fee",
          type: "stat",
          visible: true,
          props: {
            value: "1 fee",
            label: "Registration, feeding & accommodation",
            caption: "One all-inclusive payment — no separate lodging bill.",
            align: "center",
          },
        },
        {
          id: "landing-proof-time",
          type: "stat",
          visible: true,
          props: {
            value: "5 min",
            label: "To complete your registration",
            caption: "Check your status any time with your email or phone.",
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

    landingSection("landing-benefits", "Why be there", [
      {
        id: "landing-benefits-heading",
        type: "heading",
        visible: true,
        props: { text: "What three days with God will do", level: "h2", align: "center" },
      },
      {
        id: "landing-benefits-intro",
        type: "paragraph",
        visible: true,
        props: {
          text: "Sorting Out is not a conference you watch from the back. It is three days set apart to worship, hear the Word taught plainly, and be prayed for — away from the noise that usually drowns both out.",
          size: "lg",
          align: "center",
          muted: true,
        },
      },
      {
        id: "landing-benefits-grid",
        type: "featureGrid",
        visible: true,
        props: {
          columns: 3,
          items: [
            "**Worship that lifts your eyes** — extended sessions of praise and adoration, not a rushed set before the sermon.",
            "**The Word taught plainly** — practical teaching you can carry back to work, family and church.",
            "**Prayer and impartation** — time to be prayed for personally, not only preached at.",
            "**Room and board sorted** — accommodation and feeding are part of the same fee, so you travel light.",
            "**A community to walk with** — meet believers from other churches and cities who take God as seriously as you do.",
            "**Space to be honest with God** — step away from routine and let Him reorder what has drifted.",
          ],
        },
      },
    ]),

    landingSection("landing-steps", "How registration works", [
      {
        id: "landing-steps-heading",
        type: "heading",
        visible: true,
        props: { text: "Registering takes about five minutes", level: "h2", align: "center" },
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
              label: "Fill in your details",
              value: "Name, phone, email, church and an emergency contact. Nothing technical.",
            },
            {
              label: "Choose your accommodation",
              value: "Live prices and bed counts are shown, so you know exactly what is available before you decide.",
            },
            {
              label: "Pay and send your proof",
              value: "Transfer to the account shown, then upload your receipt or send it to the support line.",
            },
            {
              label: "Get confirmed",
              value: "Once a sub-admin confirms your payment, you receive your LFF ID and accommodation code by email.",
            },
          ],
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
          props: { text: "One fee, everything covered", level: "h2", align: "center" },
        },
        {
          id: "landing-fees-cards",
          type: "pricingCards",
          visible: true,
          props: {
            heading: "",
            intro:
              "Every option below covers registration, feeding and accommodation for the full duration of the retreat. Choose the room that fits you — you pick it in the same form.",
            ctaLabel: "Register & choose your room",
            ctaHref: "/register",
            note: "Accommodation is reserved once your payment is confirmed. Allocation is first-pay, first-serve, so the earlier you complete payment the more choice you have.",
            showDescription: true,
            showSoldOut: true,
          },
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
              label: "Is my room guaranteed once I register?",
              value:
                "Accommodation is reserved only once your payment is confirmed. Allocation is first-pay, first-serve, so complete your payment early to secure your preferred option.",
            },
            {
              label: "What about feeding?",
              value:
                "Feeding is once daily, as delegates are expected to be on a fast. If a medical condition prevents you from fasting, say so in the comments when you register and bring your own snacks.",
            },
            {
              label: "I am travelling from far away. Can I arrive on Friday?",
              value:
                "Yes. Participants travelling from distant locations may arrive from Friday, 2nd October 2026. The retreat concludes on Sunday, 4th October 2026.",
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
        id: "landing-closing-cta",
        type: "cta",
        visible: true,
        props: {
          heading: "Your place is waiting.",
          text: "Three days of worship, the Word and impartation at Alheri Prayer Village. Registration takes about five minutes — and you choose your room in the same form.",
          label: "Reserve your place",
          href: "/register",
          secondaryLabel: "Check my registration",
          secondaryHref: "/status",
          note: "Accommodation is allocated first-pay, first-serve.",
          align: "center",
        },
      },
      {
        id: "landing-closing-sticky",
        type: "stickyCta",
        visible: true,
        props: {
          text: `${EVENT.shortName} · 2–4 October 2026`,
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
