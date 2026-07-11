// Phase 2 sub-agent 输出的 Zod schema（TD §7.1 / §7.5）。
// 严校验 = 幻觉/漂移的第一道防线；校验失败触发 parseWithRetry（Phase 2 R6）。
import { z } from 'zod';

// R1 · Planner：把开放问题拆成 2-4 个子问题（TD §7.1）
export const SubQuestionSchema = z.object({
  id: z.string().min(1), // 短 slug，如 "react-19-server-comp"
  question: z.string().min(1), // 完整子问题
  rationale: z.string().min(1), // 为什么拆这条
});

export const PlannerOutputSchema = z.object({
  sub_questions: z.array(SubQuestionSchema).min(2).max(4),
});

export type SubQuestion = z.infer<typeof SubQuestionSchema>;
export type PlannerOutput = z.infer<typeof PlannerOutputSchema>;

// R2 · Searcher 输出（TD §7.5）。搜索由 web_search 工具驱动，来源以 blackboard registry 为准；
// 本 schema 用于「若 searcher 以 JSON 交付」的场景与文档对齐（当前实现取 NL summary + registry 来源）。
export const SearcherOutputSchema = z.object({
  summary: z.string().min(1),
  sources: z.array(
    z.object({
      url: z.string(),
      title: z.string(),
      snippet: z.string(),
    }),
  ),
});

export type SearcherOutput = z.infer<typeof SearcherOutputSchema>;

export const CriticOutputSchema = z.object({
  weak_claims: z.array(
    z.object({
      claim: z.string().min(1),
      why_weak: z.string().min(1),
    })
  ).max(3),
  confidence: z.number().min(0).max(1),
});

export type CriticOutput = z.infer<typeof CriticOutputSchema>;
