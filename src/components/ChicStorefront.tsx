import { useEffect, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import {
  PiArrowRightLight,
  PiArrowUpRightLight,
  PiCheckLight,
  PiDeviceMobileLight,
  PiHandbagSimpleLight,
  PiHeartFill,
  PiHeartLight,
  PiFacebookLogoLight,
  PiInstagramLogoLight,
  PiListLight,
  PiMagnifyingGlassLight,
  PiMapPinLineLight,
  PiMinusLight,
  PiPinterestLogoLight,
  PiPlusLight,
  PiTiktokLogoLight,
  PiTruckLight,
  PiUserLight,
  PiWhatsappLogoLight,
  PiXLight,
} from 'react-icons/pi'
import shop from '../config/shop.json'
import type { Product } from '../lib/database.types'
import {
  chicAssets,
  chicCategoryHref,
  chicCategoryIds,
  hasCutout,
  type ChicCategory,
  type ChicCopy,
} from '../lib/chic'

type LinkHandler = (event: ReactMouseEvent<HTMLAnchorElement>) => void

const whyIcons: Record<string, typeof PiTruckLight> = {
  delivery: PiTruckLight,
  payment: PiDeviceMobileLight,
  tracking: PiMapPinLineLight,
}

export function ChicLogo({ name, className = '' }: { name: string; className?: string }) {
  return (
    <span className={`chic-logo ${className}`} role="img" aria-label={name}>
      <span className="chic-emblem">
        <img src={`${chicAssets}/logo-s.svg`} alt="" width="275" height="260" />
        <img className="chic-emblem-flower" src={`${chicAssets}/logo-flower.svg`} alt="" width="275" height="260" />
      </span>
      <img className="chic-logo-word" src={`${chicAssets}/logo-word.svg`} alt="" width="470" height="185" />
    </span>
  )
}

export function ChicLoader({ label }: { label: string }) {
  return (
    <div className="chic-loader" role="status">
      <img src={`${chicAssets}/flower.svg`} alt="" width="99" height="120" />
      <span className="visually-hidden">{label}</span>
    </div>
  )
}

export function ChicHeader({
  brandName,
  copy,
  labels,
  itemCount,
  favoriteCount,
  bagBounces,
  activeCategory,
  search,
  onSearch,
  onSubmitSearch,
  searchResults,
  format,
  onNavigate,
  onOpenBag,
  account,
  settings,
}: {
  brandName: string
  copy: ChicCopy
  labels: {
    openMenu: string
    closeMenu: string
    search: string
    searchPlaceholder: string
    openCart: string
  }
  itemCount: number
  favoriteCount: number
  bagBounces: boolean
  activeCategory: string
  search: string
  onSearch: (value: string) => void
  onSubmitSearch: () => void
  searchResults: Product[]
  format: Intl.NumberFormat
  onNavigate: LinkHandler
  onOpenBag: () => void
  account: { href: string; label: string; menuLabel: string; initial: string }
  settings: ReactNode
}) {
  const [searchOpen, setSearchOpen] = useState(false)
  const menuRef = useRef<HTMLDialogElement>(null)
  const searching = search.trim().length > 0

  const closeMenu = () => menuRef.current?.close()
  /** Leaving through the header also ends the search, so the next page is not filtered by it. */
  const followLink: LinkHandler = (event) => {
    closeMenu()
    setSearchOpen(false)
    onSearch('')
    onNavigate(event)
  }
  const links = [
    { href: '/products', label: copy.shopAll, current: false },
    ...chicCategoryIds.map((category) => ({
      href: chicCategoryHref(category),
      label: copy.categories[category],
      current: activeCategory === category,
    })),
  ]

  return (
    <header className="chic-header">
      <div className="chic-header-bar">
        <a className="chic-header-logo" href="/" aria-label={brandName} onClick={followLink}>
          <ChicLogo name={brandName} className="blooms" />
        </a>
        <nav className="chic-nav" aria-label={copy.menu}>
          {links.map((link) => (
            <a key={link.href} href={link.href} aria-current={link.current ? 'page' : undefined} onClick={followLink}>
              {link.label}
            </a>
          ))}
        </nav>
        <div className="chic-header-actions">
          <button
            className="chic-icon-btn"
            type="button"
            aria-label={labels.search}
            aria-expanded={searchOpen}
            onClick={() => {
              if (searchOpen) onSearch('')
              setSearchOpen(!searchOpen)
            }}
          >
            {searchOpen ? <PiXLight aria-hidden="true" /> : <PiMagnifyingGlassLight aria-hidden="true" />}
          </button>
          <a className="chic-account" href={account.href} aria-label={account.menuLabel} onClick={followLink}>
            {account.initial ? <b aria-hidden="true">{account.initial}</b> : <PiUserLight aria-hidden="true" />}
            <span>{account.label}</span>
          </a>
          <a
            className="chic-icon-btn chic-favorites-btn"
            href="/favorites"
            aria-label={`${copy.wishlist} (${favoriteCount})`}
            onClick={followLink}
          >
            <PiHeartLight aria-hidden="true" />
            {favoriteCount > 0 && <span className="chic-count">{favoriteCount}</span>}
          </a>
          <button
            className={`chic-icon-btn cart-trigger${bagBounces ? ' is-pulsing' : ''}`}
            type="button"
            aria-label={`${labels.openCart} (${itemCount})`}
            onClick={onOpenBag}
          >
            <PiHandbagSimpleLight aria-hidden="true" />
            {itemCount > 0 && <span className="chic-count" key={itemCount}>{itemCount}</span>}
          </button>
          <button
            className="chic-icon-btn chic-menu-btn"
            type="button"
            aria-label={labels.openMenu}
            onClick={() => menuRef.current?.showModal()}
          >
            <PiListLight aria-hidden="true" />
          </button>
        </div>
        {searchOpen && (
          <div className="chic-search">
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault()
              setSearchOpen(false)
              onSubmitSearch()
            }}
          >
            <input
              type="search"
              value={search}
              placeholder={labels.searchPlaceholder}
              aria-label={labels.searchPlaceholder}
              onChange={(event) => onSearch(event.target.value)}
              autoFocus
            />
            <button className="chic-icon-btn" type="submit" aria-label={labels.search}>
              <PiArrowRightLight aria-hidden="true" />
            </button>
          </form>
          {searching && (
            searchResults.length > 0 ? (
              <>
                <ul className="chic-search-results">
                  {searchResults.slice(0, 6).map((product) => (
                    <li key={product.id}>
                      <a href={`/products/${product.id}`} onClick={followLink}>
                        <img src={product.image_url} alt="" />
                        <span>
                          {product.name}
                          <small>{product.final_price > 0 ? format.format(product.final_price) : copy.soldOut}</small>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
                <button
                  className="chic-link"
                  type="button"
                  onClick={() => {
                    setSearchOpen(false)
                    onSubmitSearch()
                  }}
                >
                  {copy.searchAll} ({searchResults.length})
                </button>
              </>
            ) : <p className="chic-search-empty" role="status">{copy.searchEmpty}</p>
          )}
          </div>
        )}
      </div>

      <dialog
        ref={menuRef}
        className="chic-menu"
        aria-label={copy.menu}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeMenu()
        }}
      >
        <div className="chic-menu-panel">
          <div className="chic-menu-top">
            <ChicLogo name={brandName} />
            <button className="chic-icon-btn" type="button" aria-label={labels.closeMenu} onClick={closeMenu}>
              <PiXLight aria-hidden="true" />
            </button>
          </div>
          <nav className="chic-menu-links">
            {links.map((link) => (
              <a key={link.href} href={link.href} onClick={followLink}>
                {link.label}
                <PiArrowUpRightLight aria-hidden="true" />
              </a>
            ))}
          </nav>
          <div className="chic-menu-extra">
            <a href={account.href} onClick={followLink}>{account.menuLabel}</a>
            <a href="/favorites" onClick={followLink}>{copy.wishlist}</a>
            <a href="/track" onClick={followLink}>{copy.track}</a>
          </div>
          <div className="chic-menu-settings">{settings}</div>
        </div>
      </dialog>
    </header>
  )
}

export function ChicPrice({
  price,
  basePrice,
  format,
  emptyLabel,
}: {
  price: number
  basePrice: number
  format: Intl.NumberFormat
  emptyLabel: string
}) {
  if (price <= 0) return <p className="chic-price is-empty">{emptyLabel}</p>
  const parts = format.formatToParts(price)
  const onSale = basePrice > price
  return (
    <p className={`chic-price${onSale ? ' is-sale' : ''}`}>
      <span className="chic-price-now">
        <small>{parts.find((part) => part.type === 'currency')?.value}</small>
        {parts.filter((part) => part.type !== 'currency' && part.type !== 'literal').map((part) => part.value).join('')}
      </span>
      {onSale && <del>{format.format(basePrice)}</del>}
    </p>
  )
}

export function ChicProductCard({
  product,
  imageUrl,
  quantity,
  favorite,
  copy,
  format,
  labels,
  inquiryUrl,
  onNavigate,
  onAdd,
  onChange,
  onToggleFavorite,
  onImageError,
}: {
  product: Product
  imageUrl: string | undefined
  quantity: number
  favorite: boolean
  copy: ChicCopy
  format: Intl.NumberFormat
  labels: { favorite: string; imageUnavailable: string }
  inquiryUrl: string
  onNavigate: LinkHandler
  onAdd: (origin: HTMLElement) => void
  onChange: (change: number) => void
  onToggleFavorite: () => void
  onImageError: (imageUrl: string) => void
}) {
  const tileRef = useRef<HTMLDivElement>(null)
  const [justAdded, setJustAdded] = useState(false)
  const unpriced = product.final_price <= 0
  const soldOut = unpriced || product.stock_count <= 0
  const href = `/products/${product.id}`

  useEffect(() => {
    if (!justAdded) return
    const timer = window.setTimeout(() => setJustAdded(false), 900)
    return () => window.clearTimeout(timer)
  }, [justAdded])

  let action: ReactNode
  if (soldOut) {
    action = inquiryUrl ? (
      <a className="chic-card-btn is-ask" href={inquiryUrl} target="_blank" rel="noreferrer" aria-label={`${copy.askUs}: ${product.name}`}>
        <PiWhatsappLogoLight aria-hidden="true" /><span>{copy.askUs}</span>
      </a>
    ) : null
  } else if (justAdded) {
    action = (
      <span className="chic-card-btn is-added" role="status">
        <PiCheckLight aria-hidden="true" /><span>{copy.added}</span>
      </span>
    )
  } else if (quantity > 0) {
    action = (
      <div className="chic-stepper" role="group" aria-label={`${copy.inBag}: ${product.name}`}>
        <button type="button" aria-label={`${copy.less}: ${product.name}`} onClick={() => onChange(-1)}>
          <PiMinusLight aria-hidden="true" />
        </button>
        <span key={quantity} aria-live="polite">{quantity}</span>
        <button
          type="button"
          aria-label={`${copy.more}: ${product.name}`}
          disabled={quantity >= product.stock_count}
          onClick={() => onChange(1)}
        >
          <PiPlusLight aria-hidden="true" />
        </button>
      </div>
    )
  } else {
    action = (
      <button
        className="chic-card-btn product-text-action"
        type="button"
        aria-label={`${copy.add} ${copy.addLong}: ${product.name}`}
        onClick={(event) => {
          onAdd(tileRef.current ?? event.currentTarget)
          setJustAdded(true)
        }}
      >
        <PiHandbagSimpleLight aria-hidden="true" /><span>{copy.add}<span className="chic-long"> {copy.addLong}</span></span>
      </button>
    )
  }

  return (
    <li>
      <article className={`chic-card${quantity > 0 ? ' is-in-bag' : ''}${soldOut ? ' is-sold-out' : ''}`}>
        <div className="chic-tile" ref={tileRef}>
          <a href={href} onClick={onNavigate} tabIndex={-1} aria-hidden="true">
            {imageUrl ? (
              <img
                className={hasCutout(imageUrl) ? 'is-cutout' : 'is-photo'}
                src={imageUrl}
                alt=""
                loading="lazy"
                decoding="async"
                onError={() => onImageError(imageUrl)}
              />
            ) : (
              <img className="is-missing" src={`${chicAssets}/flower.svg`} alt="" loading="lazy" />
            )}
          </a>
          {quantity > 0 ? <span className="chic-in-bag">{copy.inBag}</span>
            : soldOut && !unpriced && <span className="chic-in-bag">{copy.soldOut}</span>}
          <button
            className={`chic-heart${favorite ? ' is-selected' : ''}`}
            type="button"
            aria-label={`${labels.favorite}: ${product.name}`}
            aria-pressed={favorite}
            onClick={onToggleFavorite}
          >
            {favorite ? <PiHeartFill aria-hidden="true" /> : <PiHeartLight aria-hidden="true" />}
          </button>
        </div>
        <h3><a href={href} onClick={onNavigate}>{product.name}</a></h3>
        <div className="chic-card-buy">
          <ChicPrice
            price={product.final_price}
            basePrice={product.base_price}
            format={format}
            emptyLabel={copy.soldOut}
          />
          {action}
        </div>
      </article>
    </li>
  )
}

const categoryArt: { id: Exclude<ChicCategory, 'gifting'>; images: string[] }[] = [
  { id: 'beauty-charms', images: ['product-10', 'product-06', 'featured-coach-cherry-bag'] },
  { id: 'nurse-medic', images: ['nurse-medic'] },
  { id: 'tech-gadgets', images: ['tech-headphones'] },
]

export function ChicHome({
  copy,
  labels,
  products,
  loading,
  error,
  emptyLabel,
  onNavigate,
}: {
  copy: ChicCopy
  labels: { home: string; collections: string; shop: string; loading: string }
  products: ReactNode[]
  loading: boolean
  error: string
  emptyLabel: string
  onNavigate: LinkHandler
}) {
  return (
    <article className="chic-home">
      <section className="chic-hero" id="home" aria-label={labels.home}>
        <div className="chic-hero-photo">
          <img
            className="chic-hero-model"
            src={`${chicAssets}/hero-model.webp`}
            alt=""
            width="689"
            height="631"
            fetchPriority="high"
          />
        </div>
        <div className="chic-hero-copy">
          <p className="chic-hero-eyebrow">{copy.hero.eyebrow}</p>
          <h1>
            <span><span>{copy.hero.line1}</span></span>
            <span><em>{copy.hero.line2}</em></span>
          </h1>
          <p className="chic-hero-text">{copy.hero.text}</p>
          <div className="chic-hero-actions">
            <a className="chic-btn" href="#shop">{copy.hero.primary}<PiArrowRightLight aria-hidden="true" /></a>
            <a className="chic-link" href={chicCategoryHref('gifting')} onClick={onNavigate}>{copy.hero.secondary}</a>
          </div>
        </div>
      </section>

      <section className="chic-categories" id="collection" aria-label={labels.collections}>
        {categoryArt.map(({ id, images }) => (
          <a key={id} className={`chic-category is-${id}`} href={chicCategoryHref(id)} onClick={onNavigate}>
            <span className="chic-category-copy">
              <strong>{copy.categories[id]}</strong>
              <span>{copy.cards[id]}</span>
            </span>
            {images.map((image) => (
              <img key={image} src={`${chicAssets}/${image}.webp`} alt="" loading="lazy" decoding="async" />
            ))}
          </a>
        ))}
      </section>

      <section className="chic-products" id="shop" aria-label={labels.shop}>
        <div className="chic-heading">
          <h2>{copy.productsTitle} <em>{copy.productsTitleAccent}</em></h2>
          <a className="chic-link" href="/products" onClick={onNavigate}>{copy.shopAll}</a>
        </div>
        {loading ? (
          <ChicLoader label={labels.loading} />
        ) : error ? (
          <p className="chic-message" role="alert">{error}</p>
        ) : products.length > 0 ? (
          <ul className="chic-grid">{products}</ul>
        ) : (
          <p className="chic-message">{emptyLabel}</p>
        )}
      </section>

      <section className="chic-gifting" aria-label={copy.categories.gifting}>
        <div className="chic-gifting-copy">
          <h2>{copy.gifting.title} <em>{copy.gifting.accent}</em></h2>
          <p>{copy.gifting.text}</p>
          <a className="chic-btn is-light" href={chicCategoryHref('gifting')} onClick={onNavigate}>
            {copy.gifting.button}<PiArrowRightLight aria-hidden="true" />
          </a>
        </div>
        <img className="chic-gifting-photo" src={`${chicAssets}/featured-gift-bags-roses.webp`} alt="" loading="lazy" />
      </section>

      <section className="chic-why" aria-labelledby="chic-why-title">
        <h2 id="chic-why-title">{copy.whyTitle} <em>{copy.whyAccent}</em></h2>
        <ul>
          {copy.why.map((reason) => {
            const Icon = whyIcons[reason.icon] ?? PiTruckLight
            return (
              <li key={reason.icon}>
                <Icon aria-hidden="true" />
                <h3>{reason.title}</h3>
                <p>{reason.text}</p>
              </li>
            )
          })}
        </ul>
      </section>
    </article>
  )
}

/** One slim line: picture, name, price, add. Used in the bag and on the product page. */
export function ChicPairing({
  product,
  format,
  quantity,
  addLabel,
  onNavigate,
  onAdd,
}: {
  product: Product
  format: Intl.NumberFormat
  quantity: number
  addLabel: string
  onNavigate: LinkHandler
  onAdd: (origin: HTMLElement) => void
}) {
  return (
    <article className="chic-pair">
      <a href={`/products/${product.id}`} onClick={onNavigate}>
        <img src={product.image_url || `${chicAssets}/flower.svg`} alt="" loading="lazy" />
        <span>
          <strong>{product.name}</strong>
          <span>{format.format(product.final_price)}</span>
        </span>
      </a>
      <button
        type="button"
        aria-label={`${addLabel}: ${product.name}`}
        disabled={quantity >= product.stock_count}
        onClick={(event) => onAdd(event.currentTarget)}
      >
        {quantity > 0 ? <PiCheckLight aria-hidden="true" /> : <PiPlusLight aria-hidden="true" />}
      </button>
    </article>
  )
}

export function ChicEmpty({ copy, whatsappUrl }: { copy: ChicCopy; whatsappUrl: string }) {
  return (
    <div className="chic-empty">
      <img src={`${chicAssets}/flower.svg`} alt="" width="99" height="120" />
      <h2>{copy.emptyTitle}</h2>
      <p>{copy.emptyText}</p>
      {whatsappUrl && (
        <a className="chic-btn" href={whatsappUrl} target="_blank" rel="noreferrer">
          {copy.emptyButton}<PiWhatsappLogoLight aria-hidden="true" />
        </a>
      )}
    </div>
  )
}

export function ChicFooter({
  brandName,
  description,
  phone,
  email,
  whatsappUrl,
  whatsappLabel,
  instagram,
  tiktok,
  facebook,
  pinterest,
  linkGroups,
  newsletter,
  copyright,
  onNavigate,
}: {
  brandName: string
  description: string
  phone: string
  email: string
  whatsappUrl: string
  whatsappLabel: string
  instagram: string
  tiktok: string
  facebook: string
  pinterest: string
  linkGroups: { title: string; links: { label: string; href: string }[] }[]
  newsletter: {
    title: string
    description: string
    emailLabel: string
    placeholder: string
    submit: string
    email: string
    busy: boolean
    message: string
    onEmail: (value: string) => void
    onSubmit: (event: FormEvent<HTMLFormElement>) => void
  }
  copyright: string
  onNavigate: LinkHandler
}) {
  return (
    <footer className="chic-footer" id="contact">
      <div className="chic-footer-main">
        <div className="chic-footer-brand">
          <ChicLogo name={brandName} />
          <p>{description}</p>
          {phone && <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}>{phone}</a>}
          {email && <a href={`mailto:${email}`}>{email}</a>}
          <div className="chic-social">
            {whatsappUrl && (
              <a href={whatsappUrl} target="_blank" rel="noreferrer" aria-label={whatsappLabel}><PiWhatsappLogoLight aria-hidden="true" /></a>
            )}
            {instagram && (
              <a href={instagram} target="_blank" rel="noreferrer" aria-label="Instagram"><PiInstagramLogoLight aria-hidden="true" /></a>
            )}
            {tiktok && (
              <a href={tiktok} target="_blank" rel="noreferrer" aria-label="TikTok"><PiTiktokLogoLight aria-hidden="true" /></a>
            )}
            {facebook && (
              <a href={facebook} target="_blank" rel="noreferrer" aria-label="Facebook"><PiFacebookLogoLight aria-hidden="true" /></a>
            )}
            {pinterest && (
              <a href={pinterest} target="_blank" rel="noreferrer" aria-label="Pinterest"><PiPinterestLogoLight aria-hidden="true" /></a>
            )}
          </div>
        </div>
        {linkGroups.map((group) => (
          <nav className="chic-footer-links" key={group.title} aria-label={group.title}>
            <h2>{group.title}</h2>
            {group.links.map((link) => (
              <a key={link.label} href={link.href} onClick={onNavigate}>{link.label}</a>
            ))}
          </nav>
        ))}
        <section className="chic-newsletter" aria-labelledby="chic-newsletter-title">
          <h2 id="chic-newsletter-title">{newsletter.title}</h2>
          <p>{newsletter.description}</p>
          <form onSubmit={newsletter.onSubmit}>
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              aria-label={newsletter.emailLabel}
              placeholder={newsletter.placeholder}
              value={newsletter.email}
              onChange={(event) => newsletter.onEmail(event.target.value)}
            />
            <button type="submit" disabled={newsletter.busy} aria-label={newsletter.submit}>
              <PiArrowRightLight aria-hidden="true" />
            </button>
          </form>
          {newsletter.message && <p role="status">{newsletter.message}</p>}
        </section>
      </div>
      <div className="chic-footer-bottom">
        <p>&copy; {brandName} {shop.brand.copyrightYear}. {copyright}</p>
        <p>Developed and maintained by P3L Developers, Nairobi</p>
      </div>
    </footer>
  )
}
