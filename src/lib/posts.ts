import { getCollection, type CollectionEntry } from 'astro:content';

export type Category = {
  key: string;
  label: string;
  match: string[];
};

export type PostSummary = {
  entry: CollectionEntry<'posts'>;
  title: string;
  description: string;
  date: Date;
  dateValue: number;
  year: number;
  dateLabel: string;
  tags: string[];
  category: Category;
  readingTime: number;
  href: string;
};

export const categoryRules: Category[] = [
  {
    key: 'course',
    label: 'Course notes',
    match: [
      'course',
      'cfd',
      'fluid-mechanics',
      'fluid mechanics',
      'two-phase-flow',
      'two-phase flow',
      'heat-transfer',
      'heat transfer',
      'numerical-methods',
      'numerical methods',
      'math',
    ],
  },
  {
    key: 'research',
    label: 'Research',
    match: [
      'fib',
      'tem',
      'microscopy',
      'cpfem',
      'damask',
      'dream3d',
      'phase-field',
      'simulation',
      'cycle-tempo',
      'thermal',
      'engineering',
      'propulsion',
      'study',
      'note',
    ],
  },
  {
    key: 'tooling',
    label: 'Tools',
    match: [
      'tooling',
      'command',
      'commands',
      'git',
      'conda',
      'python',
      'automation',
      'github actions',
      'powershell',
      'vs code',
      'windows',
      'system',
      'debugging',
      'data workflow',
      'mail',
      'video',
      'subtitles',
      'workflow',
      'photography',
    ],
  },
  {
    key: 'web',
    label: 'Web',
    match: [
      'web',
      'astro',
      'illustrator',
      'personal site',
      'bookmarks',
      'resources',
    ],
  },
  {
    key: 'life',
    label: 'Life',
    match: ['life', 'reflection', 'diary'],
  },
];

export const fallbackCategory: Category = {
  key: 'notes',
  label: 'Notes',
  match: [],
};

export function getCategory(tags: string[] = []): Category {
  const normalized = tags.map((tag) => String(tag).toLowerCase().trim());
  return (
    categoryRules.find((category) =>
      category.match.some((keyword) => normalized.includes(keyword)),
    ) || fallbackCategory
  );
}

export function estimateReadingTime(body: string = ''): number {
  const stripped = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/[#>*_`[\]()\-|]/g, ' ');
  const cjkChars = (stripped.match(/[\u4e00-\u9fff]/g) || []).length;
  const latinWords = stripped
    .replace(/[\u4e00-\u9fff]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const minutes = Math.ceil(cjkChars / 350 + latinWords / 220);
  return Math.max(1, minutes);
}

export async function getPosts(): Promise<PostSummary[]> {
  const entries = (await getCollection('posts')).filter(
    (entry) => !entry.data.draft,
  );

  return entries
    .map((entry) => {
      const date = entry.data.pubDate;
      const dateValue = date.valueOf();
      const tags = entry.data.tags;

      return {
        entry,
        title: entry.data.title,
        description:
          entry.data.description ||
          'A research, technical, or learning note in progress.',
        date,
        dateValue,
        year: date.getFullYear(),
        dateLabel: date.toLocaleDateString('en', {
          year: 'numeric',
          month: 'short',
          day: '2-digit',
        }),
        tags,
        category: getCategory(tags),
        readingTime: estimateReadingTime(entry.body),
        href: `/posts/${entry.id}`,
      };
    })
    .sort((a, b) => b.dateValue - a.dateValue);
}
