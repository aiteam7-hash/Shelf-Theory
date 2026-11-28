// One place for every photograph on the site. shortcut: Wikimedia Commons stand-ins, replace with the stores' own photographs (same keys) when they exist.
import { thumbHashToDataURL } from 'thumbhash'
import { THUMBHASHES } from './thumbhashes'
export const PHOTOS = {
  "namkeen-bowls": { alt: "Bowls of namkeen and roasted chana at a market counter", by: "Prashant Sahu", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", page: "https://commons.wikimedia.org/wiki/File:Indian_Snacks_(Namkeen).jpg" },
  "namkeen-scoop": { alt: "A steel scoop in a heap of loose namkeen", by: "Prashant Sahu", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", page: "https://commons.wikimedia.org/wiki/File:Indian_Snack_in_a_bowl_(Namkeen).jpg" },
  "snack-counter": { alt: "Glass snack display cases filled with chips and fried snacks", by: "McKay Savage from London, UK", licence: "CC BY 2.0", licenceUrl: "https://creativecommons.org/licenses/by/2.0", page: "https://commons.wikimedia.org/wiki/File:India_-_Sights_%26_Culture_-_typical_snack_shop_(6321458543).jpg" },
  "grocery-sacks": { alt: "Open sacks of dried chillies and grains in front of a provision store", by: "Rajesh dangi at en.wikipedia )Rajesh Dangi", licence: "CC BY-SA 3.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0", page: "https://commons.wikimedia.org/wiki/File:IndianGrocery_store.JPG" },
  "grocery-aisle": { alt: "A grocery aisle stacked with packaged snacks and pickles", by: "Malaiya", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", page: "https://commons.wikimedia.org/wiki/File:Indian_Grocery_NJ.jpg" },
  "sweets-display": { alt: "A lit counter display of sweets in steel trays", by: "Melanie M", licence: "CC BY 2.0", licenceUrl: "https://creativecommons.org/licenses/by/2.0", page: "https://commons.wikimedia.org/wiki/File:Burfi_and_Peda,_Indian_Sweets_Mithai_Chennai_India.jpg" },
  "provisions-front": { alt: "The front of a provision store stacked with packaged goods", by: "This Photo was taken by Timothy A. Gonsalves . Feel free to use my photos, but please mention me as the author. I would much appreciate if you send me an email tagooty@yahoo.com or write on my talk page , for my information. Please contact me before commercial use. Please do not upload an edited image here without consulting me. I would like to make corrections only at my own source to ensure that the changes improve the image and are preserved. Otherwise you may upload an edited image with a new name. Please use one of the templates derivative or extract .", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", page: "https://commons.wikimedia.org/wiki/File:Provisions_Shop_Simsa_Manali_Himachal_May24_A7CR_00124.jpg" },
  "biscuit-aisle": { alt: "Shelves of biscuit packets in a grocery store", by: "Manivanswiki", licence: "CC BY-SA 3.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/3.0", page: "https://commons.wikimedia.org/wiki/File:GREENS_HYPER_MARKET_1.jpg" },
  "market-vendor": { alt: "A vendor at his vegetable stall under a single bulb", by: "John Hoey from Framingham, MA, United States", licence: "CC BY 2.0", licenceUrl: "https://creativecommons.org/licenses/by/2.0", page: "https://commons.wikimedia.org/wiki/File:Veggies_(at_the_KR_Market)_(15513327025).jpg" },
  "banana-chips": { alt: "A heap of golden banana chips", by: "Ramesh NG", licence: "CC BY-SA 2.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0", page: "https://commons.wikimedia.org/wiki/File:Kerala_banana_chips_Upperi_varuthath.jpg" },
  "chips-frying": { alt: "Banana chips frying in a wide pan of oil", by: "Ramesh NG", licence: "CC BY-SA 2.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0", page: "https://commons.wikimedia.org/wiki/File:Banana_Chips_preparation.jpg" },
  "chips-bowl": { alt: "A bowl of spiced banana chips", by: "Kpsudeep", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", page: "https://commons.wikimedia.org/wiki/File:Homemade_4_Cut_Banana_Chips.jpg" },
  "cookie-tray": { alt: "Rows of round cookies cooling on a bamboo tray", by: "Kofdbelum Wimgari", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", page: "https://commons.wikimedia.org/wiki/File:MC_%E6%BE%B3%E9%96%80_Macau_%E6%B0%B9%E4%BB%94_Taipa_%E5%AE%98%E4%B9%9F%E8%A1%97_Rua_do_Cunha_%E9%89%85%E8%A8%98%E9%A4%85%E5%AE%B6_Koi_Kei_Bakery_food_shop_product_%E6%9D%8F%E4%BB%81%E9%A4%85_Almond_Biscuits_January_2019_SSG_01.jpg" },
  "bakery-tray": { alt: "A tray of fresh bakery snacks", by: "Chindeep87", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", page: "https://commons.wikimedia.org/wiki/File:Congress_Kadlekai.jpg" },
  "sweet-shop": { alt: "A sweet shop counter with a pan of syrup", by: "Yosarian", licence: "CC BY-SA 3.0", licenceUrl: "http://creativecommons.org/licenses/by-sa/3.0/", page: "https://commons.wikimedia.org/wiki/File:Indian_sweet_shop.jpg" },
  "market-stall": { alt: "A market stall with clay pots and greens", by: "John Hoey from Framingham, MA, United States", licence: "CC BY 2.0", licenceUrl: "https://creativecommons.org/licenses/by/2.0", page: "https://commons.wikimedia.org/wiki/File:Matke_(at_the_KR_Market)_(15448511740).jpg" },
} as const
export type PhotoKey = keyof typeof PHOTOS

/** 2048 px WebP; `small` is the 1024 px copy for cards and thumbnails. */
export const photoSrc = (k: PhotoKey, small = false) => `/photos/${k}${small ? '-1024' : ''}.webp`
export const photoSet = (k: PhotoKey) => `/photos/${k}-1024.webp 1024w, /photos/${k}.webp 2048w`

export const STORE_PHOTO: Record<string, PhotoKey> = { st1: 'biscuit-aisle', st2: 'grocery-sacks', st3: 'grocery-aisle', st4: 'snack-counter', st5: 'provisions-front', st6: 'sweets-display' }
export const SHELF_PHOTO: Record<string, PhotoKey> = { sh1: 'biscuit-aisle', sh2: 'sweets-display', sh3: 'namkeen-scoop', sh4: 'grocery-sacks', sh5: 'grocery-aisle', sh6: 'snack-counter', sh7: 'provisions-front', sh8: 'namkeen-bowls', sh9: 'market-stall', sh10: 'biscuit-aisle', sh11: 'sweets-display' }
export const PRODUCT_PHOTO: Record<string, PhotoKey> = { p1: 'cookie-tray', p2: 'bakery-tray', p3: 'cookie-tray', p4: 'banana-chips', p5: 'chips-bowl', p6: 'chips-frying' }

// Stores, shelves and products added by users have no photograph yet; fall back by kind.
export const storePhoto = (id: string): PhotoKey => STORE_PHOTO[id] ?? 'provisions-front'
export const shelfPhoto = (id: string, storeId?: string): PhotoKey => SHELF_PHOTO[id] ?? (storeId ? storePhoto(storeId) : 'grocery-aisle')
export const productPhoto = (id: string, kind?: 'cookie' | 'chips'): PhotoKey => PRODUCT_PHOTO[id] ?? (kind === 'chips' ? 'banana-chips' : 'cookie-tray')

const placeholders = new Map<string, string>()
/** A blurred ThumbHash data URL of the photograph to show while it loads, or '' when none was baked. */
export function photoPlaceholder(k: string): string {
  const hash = THUMBHASHES[k]
  if (!hash || typeof atob !== 'function') return ''
  let url = placeholders.get(k)
  if (!url) placeholders.set(k, (url = thumbHashToDataURL(Uint8Array.from(atob(hash), (c) => c.charCodeAt(0)))))
  return url
}
