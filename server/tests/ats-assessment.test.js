import test from 'node:test';
import assert from 'node:assert/strict';
import { atsRuleSets, classifyJob, scoreResumeAgainstJob } from '../src/ats-library.js';
import { atsAssessmentSchema } from '../src/routes.js';

const completeBackendResume = `个人总结 后端工程师，具备高并发服务开发经验。
工作经历 负责 Java 微服务和接口设计，使用 Redis、消息队列、SQL 数据库，排查线上故障并优化性能，延迟降低 35%。
项目经历 设计订单系统并完成自动化测试、部署和上线。
专业技能 Java、SQL、Redis、Git、系统设计、单元测试。
教育经历 计算机本科。`;
const backendJd = '招聘后端工程师，要求 Java、SQL、Redis、消息队列、微服务、接口设计和性能优化经验，本科优先。';

test('classifies product and engineering roles from title and JD', () => {
  assert.equal(classifyJob('负责 RAG、智能体产品和模型评测', 'AI产品经理').role.id, 'ai-product-manager');
  assert.equal(classifyJob(backendJd).role.id, 'backend-engineer');
  assert.equal(classifyJob('负责 React、TypeScript、CSS 和前端工程化', '前端开发').role.id, 'frontend-engineer');
});

test('high evidence resume scores above an unrelated resume deterministically', () => {
  const high = scoreResumeAgainstJob({ resumeContent: completeBackendResume, jobRequirements: backendJd });
  const low = scoreResumeAgainstJob({ resumeContent: '市场活动执行与社群运营。教育经历 本科。', jobRequirements: backendJd });
  assert.ok(high.overallScore > low.overallScore, `expected ${high.overallScore} > ${low.overallScore}`);
  assert.deepEqual(high, scoreResumeAgainstJob({ resumeContent: completeBackendResume, jobRequirements: backendJd }));
  assert.equal(high.hasQuantifiedImpact, true);
  assert.ok(high.matchedKeywords.includes('Java'));
  assert.ok(low.missingKeywords.includes('Java'));
});

test('product and engineering rule weights each total 100', () => {
  for (const rules of Object.values(atsRuleSets)) {
    assert.equal(Object.values(rules.dimensions).reduce((total, dimension) => total + dimension.weight, 0), 100);
  }
});

test('ATS schema accepts text and OCR-only resumes with consent', () => {
  const textInput = atsAssessmentSchema.parse({ resumeContent: 'A'.repeat(20), jobRequirements: 'B'.repeat(20), aiConsent: true });
  assert.deepEqual(textInput.resumePageImages, []);
  const ocrInput = atsAssessmentSchema.parse({ resumeContent: '', jobRequirements: 'B'.repeat(20), resumePageImages: ['data:image/png;base64,AA=='], aiConsent: true });
  assert.equal(ocrInput.resumePageImages.length, 1);
});

test('ATS schema rejects missing resume content, consent, and excessive images', () => {
  const base = { resumeContent: '', jobRequirements: 'B'.repeat(20) };
  assert.throws(() => atsAssessmentSchema.parse({ ...base, aiConsent: true }));
  assert.throws(() => atsAssessmentSchema.parse({ ...base, resumePageImages: ['data:image/png;base64,AA=='] }));
  assert.throws(() => atsAssessmentSchema.parse({ ...base, resumePageImages: Array.from({ length: 6 }, () => 'data:image/png;base64,AA=='), aiConsent: true }));
});
