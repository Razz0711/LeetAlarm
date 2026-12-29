import type { QueueItem } from '../types.ts';

export interface QueuePreset {
  id: string;
  label: string;
  items: QueueItem[];
}

export const QUEUE_PRESETS: QueuePreset[] = [
  {
    id: 'blind-core',
    label: 'Core 6',
    items: [
      { slug: 'two-sum', title: 'Two Sum', solved: false },
      { slug: 'valid-parentheses', title: 'Valid Parentheses', solved: false },
      { slug: 'best-time-to-buy-and-sell-stock', title: 'Best Time to Buy and Sell Stock', solved: false },
      { slug: 'valid-anagram', title: 'Valid Anagram', solved: false },
      { slug: 'binary-search', title: 'Binary Search', solved: false },
      { slug: 'lru-cache', title: 'LRU Cache', solved: false },
    ],
  },
  {
    id: 'warmups',
    label: 'Easy Warm-ups',
    items: [
      { slug: 'contains-duplicate', title: 'Contains Duplicate', solved: false },
      { slug: 'valid-palindrome', title: 'Valid Palindrome', solved: false },
      { slug: 'merge-two-sorted-lists', title: 'Merge Two Sorted Lists', solved: false },
      { slug: 'invert-binary-tree', title: 'Invert Binary Tree', solved: false },
      { slug: 'climbing-stairs', title: 'Climbing Stairs', solved: false },
    ],
  },
  {
    id: 'medium-grind',
    label: 'Medium Pack',
    items: [
      { slug: 'group-anagrams', title: 'Group Anagrams', solved: false },
      { slug: 'top-k-frequent-elements', title: 'Top K Frequent Elements', solved: false },
      { slug: 'product-of-array-except-self', title: 'Product of Array Except Self', solved: false },
      { slug: 'longest-substring-without-repeating-characters', title: 'Longest Substring Without Repeating Characters', solved: false },
      { slug: 'coin-change', title: 'Coin Change', solved: false },
    ],
  },
];
