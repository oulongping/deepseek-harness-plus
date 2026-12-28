export type ScenarioId = 'session' | 'experts' | 'plugins' | 'automation' | 'review' | 'policy'

export interface DemoStep {
  at: number
  label: string
  caption: string
}

export interface CursorStop {
  t: number
  target?: string
  x: number
  y: number
  click?: boolean
}

export interface DemoScenario {
  id: ScenarioId
  title: string
  summary: string
  duration: number
  previewAt: number
  steps: DemoStep[]
  cursor: CursorStop[]
}

export const scenarios: DemoScenario[] = [
  {
    id: 'session',
    title: '智能会话',
    summary: '在统一工作台里描述目标，按需调用专家、技能或 MCP，自动拆解并执行复杂任务。',
    duration: 16,
    previewAt: 11.5,
    steps: [
      { at: 0, label: '统一工作台', caption: '在一个工作台里切换项目、会话与能力，当前工作区与分支一目了然' },
      { at: 2, label: '自然语言发起任务', caption: '在统一输入框中描述目标，/ 调用指令，@ 引用文件或会话' },
      { at: 4.6, label: '按需调用能力', caption: '点击 + 添加专家、技能或 MCP，为当前任务补齐专业能力' },
      { at: 7, label: '自动拆解执行', caption: 'Harness 读取工作区文件并分步执行，过程与工具调用清晰可见' },
      { at: 10.5, label: '交付可执行结果', caption: '直接产出结构化结论与下一步建议，可继续追问或保存为文档' },
    ],
    cursor: [
      { t: 1.0, target: 'session-composer', x: 760, y: 380, click: true },
      { t: 4.5, target: 'session-add', x: 480, y: 470, click: true },
      { t: 5.7, target: 'session-expert', x: 640, y: 520, click: true },
      { t: 6.7, target: 'session-send', x: 1110, y: 470, click: true },
      { t: 8.4, target: 'session-result', x: 820, y: 520 },
    ],
  },
  {
    id: 'experts',
    title: '专家与技能',
    summary: '把专家角色、技能与 MCP 一键带入当前会话，让周报、分析等任务按预设方式完成。',
    duration: 14,
    previewAt: 8.8,
    steps: [
      { at: 0, label: '打开专家库', caption: '从侧边栏进入专家、技能与 MCP，集中管理本地与市场能力' },
      { at: 2.4, label: '选择专家', caption: '以「周报教练」为例，查看角色设定、绑定技能与已安装状态' },
      { at: 5, label: '带入会话', caption: '点击「和专家对话」，角色提示与技能自动带入新会话' },
      { at: 7.8, label: '生成结构化周报', caption: '把零散记录整理成重点清晰、数据有据的中文周报' },
    ],
    cursor: [
      { t: 0.8, target: 'nav-experts', x: 130, y: 280, click: true },
      { t: 4.4, target: 'expert-chat', x: 500, y: 500, click: true },
      { t: 5.6, target: 'experts-composer', x: 760, y: 380, click: true },
      { t: 6.8, target: 'experts-send', x: 1110, y: 470, click: true },
      { t: 9.4, target: 'experts-report', x: 820, y: 500 },
    ],
  },
  {
    id: 'plugins',
    title: '企业插件',
    summary: '在插件中心浏览企业市场，自动确认兼容性并一键安装启用，统一管理已安装与内置插件。',
    duration: 13,
    previewAt: 8.2,
    steps: [
      { at: 0, label: '插件中心', caption: '我的、企业市场与发现三个入口，统一管理已安装与内置插件' },
      { at: 2.4, label: '浏览企业市场', caption: '管理员上架的企业插件集中展示，来源、版本与状态清晰' },
      { at: 5.8, label: '确认兼容性并安装', caption: '插件自动匹配当前客户端版本与平台，点击即可安装启用' },
      { at: 7.8, label: '安装完成', caption: '安装后自动启用并出现在「我的插件」，无需手动配置' },
    ],
    cursor: [
      { t: 0.9, target: 'nav-plugins', x: 130, y: 196, click: true },
      { t: 1.9, target: 'plugin-tab-market', x: 360, y: 120, click: true },
      { t: 5.6, target: 'plugin-install', x: 900, y: 420, click: true },
      { t: 8.6, target: 'plugin-toast', x: 820, y: 620 },
    ],
  },
  {
    id: 'automation',
    title: '自动化任务',
    summary: '把重复性工作配置为定时任务，按计划自动执行，并可随时查看状态或手动触发。',
    duration: 15,
    previewAt: 8.1,
    steps: [
      { at: 0, label: '自动化任务', caption: '集中查看已开启、已暂停与已结束的定时任务' },
      { at: 2.5, label: '新建任务', caption: '为重复性工作创建自动化任务，按计划自动执行' },
      { at: 5.5, label: '设置计划与工作区', caption: '选择执行时间、工作区与任务说明，一次配置长期生效' },
      { at: 9.9, label: '保存并运行', caption: '保存后立即展示下次运行时间，也可手动触发一次' },
    ],
    cursor: [
      { t: 0.9, target: 'nav-automation', x: 130, y: 228, click: true },
      { t: 2.2, target: 'automation-new', x: 1120, y: 150, click: true },
      { t: 5.2, target: 'automation-name', x: 900, y: 250, click: true },
      { t: 7.2, target: 'automation-schedule', x: 900, y: 330, click: true },
      { t: 8.4, target: 'automation-schedule', x: 900, y: 330 },
      { t: 9.2, target: 'automation-save', x: 1060, y: 620, click: true },
      { t: 11.6, target: 'automation-run', x: 980, y: 300, click: true },
    ],
  },
  {
    id: 'review',
    title: '代码评审',
    summary: '在桌面端集中处理变更请求，结合差异上下文生成结构化评审意见与风险提示。',
    duration: 14,
    previewAt: 9.5,
    steps: [
      { at: 0, label: '代码评审', caption: '待我评审、我创建的与与我有关的变更请求集中在一个入口' },
      { at: 2.8, label: '选择变更请求', caption: '点击列表中的变更请求，查看文件差异与上下文' },
      { at: 6, label: 'AI 辅助分析', caption: '自动梳理改动范围、风险点与需要重点确认的逻辑' },
      { at: 8, label: '生成评审意见', caption: '一键生成结构化评审意见，可直接复制到代码平台' },
    ],
    cursor: [
      { t: 0.9, target: 'nav-review', x: 130, y: 260, click: true },
      { t: 2.2, target: 'review-item', x: 430, y: 230, click: true },
      { t: 6.0, target: 'review-generate', x: 1000, y: 300, click: true },
      { t: 10.2, target: 'review-findings', x: 900, y: 450 },
    ],
  },
  {
    id: 'policy',
    title: '企业策略',
    summary: '管理员统一配置模型、额度与客户端策略，成员端开箱即用，策略变更自动同步并留痕。',
    duration: 13,
    previewAt: 7.5,
    steps: [
      { at: 0, label: '打开设置', caption: '从账号菜单进入设置，管理模型、插件、更新与企业策略' },
      { at: 2.5, label: '企业策略', caption: '管理员锁定的模型与客户端策略集中展示，成员开箱即用' },
      { at: 5, label: '模型与额度', caption: '内置模型、默认推理强度与可用模型一目了然' },
      { at: 8, label: '统一策略下发', caption: '策略保存后自动同步到受管客户端，全程可审计' },
    ],
    cursor: [
      { t: 0.8, target: 'avatar', x: 150, y: 650, click: true },
      { t: 2.0, target: 'account-settings', x: 150, y: 560, click: true },
      { t: 4.2, target: 'settings-nav-policy', x: 500, y: 360, click: true },
      { t: 7.2, target: 'policy-models', x: 800, y: 320 },
    ],
  },
]

export const navItems = [
  { id: 'plugins', label: '插件', path: 'M9 3h6v4h4v6h-4v4H9v-4H5V7h4z', pinned: false },
  { id: 'automation', label: '自动化任务', path: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3 2', pinned: true },
  { id: 'review', label: '代码评审', path: 'M6 4v10a4 4 0 0 0 4 4h6M6 8h8a4 4 0 0 1 4 4v4', pinned: true },
  { id: 'experts', label: '专家.技能.MCP', path: 'M4 5h16v14H4zM8 5v14M12 9h5M12 13h5', pinned: true },
  { id: 'compat', label: '插件兼容检查', path: 'M12 3l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8V6zM9 12l2 2 4-4', pinned: true },
  { id: 'more', label: '更多', path: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z', pinned: false },
]

export const settingsNav = [
  '通用设置',
  '模型',
  '插件管理',
  'Agent 预设',
  '账号与设备',
  '企业策略',
  '用量与额度',
  '更新',
  '诊断',
  '产品文档',
]

export const SESSION_PROMPT = '帮我梳理企业认证流程，并列出上线前的风险清单。'
export const EXPERTS_PROMPT = '把本周零散的工作记录整理成一份中文周报，突出关键成果与风险。'
