const normalize = (value = '') => String(value).toLowerCase().replace(/\s+/g, ' ');
const unique = (items) => [...new Set(items.filter(Boolean))];

export const ATS_LIBRARY_VERSION = '2026.11.1';
export const ATS_LIBRARY_NAME = 'product-engineering';

export const jobCategories = [
  { id: 'product', name: '产品', description: '用户问题识别、产品方案设计、协同交付和效果验证。', commonKeywords: ['需求分析', '用户研究', '竞品分析', '产品规划', '原型', 'PRD', '数据分析', '项目推进', '跨团队', '复盘'] },
  { id: 'engineering', name: '研发', description: '软件系统设计、开发、测试、交付和稳定性建设。', commonKeywords: ['系统设计', '代码质量', '单元测试', '性能优化', '故障排查', '持续集成', 'Git', '项目交付'] },
];

export const jobRoles = [
  { id: 'product-manager', categoryId: 'product', name: '产品经理', aliases: ['产品经理', '产品专员', 'Product Manager'], keywords: ['需求分析', '用户研究', '竞品分析', '产品规划', 'PRD', '原型', 'Axure', '项目推进', '数据分析', '迭代'] },
  { id: 'b2b-product-manager', categoryId: 'product', name: 'B端产品经理', aliases: ['B端产品经理', '企业产品经理', '平台产品经理', 'SaaS产品经理'], keywords: ['业务流程', '权限设计', 'SaaS', '后台系统', '领域建模', '客户需求', '交付', '解决方案', '配置化', '商业化'] },
  { id: 'consumer-product-manager', categoryId: 'product', name: 'C端产品经理', aliases: ['C端产品经理', '用户产品经理', '客户端产品经理'], keywords: ['用户体验', '用户增长', '转化率', '留存率', '活跃度', '用户画像', 'A/B测试', '埋点', '漏斗', '体验优化'] },
  { id: 'growth-product-manager', categoryId: 'product', name: '增长产品经理', aliases: ['增长产品经理', '商业化产品经理', 'Growth Product Manager'], keywords: ['增长策略', '增长实验', '转化率', '留存率', '获客', '激活', 'A/B测试', '数据漏斗', '商业化', 'ROI'] },
  { id: 'ai-product-manager', categoryId: 'product', name: 'AI产品经理', aliases: ['AI产品经理', '人工智能产品经理', '大模型产品经理', '算法产品经理'], keywords: ['大模型', 'LLM', 'Prompt', 'RAG', '智能体', '模型评测', '数据标注', '算法', 'AI应用', '幻觉'] },
  { id: 'data-product-manager', categoryId: 'product', name: '数据产品经理', aliases: ['数据产品经理', 'BI产品经理', '数据中台产品经理'], keywords: ['数据指标', '指标体系', '数据治理', 'BI', 'SQL', '数据中台', '埋点', '数据仓库', '看板', '数据质量'] },
  { id: 'frontend-engineer', categoryId: 'engineering', name: '前端工程师', aliases: ['前端工程师', '前端开发', 'Web前端', 'Frontend Engineer'], keywords: ['JavaScript', 'TypeScript', 'React', 'Vue', 'HTML', 'CSS', '工程化', '组件化', '性能优化', '浏览器'] },
  { id: 'backend-engineer', categoryId: 'engineering', name: '后端工程师', aliases: ['后端工程师', '后端开发', '服务端开发', 'Backend Engineer'], keywords: ['Java', 'Go', 'Python', 'Node.js', '数据库', 'SQL', 'Redis', '消息队列', '微服务', '接口设计'] },
  { id: 'fullstack-engineer', categoryId: 'engineering', name: '全栈工程师', aliases: ['全栈工程师', '全栈开发', 'Full Stack Engineer'], keywords: ['JavaScript', 'TypeScript', 'React', 'Vue', 'Node.js', '数据库', 'API', '部署', '前后端', '系统设计'] },
  { id: 'mobile-engineer', categoryId: 'engineering', name: '移动端工程师', aliases: ['移动端工程师', '客户端开发', 'Android开发', 'iOS开发', 'Flutter开发'], keywords: ['Android', 'iOS', 'Kotlin', 'Swift', 'Flutter', 'React Native', '客户端性能', '应用架构', '发布', '崩溃治理'] },
  { id: 'data-engineer', categoryId: 'engineering', name: '数据工程师', aliases: ['数据工程师', '大数据开发', 'ETL工程师', 'Data Engineer'], keywords: ['SQL', 'Python', 'ETL', 'Spark', 'Flink', 'Kafka', '数据仓库', '数据湖', '数据治理', '调度'] },
  { id: 'algorithm-engineer', categoryId: 'engineering', name: '算法工程师', aliases: ['算法工程师', '机器学习工程师', '深度学习工程师', 'Machine Learning Engineer'], keywords: ['Python', '机器学习', '深度学习', 'PyTorch', 'TensorFlow', '特征工程', '模型训练', '模型评测', '算法优化', '论文'] },
  { id: 'ai-engineer', categoryId: 'engineering', name: 'AI应用工程师', aliases: ['AI应用工程师', '大模型应用工程师', 'LLM工程师', '智能体工程师'], keywords: ['LLM', 'RAG', 'Prompt', '智能体', '向量数据库', '模型评测', 'Python', 'LangChain', '微调', '推理优化'] },
  { id: 'test-engineer', categoryId: 'engineering', name: '测试开发工程师', aliases: ['测试开发工程师', '测试工程师', 'QA工程师', '自动化测试工程师'], keywords: ['测试用例', '自动化测试', '接口测试', '性能测试', '测试平台', '质量保障', '缺陷管理', 'CI/CD', 'Python', '覆盖率'] },
  { id: 'devops-engineer', categoryId: 'engineering', name: 'DevOps/SRE工程师', aliases: ['DevOps工程师', '运维开发工程师', 'SRE', '站点可靠性工程师'], keywords: ['Linux', 'Docker', 'Kubernetes', 'CI/CD', '监控', '告警', '云服务', '基础设施即代码', '稳定性', '故障应急'] },
];

export const atsRuleSets = {
  product: {
    id: 'ats-product-v1',
    dimensions: {
      keywordMatch: { label: '岗位与 JD 关键词', weight: 35 },
      experienceRelevance: { label: '产品经历相关性', weight: 25 },
      skillsMatch: { label: '产品方法与工具', weight: 20 },
      educationCredentials: { label: '教育与资质', weight: 5 },
      atsReadability: { label: 'ATS 可读性', weight: 15 },
    },
    impactPatterns: ['提升', '增长', '降低', '节省', '转化', '留存', '活跃', '收入', '成本', '效率', '上线'],
  },
  engineering: {
    id: 'ats-engineering-v1',
    dimensions: {
      keywordMatch: { label: '技术栈与 JD 关键词', weight: 40 },
      experienceRelevance: { label: '工程经历相关性', weight: 25 },
      skillsMatch: { label: '工程能力', weight: 20 },
      educationCredentials: { label: '教育与资质', weight: 5 },
      atsReadability: { label: 'ATS 可读性', weight: 10 },
    },
    impactPatterns: ['性能', '延迟', '吞吐', '可用性', '稳定性', '故障', '成本', '效率', '上线', '交付', '优化'],
  },
};

function escapeRegex(value) {
  return [...value].map((character) => '\\.^$*+?()[]{}|'.includes(character) ? '\\' + character : character).join('');
}

function phraseMatches(text, phrase) {
  const term = normalize(phrase);
  if (!term) return false;
  if (/^[a-z][a-z0-9.+#/-]{0,3}$/i.test(phrase)) {
    return new RegExp('(^|[^a-z0-9])' + escapeRegex(term) + '([^a-z0-9]|$)', 'i').test(text);
  }
  return text.includes(term);
}

function matchedTerms(text, terms) {
  return unique(terms).filter((term) => phraseMatches(text, term));
}

export function classifyJob(jobRequirements = '', jobTitle = '', library = {}) {
  const categories = library.categories || jobCategories;
  const roles = library.roles || jobRoles;
  const title = normalize(jobTitle);
  const jd = normalize(jobRequirements);
  const ranked = roles.map((role) => ({
    role,
    confidence: role.aliases.reduce((score, alias) => score + (phraseMatches(title, alias) ? 20 : phraseMatches(jd, alias) ? 8 : 0), 0)
      + matchedTerms(jd, role.keywords).length,
  })).sort((left, right) => right.confidence - left.confidence);
  const selected = ranked[0].confidence > 0 ? ranked[0] : { role: roles[0], confidence: 0 };
  return {
    category: categories.find((category) => category.id === selected.role.categoryId),
    role: selected.role,
    confidence: selected.confidence,
  };
}

function scoreStructure(resume) {
  const groups = [['工作经历', '工作经验', '实习经历'], ['项目经历', '项目经验'], ['专业技能', '技能', '核心能力'], ['教育经历', '教育背景']];
  const sectionRatio = groups.filter((group) => group.some((term) => resume.includes(normalize(term)))).length / groups.length;
  return Math.round((sectionRatio * 0.75 + Math.min(resume.length / 1000, 1) * 0.25) * 100);
}

function findHardRequirements(jd, resume) {
  const patterns = [
    { requirement: '本科及以上学历', regex: /本科|学士/ },
    { requirement: '硕士及以上学历', regex: /硕士|研究生/ },
    { requirement: '英语能力', regex: /英语|cet-?4|cet-?6|雅思|托福/i },
  ];
  return patterns.filter((item) => item.regex.test(jd)).map((item) => ({
    requirement: item.requirement,
    status: item.regex.test(resume) ? 'met' : 'unclear',
    evidence: item.regex.test(resume) ? '简历中发现相关信息' : '简历中未发现明确证据',
  }));
}

function dimension(definition, score, rationale, evidence) {
  return { ...definition, score: Math.max(0, Math.min(100, Math.round(score))), rationale, evidence: evidence.slice(0, 3) };
}

export function scoreResumeAgainstJob({ resumeContent = '', jobRequirements = '', jobTitle = '', library = {} }) {
  const resume = normalize(resumeContent);
  const jd = normalize(jobRequirements);
  const { category, role, confidence } = classifyJob(jobRequirements, jobTitle, library);
  const rules = (library.ruleSets || atsRuleSets)[category.id];
  const roleTerms = unique([...category.commonKeywords, ...role.keywords]);
  const jdTerms = roleTerms.filter((term) => phraseMatches(jd, term));
  const targetTerms = jdTerms.length ? jdTerms : role.keywords;
  const roleMatched = matchedTerms(resume, roleTerms);
  const jdMatched = matchedTerms(resume, targetTerms);
  const actionTerms = category.id === 'product'
    ? ['负责', '设计', '分析', '规划', '推进', '协同', '上线', '复盘']
    : ['负责', '设计', '开发', '测试', '部署', '优化', '排查', '上线'];
  const actionMatched = matchedTerms(resume, actionTerms);
  const impactMatched = matchedTerms(resume, rules.impactPatterns);
  const hasQuantifiedImpact = /\d+(?:\.\d+)?\s*(?:%|万|亿|k|w|人|次|天|小时|ms|秒|元|条|个)/i.test(resumeContent);
  const keywordScore = (roleMatched.length / roleTerms.length * 0.45 + jdMatched.length / targetTerms.length * 0.55) * 100;
  const experienceScore = Math.min(100, actionMatched.length / actionTerms.length * 65 + impactMatched.length / rules.impactPatterns.length * 20 + (hasQuantifiedImpact ? 15 : 0));
  const skillsScore = roleMatched.length / roleTerms.length * 100;
  const hardRequirements = findHardRequirements(jd, resume);
  const educationScore = hardRequirements.length
    ? hardRequirements.filter((item) => item.status === 'met').length / hardRequirements.length * 100
    : (/(本科|学士|硕士|研究生|博士)/.test(resume) ? 100 : 70);
  const readabilityScore = scoreStructure(resume);
  const dimensions = {
    keywordMatch: dimension(rules.dimensions.keywordMatch, keywordScore, '匹配标准岗位词和 JD 明确技能', jdMatched),
    experienceRelevance: dimension(rules.dimensions.experienceRelevance, experienceScore, '根据相关动作、成果和量化证据计算', [...actionMatched, ...impactMatched]),
    skillsMatch: dimension(rules.dimensions.skillsMatch, skillsScore, '根据岗位技能库的明确文本证据计算', roleMatched),
    educationCredentials: dimension(rules.dimensions.educationCredentials, educationScore, '按 JD 明确学历资质要求保守判断', hardRequirements.map((item) => item.requirement)),
    atsReadability: dimension(rules.dimensions.atsReadability, readabilityScore, '根据标准章节和文本完整度计算', []),
  };
  const overallScore = Math.round(Object.values(dimensions).reduce((total, item) => total + item.score * item.weight, 0) / 100);
  const missingKeywords = unique([...targetTerms, ...role.keywords]).filter((term) => !phraseMatches(resume, term)).slice(0, 12);
  const matchedKeywords = unique([...jdMatched, ...roleMatched]).slice(0, 12);
  const formattingRisks = [];
  if (readabilityScore < 60) formattingRisks.push('标准章节标题不完整，可能影响 ATS 分段识别');
  if (resume.length < 300) formattingRisks.push('可解析文本较少，匹配证据不足');
  const suggestions = [
    missingKeywords.length ? '在真实经历可支撑时补充：' + missingKeywords.slice(0, 5).join('、') : '',
    hasQuantifiedImpact ? '' : '为成果补充真实的规模、效率、质量或业务指标',
    readabilityScore < 80 ? '使用工作经历、项目经历、专业技能、教育经历等标准标题' : '',
  ].filter(Boolean);
  return {
    version: ATS_LIBRARY_VERSION,
    ruleSetId: rules.id,
    category: { id: category.id, name: category.name },
    role: { id: role.id, name: role.name },
    confidence,
    overallScore,
    dimensions,
    matchedKeywords,
    missingKeywords,
    hardRequirements,
    formattingRisks,
    suggestions,
    summary: '识别为' + category.name + '职类的' + role.name + '，当前岗位匹配分 ' + overallScore + '。',
    disclaimer: '该分数基于本产品内置岗位库和当前文本模拟计算，不代表招聘平台或企业 ATS 的实际筛选结果。',
    hasQuantifiedImpact,
  };
}

export function buildAtsPromptContext(analysis) {
  return 'ATS 岗位库识别（' + analysis.version + '）：' + analysis.category.name + ' / ' + analysis.role.name + '\n'
    + '优化前匹配分：' + analysis.overallScore + '\n'
    + '已命中：' + (analysis.matchedKeywords.join('、') || '暂无') + '\n'
    + '待补足：' + (analysis.missingKeywords.join('、') || '暂无') + '\n'
    + '只能在原始经历有事实支撑时补充关键词，不得虚构技能或成果。';
}
