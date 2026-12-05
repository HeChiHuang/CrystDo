# Java 并发：AQS 与线程池参数

## AQS 一句话

`AbstractQueuedSynchronizer` = 一个 `volatile int state` + 一个 CLH 双向队列。子类只需要定义 `tryAcquire` / `tryRelease` 怎么操作 `state`，排队、阻塞、唤醒全部由 AQS 完成。

- `ReentrantLock`：`state` 是重入次数
- `Semaphore`：`state` 是剩余许可数
- `CountDownLatch`：`state` 是剩余计数

## ReentrantLock 公平 vs 非公平

非公平锁在 `lock()` 时先 CAS 抢一次，抢不到才排队；公平锁直接排队。

**非公平吞吐更高**，因为避免了线程唤醒的上下文切换开销，代价是可能饿死。

## synchronized 的锁升级

无锁 → 偏向锁 → 轻量级锁（CAS 自旋）→ 重量级锁（OS 互斥量）。

> JDK 15 之后偏向锁默认关闭（`-XX:-UseBiasedLocking`），因为维护成本高于收益，面试还问但要知道现状。

## 线程池七个参数

```java
new ThreadPoolExecutor(
    corePoolSize,      // 核心线程数，常驻
    maximumPoolSize,   // 最大线程数
    keepAliveTime,     // 非核心线程空闲存活时间
    unit,
    workQueue,         // 核心满了先入队，队列满了才扩到 max
    threadFactory,
    rejectedHandler    // Abort / CallerRuns / Discard / DiscardOldest
);
```

**执行顺序很重要**：核心线程 → 队列 → 扩到最大线程 → 拒绝策略。

很多人以为「核心满了就扩线程」，实际是先塞队列，这也是排查「线程池不扩容」问题的关键。

## 参数怎么定

- CPU 密集型：`N + 1`
- IO 密集型：`2N` 起步，按实际压测调
- 队列**不要用无界的** `LinkedBlockingQueue`，否则 `maximumPoolSize` 形同虚设，还会积压到 OOM

## 线程池监控

```java
executor.getActiveCount();
executor.getQueue().size();
executor.getCompletedTaskCount();
```

> 实习踩坑：调度系统里用了无界队列 + `maximumPoolSize=8`，结果任务全堆在队列里，线程数永远只有核心数，接口延迟随队列长度线性上涨。后来改成有界队列 + `CallerRunsPolicy` 才暴露真实压力。
