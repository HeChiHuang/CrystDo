# JVM 垃圾回收：从分代到 G1 的一句话版本

面试被问到 GC，能讲清楚「为什么要分代」基本就赢一半。这篇只留我真正会用的那部分。

## 为什么要分代

绝大多数对象朝生夕灭（弱分代假说）。把新生代做小、用复制算法频繁回收，比每次全堆扫描便宜得多。

| 区域 | 默认比例 | 回收算法 |
| --- | --- | --- |
| Eden | 8 | 复制 |
| Survivor × 2 | 各 1 | 复制 |
| Old | — | 标记-清除 / 标记-整理 |

## 对象什么时候进老年代

1. 在 Survivor 里熬过 `MaxTenuringThreshold`（默认 15）次 GC；
2. **动态年龄判定**：Survivor 中同龄对象总和超过一半，直接晋升；
3. 大对象直接进老年代（`-XX:PretenureSizeThreshold`）；
4. `Survivor` 空间不够，**分配担保**失败时提前晋升。

> 动态年龄判定是面试高频追问点，很多人只答出「15 次」。

## 垃圾回收器演进

- **Serial / ParNew**：单线程、STW，客户端场景。
- **Parallel Scavenge**：吞吐优先，批处理。
- **CMS**：并发标记清除，低延迟，但有碎片和并发失败（Concurrent Mode Failure）。
- **G1**：把堆切成 Region，按「回收价值」优先回收，可预测停顿（`-XX:MaxGCPauseMillis`）。
- **ZGC / Shenandoah**：染色指针 + 读屏障，停顿与堆大小基本无关。

## G1 的四个阶段

1. 初始标记（STW，很短）
2. 并发标记
3. 最终标记（STW）
4. 筛选回收（STW，可并行）

## 常用排查命令

```bash
jps -l                                  # 找进程
jstat -gcutil <pid> 1000 10             # 每秒看一次 GC 情况
jmap -histo:live <pid> | head -30       # 存活对象分布
jstack <pid> > stack.txt                # 线程栈
```

> 线上经验：`jstat` 里 `FGC` 涨得快、`OU`（老年代使用率）持续 > 90%，基本就是内存泄漏或晋升过早，先看 `-Xmn` 是否偏小。
