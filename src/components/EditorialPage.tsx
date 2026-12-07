import type { MouseEvent } from 'react'

export type EditorialSlug = 'story' | 'notes'

type EditorialPageProps = {
  slug: EditorialSlug
  storeName: string
  locale: 'en' | 'sw'
  whatsappPhone: string
  onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void
}

const EDITORIAL_COPY: Record<
  'en' | 'sw',
  Record<
    EditorialSlug,
    {
      kicker: string
      title: string
      subtitle: string
      image: string
      sections: { heading: string; body: string }[]
      ctaLabel: string
      ctaHref: string
    }
  >
> = {
  en: {
    story: {
      kicker: 'OUR STORY',
      title: 'A little about Sayara Aesthetics',
      subtitle:
        'Thoughtful skincare, beauty finds, and everyday essentials for long shifts and soft mornings.',
      image: '/assets/images/blog-3.jpg',
      sections: [
        {
          heading: 'Made for your everyday ritual',
          body: 'Sayara Aesthetics started with a simple idea: taking care of yourself should feel calm, intentional, and accessible. Whether you are winding down after a 12-hour hospital shift or getting ready for a quiet morning, we curate gentle skincare, beauty staples, and thoughtful gifts that fit naturally into your day.',
        },
        {
          heading: 'Curated with care in Kenya',
          body: 'Every item in our edit—from daily cleansers and hydrating serums to nursing and med-student essentials—is chosen for reliability, comfort, and quality. We deliver across all 47 counties in Kenya and are always happy to help you pick the right match on WhatsApp before you order.',
        },
      ],
      ctaLabel: 'Explore all products',
      ctaHref: '/products',
    },
    notes: {
      kicker: 'JOURNAL & CARE',
      title: 'Little notes on self-care and beauty',
      subtitle:
        'Simple, realistic habits to keep your skin calm, hydrated, and glowing—even on your busiest days.',
      image: '/assets/images/blog-2.jpg',
      sections: [
        {
          heading: '1. Keep your routine gentle and consistent',
          body: 'You do not need ten steps to care for your skin. A mild cleanser, a hydrating serum or moisturiser, and daily sunscreen do most of the heavy lifting—especially when you are short on time.',
        },
        {
          heading: '2. Hydration for long shifts',
          body: 'Air-conditioned wards and long hours can leave skin and lips feeling tight. Keep a nourishing lip balm and a lightweight mist or hand cream in your scrub pocket for quick resets between rounds.',
        },
        {
          heading: '3. Wind down intentionally',
          body: 'Give yourself five quiet minutes in the evening to wash away the day, apply your favourite serum or body oil, and rest well.',
        },
      ],
      ctaLabel: 'Shop skincare & beauty',
      ctaHref: '/products?category=skincare-beauty',
    },
  },
  sw: {
    story: {
      kicker: 'HADITHI YETU',
      title: 'Kidogo kuhusu Sayara Aesthetics',
      subtitle:
        'Utunzaji makini wa ngozi, urembo, na mahitaji ya kila siku kwa zamu ndefu na siku tulivu.',
      image: '/assets/images/blog-3.jpg',
      sections: [
        {
          heading: 'Kwa ajili ya utaratibu wako wa kila siku',
          body: 'Sayara Aesthetics ilianza kwa wazo rahisi: kujitunza kunapaswa kuwa rahisi, tulivu, na kufurahisha. Tunachagua bidhaa za ngozi, urembo, na mahitaji ya wauguzi na wanafunzi wa udaktari kwa uangalifu mkubwa.',
        },
        {
          heading: 'Tunatuma kote Kenya',
          body: 'Tunatuma oda katika kaunti zote 47 nchini Kenya na tuko tayari kukushauri kupitia WhatsApp kabla hujaweka oda yako.',
        },
      ],
      ctaLabel: 'Tazama bidhaa zote',
      ctaHref: '/products',
    },
    notes: {
      kicker: 'VIDOKEZO VYA UREMBO',
      title: 'Vidokezo vidogo vya kujitunza na urembo',
      subtitle:
        'Hatua rahisi za kuweka ngozi yako ikiwa laini na yenye afya hata katika siku zenye shughuli nyingi.',
      image: '/assets/images/blog-2.jpg',
      sections: [
        {
          heading: '1. Utaratibu rahisi na thabiti',
          body: 'Huhitaji hatua kumi. Kisafishaji laini, seramu au losheni yenye unyevunyevu, na mafuta ya jua kila siku zinatosha kulinda ngozi yako.',
        },
        {
          heading: '2. Unyevunyevu wakati wa zamu ndefu',
          body: 'Weka mafuta ya midomo na losheni ndogo mfukoni ili kusaidia ngozi yako isikauke wakati wa kazi.',
        },
      ],
      ctaLabel: 'Nunua bidhaa za urembo',
      ctaHref: '/products?category=skincare-beauty',
    },
  },
}

export function EditorialPage({
  slug,
  storeName,
  locale,
  whatsappPhone,
  onNavigate,
}: EditorialPageProps) {
  const copy = EDITORIAL_COPY[locale][slug]

  return (
    <section className="section policy-page" aria-labelledby="editorial-page-title">
      <div className="container policy-container">
        <div className="policy-breadcrumb">
          <a href="/" onClick={onNavigate} className="policy-back-link">
            {locale === 'sw' ? 'Rudi nyumbani' : 'Back to home'}
          </a>
        </div>

        <nav className="policy-tabs" aria-label="Discover Sayara">
          <a
            href="/notes"
            onClick={onNavigate}
            className={`policy-tab${slug === 'notes' ? ' is-active' : ''}`}
          >
            {locale === 'sw' ? 'Vidokezo vya kujitunza' : 'Self-care notes'}
          </a>
          <a
            href="/story"
            onClick={onNavigate}
            className={`policy-tab${slug === 'story' ? ' is-active' : ''}`}
          >
            {locale === 'sw' ? 'Hadithi yetu' : 'Our story'}
          </a>
        </nav>

        <article className="policy-card editorial-card">
          <p className="section-kicker">
            {storeName} · {copy.kicker}
          </p>
          <h1 className="h1 policy-title" id="editorial-page-title">
            {copy.title}
          </h1>
          <p className="policy-updated">{copy.subtitle}</p>

          <figure className="editorial-hero-figure">
            <img src={copy.image} alt={copy.title} className="img-cover" />
          </figure>

          <div className="policy-body">
            {copy.sections.map((sec) => (
              <div key={sec.heading} className="editorial-section">
                <h2 className="h3">{sec.heading}</h2>
                <p className="policy-paragraph">{sec.body}</p>
              </div>
            ))}
          </div>

          <div className="admin-actions-row editorial-actions">
            <a className="btn btn-primary" href={copy.ctaHref} onClick={onNavigate}>
              {copy.ctaLabel}
            </a>
            {whatsappPhone && (
              <a
                className="btn btn-secondary"
                href={`https://wa.me/${whatsappPhone.replace(/\D/g, '')}`}
                target="_blank"
                rel="noreferrer"
              >
                {locale === 'sw' ? 'Uliza kwenye WhatsApp' : 'Chat on WhatsApp'}
              </a>
            )}
          </div>
        </article>
      </div>
    </section>
  )
}
