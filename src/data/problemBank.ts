export interface CuratedProblem {
  slug: string;
  title: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  topic: string;
}

export const PROBLEM_TOPICS = [
  'Arrays',
  'Hash Map',
  'Two Pointers',
  'Sliding Window',
  'Stack',
  'Binary Search',
  'Linked List',
  'Trees',
  'Graphs',
  'Dynamic Programming',
  'Greedy',
  'Backtracking',
] as const;

export const CURATED_PROBLEMS: CuratedProblem[] = [
  // Arrays & Hash Map
  { slug: 'two-sum', title: 'Two Sum', difficulty: 'Easy', topic: 'Hash Map' },
  { slug: 'contains-duplicate', title: 'Contains Duplicate', difficulty: 'Easy', topic: 'Hash Map' },
  { slug: 'valid-anagram', title: 'Valid Anagram', difficulty: 'Easy', topic: 'Hash Map' },
  { slug: 'group-anagrams', title: 'Group Anagrams', difficulty: 'Medium', topic: 'Hash Map' },
  { slug: 'top-k-frequent-elements', title: 'Top K Frequent Elements', difficulty: 'Medium', topic: 'Hash Map' },
  { slug: 'product-of-array-except-self', title: 'Product of Array Except Self', difficulty: 'Medium', topic: 'Arrays' },
  { slug: 'longest-consecutive-sequence', title: 'Longest Consecutive Sequence', difficulty: 'Medium', topic: 'Arrays' },
  { slug: 'maximum-subarray', title: 'Maximum Subarray', difficulty: 'Medium', topic: 'Arrays' },
  { slug: 'merge-intervals', title: 'Merge Intervals', difficulty: 'Medium', topic: 'Arrays' },
  { slug: 'first-missing-positive', title: 'First Missing Positive', difficulty: 'Hard', topic: 'Arrays' },

  // Two Pointers
  { slug: 'valid-palindrome', title: 'Valid Palindrome', difficulty: 'Easy', topic: 'Two Pointers' },
  { slug: 'two-sum-ii-input-array-is-sorted', title: 'Two Sum II', difficulty: 'Medium', topic: 'Two Pointers' },
  { slug: '3sum', title: '3Sum', difficulty: 'Medium', topic: 'Two Pointers' },
  { slug: 'container-with-most-water', title: 'Container With Most Water', difficulty: 'Medium', topic: 'Two Pointers' },
  { slug: 'trapping-rain-water', title: 'Trapping Rain Water', difficulty: 'Hard', topic: 'Two Pointers' },

  // Sliding Window
  { slug: 'best-time-to-buy-and-sell-stock', title: 'Best Time to Buy and Sell Stock', difficulty: 'Easy', topic: 'Sliding Window' },
  { slug: 'longest-substring-without-repeating-characters', title: 'Longest Substring Without Repeating Characters', difficulty: 'Medium', topic: 'Sliding Window' },
  { slug: 'longest-repeating-character-replacement', title: 'Longest Repeating Character Replacement', difficulty: 'Medium', topic: 'Sliding Window' },
  { slug: 'minimum-window-substring', title: 'Minimum Window Substring', difficulty: 'Hard', topic: 'Sliding Window' },

  // Stack
  { slug: 'valid-parentheses', title: 'Valid Parentheses', difficulty: 'Easy', topic: 'Stack' },
  { slug: 'min-stack', title: 'Min Stack', difficulty: 'Medium', topic: 'Stack' },
  { slug: 'daily-temperatures', title: 'Daily Temperatures', difficulty: 'Medium', topic: 'Stack' },
  { slug: 'largest-rectangle-in-histogram', title: 'Largest Rectangle in Histogram', difficulty: 'Hard', topic: 'Stack' },

  // Binary Search
  { slug: 'binary-search', title: 'Binary Search', difficulty: 'Easy', topic: 'Binary Search' },
  { slug: 'search-a-2d-matrix', title: 'Search a 2D Matrix', difficulty: 'Medium', topic: 'Binary Search' },
  { slug: 'koko-eating-bananas', title: 'Koko Eating Bananas', difficulty: 'Medium', topic: 'Binary Search' },
  { slug: 'search-in-rotated-sorted-array', title: 'Search in Rotated Sorted Array', difficulty: 'Medium', topic: 'Binary Search' },
  { slug: 'median-of-two-sorted-arrays', title: 'Median of Two Sorted Arrays', difficulty: 'Hard', topic: 'Binary Search' },

  // Linked List
  { slug: 'reverse-linked-list', title: 'Reverse Linked List', difficulty: 'Easy', topic: 'Linked List' },
  { slug: 'merge-two-sorted-lists', title: 'Merge Two Sorted Lists', difficulty: 'Easy', topic: 'Linked List' },
  { slug: 'linked-list-cycle', title: 'Linked List Cycle', difficulty: 'Easy', topic: 'Linked List' },
  { slug: 'lru-cache', title: 'LRU Cache', difficulty: 'Medium', topic: 'Linked List' },
  { slug: 'merge-k-sorted-lists', title: 'Merge k Sorted Lists', difficulty: 'Hard', topic: 'Linked List' },

  // Trees
  { slug: 'invert-binary-tree', title: 'Invert Binary Tree', difficulty: 'Easy', topic: 'Trees' },
  { slug: 'maximum-depth-of-binary-tree', title: 'Maximum Depth of Binary Tree', difficulty: 'Easy', topic: 'Trees' },
  { slug: 'binary-tree-level-order-traversal', title: 'Binary Tree Level Order Traversal', difficulty: 'Medium', topic: 'Trees' },
  { slug: 'validate-binary-search-tree', title: 'Validate Binary Search Tree', difficulty: 'Medium', topic: 'Trees' },
  { slug: 'lowest-common-ancestor-of-a-binary-search-tree', title: 'Lowest Common Ancestor of a BST', difficulty: 'Medium', topic: 'Trees' },
  { slug: 'binary-tree-maximum-path-sum', title: 'Binary Tree Maximum Path Sum', difficulty: 'Hard', topic: 'Trees' },

  // Graphs
  { slug: 'number-of-islands', title: 'Number of Islands', difficulty: 'Medium', topic: 'Graphs' },
  { slug: 'clone-graph', title: 'Clone Graph', difficulty: 'Medium', topic: 'Graphs' },
  { slug: 'rotting-oranges', title: 'Rotting Oranges', difficulty: 'Medium', topic: 'Graphs' },
  { slug: 'course-schedule', title: 'Course Schedule', difficulty: 'Medium', topic: 'Graphs' },
  { slug: 'word-ladder', title: 'Word Ladder', difficulty: 'Hard', topic: 'Graphs' },

  // Dynamic Programming
  { slug: 'climbing-stairs', title: 'Climbing Stairs', difficulty: 'Easy', topic: 'Dynamic Programming' },
  { slug: 'house-robber', title: 'House Robber', difficulty: 'Medium', topic: 'Dynamic Programming' },
  { slug: 'coin-change', title: 'Coin Change', difficulty: 'Medium', topic: 'Dynamic Programming' },
  { slug: 'longest-increasing-subsequence', title: 'Longest Increasing Subsequence', difficulty: 'Medium', topic: 'Dynamic Programming' },
  { slug: 'word-break', title: 'Word Break', difficulty: 'Medium', topic: 'Dynamic Programming' },
  { slug: 'edit-distance', title: 'Edit Distance', difficulty: 'Medium', topic: 'Dynamic Programming' },

  // Greedy
  { slug: 'jump-game', title: 'Jump Game', difficulty: 'Medium', topic: 'Greedy' },
  { slug: 'gas-station', title: 'Gas Station', difficulty: 'Medium', topic: 'Greedy' },
  { slug: 'hand-of-straights', title: 'Hand of Straights', difficulty: 'Medium', topic: 'Greedy' },

  // Backtracking
  { slug: 'subsets', title: 'Subsets', difficulty: 'Medium', topic: 'Backtracking' },
  { slug: 'combination-sum', title: 'Combination Sum', difficulty: 'Medium', topic: 'Backtracking' },
  { slug: 'permutations', title: 'Permutations', difficulty: 'Medium', topic: 'Backtracking' },
  { slug: 'n-queens', title: 'N-Queens', difficulty: 'Hard', topic: 'Backtracking' },
];
