import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preview } from './preview.ts';
import { DEFAULT_RULES } from './screen.ts';

const job = { id: 1, title: 'Growth Engineer', remote: true, locations: [],
  salary: { currency: 'USD', period: 'YEAR', max: 90_000 } };

test('preview uses local pay rules, counts sole exclusions and screens each sample id once', async () => {
  const urls: string[] = [];
  const result = await preview({ ...DEFAULT_RULES, payFloor: 100_000 }, async (url) => {
    urls.push(url);
    return urls.length === 1
      ? { sample: { size: 3 }, jobs: [job], next_cursor: 'p+2' }
      : { sample: { size: 3 }, jobs: [job, { ...job, id: 2, remote: false },
          { ...job, id: 3, salary: null }], next_cursor: null };
  });
  assert.deepEqual(urls, [
    'https://api.thejobsapi.com/v1/demo/jobs?limit=100',
    'https://api.thejobsapi.com/v1/demo/jobs?limit=100&cursor=p%2B2',
  ]);
  assert.equal(result.total, 3);
  assert.equal(result.passed, 1);
  assert.deepEqual(result.counts.get('below-floor'), { total: 2, alone: 1 });
  assert.deepEqual(result.counts.get('not-remote'), { total: 1, alone: 0 });
});

test('preview stops if another page brings no new postings', async () => {
  await assert.rejects(preview(DEFAULT_RULES, async () => ({
    sample: { size: 2 }, jobs: [job], next_cursor: 'same',
  })), /pagination stalled/);
});

test('preview compares weekly ceilings to the annual floor, even without a minimum', async () => {
  const weekly = (id: number, max: number) => ({
    ...job, id, salary: { currency: 'USD', period: 'WEEK', min: 0, max },
  });
  const result = await preview({ ...DEFAULT_RULES, payFloor: 104_000 }, async () => ({
    sample: { size: 2 }, jobs: [weekly(1, 2_000), weekly(2, 1_999)], next_cursor: null,
  }));
  assert.equal(result.passed, 1);
  assert.deepEqual(result.counts.get('below-floor'), { total: 1, alone: 1 });
});
