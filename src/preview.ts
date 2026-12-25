import { parseSalary } from './normalize.ts';
import { screenPosting, type Rules } from './screen.ts';
import { getJson } from './sources/http.ts';

type SampleJob = {
  id: number; title: string; description_text?: string | null;
  remote: boolean; locations: { label: string }[];
  salary: { currency: string; period: string; max: number | null } | null;
};
type Page = { sample: { size: number }; jobs: SampleJob[]; next_cursor: string | null };

/** Keep the sample out of the store so it can never enter the judge or apply queues. */
export async function preview(rules: Rules, load = getJson) {
  const url = new URL('https://api.thejobsapi.com/v1/demo/jobs?limit=100');
  const seen = new Set<number>();
  const counts = new Map<string, { total: number; alone: number }>();
  let passed = 0;
  for (;;) {
    const page = await load(url.href) as Page;
    if (!Array.isArray(page.jobs) || !Number.isInteger(page.sample?.size)) throw new Error('Invalid jobs sample');
    const before = seen.size;
    for (const job of page.jobs) {
      if (seen.has(job.id)) continue;
      seen.add(job.id);
      const description = job.description_text ?? '';
      const pay = job.salary;
      let salaryMax = null;
      if (pay?.currency === 'USD' && pay.max != null && pay.max > 0) {
        if (pay.period === 'YEAR') salaryMax = pay.max;
        if (pay.period === 'WEEK') salaryMax = pay.max * 52;
      }
      const location = [job.remote && 'Remote', 'United States', ...job.locations.map(l => l.label)].filter(Boolean).join(', ');
      const result = screenPosting({
        id: String(job.id), title: job.title, description, location,
        salaryMax: salaryMax ?? parseSalary(description)?.max ?? null,
      }, rules);
      if (result.verdict === 'pass') passed++;
      for (const reason of result.reasons) {
        const count = counts.get(reason) ?? { total: 0, alone: 0 };
        count.total++;
        if (result.reasons.length === 1) count.alone++;
        counts.set(reason, count);
      }
    }
    if (!page.next_cursor || seen.size >= page.sample.size) break;
    if (seen.size === before) throw new Error('Jobs sample pagination stalled');
    url.searchParams.set('cursor', page.next_cursor);
  }
  return { total: seen.size, passed, counts };
}
