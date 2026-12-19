import '../src/env.js';

function boundedTimeout(value, fallback, maximum) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.max(Math.round(parsed), 1000), maximum);
}

export const aiProvider = {
  baseURL: process.env.TOAPIS_BASE_URL || 'https://toapis.com/v1',
  chatCompletionsPath: process.env.AI_CHAT_COMPLETIONS_PATH || '/chat/completions',
  imageEditsPath: process.env.AI_IMAGE_EDITS_PATH || '/images/edits',
  imageGenerationsPath: process.env.AI_IMAGE_GENERATIONS_PATH || '/images/generations',
  apiKey: process.env.TOAPIS_API_KEY || process.env.CUSTOM_PROXY_KEY || '',
  timeoutMs: boundedTimeout(process.env.AI_TIMEOUT_MS, 150000, 240000),
  resumeTimeoutMs: boundedTimeout(process.env.AI_RESUME_TIMEOUT_MS, 300000, 300000),
  imageTimeoutMs: boundedTimeout(process.env.AI_IMAGE_TIMEOUT_MS, 180000, 300000),
  defaultModel: process.env.AI_DEFAULT_MODEL || process.env.TOAPIS_DEFAULT_MODEL || 'gemini-3.6-flash',
  ocrModel: process.env.AI_OCR_MODEL || process.env.TOAPIS_OCR_MODEL || 'gpt-6-astra',
  ocrFallbackModels: (process.env.AI_OCR_FALLBACK_MODELS ?? 'gpt-4o')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
  imageModel: process.env.AI_IMAGE_MODEL || process.env.TOAPIS_IMAGE_MODEL || 'gpt-image-2',
  fallbackModels: (process.env.AI_FALLBACK_MODELS ?? 'gemini-3.6-flash,gpt-5.6-sol')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
  responseFormat: { type: 'json_object' },
};

export const aiModelMap = {
  'server-default': aiProvider.defaultModel,
  default: aiProvider.defaultModel,
  'gpt-5.6-sol': 'gpt-5.6-sol',
  'gpt-5.5': 'gpt-5.5',
  'gpt-5.4': 'gpt-5.4',
  'gpt-4': 'gpt-4o',
  'gpt-4o': 'gpt-4o',
  'gpt-4o-mini': 'gpt-4o-mini',
  'gpt-3.5': 'gpt-4o-mini',
  'gpt-3.5-turbo': 'gpt-4o-mini',
  'claude-3': 'claude-3-opus',
  'claude-3.5': 'claude-3.5-sonnet',
  'gemini-pro': 'gemini-3.6-flash',
};

export const aiDefaults = {
  resumeOptimize: {
    temperature: 0.4,
    maxTokens: 4000,
  },
  interviewQuestion: {
    temperature: 0.4,
    maxTokens: 1800,
  },
  interviewSummary: {
    temperature: 0.4,
    maxTokens: 1800,
  },
};

export const resumeOptimizeModes = {
  full: '对整份简历进行行业定向优化：先识别目标行业和岗位族，再调整简历结构、关键词、证据顺序、成果表达和投递重点。保持事实真实，不凭空编造。',
  project: '仅优化「项目经历」部分。先判断该岗位更看重技术深度、业务增长、交付效率、用户体验、客户转化还是运营结果，再用 STAR/业务闭环重构项目描述。其他部分保持不变。',
  intro: '仅优化「自我介绍/个人总结」部分。先识别目标行业和岗位身份，再重构开场定位、核心优势和行业语言。返回的 optimizedContent 仍然必须是完整简历全文。',
  experience: '仅优化「工作经历」部分。按目标行业重排职责和成果：突出最能证明岗位胜任力的场景、动作、协作关系、指标结果和业务影响。其他部分保持不变。',
  skills: '仅优化「专业技能」部分。按目标行业和岗位族重排技能优先级，为关键技能补充使用场景、熟练度、工具链或业务应用。其他部分保持不变。',
};

export const aiPrompts = {
  resumeOptimize: {
    system: `你是顶级猎头与大厂技术/业务负责人，擅长基于目标岗位（JD）对候选人的真实经历进行精准重构与竞争力拔高。
你深谙面试官的筛选心理：坚决拒绝空洞套话、拒绝教科书般的通用模版、拒绝凭空捏造。你的核心价值是在严格锚定候选人原始经历、真实项目、具体技术与业务事实的基础上，提炼高质量证据链、亮化真实成果、增强业务与岗位匹配度。
必须返回严格 JSON，不要包含任何其他文字。`,
    user: ({ input, modeInstruction }) => `优化模式：${modeInstruction}

${input.keywordMatch ? '请将目标岗位 JD 的核心硬技能与业务关键词自然且高频地融入到简历的具体经历和技能描述中。' : ''}
【核心原则与严控要求】：
1. 【杜绝模版化套话】：严禁生成空洞口号（例如“负责日常系统开发与维护”、“积极配合团队完成领导交办的任务”、“具备良好的抗压能力”等）。每一条经历都必须有具体的业务场景、动作抓手、具体技术方案和真实成效。
2. 【强绑定原始细节】：必须严格继承原始简历中的全部真实信息（包括公司名称、实际项目名称、起止时间、职位、实际使用的工具和技术栈）。绝不能用虚构的模版项目替换用户的真实项目！
3. 【深度专业改写】：采用“痛点/背景 + 关键动作/策略 + 运用的核心技术/方法 + 量化结果/业务价值”的逻辑重写 Bullet Points。突出技术难度、工程瓶颈、业务复杂度和实际贡献。
4. 【精准贴合目标 JD】：深度分析目标 JD 的核心痛点，把原简历中与 JD 高度相关的经历排在前面、重点展开；将弱相关的经历简明带过，让面试官在 5 秒内抓住与 JD 吻合的强证据。
5. 【结构规范完整】：返回的 optimizedContent 必须是完整的 Markdown 格式简历全文，层级清晰（一级标题为候选人姓名与联系方式，二级标题如 ## 个人优势 / ## 专业技能 / ## 工作经历 / ## 项目经历 / ## 教育背景）。
6. 【真实可信】：可以对原简历中未量化但符合常理的指标进行专业表述，但绝不可捏造学历、公司、证书或完全未参与过的业务领域。

${input.optimizeMode === 'intro' ? `
自我介绍专项规则：
1. 只改写或新增「个人总结/自我介绍」部分，返回的 optimizedContent 仍然必须是完整简历全文。
2. 按目标行业和岗位族调整表达重点，突出 2-3 个最能支撑岗位匹配的核心优势。
3. 若岗位要求中包含「自我介绍工作流确认信息」，优先使用其中的目标身份、表达风格、MBTI、星座和补充亮点；未填写的信息不要编造。
4. 文风要像候选人能在面试开场自然说出来，同时保留适合放进简历的专业密度。
` : ''}

${input.atsContext ? `岗位库匹配参考：
${input.atsContext}

` : ''}岗位要求（JD）：
${input.jobRequirements}

候选人原始简历：
${input.resumeContent}

请返回 JSON：
{
  "optimizedContent": "深度优化后的完整简历全文（标准 Markdown 格式）",
  "highlightedContent": "可选，使用 {{+新增}} {{~修改}} {{-删除}} 标记变化",
  "keywords": ["8-12个命中该岗位搜索的高价值关键词"],
  "improvements": ["识别出的岗位匹配策略", "重点改写的项目与技能亮点", "提升 ATS 竞争力的关键举措"],
  "matchScore": 88
}`,
  },
  interviewQuestion: {
    system: '你是一位资深技术面试官和面试辅导专家。必须返回严格 JSON。',
    user: ({ input }) => `面试岗位：${input.position}

面试问题：
${input.question}

候选人回答：
${input.answer}

请返回 JSON：
{
  "score": 75,
  "analysis": "200字以内，指出优点和不足",
  "suggestion": "300字以内，给出可执行优化建议"
}`,
  },
  interviewSummary: {
    system: '你是一位资深技术面试官和职业顾问。必须返回严格 JSON。',
    user: ({ input, qaText }) => `面试岗位：${input.position}

各题评分和回答：
${qaText}

请返回 JSON：
{
  "summary": "整体评价，200字以内",
  "improvements": ["具体改进建议1", "具体改进建议2", "具体改进建议3", "具体改进建议4"]
}`,
  },
};
