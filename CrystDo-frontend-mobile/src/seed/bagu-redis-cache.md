# Redis：缓存三大问题与分布式锁

## 缓存穿透

查一个**根本不存在**的数据，请求每次都打到 DB。

- 方案一：缓存空值（`null` 也存，设短 TTL）
- 方案二：布隆过滤器，先挡一层

## 缓存击穿

某个**热点 key 过期瞬间**，大量请求同时打到 DB。

- 方案一：互斥锁重建（`SETNX` 拿锁，只让一个线程回源）
- 方案二：逻辑过期，后台异步刷新，前台始终返回旧值

## 缓存雪崩

大量 key **同时过期**，或者 Redis 整个挂掉。

- 过期时间加随机抖动（比如 30 分钟 ± 5 分钟）
- 多级缓存（本地 Caffeine + Redis）
- 熔断降级，别让 DB 被压死

## 分布式锁：SETNX 的三个坑

```bash
SET lock:order:123 <token> NX PX 30000
```

1. **必须带过期时间**，否则进程崩溃就死锁。
2. **value 要放唯一 token**，删除时用 Lua 脚本比对，防止「删掉别人的锁」。
3. **续期**：业务比锁的 TTL 还长时，要有看门狗线程续期（Redisson 就是这个思路）。

```lua
-- 释放锁：只有 value 匹配才删
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
```

## 主从架构下的锁失效

主从异步复制：加锁成功但还没同步到从库时主库挂了，从库升主，锁丢了。

> 这不是 Redis 的 bug，是 CP/AP 的取舍。要强一致只能用 Redlock 或换 ZooKeeper / etcd。

## 数据结构选用速查

| 场景 | 结构 |
| --- | --- |
| 计数器、限流 | String + `INCR` |
| 排行榜 | ZSet |
| 去重、签到 | Bitmap / Set |
| 消息队列（简单） | List / Stream |
| 附近的人 | Geo |
