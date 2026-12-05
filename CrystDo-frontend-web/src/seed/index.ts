import type { AppData, DocNode, FolderNode, Progress, Section, TreeNode } from '../types'

import algoBackpack from './algo-dp-backpack.md?raw'
import algoLis from './algo-dp-lis.md?raw'
import algoTopo from './algo-graph-topo.md?raw'
import algoWindow from './algo-two-pointers.md?raw'
import baguJvm from './bagu-jvm-gc.md?raw'
import baguMysql from './bagu-mysql-index.md?raw'
import baguRedis from './bagu-redis-cache.md?raw'
import baguConcurrent from './bagu-java-concurrent.md?raw'
import internDispatch from './intern-bunnydo-dispatch.md?raw'
import internVersion from './intern-bunnydo-version.md?raw'
import internSkill from './intern-skill-recommend.md?raw'
import projectMindbridge from './project-mindbridge.md?raw'
import projectResume from './project-resume-gen.md?raw'
import aiArch from './ai-arch-review.md?raw'

const DAY = 86_400_000
const NOW = Date.now()

/** 收集所有正文：docId -> markdown */
const contents: Record<string, string> = {}

function doc(
  key: string,
  title: string,
  tags: string[],
  progress: Progress,
  daysAgo: number,
  body: string,
): DocNode {
  const id = `d_${key}`
  contents[id] = body
  const t = NOW - daysAgo * DAY
  return { id, type: 'doc', title, tags, progress, createdAt: t, updatedAt: t }
}

function folder(key: string, title: string, children: TreeNode[]): FolderNode {
  return { id: `f_${key}`, type: 'folder', title, children }
}

function section(key: string, title: string, icon: string, children: TreeNode[]): Section {
  return { id: `s_${key}`, title, icon, children }
}

/**
 * 首屏种子数据。
 * 内容全部来自 ./seed/*.md，用 ?raw 直接当字符串导入，
 * 这样种子文档就是真的 Markdown 文件，不写进 TS 字符串里。
 */
export function createSeedData(): AppData {
  const sections: Section[] = [
    section('algo', '算法', '🧮', [
      folder('dp', '动态规划', [
        doc('backpack', '01 背包：从二维到一维的那一步', ['背包', 'DP'], 'mastered', 26, algoBackpack),
        doc('lis', '最长递增子序列：O(n²) 到 O(n log n)', ['二分', 'DP'], 'reading', 19, algoLis),
      ]),
      folder('graph', '图论', [
        doc('topo', '拓扑排序：Kahn 与 DFS 两种写法', ['图', '判环'], 'reading', 12, algoTopo),
      ]),
      folder('window', '双指针与滑动窗口', [
        doc('window', '滑动窗口：三个必须背下来的模板', ['双指针', '模板'], 'unread', 5, algoWindow),
      ]),
    ]),

    section('bagu', '八股', '🧠', [
      folder('jvm', 'JVM', [doc('jvm', 'JVM 垃圾回收：从分代到 G1 的一句话版本', ['GC', '内存'], 'mastered', 33, baguJvm)]),
      folder('mysql', 'MySQL', [doc('mysql', 'MySQL 索引：一条 SQL 到底走了哪个索引', ['索引', 'explain'], 'reading', 21, baguMysql)]),
      folder('redis', 'Redis', [doc('redis', 'Redis：缓存三大问题与分布式锁', ['缓存', '锁'], 'reading', 15, baguRedis)]),
      folder('concurrent', 'Java 并发', [doc('concurrent', 'Java 并发：AQS 与线程池参数', ['AQS', '线程池'], 'unread', 8, baguConcurrent)]),
    ]),

    section('intern', '实习', '📚', [
      folder('bunnydo', 'BunnyDo 复盘', [
        doc('dispatch', '执行派发延迟优化：从「放牌」到 P99 收敛', ['复盘', '调度'], 'mastered', 41, internDispatch),
        doc('version', '任务成果版本与文件交付：135 复盘', ['复盘', '版本链'], 'reading', 30, internVersion),
      ]),
      folder('skill', 'Skill 推荐链路', [
        doc('skill', 'Skill 推荐链路：从货架上架到统计回流', ['复盘', '推荐'], 'unread', 11, internSkill),
      ]),
    ]),

    section('project', '项目', '🚀', [
      doc('mindbridge', 'MindBridge：在本地跑一个可微调的模型', ['LLM', 'LoRA'], 'reading', 24, projectMindbridge),
      doc('resume', '简历生成器：JSON 驱动的一页纸', ['工具', 'Python'], 'mastered', 17, projectResume),
    ]),

    section('ai', 'AI 对话', '💬', [
      folder('review', '架构讨论', [
        doc('arch', '架构讨论总结：为什么不要过早抽公共层', ['架构', '对话总结'], 'unread', 3, aiArch),
      ]),
    ]),
  ]

  return {
    version: 1,
    profile: {
      name: '黄福',
      handle: 'huangfu',
      bio: '把踩过的坑写成能复用的东西',
      avatar: '',
    },
    sections,
    contents: { ...contents },
  }
}
