// ① 单一来源登记表（code-owned，部件①+④）。
//
// 核心理念："引用是数据，不是散文"。来源的身份(id)由代码确定性分配，模型无权创建或编号——
// 它只能"引用"代码给出的 id。这样正文里的 [S3] 与界面来源列表的 [S3] 永远指向同一对象。
//
// 职责：
//   ① 去重（同 URL 复用同 id）+ 分配全局稳定 id（S1, S2, ...）
//   ④ 校验：从模型答案里提取被引用的 id，分出"合法 / 幻觉"，供 harness 决定如何渲染/告警
//
// P2 多 agent 时，这个 registry 就是 main agent 持有的 blackboard：各 searcher 的来源都并进同一张表
// （跨 searcher 去重），synthesizer 只引用其中的 id。契合"经 main agent 中转、不 sibling 通信"。

export interface RegisteredSource {
  id: string; // 稳定全局 id，如 "S3"
  url: string;
  title: string;
}

export class SourceRegistry {
  private byUrl = new Map<string, RegisteredSource>();

  /**
   * 登记一个 URL。同 URL 复用同 id（去重 = 稳定身份）。
   * @returns source（含分配好的 id）+ isNew（是否首次登记，调用方据此决定是否发 source 事件）
   */
  add(url: string, title: string): { source: RegisteredSource; isNew: boolean } {
    const existing = this.byUrl.get(url);
    if (existing) return { source: existing, isNew: false };
    const source: RegisteredSource = { id: `S${this.byUrl.size + 1}`, url, title };
    this.byUrl.set(url, source);
    return { source, isNew: true };
  }

  get(id: string): RegisteredSource | undefined {
    for (const s of this.byUrl.values()) {
      if (s.id === id) return s;
    }
    return undefined;
  }

  list(): RegisteredSource[] {
    return [...this.byUrl.values()];
  }

  /**
   * ④ harness 校验：从答案文本提取被引用的 [S#] id，分出合法 / 幻觉。
   * 关键：界面渲染只依据本 registry，幻觉 id 天然没有渲染目标（优雅降级，不会污染来源列表）。
   */
  validateCitations(answer: string): { valid: string[]; hallucinated: string[] } {
    const cited = [...new Set([...answer.matchAll(/\[(S\d+)\]/g)].map((m) => m[1]))];
    const valid = cited.filter((id) => this.get(id) !== undefined);
    const hallucinated = cited.filter((id) => this.get(id) === undefined);
    return { valid, hallucinated };
  }
}
