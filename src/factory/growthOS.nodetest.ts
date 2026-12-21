import assert from 'node:assert/strict';
import testCase from 'node:test';
import { parseMetricoolCsv, summarizeGrowthAccount } from './growthOS';
import type { PerformanceLog } from './types';

const sample: PerformanceLog = {
  id: 'a', ideaId: null, title: 'Reel A', pitchFormat: '7v7', pillar: 'off_ball',
  hookPattern: 'كشف غير متوقع', cognitiveFormat: 'محتوى تحليلي', durationSec: 30,
  views: 1000, reach: 800, avgWatchTimeSec: 15, skipRatePct: null, retentionCurveNote: '',
  shares: 40, saves: 80, comments: 10, likes: 100, newFollows: 20,
  publishedAt: '2026-12-01', createdAt: 1,
};

testCase('Growth OS summarizes account totals using reach as the rate denominator', () => {
  const result = summarizeGrowthAccount([sample]);
  assert.equal(result.totalReels, 1);
  assert.equal(result.totalViews, 1000);
  assert.equal(result.shareRate, 5);
  assert.equal(result.saveRate, 10);
  assert.equal(result.followRate, 2.5);
});

testCase('Metricool CSV parser maps common English columns and keeps neutral taxonomy defaults', () => {
  const rows = parseMetricoolCsv(
    'Post title,Views,Reach,Shares,Saves,Comments,Likes,New followers,Average watch time,Duration,Date\n' +
    '"The hidden run",12000,10000,300,450,42,900,85,00:00:18,00:00:32,2026-12-01'
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.title, 'The hidden run');
  assert.equal(rows[0]!.views, 12000);
  assert.equal(rows[0]!.shares, 300);
  assert.equal(rows[0]!.saves, 450);
  assert.equal(rows[0]!.newFollows, 85);
  assert.equal(rows[0]!.avgWatchTimeSec, 18);
  assert.equal(rows[0]!.durationSec, 32);
  assert.equal(rows[0]!.pillar, 'off_ball');
  assert.match(rows[0]!.retentionCurveNote, /القيم الافتراضية/);
});

testCase('Metricool CSV parser accepts semicolon-delimited Arabic headers and quoted cells', () => {
  const rows = parseMetricoolCsv(
    'العنوان;المشاهدات;الوصول;المشاركات;عمليات الحفظ;التعليقات;الإعجابات;تاريخ النشر\n' +
    '"خطة 2-3-1";"20.000";"18.000";"400";"650";"30";"1.200";"2026-12-02"'
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.title, 'خطة 2-3-1');
  assert.equal(rows[0]!.views, 20000);
  assert.equal(rows[0]!.reach, 18000);
  assert.equal(rows[0]!.shares, 400);
});
