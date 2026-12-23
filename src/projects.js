/**
 * 跨日自主项目（对照上游 whyever77/dafeiyu-astrbot 的 PROJECTS_V01）。
 *
 * 一条念头只管一轮，一个项目管好几天。把「想做的事」收成有限个有名字的项目，
 * 每个项目最多 3 个阶段；每完成一个阶段，默认隔 24 小时回看一次（收获/局限/新问题），
 * 之后可以选择下一阶段或收尾。
 *
 * 边界（照上游）：
 *   - 最多 2 个项目（活跃），防止无限开坑；
 *   - 每阶段是普通记录：没有执行就只标计划，不假装完成；
 *   - 回看有冷却（24h）；有截止（3 阶段后 stop）。
 *
 * 纯函数模块，传 now 可确定性自测。
 *
 * @module src/projects
 */

const HOUR = 3600000
const DAY = 24 * HOUR

export const PROJECT_DEFAULTS = {
  /** 最多同时进行几个项目 */
  maxActive: 2,
  /** 每个项目最多几个阶段 */
  maxStages: 3,
  /** 完成阶段后多久回看 */
  reviewAfterMs: 24 * HOUR,
}

/** 新建空的projects容器。 */
export function createProjects(now = Date.now()) {
  return { items: [], updatedAt: now }
}

/** 新建一个项目（空的 3 阶段骨架）。opts.stages 可以给每个阶段起名。 */
export function createProject(title, reason, now = Date.now(), opts = PROJECT_DEFAULTS) {
  const names = Array.isArray(opts?.stages) ? opts.stages : []
  return {
    id: `p${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    title: String(title ?? '').slice(0, 80),
    reason: String(reason ?? '').slice(0, 200),
    status: 'active',
    stages: Array.from({ length: Math.max(1, Number(opts.maxStages) || 3) }, (_, i) => ({
      n: i + 1,
      // 真机那个项目建了 5 天，三个阶段标题一直是空串：工具没有给阶段起名的入口，页面也只显示项目名。
      title: String(names[i] ?? '').slice(0, 80),
      status: 'pending',
      startedAt: 0,
      doneAt: 0,
      result: '',
      review: null,
    })),
    createdAt: now,
    updatedAt: now,
    reviewAt: 0,
  }
}

/** 当前活跃项目数。 */
export function activeCount(projects) {
  return (projects?.items ?? []).filter((p) => p.status === 'active').length
}

/** 能不能再开一个项目（活跃数 < maxActive）。 */
export function canAddProject(projects, opts = PROJECT_DEFAULTS) {
  const max = Number(opts.maxActive) || PROJECT_DEFAULTS.maxActive
  return activeCount(projects) < max
}

/** 添加项目（超过上限返回 null）。 */
export function addProject(projects, title, reason, now = Date.now(), opts = PROJECT_DEFAULTS) {
  if (!projects || typeof projects !== 'object') projects = createProjects(now)
  if (!Array.isArray(projects.items)) projects.items = []
  if (!canAddProject(projects, opts)) return null
  const cleanTitle = String(title ?? '').trim()
  if (cleanTitle.length === 0) return null
  const project = createProject(cleanTitle, reason, now, opts)
  projects.items.push(project)
  projects.updatedAt = now
  return project
}

/** 给一个阶段开个头（设 startedAt、status=running）。 */
export function startStage(project, n, now = Date.now()) {
  const stage = (project?.stages ?? []).find((s) => s.n === n)
  if (!stage || stage.status !== 'pending') return false
  stage.status = 'running'
  stage.startedAt = now
  project.updatedAt = now
  return true
}

/** 完成一个阶段（记下结果、设置 reviewAt）。 */
export function completeStage(project, n, result, now = Date.now(), opts = PROJECT_DEFAULTS) {
  const stage = (project?.stages ?? []).find((s) => s.n === n)
  if (!stage || (stage.status !== 'running' && stage.status !== 'pending')) return false
  stage.status = 'done'
  stage.startedAt = stage.startedAt || now
  stage.doneAt = now
  stage.result = String(result ?? '').slice(0, 300)
  project.updatedAt = now
  // 设置页那一项叫 projects.reviewAfterHours（小时）；index.js 把整个 settings.projects 传进来，
  // 这里却只认 reviewAfterMs —— 「做完多久自动写回看（小时）」改了不生效。
  const hours = Number(opts.reviewAfterHours)
  const waitMs = Number(opts.reviewAfterMs) > 0
    ? Number(opts.reviewAfterMs)
    : (Number.isFinite(hours) && hours >= 0 ? hours * 3600 * 1000 : PROJECT_DEFAULTS.reviewAfterMs)
  const nextStage = project.stages.find((s) => s.status === 'pending')
  if (!nextStage) {
    project.status = 'completed'
  } else {
    project.reviewAt = now + (waitMs > 0 ? waitMs : PROJECT_DEFAULTS.reviewAfterMs)
  }
  return true
}

/** 记载一次回看（收获/局限/新问题），并清掉 reviewAt。 */
export function reviewStage(project, n, review, now = Date.now()) {
  const stage = (project?.stages ?? []).find((s) => s.n === n)
  if (!stage) return false
  stage.review = {
    at: now,
    gain: String(review?.gain ?? '').slice(0, 200),
    limit: String(review?.limit ?? '').slice(0, 200),
    next: String(review?.next ?? '').slice(0, 200),
  }
  stage.reviewAt = now
  project.reviewAt = 0
  project.updatedAt = now
  return true
}

/** 项目里当前该做的那一步（第一个 pending 或 running 的阶段）。 */
export function currentStage(project) {
  return (project?.stages ?? []).find((s) => s.status === 'running' || s.status === 'pending') ?? null
}

/** 哪些项目到点该回看了（reviewAt <= now 且活跃）。 */
export function dueForReview(projects, now = Date.now()) {
  return (projects?.items ?? []).filter((p) => p.status === 'active' && Number(p.reviewAt) > 0 && p.reviewAt <= now)
}

/** 暂停/恢复项目。 */
export function setProjectStatus(project, status, now = Date.now()) {
  if (!project) return false
  project.status = String(status)
  project.updatedAt = now
  return true
}

/** 给某个阶段起个名字（空名字不算）。真机那个项目 5 天了三个阶段标题都是空串。 */
export function setStageTitle(project, n, title, now = Date.now()) {
  const stage = (project?.stages ?? []).find((s) => s.n === Number(n))
  const clean = String(title ?? '').trim()
  if (!stage || !clean) return false
  stage.title = clean.slice(0, 80)
  project.updatedAt = now
  return true
}

/** 渲染项目摘要（注入提示词/设置页）。 */
export function renderProjects(projects, now = Date.now()) {
  const active = (projects?.items ?? []).filter((p) => p.status === 'active')
  if (active.length === 0) return ''
  const lines = active.map((p) => {
    const cur = currentStage(p)
    if (!cur) return `- ${p.title}（已收尾）`
    return `- ${p.title}（第 ${cur.n} 阶段${cur.title ? '「' + cur.title + '」' : ''}：${cur.status === 'running' ? '在做' : '还没开始'}）`
  })
  const due = dueForReview(projects, now)
  const extra = due.length > 0 ? `\n到了该回看的时候：${due.map((p) => p.title).join('；')}` : ''
  return `你手边在做的项目：\n${lines.join('\n')}${extra}`
}

/** 给设置页/工具看的纯数据摘要。 */
export function projectStats(projects, now = Date.now()) {
  const items = projects?.items ?? []
  return {
    total: items.length,
    active: items.filter((p) => p.status === 'active').length,
    completed: items.filter((p) => p.status === 'completed').length,
    due: dueForReview(projects, now).length,
  }
}
