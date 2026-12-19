/**
 * What a project's page builds from its frontmatter, at build time: its
 * pictures, measured from their files, and its sections, each turned from
 * the Markdown written in /admin into the blocks its style lays out.
 *
 * A section's style decides what becomes of its lists; everything else in it
 * stays ordinary Markdown. In "cards", "steps" and "stats" each list item is
 * split at its bold lead: "**Learn:** a syllabus…" is a card titled Learn,
 * "**676** verified GRE questions" a tile showing 676. "columns" sets each
 * ### subsection beside the next. "prose" changes nothing.
 */
import sharp from 'sharp';
import { marked, type Token, type Tokens, type TokensList } from 'marked';
import { fillFacts } from './facts.mjs';

export interface Picture {
  src: string;
  srcDark?: string;
  caption: string;
  alt?: string;
}
export interface Measured extends Picture {
  width: number;
  height: number;
  /** Width over height: a picture's place in a row follows from it. */
  r: number;
  /** Half again as wide as it is tall, a cover or a diagram: a row of its own. */
  wide: boolean;
}

/**
 * Each picture's size, read from its file, so the page sets width and height
 * and does not jump as pictures load. A missing file fails the build with a
 * sentence that says what to do, not a stack trace.
 */
export function measure(owner: string, pictures: Picture[] = []): Promise<Measured[]> {
  const size = (src: string) =>
    sharp(`public${src}`)
      .metadata()
      .catch(() => {
        throw new Error(`Project "${owner}": picture ${src} is not in public/. Upload it again in /admin.`);
      });
  return Promise.all(
    pictures.map(async (p) => {
      const { width = 1, height = 1 } = await size(p.src);
      if (p.srcDark) await size(p.srcDark);
      return { ...p, width, height, r: width / height, wide: width >= 1.5 * height };
    }),
  );
}

/**
 * A chart drawn by the page (src/components/projects/BarChart.astro). In a
 * "dumbbell", value, lo and hi are the first score and its interval, value2,
 * lo2 and hi2 the second's. In a "forest", value, lo and hi are a difference
 * and its interval, lo2 and hi2 a second, fainter interval, and note is
 * printed under the difference.
 */
export interface ChartRow {
  label: string;
  value: number;
  lo: number;
  hi: number;
  value2?: number;
  lo2?: number;
  hi2?: number;
  note?: string;
}
export interface BarChartSpec {
  kind: 'dumbbell' | 'forest';
  /** What the chart shows, for people who cannot see it. */
  title: string;
  caption: string;
  axis: string;
  min: number;
  max: number;
  ticks: number[];
  /** Names of the two series: the first score and the second (dumbbell), or the difference's interval and the second one (forest). */
  series: string[];
  reference?: { at: number; label: string };
  rows: ChartRow[];
}
/**
 * One dot per thing measured, on the same scale both ways
 * (src/components/projects/ScatterChart.astro). `points` is "x,y x,y …".
 */
export interface ScatterChartSpec {
  kind: 'scatter';
  title: string;
  caption: string;
  /** The vertical axis's name; `xaxis` is the horizontal one's. */
  axis: string;
  xaxis: string;
  min: number;
  max: number;
  ticks: number[];
  /** What one dot is, for the key. */
  dots: string;
  points: string;
  /** When set, a dashed line where the two values are equal, with this name. */
  diagonal?: string;
  /** One dot picked out and named. */
  mark?: { x: number; y: number; label: string };
  /** A line printed in the plot's corner, e.g. a rank correlation. */
  note?: string;
}
/**
 * Which tests each row passes, level by level
 * (src/components/projects/LadderChart.astro). `cells` holds one mark per
 * level: ✓, ✗ or n/a, separated by spaces.
 */
export interface LadderChartSpec {
  kind: 'ladder';
  title: string;
  caption: string;
  levels: string[];
  rows: { label: string; cells: string }[];
}
export type ChartSpec = BarChartSpec | ScatterChartSpec | LadderChartSpec;

export type Style = 'prose' | 'cards' | 'columns' | 'stats' | 'steps';
export interface Item {
  title: string;
  body: string;
}
export type Block = { kind: 'html'; html: string } | { kind: 'items'; items: Item[] };
export interface SectionView {
  id: string;
  heading: string;
  style: Style;
  blocks: Block[];
  /** For "columns": each ### subsection's HTML, heading included. */
  columns: string[];
  pictures: Measured[];
  chart?: ChartSpec;
}

/** A table gets the box rehypeProseDefaults (astro.config.mjs) gives it elsewhere: wide ones scroll in it on a phone. */
const html = (tokens: Token[], links: TokensList['links']) =>
  (marked.parser(Object.assign([...tokens], { links }) as TokensList) as string)
    .replace(/<table>[\s\S]*?<\/table>/g, '<div class="scroll-x">$&</div>');

/** "**Learn:** a syllabus…" → { title: "Learn", body: "a syllabus…" } */
function itemsOf(list: Tokens.List): Item[] {
  return list.items.map((it) => {
    const m = /^\*\*(.+?)\*\*:?\s*([\s\S]*)$/.exec(it.text.trim());
    const [title, rest] = m ? [m[1].replace(/:$/, ''), m[2]] : ['', it.text];
    return { title, body: marked.parseInline(rest.trim(), { async: false }) as string };
  });
}

const slugOf = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'section';

export async function sections(
  owner: string,
  list: { heading: string; style: Style; text: string; pictures?: Picture[]; chart?: ChartSpec }[] = [],
): Promise<SectionView[]> {
  const seen = new Set<string>();
  return Promise.all(
    list.map(async (s) => {
      let id = slugOf(s.heading);
      while (seen.has(id)) id += '-2';
      seen.add(id);

      const tokens = marked.lexer(fillFacts(s.text ?? ''));
      const blocks: Block[] = [];
      const columns: string[] = [];
      let run: Token[] = [];
      const flush = () => {
        if (run.some((t) => t.type !== 'space')) blocks.push({ kind: 'html', html: html(run, tokens.links) });
        run = [];
      };

      if (s.style === 'prose') {
        run = tokens;
      } else if (s.style === 'columns') {
        // Text before the first ### stays above the columns.
        let col: Token[] | null = null;
        for (const t of tokens) {
          if (t.type === 'heading' && (t as Tokens.Heading).depth === 3) {
            if (col) columns.push(html(col, tokens.links));
            col = [t];
          } else if (col) col.push(t);
          else run.push(t);
        }
        if (col) columns.push(html(col, tokens.links));
      } else {
        for (const t of tokens) {
          if (t.type === 'list') {
            flush();
            blocks.push({ kind: 'items', items: itemsOf(t as Tokens.List) });
          } else run.push(t);
        }
      }
      flush();

      return { id, heading: s.heading, style: s.style, blocks, columns, pictures: await measure(owner, s.pictures), chart: s.chart };
    }),
  );
}
