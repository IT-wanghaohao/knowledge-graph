import { importMarkdown } from './formats.ts'
import type { Graph } from './model.ts'

/** Templates contain only content; fresh IDs keep new graphs independent of each other. */
export const templates = [
  { id: 'blank', title: '空白图谱', description: '从自己的想法开始', outline: '' },
  { id: 'reading', title: '读书笔记', description: '概念、摘录、思考与行动', outline: '# 读书笔记\n## 核心观点\n- 关键概念\n- 作者的论据\n## 精彩摘录\n## 我的思考\n- 联系已有知识\n- 疑问与反思\n## 行动清单' },
  { id: 'project', title: '项目计划', description: '目标、里程碑与任务拆解', outline: '# 项目计划\n## 目标与范围\n- 成功标准\n## 里程碑\n- 需求确认\n- 开发实现\n- 测试交付\n## 风险与对策\n## 待办事项\n- 第一个任务' },
  { id: 'knowledge', title: '知识整理', description: '建立主题之间的关联', outline: '# 知识主题\n## 基础概念\n- 定义\n- 原理\n## 实践应用\n- 示例\n- 常见问题\n## 延伸阅读\n## 待探索的问题' },
] as const

export function fromTemplate(id: string, title: string): Graph | undefined {
  const template = templates.find(entry => entry.id === id)
  if (!template?.outline) return undefined
  const graph = importMarkdown(template.outline, title)
  const root = Object.values(graph.nodes).find(node => node.parentId === null)
  if (root) graph.items[root.itemId].title = title
  return graph
}
