# 拓扑排序：Kahn 与 DFS 两种写法

拓扑排序解决的是「有依赖关系的任务怎么排一个合法顺序」。在工程里最像的场景就是构建依赖、发布顺序、以及我们调度系统里的前置校验。

## 适用条件

有向无环图（DAG）。图里一旦有环，就不存在拓扑序——所以拓扑排序也常用来**判环**。

## Kahn 算法（BFS）

维护每个点的入度，把入度为 0 的点放队列，出队时把它指向的点入度减一。

```java
int[] indeg = new int[n];
for (int[] e : edges) indeg[e[1]]++;

Deque<Integer> q = new ArrayDeque<>();
for (int i = 0; i < n; i++) if (indeg[i] == 0) q.offer(i);

List<Integer> order = new ArrayList<>();
while (!q.isEmpty()) {
  int u = q.poll();
  order.add(u);
  for (int v : adj.get(u)) {
    if (--indeg[v] == 0) q.offer(v);
  }
}
if (order.size() != n) throw new IllegalStateException("图里有环");
```

## DFS 写法

后序遍历，退出时把节点压栈，最后反转。用三色标记检测环。

```java
int[] color; // 0 未访问 1 访问中 2 已完成
boolean dfs(int u) {
  color[u] = 1;
  for (int v : adj.get(u)) {
    if (color[v] == 1) return false;      // 回边 -> 有环
    if (color[v] == 0 && !dfs(v)) return false;
  }
  color[u] = 2;
  stack.push(u);
  return true;
}
```

## 两种写法怎么选

- 要**字典序最小**的拓扑序：Kahn + 优先队列（小顶堆），`O((V+E) log V)`。
- 要**输出所有**拓扑序：DFS 回溯。
- 只想判环：DFS 三色或者 Kahn 后比较数量都行。

> 踩坑记录：DFS 判环一定要用「访问中」状态，只用 visited 布尔值会把合法的菱形依赖误判成环。
