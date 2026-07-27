export interface Badge {
  name: string;
  leaning: 'left' | 'right' | 'center' | 'other';
}

/** Same name→leaning pairs the backend registry uses, so the landing page
 *  isn't inventing a claim the digest itself doesn't already make. */
export const BADGES: Badge[] = [
  { name: 'THE HINDU', leaning: 'center' },
  { name: 'NDTV', leaning: 'center' },
  { name: 'TIMES OF INDIA', leaning: 'center' },
  { name: 'SCROLL.IN', leaning: 'left' },
  { name: 'NEWSLAUNDRY', leaning: 'left' },
  { name: 'THE NEWS MINUTE', leaning: 'left' },
  { name: 'OPINDIA', leaning: 'right' },
  { name: 'FIRSTPOST', leaning: 'right' },
  { name: 'REPUBLIC WORLD', leaning: 'right' },
  { name: 'THEPRINT', leaning: 'other' },
  { name: 'MINT', leaning: 'other' },
  { name: 'THE LALLANTOP', leaning: 'center' },
];
